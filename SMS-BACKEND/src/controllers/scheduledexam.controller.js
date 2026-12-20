const ScheduledExam = require("../models/ScheduledExam");
const ExamSubject   = require("../models/ExamSubject");
const Teacher       = require("../models/Teacher");
const Class         = require("../models/Class");
const Subject       = require("../models/Subject");

const withPopulate = (q) => q.populate("classId", "name section");

const teacherClassIds = async (teacherId, schoolId) => {
  const t = await Teacher.findOne({ _id: teacherId, school: schoolId }).populate("assignedClasses", "_id");
  return (t?.assignedClasses ?? []).map((c) => c._id.toString());
};

const canAccessExam = async (req, exam) => {
  if (req.userRole === "schooladmin") return true;
  const ids = await teacherClassIds(req.user._id, req.schoolId);
  return ids.includes(String(exam.classId?._id || exam.classId));
};

const validSubjectIds = async (subjectRows, schoolId) => {
  const ids = [...new Set(subjectRows.map((s) => String(s.subjectId || "")))];
  if (ids.length !== subjectRows.length) return false;
  return (await Subject.countDocuments({ _id: { $in: ids }, school: schoolId })) === ids.length;
};

// ── CREATE EXAM + EXAM SUBJECTS ───────────────────────────────────────────────
exports.createExam = async (req, res) => {
  try {
    const { title, classId, examType, startDate, endDate, description, subjects } = req.body;

    if (!title || !classId || !examType || !startDate || !endDate)
      return res.status(400).json({
        success: false,
        message: "title, classId, examType, startDate and endDate are required.",
      });

    if (!Array.isArray(subjects) || subjects.length === 0)
      return res.status(400).json({
        success: false,
        message: "At least one subject with date, totalMarks and duration is required.",
      });

    const cls = await Class.findOne({ _id: classId, school: req.schoolId });
    if (!cls) return res.status(400).json({ success: false, message: "Select a class from this school." });
    if (!await validSubjectIds(subjects, req.schoolId))
      return res.status(400).json({ success: false, message: "Select valid subjects from this school." });

    if (req.userRole === "teacher") {
      const ids = await teacherClassIds(req.user._id, req.schoolId);
      if (!ids.includes(classId.toString()))
        return res.status(403).json({ success: false, message: "You can only create exams for your assigned classes." });
    }

    const exam = await ScheduledExam.create({
      school: req.schoolId, title, classId, examType,
      startDate, endDate, description: description || "",
    });

    await ExamSubject.insertMany(
      subjects.map((s) => ({
        school:     req.schoolId,
        examId:     exam._id,
        subjectId:  s.subjectId,
        date:       s.date,
        totalMarks: s.totalMarks,
        duration:   s.duration,
      }))
    );

    const data = await withPopulate(ScheduledExam.findById(exam._id));
    res.status(201).json({ success: true, message: "Exam created.", data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET ALL ───────────────────────────────────────────────────────────────────
exports.getExams = async (req, res) => {
  try {
    const query = { school: req.schoolId };

    if (req.userRole === "teacher") {
      const ids = await teacherClassIds(req.user._id, req.schoolId);
      if (ids.length === 0) return res.json({ success: true, data: [] });
      query.classId = { $in: ids };
    } else {
      if (req.query.classId) query.classId = req.query.classId;
    }

    const exams = await withPopulate(ScheduledExam.find(query)).sort({ startDate: 1 });
    res.json({ success: true, data: exams });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET ONE ───────────────────────────────────────────────────────────────────
exports.getExam = async (req, res) => {
  try {
    const exam = await withPopulate(
      ScheduledExam.findOne({ _id: req.params.id, school: req.schoolId })
    );
    if (!exam) return res.status(404).json({ success: false, message: "Exam not found." });
    if (!await canAccessExam(req, exam)) return res.status(403).json({ success: false, message: "Access denied." });

    const subjects = await ExamSubject.find({ examId: exam._id, school: req.schoolId })
      .populate("subjectId", "name code")
      .sort({ date: 1 });

    res.json({ success: true, data: { ...exam.toObject(), subjects } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── UPDATE ────────────────────────────────────────────────────────────────────
exports.updateExam = async (req, res) => {
  try {
    const { title, classId, examType, startDate, endDate, description, status, subjects } = req.body;

    if (req.userRole === "teacher") {
      const existing = await ScheduledExam.findOne({ _id: req.params.id, school: req.schoolId });
      if (!existing) return res.status(404).json({ success: false, message: "Exam not found." });
      const ids = await teacherClassIds(req.user._id, req.schoolId);
      if (!ids.includes(existing.classId.toString()))
        return res.status(403).json({ success: false, message: "Access denied." });
    }

    const targetClassId = classId || (await ScheduledExam.findOne({ _id: req.params.id, school: req.schoolId }).select("classId"))?.classId;
    if (!targetClassId || !await Class.exists({ _id: targetClassId, school: req.schoolId }))
      return res.status(400).json({ success: false, message: "Select a class from this school." });
    if (req.userRole === "teacher" && !(await teacherClassIds(req.user._id, req.schoolId)).includes(String(targetClassId)))
      return res.status(403).json({ success: false, message: "You can only assign exams to your classes." });
    if (Array.isArray(subjects) && subjects.length && !await validSubjectIds(subjects, req.schoolId))
      return res.status(400).json({ success: false, message: "Select valid subjects from this school." });

    const exam = await withPopulate(
      ScheduledExam.findOneAndUpdate(
        { _id: req.params.id, school: req.schoolId },
        { title, classId, examType, startDate, endDate, description, status },
        { returnDocument: "after" }
      )
    );
    if (!exam) return res.status(404).json({ success: false, message: "Exam not found." });

    if (Array.isArray(subjects)) {
      await ExamSubject.deleteMany({ examId: exam._id });
      if (subjects.length > 0) {
        await ExamSubject.insertMany(
          subjects.map((s) => ({
            school:     req.schoolId,
            examId:     exam._id,
            subjectId:  s.subjectId,
            date:       s.date,
            totalMarks: s.totalMarks,
            duration:   s.duration,
          }))
        );
      }
    }

    res.json({ success: true, message: "Exam updated.", data: exam });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── DELETE ────────────────────────────────────────────────────────────────────
exports.deleteExam = async (req, res) => {
  try {
    if (req.userRole === "teacher") {
      const existing = await ScheduledExam.findOne({ _id: req.params.id, school: req.schoolId });
      if (!existing) return res.status(404).json({ success: false, message: "Exam not found." });
      const ids = await teacherClassIds(req.user._id, req.schoolId);
      if (!ids.includes(existing.classId.toString()))
        return res.status(403).json({ success: false, message: "Access denied." });
    }

    const exam = await ScheduledExam.findOneAndDelete({
      _id: req.params.id, school: req.schoolId,
    });
    if (!exam) return res.status(404).json({ success: false, message: "Exam not found." });

    await ExamSubject.deleteMany({ examId: exam._id });
    res.json({ success: true, message: "Exam deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET SUBJECTS FOR ONE EXAM ─────────────────────────────────────────────────
exports.getExamSubjects = async (req, res) => {
  try {
    const exam = await ScheduledExam.findOne({ _id: req.params.id, school: req.schoolId });
    if (!exam) return res.status(404).json({ success: false, message: "Exam not found." });
    if (!await canAccessExam(req, exam)) return res.status(403).json({ success: false, message: "Access denied." });
    const subjects = await ExamSubject.find({ examId: exam._id, school: req.schoolId })
      .populate("subjectId", "name code")
      .sort({ date: 1 });
    res.json({ success: true, data: subjects });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
