const Event = require("../models/Event");
const Parent = require("../models/Parent");
const Teacher = require("../models/Teacher");
const Class = require("../models/Class");

async function eventTargetScopes(req) {
  if (req.userRole === "schooladmin") return null;
  let classes = [];
  if (req.userRole === "student") {
    classes = await Class.find({ school: req.schoolId, name: req.user.class, section: String(req.user.section || "").toUpperCase() }).select("name section");
  } else if (req.userRole === "parent") {
    const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId })
      .populate({ path: "students", select: "class section", match: { school: req.schoolId } });
    const scopes = (parent?.students || []).map((student) => ({ name: student.class, section: String(student.section || "").toUpperCase() })).filter((item) => item.name);
    classes = scopes.length ? await Class.find({ school: req.schoolId, $or: scopes }).select("name section") : [];
  } else if (req.userRole === "teacher") {
    const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
      .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
    classes = teacher?.assignedClasses || [];
  }
  return [...new Set(classes.flatMap((item) => [item.name, `${item.name}-${item.section}`]))];
}

exports.createEvent = async (req, res) => {
  try {
    const { title, description, startDate, endDate, eventType, targetClass, venue, isPublic, color } = req.body;
    const target = targetClass || "all";
    if (target !== "all") {
      const classes = await Class.find({ school: req.schoolId }).select("name section");
      if (!classes.some((cls) => target === cls.name || target === `${cls.name}-${cls.section}`))
        return res.status(400).json({ success: false, message: "Select a class from this school." });
    }
    const event = await Event.create({ school: req.schoolId, createdBy: req.user._id, title, description, startDate, endDate, eventType, targetClass: target, venue, isPublic, color });
    res.status(201).json({ success: true, message: "Event created.", data: event });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getEvents = async (req, res) => {
  try {
    const { month, year, eventType } = req.query;
    const query = { school: req.schoolId };
    if (req.userRole !== "schooladmin") query.isPublic = true;
    const targets = await eventTargetScopes(req);
    if (targets) query.targetClass = { $in: ["all", ...targets] };
    if (eventType) query.eventType = eventType;
    if (month && year) {
      query.startDate = { $gte: new Date(year, month - 1, 1), $lte: new Date(year, month, 0, 23, 59, 59, 999) };
    }
    const events = await Event.find(query).sort({ startDate: 1 });
    res.json({ success: true, data: events });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getUpcomingEvents = async (req, res) => {
  try {
    const query = { school: req.schoolId, startDate: { $gte: new Date() } };
    if (req.userRole !== "schooladmin") query.isPublic = true;
    const targets = await eventTargetScopes(req);
    if (targets) query.targetClass = { $in: ["all", ...targets] };
    const events = await Event.find(query)
      .sort({ startDate: 1 }).limit(5);
    res.json({ success: true, data: events });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.deleteEvent = async (req, res) => {
  try {
    await Event.findOneAndDelete({ _id: req.params.id, school: req.schoolId });
    res.json({ success: true, message: "Event deleted." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
