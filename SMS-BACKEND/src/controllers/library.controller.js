const { Book, BookIssue } = require("../models/Library");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");

async function teacherCanAccessStudent(req, student) {
  if (req.userRole !== "teacher") return req.userRole === "schooladmin";
  const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
    .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
  return Boolean(teacher?.assignedClasses?.some((cls) => cls.name === student.class &&
    String(cls.section || "").toLowerCase() === String(student.section || "").toLowerCase()));
}

exports.addBook = async (req, res) => {
  try {
    const { title, author, isbn, category, publisher, totalCopies, shelfNumber, publishYear } = req.body;
    const copies = Number(totalCopies ?? 1);
    if (!Number.isInteger(copies) || copies < 1) return res.status(400).json({ success: false, message: "totalCopies must be a positive whole number." });
    const book = await Book.create({ school: req.schoolId, title, author, isbn, category, publisher, totalCopies: copies, availableCopies: copies, shelfNumber, publishYear });
    res.status(201).json({ success: true, message: "Book added.", data: book });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getBooks = async (req, res) => {
  try {
    const { search, category } = req.query;
    const query = { school: req.schoolId };
    if (category) query.category = category;
    if (search) {
      const term = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [{ title: { $regex: term, $options: "i" } }, { author: { $regex: term, $options: "i" } }, { isbn: { $regex: term, $options: "i" } }];
    }
    const books = await Book.find(query).sort({ title: 1 });
    res.json({ success: true, data: books });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.issueBook = async (req, res) => {
  try {
    const { bookId, issuedTo, issuedToModel, dueDate } = req.body;
    if (!["Student", "Teacher"].includes(issuedToModel) || !issuedTo || !dueDate || Number.isNaN(Date.parse(dueDate)))
      return res.status(400).json({ success: false, message: "Select a valid recipient and due date." });
    let recipient;
    if (issuedToModel === "Student") {
      recipient = await Student.findOne({ _id: issuedTo, school: req.schoolId }).select("class section");
      if (!recipient) return res.status(404).json({ success: false, message: "Student not found." });
      if (!await teacherCanAccessStudent(req, recipient)) return res.status(403).json({ success: false, message: "Access denied." });
    } else {
      if (req.userRole !== "schooladmin") return res.status(403).json({ success: false, message: "Only the school admin can issue books to teachers." });
      recipient = await Teacher.findOne({ _id: issuedTo, school: req.schoolId }).select("_id");
      if (!recipient) return res.status(404).json({ success: false, message: "Teacher not found." });
    }
    const book = await Book.findOneAndUpdate(
      { _id: bookId, school: req.schoolId, availableCopies: { $gt: 0 } },
      { $inc: { availableCopies: -1 } }, { returnDocument: "after" }
    );
    if (!book) return res.status(400).json({ success: false, message: "Book not available." });
    let issue;
    try {
      issue = await BookIssue.create({ school: req.schoolId, book: book._id, issuedTo: recipient._id, issuedToModel, dueDate, issuedBy: req.userRole === "teacher" ? req.user._id : null });
    } catch (err) {
      await Book.updateOne({ _id: book._id, school: req.schoolId }, { $inc: { availableCopies: 1 } });
      throw err;
    }
    res.status(201).json({ success: true, message: "Book issued.", data: issue });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.returnBook = async (req, res) => {
  try {
    const existingIssue = await BookIssue.findOne({ _id: req.params.id, school: req.schoolId, status: "issued" });
    if (!existingIssue) return res.status(404).json({ success: false, message: "Issue record not found or already returned." });
    if (req.userRole === "teacher") {
      if (existingIssue.issuedToModel !== "Student") return res.status(403).json({ success: false, message: "Access denied." });
      const student = await Student.findOne({ _id: existingIssue.issuedTo, school: req.schoolId }).select("class section");
      if (!student || !await teacherCanAccessStudent(req, student)) return res.status(403).json({ success: false, message: "Access denied." });
    }
    const issue = await BookIssue.findOneAndUpdate(
      { _id: req.params.id, school: req.schoolId, status: "issued" },
      { $set: { returnDate: new Date(), status: "returned" } }, { returnDocument: "after" }
    );
    if (!issue) return res.status(404).json({ success: false, message: "Issue record not found." });
    const daysLate = Math.max(0, Math.floor((new Date() - new Date(issue.dueDate)) / (1000 * 60 * 60 * 24)));
    const fine = daysLate * 2;
    issue.fine = fine;
    await issue.save();
    const bookUpdate = await Book.updateOne({ _id: issue.book, school: req.schoolId }, { $inc: { availableCopies: 1 } });
    if (!bookUpdate.matchedCount) return res.status(409).json({ success: false, message: "Book record not found for this school." });
    res.json({ success: true, message: "Book returned.", fine: fine > 0 ? "Fine: Rs." + fine : "No fine." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getIssuedBooks = async (req, res) => {
  try {
    const query = { school: req.schoolId, status: "issued" };
    if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
        .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
      const scopes = (teacher?.assignedClasses || []).map((cls) => ({ class: cls.name, section: cls.section }));
      const studentIds = scopes.length ? await Student.find({ school: req.schoolId, $or: scopes }).distinct("_id") : [];
      const recipients = [];
      if (studentIds.length) recipients.push({ issuedToModel: "Student", issuedTo: { $in: studentIds } });
      recipients.push({ issuedToModel: "Teacher", issuedTo: req.user._id });
      query.$or = recipients;
    }
    const issues = await BookIssue.find(query)
      .populate({ path: "book", select: "title author isbn", match: { school: req.schoolId } })
      .sort({ dueDate: 1 });
    const overdue = issues.filter(i => new Date(i.dueDate) < new Date());
    res.json({ success: true, data: issues, overdueCount: overdue.length });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
