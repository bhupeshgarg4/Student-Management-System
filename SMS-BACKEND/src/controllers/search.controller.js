const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const Class = require("../models/Class");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

exports.search = async (req, res) => {
  try {
    const term = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 80) : "";
    if (term.length < 2) return res.json({ success: true, results: [] });
    const rx = new RegExp(escapeRegex(term), "i");
    const results = [];
    let students = [];
    let classes = [];
    let teachers = [];

    if (req.userRole === "schooladmin" || req.userRole === "teacher") {
      const classFilter = { school: req.schoolId };
      const studentFilter = { school: req.schoolId };
      const searchStudent = [{ name: rx }, { studentId: rx }, { rollNumber: rx }];
      const searchClass = [{ name: rx }, { section: rx }];

      if (req.userRole === "teacher") {
        const assignedIds = (req.user.assignedClasses || []).map((id) => id._id || id);
        if (assignedIds.length === 0) return res.json({ success: true, results: [] });
        classFilter._id = { $in: assignedIds };
        const assignedClasses = await Class.find({ school: req.schoolId, _id: { $in: assignedIds } }).select("name section").lean();
        const assignedScope = assignedClasses.map((cls) => ({ class: cls.name, section: cls.section || "" }));
        if (assignedScope.length === 0) return res.json({ success: true, results: [] });
        studentFilter.$and = [{ $or: searchStudent }, { $or: assignedScope }];
      } else {
        studentFilter.$or = searchStudent;
      }

      classFilter.$or = searchClass;
      [students, classes] = await Promise.all([
        Student.find(studentFilter).select("name studentId class section rollNumber").limit(6).lean(),
        Class.find(classFilter).select("name section classTeacher").populate("classTeacher", "name").limit(5).lean(),
      ]);

      for (const student of students) results.push({
        type: "Student", id: student._id, label: student.name,
        detail: [`Class ${student.class || "?"}${student.section ? `-${student.section}` : ""}`, student.studentId, student.rollNumber && `Roll ${student.rollNumber}`].filter(Boolean).join(" · "),
        href: `/students/${student._id}`,
      });
      for (const cls of classes) results.push({
        type: "Class", id: cls._id, label: `Class ${cls.name}${cls.section ? `-${cls.section}` : ""}`,
        detail: cls.classTeacher?.name ? `Teacher: ${cls.classTeacher.name}` : "School class",
        href: "/classes",
      });

      if (req.userRole === "schooladmin") {
        teachers = await Teacher.find({ school: req.schoolId, $or: [{ name: rx }, { email: rx }, { teacherId: rx }] })
          .select("name teacherId designation").limit(4).lean();
        for (const teacher of teachers) results.push({
          type: "Teacher", id: teacher._id, label: teacher.name,
          detail: [teacher.designation || "Teacher", teacher.teacherId].filter(Boolean).join(" · "), href: "/teachers",
        });
      }
    } else if (req.userRole === "parent") {
      students = await Student.find({ _id: { $in: req.user.students || [] }, school: req.schoolId, $or: [{ name: rx }, { studentId: rx }] })
        .select("name studentId class section").limit(6).lean();
      classes = students.length
        ? await Class.find({ school: req.schoolId, $or: students.map((student) => ({ name: student.class, section: student.section || "" })) }).select("name section").limit(5).lean()
        : [];
      for (const student of students) results.push({
        type: "Student", id: student._id, label: student.name,
        detail: `Class ${student.class || "?"}${student.section ? `-${student.section}` : ""}`,
        href: "/parent-results",
      });
      for (const cls of classes) results.push({ type: "Class", id: cls._id, label: `Class ${cls.name}${cls.section ? `-${cls.section}` : ""}`, detail: "Your child’s class", href: "/parent-results" });
    } else if (req.userRole === "student") {
      const own = req.user;
      if ([own.name, own.studentId, own.class, own.section].some((value) => value && rx.test(value))) {
        results.push({ type: "Student", id: own._id, label: own.name, detail: `Class ${own.class || "?"}${own.section ? `-${own.section}` : ""}`, href: "/progress" });
      }
      classes = await Class.find({ school: req.schoolId, name: own.class, section: own.section || "", $or: [{ name: rx }, { section: rx }] }).select("name section").limit(3).lean();
      for (const cls of classes) results.push({ type: "Class", id: cls._id, label: `Class ${cls.name}${cls.section ? `-${cls.section}` : ""}`, detail: "Your class", href: "/timetable" });
    }

    res.json({ success: true, results: results.slice(0, 10) });
  } catch (err) {
    console.error("[Search] failed:", err.message);
    res.status(500).json({ success: false, message: "Search is temporarily unavailable." });
  }
};
