const { Badge, UserBadge, Challenge } = require("../models/Badge");
const Student = require("../models/Student");
const Teacher = require("../models/Teacher");
const Parent = require("../models/Parent");
const Class = require("../models/Class");

async function getTeacherClasses(req) {
  const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
    .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
  return teacher?.assignedClasses || [];
}

const sameClass = (cls, student) => cls.name === student.class &&
  String(cls.section || "").toLowerCase() === String(student.section || "").toLowerCase();

async function teacherCanAccessStudent(req, student) {
  if (req.userRole !== "teacher") return req.userRole === "schooladmin";
  return (await getTeacherClasses(req)).some((cls) => sameClass(cls, student));
}

// ── BADGES ───────────────────────────────────────────────────
exports.createBadge = async (req, res) => {
  try {
    const { name, description, icon, color, criteria, points } = req.body;
    const badge = await Badge.create({ school: req.schoolId, name, description, icon, color, criteria, points });
    res.status(201).json({ success: true, message: "Badge created.", data: badge });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getBadges = async (req, res) => {
  try {
    const badges = await Badge.find({ school: req.schoolId });
    res.json({ success: true, data: badges });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.awardBadge = async (req, res) => {
  try {
    const { badgeId, awardedTo, awardedToModel, reason } = req.body;
    if (!["Student", "Teacher"].includes(awardedToModel) || !awardedTo)
      return res.status(400).json({ success: false, message: "A valid badge recipient is required." });
    const badge = await Badge.findOne({ _id: badgeId, school: req.schoolId });
    if (!badge) return res.status(404).json({ success: false, message: "Badge not found." });
    let target;
    if (awardedToModel === "Student") {
      target = await Student.findOne({ _id: awardedTo, school: req.schoolId }).select("class section");
      if (!target) return res.status(404).json({ success: false, message: "Student not found." });
      if (!await teacherCanAccessStudent(req, target)) return res.status(403).json({ success: false, message: "Access denied." });
    } else {
      if (req.userRole !== "schooladmin")
        return res.status(403).json({ success: false, message: "Only the school admin can award badges to teachers." });
      target = await Teacher.findOne({ _id: awardedTo, school: req.schoolId }).select("_id");
      if (!target) return res.status(404).json({ success: false, message: "Teacher not found." });
    }
    if (await UserBadge.exists({ school: req.schoolId, badge: badge._id, awardedTo, awardedToModel }))
      return res.status(409).json({ success: false, message: "This badge has already been awarded to this user." });
    const userBadge = await UserBadge.create({
      school: req.schoolId, badge: badgeId, awardedTo, awardedToModel, reason,
      awardedBy: req.userRole === "teacher" ? req.user._id : null,
      awardedByAdmin: req.userRole === "schooladmin" ? req.user._id : null,
    });
    const TargetModel = awardedToModel === "Student" ? Student : Teacher;
    await TargetModel.updateOne({ _id: awardedTo, school: req.schoolId }, { $inc: { points: badge.points }, $addToSet: { badges: badge.name } });
    res.status(201).json({ success: true, message: "Badge awarded!", data: userBadge });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getUserBadges = async (req, res) => {
  try {
    const userId = req.params.userId || req.user._id;
    if (req.userRole === "student" && String(userId) !== String(req.user._id))
      return res.status(403).json({ success: false, message: "Access denied." });
    let targetStudent = null;
    if (req.userRole === "student" || req.userRole === "parent" || req.userRole === "teacher") {
      targetStudent = await Student.findOne({ _id: userId, school: req.schoolId }).select("class section");
      if (targetStudent) {
        if (req.userRole === "parent" && !await Parent.exists({ _id: req.user._id, school: req.schoolId, students: targetStudent._id }))
          return res.status(403).json({ success: false, message: "Access denied." });
        if (req.userRole === "teacher" && !await teacherCanAccessStudent(req, targetStudent))
          return res.status(403).json({ success: false, message: "Access denied." });
      } else if (req.userRole !== "teacher" || String(userId) !== String(req.user._id) || !await Teacher.exists({ _id: userId, school: req.schoolId })) {
        return res.status(404).json({ success: false, message: "User not found." });
      }
    } else if (req.userRole !== "schooladmin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    } else if (!await Student.exists({ _id: userId, school: req.schoolId }) && !await Teacher.exists({ _id: userId, school: req.schoolId })) {
      return res.status(404).json({ success: false, message: "User not found." });
    }
    const userBadges = await UserBadge.find({ awardedTo: userId, school: req.schoolId })
      .populate({ path: "badge", match: { school: req.schoolId } });
    res.json({ success: true, data: userBadges });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// ── LEADERBOARD ──────────────────────────────────────────────
exports.getLeaderboard = async (req, res) => {
  try {
    const { class: cls, type } = req.query;
    const query = { school: req.schoolId, isActive: true };
    if (req.userRole === "student") {
      query.class = req.user.class;
      query.section = String(req.user.section || "").toUpperCase();
    } else if (req.userRole === "parent") {
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).populate("students", "class section");
      const scopes = (parent?.students || []).map((s) => ({ class: s.class, section: String(s.section || "").toUpperCase() })).filter((s) => s.class);
      if (!scopes.length) return res.json({ success: true, data: [] });
      query.$or = scopes;
    } else if (req.userRole === "teacher") {
      const scopes = (await getTeacherClasses(req)).map((c) => ({ class: c.name, section: String(c.section || "").toUpperCase() }));
      if (!scopes.length) return res.json({ success: true, data: [] });
      query.$or = scopes;
    } else if (req.userRole === "schooladmin") {
      if (cls) query.class = cls;
    } else {
      return res.status(403).json({ success: false, message: "Access denied." });
    }
    const students = await Student.find(query).select("name studentId class section points streakDays badges photo").sort({ points: -1 }).limit(20);
    const ranked = students.map((s, i) => ({ rank: i + 1, ...s.toObject() }));
    res.json({ success: true, data: ranked });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getMyRank = async (req, res) => {
  try {
    const student = await Student.findOne({ _id: req.user._id, school: req.schoolId });
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    const aboveCount = await Student.countDocuments({ school: req.schoolId, class: student.class, section: student.section, points: { $gt: student.points } });
    res.json({ success: true, rank: aboveCount + 1, points: student.points, streakDays: student.streakDays });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getStarStudent = async (req, res) => {
  try {
    const { class: cls } = req.query;
    const query = { school: req.schoolId, isActive: true };
    if (req.userRole === "teacher") {
      const scopes = (await getTeacherClasses(req)).map((c) => ({ class: c.name, section: String(c.section || "").toUpperCase() }));
      if (!scopes.length) return res.json({ success: true, data: null });
      query.$or = scopes;
    } else if (cls) query.class = cls;
    const star = await Student.findOne(query).sort({ points: -1, streakDays: -1 }).select("name studentId class points streakDays badges photo");
    res.json({ success: true, data: star });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// ── DAILY CHALLENGE ──────────────────────────────────────────
exports.createChallenge = async (req, res) => {
  try {
    const { class: cls, section, question, answer, subject, points, expiresAt } = req.body;
    if (!cls || !question || !answer || typeof answer !== "string")
      return res.status(400).json({ success: false, message: "Class, question and answer are required." });
    const schoolClass = await Class.findOne({ school: req.schoolId, name: cls, section: String(section || "").toUpperCase() });
    if (!schoolClass) return res.status(400).json({ success: false, message: "Select a class from this school." });
    if (req.userRole === "teacher" && !await Teacher.exists({ _id: req.user._id, school: req.schoolId, assignedClasses: schoolClass._id }))
      return res.status(403).json({ success: false, message: "You can only create challenges for your assigned classes." });
    if (points !== undefined && (!Number.isFinite(Number(points)) || Number(points) < 0 || Number(points) > 100))
      return res.status(400).json({ success: false, message: "Challenge points must be between zero and one hundred." });
    const challenge = await Challenge.create({
      school: req.schoolId, class: cls, section: section || "", question, answer, subject, points: points || 5,
      postedBy: req.user._id, expiresAt: expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    res.status(201).json({ success: true, message: "Challenge posted!", data: challenge });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getActiveChallenges = async (req, res) => {
  try {
    const query = { school: req.schoolId, isActive: true, expiresAt: { $gte: new Date() } };
    if (req.userRole === "student") {
      query.class = req.user.class;
      query.section = String(req.user.section || "").toUpperCase();
    } else if (req.userRole === "parent") {
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).populate("students", "class section");
      const scopes = (parent?.students || []).map((s) => ({ class: s.class, section: String(s.section || "").toUpperCase() })).filter((s) => s.class);
      if (!scopes.length) return res.json({ success: true, data: [] });
      query.$or = scopes;
    } else if (req.userRole === "teacher") {
      const scopes = (await getTeacherClasses(req)).map((c) => ({ class: c.name, section: String(c.section || "").toUpperCase() }));
      if (!scopes.length) return res.json({ success: true, data: [] });
      query.$or = scopes;
    } else if (req.userRole !== "schooladmin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }
    const challenges = await Challenge.find(query)
      .populate({ path: "postedBy", select: "name", match: { school: req.schoolId } })
      .select("-answer");
    res.json({ success: true, data: challenges });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.answerChallenge = async (req, res) => {
  try {
    const { answer } = req.body;
    const challenge = await Challenge.findOne({ _id: req.params.id, school: req.schoolId, isActive: true, expiresAt: { $gte: new Date() } });
    if (!challenge) return res.status(404).json({ success: false, message: "Challenge not found or expired." });
    if (challenge.class !== req.user.class || String(challenge.section || "").toLowerCase() !== String(req.user.section || "").toLowerCase())
      return res.status(403).json({ success: false, message: "This challenge is not assigned to your class." });
    if (typeof answer !== "string" || !answer.trim()) return res.status(400).json({ success: false, message: "Enter an answer." });
    const alreadyAnswered = challenge.responses.find(r => r.student.toString() === req.user._id.toString());
    if (alreadyAnswered) return res.status(400).json({ success: false, message: "Already answered." });
    const isCorrect = answer.trim().toLowerCase() === challenge.answer.trim().toLowerCase();
    const pointsEarned = isCorrect ? challenge.points : 0;
    challenge.responses.push({ student: req.user._id, answer, isCorrect, pointsEarned });
    await challenge.save();
    if (isCorrect) await Student.updateOne({ _id: req.user._id, school: req.schoolId }, { $inc: { points: pointsEarned } });
    res.json({ success: true, isCorrect, pointsEarned, message: isCorrect ? "Correct! Points earned: " + pointsEarned : "Wrong answer. Try next time!" });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

// ── MOOD CHECK-IN ────────────────────────────────────────────
exports.moodCheckin = async (req, res) => {
  try {
    const { mood } = req.body;
    const validMoods = ["happy","okay","sad","stressed","excited","confused"];
    if (!validMoods.includes(mood)) return res.status(400).json({ success: false, message: "Invalid mood." });
    const student = await Student.findOne({ _id: req.user._id, school: req.schoolId });
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    student.moodHistory.push({ mood, date: new Date() });
    if (student.moodHistory.length > 30) student.moodHistory.shift();
    await student.save();
    res.json({ success: true, message: "Mood recorded!", data: { mood, points: 1 } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getMoodHistory = async (req, res) => {
  try {
    const student = await Student.findOne({ _id: req.user._id, school: req.schoolId }).select("moodHistory");
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    res.json({ success: true, data: student.moodHistory });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
