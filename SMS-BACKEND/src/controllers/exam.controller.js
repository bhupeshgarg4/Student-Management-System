const { Exam, Result } = require("../models/Exam");
const Student          = require("../models/Student");
const Test             = require("../models/Test");
const ScheduledExam    = require("../models/ScheduledExam");
const ExamSubject      = require("../models/ExamSubject");
const Class            = require("../models/Class");
const Teacher          = require("../models/Teacher");

async function teacherCanAccessClass(req, cls) {
  if (req.userRole !== "teacher") return req.userRole === "schooladmin";
  return Boolean(await Teacher.exists({ _id: req.user._id, school: req.schoolId, assignedClasses: cls._id }));
}

async function getLegacyExamClass(req, exam) {
  const cls = await Class.findOne({
    school: req.schoolId,
    name: exam.class,
    section: String(exam.section || "").toUpperCase(),
  });
  if (!cls || !await teacherCanAccessClass(req, cls)) return null;
  return cls;
}

async function getResultSource(req, sourceType, sourceId, examSubjectId) {
  if (sourceType === "test") {
    const test = await Test.findOne({ _id: sourceId, school: req.schoolId }).select("classId totalMarks title");
    if (!test) return null;
    const cls = await Class.findOne({ _id: test.classId, school: req.schoolId });
    return cls ? { cls, totalMarks: test.totalMarks, title: test.title } : null;
  }
  if (sourceType === "scheduledExam") {
    const exam = await ScheduledExam.findOne({ _id: sourceId, school: req.schoolId }).select("classId title");
    if (!exam) return null;
    const subject = await ExamSubject.findOne({ _id: examSubjectId, examId: exam._id, school: req.schoolId });
    const cls = await Class.findOne({ _id: exam.classId, school: req.schoolId });
    return subject && cls ? { cls, totalMarks: subject.totalMarks, title: exam.title } : null;
  }
  return null;
}

async function teacherCanAccessResultClass(req, cls) {
  return req.userRole !== "teacher" || Boolean(await teacherCanAccessClass(req, cls));
}

exports.createExam = async (req, res) => {
  try {
    const { title, class: cls, section, subject, date, startTime, endTime, totalMarks, passingMarks, examType, instructions } = req.body;
    const schoolClass = await Class.findOne({ school: req.schoolId, name: cls, section: String(section || "").toUpperCase() });
    if (!schoolClass) return res.status(400).json({ success: false, message: "Select a class in this school." });
    if (!await teacherCanAccessClass(req, schoolClass)) return res.status(403).json({ success: false, message: "You can only create exams for your assigned classes." });
    const exam = await Exam.create({
      school: req.schoolId, title, class: cls, section, subject, date, startTime, endTime,
      totalMarks, passingMarks, examType: examType || "unit-test", instructions,
      createdBy: req.user._id, status: "upcoming",
    });
    res.status(201).json({ success: true, message: "Exam created.", data: exam });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getExams = async (req, res) => {
  try {
    const { class: cls, subject, status } = req.query;
    const query = { school: req.schoolId };
    if (cls) query.class = cls;
    if (subject) query.subject = subject;
    if (status) query.status = status;
    if (req.userRole === "student") {
      query.class = req.user.class;
      query.section = String(req.user.section || "").toUpperCase();
    } else if (req.userRole === "parent") {
      const Parent = require("../models/Parent");
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).populate("students", "class section");
      const targets = (parent?.students || []).map((s) => ({ class: s.class, section: String(s.section || "").toUpperCase() })).filter((s) => s.class);
      if (!targets.length) return res.json({ success: true, data: [] });
      query.$or = targets.map((s) => ({ class: s.class, section: s.section }));
    } else if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId }).populate("assignedClasses", "name section");
      const targets = (teacher?.assignedClasses || []).map((c) => ({ class: c.name, section: String(c.section || "").toUpperCase() }));
      if (!targets.length) return res.json({ success: true, data: [] });
      query.$or = targets.map((c) => ({ class: c.class, section: c.section }));
    } else if (req.userRole !== "schooladmin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }
    const exams = await Exam.find(query).populate("createdBy", "name teacherId").sort({ date: 1 });
    res.json({ success: true, data: exams });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getUpcomingExams = async (req, res) => {
  try {
    const now = new Date();

    // Resolve classId when student is requesting (Test/ScheduledExam use ObjectId classId)
    let allowedClassIds = null;
    if (req.userRole === "student") {
      const cls = await Class.findOne({ school: req.schoolId, name: req.user.class, section: String(req.user.section || "").toUpperCase() }).select("_id");
      allowedClassIds = cls ? [cls._id] : [];
    } else if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId }).select("assignedClasses");
      allowedClassIds = teacher?.assignedClasses || [];
    } else if (req.userRole === "parent") {
      const Parent = require("../models/Parent");
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).populate("students", "class section");
      const childClasses = (parent?.students || []).map((s) => ({ name: s.class, section: String(s.section || "").toUpperCase() })).filter((s) => s.name);
      const classes = childClasses.length
        ? await Class.find({ school: req.schoolId, $or: childClasses }).select("_id")
        : [];
      allowedClassIds = classes.map((c) => c._id);
    } else if (req.userRole !== "schooladmin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }

    if (allowedClassIds && allowedClassIds.length === 0) return res.json({ success: true, data: [] });

    const schoolFilter = { school: req.schoolId };

    // ── Tests (single-subject, single date) ──────────────────────────────────
    const testQuery = { ...schoolFilter, date: { $gte: now }, status: "upcoming" };
    if (allowedClassIds) testQuery.classId = { $in: allowedClassIds };
    const tests = await Test.find(testQuery)
      .populate("classId",   "name section")
      .populate("subjectId", "name")
      .sort({ date: 1 })
      .limit(10);

    // ── Scheduled Exams (multi-subject, date range) ───────────────────────────
    const examQuery = { ...schoolFilter, endDate: { $gte: now }, status: { $ne: "completed" } };
    if (allowedClassIds) examQuery.classId = { $in: allowedClassIds };
    const scheduledExams = await ScheduledExam.find(examQuery)
      .populate("classId", "name section")
      .sort({ startDate: 1 })
      .limit(10);

    // ── Fetch per-subject details for each scheduled exam ────────────────────
    const examIds = scheduledExams.map((e) => e._id);
    const examSubjectDocs = examIds.length > 0
      ? await ExamSubject.find({ examId: { $in: examIds } })
          .populate("subjectId", "name code")
          .sort({ date: 1 })
      : [];

    // Group by examId
    const subjectsByExam = {};
    for (const es of examSubjectDocs) {
      const key = es.examId.toString();
      if (!subjectsByExam[key]) subjectsByExam[key] = [];
      subjectsByExam[key].push(es);
    }

    // ── Normalise to a common shape ───────────────────────────────────────────
    const testItems = tests.map((t) => ({
      _id:         t._id,
      title:       t.title,
      subject:     t.subjectId?.name || "",
      subjectCode: t.subjectId?.code || "",
      date:        t.date,
      examType:    "test",
      class:       t.classId?.name || "",
      section:     t.classId?.section || "",
      status:      t.status,
      totalMarks:  t.totalMarks,
      passingMarks: Math.ceil(t.totalMarks * 0.33),
      duration:    t.duration,
      description: t.description || "",
      source:      "test",
      subjects:    [],
    }));

    const examItems = scheduledExams.map((e) => ({
      _id:         e._id,
      title:       e.title,
      subject:     "",
      subjectCode: "",
      date:        e.startDate,
      endDate:     e.endDate,
      examType:    e.examType,
      class:       e.classId?.name || "",
      section:     e.classId?.section || "",
      status:      e.status,
      description: e.description || "",
      source:      "scheduledExam",
      subjects:    (subjectsByExam[e._id.toString()] || []).map((es) => ({
        _id:         es._id,
        subject:     es.subjectId?.name || "",
        subjectCode: es.subjectId?.code || "",
        date:        es.date,
        totalMarks:  es.totalMarks,
        passingMarks: Math.ceil(es.totalMarks * 0.33),
        duration:    es.duration,
      })),
    }));

    const normalised = [...testItems, ...examItems]
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 30);

    res.json({ success: true, data: normalised });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.enterMarks = async (req, res) => {
  try {
    const { examId, results } = req.body;
    const exam = await Exam.findOne({ _id: examId, school: req.schoolId });
    if (!exam) return res.status(404).json({ success: false, message: "Exam not found." });
    if (!await getLegacyExamClass(req, exam)) return res.status(403).json({ success: false, message: "Access denied." });
    if (!Array.isArray(results) || results.length === 0) return res.status(400).json({ success: false, message: "Add marks for at least one student." });
    const studentIds = [...new Set(results.map((r) => String(r.student || "")))];
    if (studentIds.length !== results.length) return res.status(400).json({ success: false, message: "Duplicate student entries are not allowed." });
    const students = await Student.find({ _id: { $in: studentIds }, school: req.schoolId, class: exam.class, section: exam.section || "" }).select("_id");
    if (students.length !== studentIds.length) return res.status(400).json({ success: false, message: "Results must belong to students in this exam class." });
    if (results.some((r) => !Number.isFinite(Number(r.marksObtained)) || Number(r.marksObtained) < 0 || Number(r.marksObtained) > exam.totalMarks))
      return res.status(400).json({ success: false, message: "Marks must be between zero and the exam total." });

    const saved = [];
    for (const r of results) {
      const existing = await Result.findOne({ exam: examId, student: r.student, school: req.schoolId });
      if (existing) {
        existing.marksObtained = r.marksObtained;
        existing.remarks = r.remarks || "";
        existing.totalMarks = exam.totalMarks;
        existing.enteredBy = req.user._id;
        await existing.save();
        saved.push(existing);
      } else {
        const result = await Result.create({
          school: req.schoolId, exam: examId, student: r.student,
          marksObtained: r.marksObtained, totalMarks: exam.totalMarks,
          remarks: r.remarks || "", enteredBy: req.user._id,
        });
        saved.push(result);
        // Points for good marks
        if (result.percentage >= 90) await Student.updateOne({ _id: r.student, school: req.schoolId }, { $inc: { points: 20 }, $addToSet: { badges: "Top Scorer" } });
        else if (result.percentage >= 75) await Student.updateOne({ _id: r.student, school: req.schoolId }, { $inc: { points: 10 } });
      }
    }
    exam.status = "completed"; await exam.save();
    res.json({ success: true, message: "Marks entered.", count: saved.length });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getStudentResults = async (req, res) => {
  try {
    const studentId = req.params.studentId || req.user._id;
    const student = await Student.findOne({ _id: studentId, school: req.schoolId }).select("class section");
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    if (req.userRole === "parent") {
      const Parent = require("../models/Parent");
      if (!await Parent.exists({ _id: req.user._id, school: req.schoolId, students: student._id })) return res.status(403).json({ success: false, message: "Access denied." });
    }
    if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId }).populate("assignedClasses", "name section");
      if (!teacher?.assignedClasses?.some((c) => c.name === student.class && c.section === student.section)) return res.status(403).json({ success: false, message: "Access denied." });
    }
    const query = { student: studentId, school: req.schoolId };
    if (req.userRole === "student" || req.userRole === "parent") query.isPublished = true;

    const results = await Result.find(query)
      .populate("exam", "title subject date examType totalMarks")
      .populate({ path: "testId", select: "title date totalMarks", populate: { path: "subjectId", select: "name code" } })
      .populate("scheduledExamId", "title examType startDate")
      .populate({ path: "examSubjectId", populate: { path: "subjectId", select: "name code" } })
      .sort({ createdAt: -1 });

    const avg = results.length > 0 ? Math.round(results.reduce((s, r) => s + r.percentage, 0) / results.length) : 0;
    res.json({ success: true, data: { results, averagePercentage: avg } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getClassResults = async (req, res) => {
  try {
    const { examId } = req.params;
    const exam = await Exam.findOne({ _id: examId, school: req.schoolId });
    if (!exam) return res.status(404).json({ success: false, message: "Exam not found." });
    if (!await getLegacyExamClass(req, exam)) return res.status(403).json({ success: false, message: "Access denied." });
    const results = await Result.find({ exam: examId, school: req.schoolId })
      .populate("student", "name studentId rollNumber class section")
      .sort({ marksObtained: -1 });
    const passed = results.filter(r => r.isPassed).length;
    const avgPercentage = results.length > 0 ? Math.round(results.reduce((s, r) => s + r.percentage, 0) / results.length) : 0;
    res.json({ success: true, data: { results, summary: { total: results.length, passed, failed: results.length - passed, avgPercentage } } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getClassStudentsForEntry = async (req, res) => {
  try {
    const { classId } = req.params;
    const { sourceType, sourceId, examSubjectId } = req.query;

    const cls = await Class.findOne({ _id: classId, school: req.schoolId });
    if (!cls) return res.status(404).json({ success: false, message: "Class not found." });
    if (!await teacherCanAccessClass(req, cls)) return res.status(403).json({ success: false, message: "Access denied." });

    const source = await getResultSource(req, sourceType, sourceId, examSubjectId);
    if (!source) return res.status(404).json({ success: false, message: "Exam or test not found." });
    if (source.cls._id.toString() !== cls._id.toString()) return res.status(403).json({ success: false, message: "The selected assessment belongs to another class." });

    const studentQuery = { school: req.schoolId, class: cls.name };
    studentQuery.section = cls.section;
    const students = await Student.find(studentQuery)
      .select("name studentId rollNumber")
      .sort({ rollNumber: 1, name: 1 });

    let existingResults = [];
    const totalMarks = source.totalMarks;
    let sourceTitle = source.title;

    if (sourceType === "test" && sourceId) {
      const test = await Test.findOne({ _id: sourceId, school: req.schoolId }).populate("subjectId", "name");
      sourceTitle = `${test.title} (${test.subjectId?.name || ""})`;
      existingResults = await Result.find({ school: req.schoolId, sourceType: "test", testId: sourceId });
    } else if (sourceType === "scheduledExam" && sourceId && examSubjectId) {
      const es = await ExamSubject.findOne({ _id: examSubjectId, examId: sourceId, school: req.schoolId })
        .populate("subjectId", "name")
        .populate("examId", "title");
      sourceTitle = `${es.examId?.title || ""} — ${es.subjectId?.name || ""}`;
      existingResults = await Result.find({
        school: req.schoolId, sourceType: "scheduledExam",
        scheduledExamId: sourceId, examSubjectId,
      });
    }

    const resultMap = {};
    existingResults.forEach(r => { resultMap[r.student.toString()] = r; });

    const data = students.map(s => ({
      student: { _id: s._id, name: s.name, studentId: s.studentId, rollNumber: s.rollNumber },
      result: resultMap[s._id.toString()] || null,
    }));

    res.json({ success: true, data, totalMarks, sourceTitle });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.saveBulkResults = async (req, res) => {
  try {
    const { sourceType, sourceId, examSubjectId, totalMarks, results } = req.body;
    if (!Array.isArray(results) || !results.length) return res.status(400).json({ success: false, message: "No results provided." });
    const source = await getResultSource(req, sourceType, sourceId, examSubjectId);
    if (!source) return res.status(404).json({ success: false, message: "Exam or test not found." });
    if (!await teacherCanAccessClass(req, source.cls)) return res.status(403).json({ success: false, message: "Access denied." });

    const rows = results.filter((r) => r.marksObtained !== "" && r.marksObtained !== null && r.marksObtained !== undefined);
    const studentIds = [...new Set(rows.map((r) => String(r.studentId || "")))];
    if (studentIds.length !== rows.length) return res.status(400).json({ success: false, message: "Each student may appear only once." });
    if (rows.some((r) => !Number.isFinite(Number(r.marksObtained)) || Number(r.marksObtained) < 0 || Number(r.marksObtained) > source.totalMarks))
      return res.status(400).json({ success: false, message: "Marks must be between zero and the assessment total." });
    const students = await Student.find({
      _id: { $in: studentIds }, school: req.schoolId,
      class: source.cls.name, section: source.cls.section,
    }).select("_id");
    if (students.length !== studentIds.length) return res.status(400).json({ success: false, message: "Results must belong to students in the assessment class." });

    const saved = [];
    for (const r of rows) {
      const query = { school: req.schoolId, student: r.studentId, sourceType };
      if (sourceType === "test") query.testId = sourceId;
      else if (sourceType === "scheduledExam") { query.scheduledExamId = sourceId; query.examSubjectId = examSubjectId; }

      const existing = await Result.findOne(query);
      if (existing) {
        existing.marksObtained = Number(r.marksObtained);
        existing.totalMarks = source.totalMarks;
        existing.remarks = r.remarks || "";
        existing.enteredBy = req.user._id;
        await existing.save();
        saved.push(existing);
      } else {
        const newResult = await Result.create({
          school: req.schoolId, student: r.studentId, sourceType,
          ...(sourceType === "test" ? { testId: sourceId } : {}),
          ...(sourceType === "scheduledExam" ? { scheduledExamId: sourceId, examSubjectId } : {}),
          marksObtained: Number(r.marksObtained), totalMarks: source.totalMarks,
          remarks: r.remarks || "", enteredBy: req.user._id,
        });
        saved.push(newResult);
        if (newResult.percentage >= 90)
          await Student.updateOne({ _id: r.studentId, school: req.schoolId }, { $inc: { points: 20 }, $addToSet: { badges: "Top Scorer" } });
        else if (newResult.percentage >= 75)
          await Student.updateOne({ _id: r.studentId, school: req.schoolId }, { $inc: { points: 10 } });
      }
    }
    res.json({ success: true, message: "Results saved.", count: saved.length });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.publishResults = async (req, res) => {
  try {
    const { resultIds, publish } = req.body;
    if (!resultIds?.length) return res.status(400).json({ success: false, message: "No result IDs provided." });
    const uniqueIds = [...new Set(resultIds.map(String))];
    if (uniqueIds.length !== resultIds.length) return res.status(400).json({ success: false, message: "Duplicate result IDs are not allowed." });
    const results = await Result.find({ _id: { $in: uniqueIds }, school: req.schoolId }).select("student");
    if (results.length !== uniqueIds.length) return res.status(404).json({ success: false, message: "One or more results were not found." });
    if (req.userRole === "teacher") {
      const studentIds = [...new Set(results.map((r) => r.student.toString()))];
      const students = await Student.find({ _id: { $in: studentIds }, school: req.schoolId }).select("class section");
      for (const student of students) {
        const cls = await Class.findOne({ school: req.schoolId, name: student.class, section: String(student.section || "").toUpperCase() }).select("_id");
        if (!cls || !await teacherCanAccessClass(req, cls)) return res.status(403).json({ success: false, message: "You can only publish results for your assigned classes." });
      }
    }

    const update = publish
      ? { $set: { isPublished: true, publishedAt: new Date() } }
      : { $set: { isPublished: false }, $unset: { publishedAt: "" } };

    await Result.updateMany({ _id: { $in: uniqueIds }, school: req.schoolId }, update);
    res.json({ success: true, message: publish ? "Results published." : "Results unpublished." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getReportCard = async (req, res) => {
  try {
    const studentId = req.params.studentId || req.user._id;
    const student = await Student.findOne({ _id: studentId, school: req.schoolId })
      .select("-password -passwordChangedAt -resetOTP -resetOTPExpire -resetOTPAttempts")
      .populate("school", "schoolName schoolCode").populate("classTeacher", "name");
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    if (req.userRole === "parent") {
      const Parent = require("../models/Parent");
      if (!await Parent.exists({ _id: req.user._id, school: req.schoolId, students: student._id })) return res.status(403).json({ success: false, message: "Access denied." });
    }
    if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId }).populate("assignedClasses", "name section");
      if (!teacher?.assignedClasses?.some((c) => c.name === student.class && c.section === student.section)) return res.status(403).json({ success: false, message: "Access denied." });
    }
    const resultQuery = { student: studentId, school: req.schoolId };
    if (req.userRole === "student" || req.userRole === "parent") resultQuery.isPublished = true;
    const results = await Result.find(resultQuery)
      .populate("exam", "title subject examType totalMarks date")
      .populate({ path: "testId", select: "title", populate: { path: "subjectId", select: "name" } })
      .populate({ path: "examSubjectId", populate: { path: "subjectId", select: "name" } })
      .sort({ "exam.subject": 1 });
    const subjectMap = {};
    results.forEach(r => {
      const subj = r.exam?.subject || r.testId?.subjectId?.name || r.examSubjectId?.subjectId?.name || "General";
      if (!subjectMap[subj]) subjectMap[subj] = [];
      subjectMap[subj].push({ examType: r.exam.examType, marks: r.marksObtained, total: r.totalMarks, grade: r.grade, percentage: r.percentage });
    });
    res.json({ success: true, data: { student, subjects: subjectMap, results } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
