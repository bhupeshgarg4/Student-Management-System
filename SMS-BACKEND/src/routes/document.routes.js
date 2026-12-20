const router = require("express").Router();
const { protect, restrictTo } = require("../middleware/auth");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");

router.use(protect, restrictTo("schooladmin","teacher"));

router.get("/bonafide/:studentId", async (req, res) => {
  try {
    const student = await Student.findOne({ _id: req.params.studentId, school: req.schoolId })
      .populate("school","schoolName schoolCode schoolAddress");
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
        .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
      const canAccess = teacher?.assignedClasses?.some((cls) => cls.name === student.class &&
        String(cls.section || "").toLowerCase() === String(student.section || "").toLowerCase());
      if (!canAccess) return res.status(403).json({ success: false, message: "Access denied." });
    }
    res.json({ success: true, data: {
      type: "Bonafide Certificate",
      studentName: student.name, studentId: student.studentId,
      class: student.class, section: student.section,
      school: student.school, issuedDate: new Date().toLocaleDateString("en-IN"),
      issuedBy: req.user.name,
    }});
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
