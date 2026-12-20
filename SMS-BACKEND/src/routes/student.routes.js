const router = require("express").Router();
const { protect, restrictTo } = require("../middleware/auth");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const Class = require("../models/Class");

router.use(protect);

router.get("/me", (req, res) => res.json({ success: true, data: req.user }));

router.post("/mood", restrictTo("student"), async (req, res) => {
  try {
    const { mood } = req.body;
    const student = await Student.findById(req.user._id);
    student.moodHistory.push({ mood, date: new Date() });
    await student.save();
    res.json({ success: true, message: "Mood saved!" });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

router.get("/profile/:id", restrictTo("schooladmin","teacher"), async (req, res) => {
  try {
    const student = await Student.findOne({ _id: req.params.id, school: req.schoolId }).select("-password -resetOTP -resetOTPExpire").populate("parent", "name email phone relation").populate("classTeacher", "name teacherId");
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    if (req.userRole === "teacher") {
      const assigned = await Teacher.exists({
        _id: req.user._id, school: req.schoolId,
        assignedClasses: { $in: await Class.find({ school: req.schoolId, name: student.class, section: student.section }).distinct("_id") },
      });
      if (!assigned) return res.status(403).json({ success: false, message: "Access denied." });
    }
    res.json({ success: true, data: student });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

module.exports = router;
