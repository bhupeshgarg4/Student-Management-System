const Homework = require("../models/Homework");
const Teacher  = require("../models/Teacher");
const Student  = require("../models/Student");
const Parent   = require("../models/Parent");
const Class    = require("../models/Class");

async function getSchoolClass(req, name, section) {
  return Class.findOne({ school: req.schoolId, name, section: String(section || "").toUpperCase() });
}

async function teacherCanAccessClass(req, cls) {
  return req.userRole !== "teacher" || Boolean(await Teacher.exists({
    _id: req.user._id, school: req.schoolId, assignedClasses: cls._id,
  }));
}

exports.assignHomework = async (req, res) => {
  try {
    const { title, description, subject, class: cls, section, dueDate, maxMarks } = req.body;
    if (!title || !description || !subject || !cls || !dueDate)
      return res.status(400).json({ success: false, message: "title, description, subject, class and dueDate are required." });

    const schoolClass = await getSchoolClass(req, cls, section);
    if (!schoolClass) return res.status(400).json({ success: false, message: "Select a class from this school." });
    if (!await teacherCanAccessClass(req, schoolClass))
      return res.status(403).json({ success: false, message: "You can only assign homework to your assigned classes." });

    const hw = await Homework.create({
      school: req.schoolId, title, description, subject,
      class: cls, section: section || "",
      dueDate, maxMarks: maxMarks || null,
      assignedBy:      req.user._id,
      assignedByModel: req.userRole === "schooladmin" ? "Admin" : "Teacher",
    });

    const populated = await Homework.findById(hw._id).populate("assignedBy", "name teacherId");
    res.status(201).json({ success: true, message: "Homework assigned.", data: populated });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getHomework = async (req, res) => {
  try {
    const { class: cls, subject, section } = req.query;
    const query = { school: req.schoolId, isActive: true };

    if (req.userRole === "student") {
      // Student sees only their class homework
      query.class   = req.user.class;
      query.section = String(req.user.section || "").toUpperCase();
    } else if (req.userRole === "teacher") {
      // Teacher sees only homework for their assigned classes
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
        .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
      const assigned = teacher?.assignedClasses || [];
      if (assigned.length === 0) return res.json({ success: true, data: [] });
      query.$or = assigned.map(c => ({ class: c.name, section: c.section || "" }));
    } else if (req.userRole === "parent") {
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).populate("students", "class section");
      const scopes = (parent?.students || []).map((s) => ({ class: s.class, section: String(s.section || "").toUpperCase() })).filter((s) => s.class);
      if (!scopes.length) return res.json({ success: true, data: [] });
      query.$or = scopes;
    } else if (req.userRole === "schooladmin") {
      if (cls) query.class = cls;
      if (section) query.section = section;
    } else {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    if (subject) query.subject = subject;

    const hw = await Homework.find(query)
      .populate("assignedBy", "name teacherId")
      .sort({ dueDate: 1 });
    res.json({ success: true, data: hw });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.deleteHomework = async (req, res) => {
  try {
    const query = { _id: req.params.id, school: req.schoolId };
    // Teachers can only delete homework they assigned
    if (req.userRole === "teacher") query.assignedBy = req.user._id;
    const hw = await Homework.findOneAndDelete(query);
    if (!hw) return res.status(404).json({ success: false, message: "Homework not found or access denied." });
    res.json({ success: true, message: "Homework deleted." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.submitHomework = async (req, res) => {
  try {
    const { note } = req.body;
    const hw = await Homework.findOne({ _id: req.params.id, school: req.schoolId });
    if (!hw) return res.status(404).json({ success: false, message: "Homework not found." });
    if (hw.class !== req.user.class || String(hw.section || "").toLowerCase() !== String(req.user.section || "").toLowerCase())
      return res.status(403).json({ success: false, message: "This homework is not assigned to your class." });
    const alreadySubmitted = hw.submissions.find(s => s.student.toString() === req.user._id.toString());
    if (alreadySubmitted) return res.status(400).json({ success: false, message: "Already submitted." });
    const isLate = new Date() > new Date(hw.dueDate);
    hw.submissions.push({ student: req.user._id, note: note || "", status: isLate ? "late" : "submitted" });
    await hw.save();
    await Student.updateOne({ _id: req.user._id, school: req.schoolId }, { $inc: { points: isLate ? 1 : 3 } });
    res.json({ success: true, message: isLate ? "Submitted (late)." : "Homework submitted!" });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.gradeHomework = async (req, res) => {
  try {
    const { studentId, marks, feedback } = req.body;
    const hw = await Homework.findOne({ _id: req.params.id, school: req.schoolId });
    if (!hw) return res.status(404).json({ success: false, message: "Homework not found." });
    const schoolClass = await getSchoolClass(req, hw.class, hw.section);
    if (!schoolClass) return res.status(404).json({ success: false, message: "Class not found." });
    if (!await teacherCanAccessClass(req, schoolClass))
      return res.status(403).json({ success: false, message: "You can only grade homework for your assigned classes." });
    const student = await Student.findOne({ _id: studentId, school: req.schoolId, class: hw.class, section: String(hw.section || "").toUpperCase() }).select("_id");
    if (!student) return res.status(404).json({ success: false, message: "Student not found in this class." });
    const sub = hw.submissions.find(s => s.student.toString() === studentId);
    if (!sub) return res.status(404).json({ success: false, message: "Submission not found." });
    sub.marks = marks; sub.feedback = feedback; sub.status = "graded";
    await hw.save();
    res.json({ success: true, message: "Graded." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getPendingHomework = async (req, res) => {
  try {
    const studentId = req.user._id;
    const all = await Homework.find({ school: req.schoolId, class: req.user.class, section: String(req.user.section || "").toUpperCase(), isActive: true, dueDate: { $gte: new Date() } });
    const pending = all.filter(hw => !hw.submissions.find(s => s.student.toString() === studentId.toString()));
    res.json({ success: true, count: pending.length, data: pending });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
