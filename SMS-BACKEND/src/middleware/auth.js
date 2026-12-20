const jwt = require("jsonwebtoken");
const { getJwtSecret } = require("../utils/helpers");
const Admin   = require("../models/Admin");
const Teacher = require("../models/Teacher");
const Student = require("../models/Student");
const Parent  = require("../models/Parent");
const { tenantContext } = require("./tenantScope");

const roleModelMap = { schooladmin: Admin, teacher: Teacher, student: Student, parent: Parent };

exports.protect = async (req, res, next) => {
  try {
    const sessionCookie = (req.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith("sms_session="));
    const token = sessionCookie ? decodeURIComponent(sessionCookie.slice("sms_session=".length)) : null;
    if (!token) return res.status(401).json({ success: false, message: "Not authorized. No token." });
    const decoded = jwt.verify(token, getJwtSecret());
    const Model = roleModelMap[decoded.role];
    if (!Model) return res.status(401).json({ success: false, message: "Invalid token role." });
    const user = await Model.findById(decoded.id).select("-password -otp -otpExpire -otpAttempts -resetOTP -resetOTPExpire -resetOTPAttempts");
    if (!user) return res.status(401).json({ success: false, message: "User not found." });
    if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime())
      return res.status(401).json({ success: false, message: "Session expired. Please login again." });
    if (!user.isActive) return res.status(403).json({ success: false, message: "Account deactivated." });
    req.user = user;
    req.userRole = decoded.role;
    req.schoolId = decoded.schoolId?._id || decoded.schoolId || user.school?._id || user.school || user._id;
    const requestTenant = tenantContext.getStore();
    if (requestTenant) requestTenant.schoolId = req.schoolId.toString();
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: "Invalid token." });
  }
};

exports.restrictTo = (...roles) => (req, res, next) => {
  if (!roles.includes(req.userRole))
    return res.status(403).json({ success: false, message: "Access denied. Required: " + roles.join(", ") });
  next();
};

exports.checkPermission = (permKey) => (req, res, next) => {
  if (req.userRole === "schooladmin") return next();
  if (!req.user.permissions || !req.user.permissions[permKey])
    return res.status(403).json({ success: false, message: "Permission denied: " + permKey });
  next();
};
