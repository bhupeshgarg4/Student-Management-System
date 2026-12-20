const router = require("express").Router();
const c = require("../controllers/auth.controller");
const { protect } = require("../middleware/auth");
const createMongoRateLimit = require("../middleware/mongoRateLimit");
// Keep login budgets independent by role so trying another account type does
// not inherit the previous role's failures. Successful requests do not count.
const makeAuthAttemptLimit = (scope) => createMongoRateLimit({
  scope,
  windowMs: 15 * 60 * 1000,
  limit: 8,
  skipSuccessfulRequests: true,
  message: "Too many authentication attempts. Try again later.",
});
const signupAttemptLimit = makeAuthAttemptLimit("auth:signup");
const adminLoginLimit = makeAuthAttemptLimit("auth:admin");
const teacherLoginLimit = makeAuthAttemptLimit("auth:teacher");
const studentLoginLimit = makeAuthAttemptLimit("auth:student");
const parentLoginLimit = makeAuthAttemptLimit("auth:parent");
const passwordRecoveryLimit = makeAuthAttemptLimit("auth:recovery");

router.post("/school/signup",       signupAttemptLimit, c.schoolSignup);
router.post("/school/verify-otp",   signupAttemptLimit, c.verifySignupOTP);
router.post("/school/resend-otp",   signupAttemptLimit, c.resendOTP);
router.post("/admin/login",         adminLoginLimit, c.adminLogin);
router.post("/teacher/login",       teacherLoginLimit, c.teacherLogin);
router.post("/student/login",       studentLoginLimit, c.studentLogin);
router.post("/parent/login",        parentLoginLimit, c.parentLogin);
router.post("/forgot-password",     passwordRecoveryLimit, c.forgotPassword);
router.post("/reset-password",      passwordRecoveryLimit, c.resetPassword);
router.post("/logout", c.logout);
router.post("/change-password", protect, c.changePassword);
router.get("/profile",          protect, c.getProfile);
module.exports = router;
