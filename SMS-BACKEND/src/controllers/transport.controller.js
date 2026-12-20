const BusRoute = require("../models/Transport");
const Student = require("../models/Student");
const Parent = require("../models/Parent");
const Teacher = require("../models/Teacher");

exports.createRoute = async (req, res) => {
  try {
    const { routeName, routeNumber, driverName, driverPhone, vehicleNo, stops, students } = req.body;
    const studentIds = [...new Set((Array.isArray(students) ? students : []).map(String))];
    if (studentIds.length && await Student.countDocuments({ _id: { $in: studentIds }, school: req.schoolId }) !== studentIds.length)
      return res.status(400).json({ success: false, message: "All assigned students must belong to this school." });
    const route = await BusRoute.create({ school: req.schoolId, routeName, routeNumber, driverName, driverPhone, vehicleNo, stops, students: studentIds });
    res.status(201).json({ success: true, message: "Route created.", data: route });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.getRoutes = async (req, res) => {
  try {
    const query = { school: req.schoolId, isActive: true };
    let visibleStudentIds = null;
    if (req.userRole === "student") query.students = req.user._id;
    else if (req.userRole === "parent") {
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId }).select("students");
      const childIds = parent?.students || [];
      if (!childIds.length) return res.json({ success: true, data: [] });
      visibleStudentIds = childIds;
      query.students = { $in: childIds };
    } else if (req.userRole === "teacher") {
      const teacher = await Teacher.findOne({ _id: req.user._id, school: req.schoolId })
        .populate({ path: "assignedClasses", select: "name section", match: { school: req.schoolId } });
      const scopes = (teacher?.assignedClasses || []).map((c) => ({ class: c.name, section: c.section }));
      const assignedStudents = scopes.length ? await Student.find({ school: req.schoolId, $or: scopes }).distinct("_id") : [];
      if (!assignedStudents.length) return res.json({ success: true, data: [] });
      visibleStudentIds = assignedStudents;
      query.students = { $in: assignedStudents };
    } else if (req.userRole !== "schooladmin") {
      return res.status(403).json({ success: false, message: "Access denied." });
    }
    const studentMatch = { school: req.schoolId };
    if (visibleStudentIds) studentMatch._id = { $in: visibleStudentIds };
    else if (req.userRole === "student") studentMatch._id = req.user._id;
    const routes = await BusRoute.find(query)
      .populate({ path: "students", select: "name studentId class section", match: studentMatch });
    res.json({ success: true, data: routes });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.assignStudentToRoute = async (req, res) => {
  try {
    const { studentId } = req.body;
    const route = await BusRoute.findOne({ _id: req.params.id, school: req.schoolId });
    if (!route) return res.status(404).json({ success: false, message: "Route not found." });
    const student = await Student.findOne({ _id: studentId, school: req.schoolId }).select("_id");
    if (!student) return res.status(404).json({ success: false, message: "Student not found." });
    if (!route.students.some((id) => id.toString() === student._id.toString())) { route.students.push(student._id); await route.save(); }
    res.json({ success: true, message: "Student assigned to route." });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};

exports.updateRoute = async (req, res) => {
  try {
    const allowed = ["routeName", "routeNumber", "driverName", "driverPhone", "vehicleNumber", "stops", "isActive"];
    const updates = Object.fromEntries(allowed.filter((key) => req.body[key] !== undefined).map((key) => [key, req.body[key]]));
    if (Object.keys(updates).length === 0) return res.status(400).json({ success: false, message: "No valid fields provided." });
    const route = await BusRoute.findOneAndUpdate({ _id: req.params.id, school: req.schoolId }, { $set: updates }, { returnDocument: "after", runValidators: true });
    if (!route) return res.status(404).json({ success: false, message: "Route not found." });
    res.json({ success: true, message: "Route updated.", data: route });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
};
