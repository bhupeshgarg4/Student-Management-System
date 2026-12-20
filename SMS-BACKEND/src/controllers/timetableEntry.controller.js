const TimetableEntry = require("../models/TimetableEntry");
const Student        = require("../models/Student");
const Teacher        = require("../models/Teacher");
const Parent         = require("../models/Parent");
const Class          = require("../models/Class");
const SchoolPeriod   = require("../models/SchoolPeriod");

// ── POST /api/timetable ───────────────────────────────
// Admin creates or updates a timetable entry
// Body: { classId, teacherId, day, periodNumber, subject, startTime, endTime }
exports.upsertEntry = async (req, res) => {
  try {
    const { classId, teacherId, day, periodNumber, subject, startTime, endTime } = req.body;

    if (!classId || !day || !periodNumber || !subject)
      return res.status(400).json({ success: false, message: "classId, day, periodNumber, subject required." });

    const pNum = Number(periodNumber);
    if (pNum < 1)
      return res.status(400).json({ success: false, message: "periodNumber must be >= 1." });

    const cls = await Class.findOne({ _id: classId, school: req.schoolId });
    if (!cls) return res.status(404).json({ success: false, message: "Class not found." });
    if (teacherId && !(await Teacher.exists({ _id: teacherId, school: req.schoolId })))
      return res.status(400).json({ success: false, message: "Teacher must belong to this school." });

    // Look up real times from dynamic SchoolPeriod config
    const schoolPeriod = await SchoolPeriod.findOne({ school: req.schoolId, periodNumber: pNum, isBreak: false });
    const resolvedStart = startTime || schoolPeriod?.startTime || "";
    const resolvedEnd   = endTime   || schoolPeriod?.endTime   || "";

    const entry = await TimetableEntry.findOneAndUpdate(
      { school: req.schoolId, classId, day, periodNumber: pNum },
      {
        $set: {
          school:       req.schoolId,
          classId,
          day,
          periodNumber: pNum,
          teacherId:    teacherId || null,
          subject:      subject.trim(),
          startTime:    resolvedStart,
          endTime:      resolvedEnd,
        },
      },
      { upsert: true, returnDocument: "after" }
    )
      .populate("teacherId", "name")
      .populate("classId",   "name section");

    res.json({ success: true, data: entry });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/timetable/class/:classId ─────────────────
// Returns all entries for a class
exports.getClassTimetable = async (req, res) => {
  try {
    const { classId } = req.params;
    const cls = await Class.findOne({ _id: classId, school: req.schoolId }).select("_id");
    if (!cls) return res.status(404).json({ success: false, message: "Class not found." });
    if (req.userRole === "teacher") {
      const assigned = await Teacher.exists({ _id: req.user._id, school: req.schoolId, assignedClasses: classId });
      if (!assigned) return res.status(403).json({ success: false, message: "Access denied." });
    } else if (req.userRole !== "schooladmin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }
    const entries = await TimetableEntry.find({ school: req.schoolId, classId })
      .populate("teacherId", "name")
      .sort({ day: 1, periodNumber: 1 });
    res.json({ success: true, data: entries });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/timetable/teacher/:teacherId ─────────────
// Returns all entries where this teacher is assigned
exports.getTeacherTimetable = async (req, res) => {
  try {
    const teacherId = req.params.teacherId;
    if (!["schooladmin", "teacher"].includes(req.userRole))
      return res.status(403).json({ success: false, message: "Access denied." });
    if (req.userRole === "teacher" && teacherId !== req.user._id.toString())
      return res.status(403).json({ success: false, message: "Access denied." });
    const teacher = await Teacher.findOne({ _id: teacherId, school: req.schoolId }).select("assignedClasses");
    if (!teacher) return res.status(404).json({ success: false, message: "Teacher not found." });
    const query = { school: req.schoolId, teacherId };
    if (req.userRole === "teacher") query.classId = { $in: teacher.assignedClasses };
    const entries = await TimetableEntry.find(query)
      .populate("classId", "name section")
      .sort({ day: 1, periodNumber: 1 });
    res.json({ success: true, data: entries });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/timetable/student/:studentId ─────────────
// Finds student's class from their profile → returns that class's timetable
exports.getStudentTimetable = async (req, res) => {
  try {
    const student = await Student.findOne({ _id: req.params.studentId, school: req.schoolId });
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });

    if (req.userRole === "student" && req.user._id.toString() !== student._id.toString())
      return res.status(403).json({ success: false, message: "Access denied." });
    if (req.userRole === "parent") {
      const linked = await Parent.exists({ _id: req.user._id, school: req.schoolId, students: student._id });
      if (!linked) return res.status(403).json({ success: false, message: "Access denied." });
    }
    if (req.userRole === "teacher") {
      const assigned = await Teacher.exists({ _id: req.user._id, school: req.schoolId, assignedClasses: { $in: await Class.find({ school: req.schoolId, name: student.class, section: student.section }).distinct("_id") } });
      if (!assigned) return res.status(403).json({ success: false, message: "Access denied." });
    } else if (!["schooladmin", "student", "parent"].includes(req.userRole)) {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    const classQuery = { school: req.schoolId, name: student.class };
    if (student.section) classQuery.section = student.section;
    const cls = await Class.findOne(classQuery);
    if (!cls) return res.status(404).json({ success: false, message: "Class not found for student." });

    const entries = await TimetableEntry.find({ school: req.schoolId, classId: cls._id })
      .populate("teacherId", "name")
      .sort({ day: 1, periodNumber: 1 });

    res.json({ success: true, data: entries });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── DELETE /api/timetable/:id ─────────────────────────
// Admin removes a single timetable entry → cell shows "—" again
exports.deleteEntry = async (req, res) => {
  try {
    const entry = await TimetableEntry.findOne({ _id: req.params.id, school: req.schoolId });
    if (!entry) return res.status(404).json({ success: false, message: "Entry not found." });
    await entry.deleteOne();
    res.json({ success: true, message: "Entry deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
