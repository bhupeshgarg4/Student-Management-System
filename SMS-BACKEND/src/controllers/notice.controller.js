const Notice = require("../models/Notice");
const Parent = require("../models/Parent");
const Teacher = require("../models/Teacher");
const Student = require("../models/Student");

async function teacherAllowedNoticeClass(req, targetClass) {
  if (req.userRole !== "teacher" || !targetClass) return true;
  const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
    .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
  return Boolean(teacher?.assignedClasses?.some((c) =>
    targetClass === c.name || targetClass === `${c.name}-${c.section}`
  ));
}

async function buildNoticeQuery(req) {
  const filters = [{ $or: [{ expiryDate: null }, { expiryDate: { $gte: new Date() } }] }];
  if (req.userRole !== "schooladmin") {
    let allowedClasses = [];
    if (req.userRole === "student") {
      const student = await Student.findOne({ _id: req.user._id, school: req.schoolId }).select("class section");
      if (student?.class) allowedClasses = [student.class, `${student.class}-${student.section}`];
    } else if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
        .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
      allowedClasses = (teacher?.assignedClasses || []).flatMap(c => [c.name, `${c.name}-${c.section}`]);
    } else if (req.userRole === "parent") {
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).populate("students", "class section");
      allowedClasses = [...new Set((parent?.students || []).flatMap(s => s.class ? [s.class, `${s.class}-${s.section}`] : []))];
    }

    filters.push({ $or: [{ targetRoles: "all" }, { targetRoles: req.userRole }] });
    filters.push({ $or: [
      { targetClass: "" },
      { targetClass: null },
      ...(allowedClasses.length ? [{ targetClass: { $in: allowedClasses } }] : []),
    ] });
  }
  return { school: req.schoolId, $and: filters };
}

exports.createNotice = async (req, res) => {
  try {
    const { title, content, category, targetRoles, targetClass, isUrgent, isPinned, expiryDate } = req.body;
    if (!await teacherAllowedNoticeClass(req, targetClass || ""))
      return res.status(403).json({ success: false, message: "You can only target your assigned classes." });
    const notice = await Notice.create({
      school: req.schoolId, title, content, category: category || "general",
      targetRoles: targetRoles || ["all"], targetClass: targetClass || "",
      postedBy: req.user._id, postedByModel: req.userRole === "schooladmin" ? "Admin" : "Teacher",
      isUrgent: isUrgent || false, isPinned: isPinned || false, expiryDate: expiryDate || null,
    });
    res.status(201).json({ success: true, message: "Notice posted.", data: notice });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getNotices = async (req, res) => {
  try {
    const { category, isUrgent } = req.query;
    const query = await buildNoticeQuery(req);
    if (category) query.category = category;
    if (isUrgent !== undefined) query.isUrgent = isUrgent === "true";
    const notices = await Notice.find(query)
      .sort({ isPinned: -1, isUrgent: -1, createdAt: -1 })
      .populate("postedBy", "name");
    res.json({ success: true, data: notices });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getNotice = async (req, res) => {
  try {
    const query = await buildNoticeQuery(req);
    query._id = req.params.id;
    const notice = await Notice.findOneAndUpdate(
      query,
      { $inc: { views: 1 } }, { returnDocument: "after" }).populate("postedBy", "name");
    if (!notice) return res.status(404).json({ success: false, message: "Notice not found." });
    res.json({ success: true, data: notice });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.updateNotice = async (req, res) => {
  try {
    const allowed = ["title", "content", "category", "targetRoles", "targetClass", "isUrgent", "isPinned", "expiryDate"];
    const updates = {};
    allowed.forEach((key) => { if (req.body[key] !== undefined) updates[key] = req.body[key]; });
    if (!await teacherAllowedNoticeClass(req, updates.targetClass || ""))
      return res.status(403).json({ success: false, message: "You can only target your assigned classes." });
    const filter = { _id: req.params.id, school: req.schoolId };
    if (req.userRole === "teacher") filter.postedBy = req.user._id;
    const notice = await Notice.findOneAndUpdate(
      filter, updates, { returnDocument: "after", runValidators: true });
    if (!notice) return res.status(404).json({ success: false, message: "Notice not found." });
    res.json({ success: true, message: "Notice updated.", data: notice });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.deleteNotice = async (req, res) => {
  try {
    const filter = { _id: req.params.id, school: req.schoolId };
    if (req.userRole === "teacher") filter.postedBy = req.user._id;
    const notice = await Notice.findOneAndDelete(filter);
    if (!notice) return res.status(404).json({ success: false, message: "Notice not found." });
    res.json({ success: true, message: "Notice deleted." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
