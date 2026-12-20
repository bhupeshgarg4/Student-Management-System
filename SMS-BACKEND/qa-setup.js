const { spawnSync } = require("child_process");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Admin = require("./src/models/Admin");
const { configureQaRuntime } = require("./qa-runtime");

const SCHOOL_NAME = "EduFlow QA Academy";

async function main() {
  const { dbName } = configureQaRuntime();
  const email = (process.env.QA_ADMIN_EMAIL || "qa.admin@example.com").trim().toLowerCase();
  const password = (process.env.QA_ADMIN_PASSWORD || "").trim();
  const name = (process.env.QA_ADMIN_NAME || "QA Administrator").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("QA_ADMIN_EMAIL must be a valid email address.");
  if (password.length < 16) throw new Error("QA_ADMIN_PASSWORD must be at least 16 characters long.");
  if (!name) throw new Error("QA_ADMIN_NAME cannot be empty.");

  await mongoose.connect(process.env.MONGO_URI);
  let admin = await Admin.findOne({ email });
  if (admin && admin.schoolName !== SCHOOL_NAME) {
    throw new Error("The QA admin email is already attached to a different school in the isolated database.");
  }
  if (!admin) admin = new Admin({ email });
  admin.schoolName = SCHOOL_NAME;
  admin.schoolAddress = "Isolated QA test environment";
  admin.schoolPhone = "555-0100";
  admin.name = name;
  admin.password = await bcrypt.hash(password, 12);
  admin.role = "schooladmin";
  admin.isActive = true;
  admin.isVerified = true;
  admin.otp = null;
  admin.otpExpire = null;
  admin.otpAttempts = 0;
  await admin.save();
  await mongoose.disconnect();

  process.env.SEED_ADMIN_EMAIL = email;
  process.env.SEED_PASSWORD = password;
  process.env.SEED_PREFIX = process.env.QA_SEED_PREFIX || "QAS";
  process.env.SEED_EMAIL_PREFIX = process.env.QA_SEED_EMAIL_PREFIX || "qa";
  process.env.SEED_TEACHERS = process.env.QA_SEED_TEACHERS || "20";
  process.env.SEED_STUDENTS = process.env.QA_SEED_STUDENTS || "100";

  console.log(`Prepared verified QA fixture in isolated database: ${dbName}`);
  console.log(`School: ${SCHOOL_NAME}; admin: ${email}`);
  const result = spawnSync(process.execPath, [require.resolve("./qa-seed.js")], {
    env: process.env,
    stdio: "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status || 1;
}

main().catch(async (error) => {
  console.error("QA setup failed:", error.message);
  try { await mongoose.disconnect(); } catch {}
  process.exitCode = 1;
});
