const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET || "";
  if (secret.length < 32 || new Set(secret).size < 16 || /your_|change.?this|replace.?me|example|placeholder/i.test(secret)) {
    throw new Error("JWT_SECRET must be a private, random value with at least 32 characters and 16 distinct characters.");
  }
  return secret;
};

const generateToken = (id, role, schoolId) =>
  jwt.sign({ id, role, schoolId }, getJwtSecret(), { expiresIn: "7d" });

const generateOTP = () => crypto.randomInt(100000, 1000000).toString();
const hashPassword = (p) => bcrypt.hash(p, 12);
const isStrongPassword = (p) => typeof p === "string" && p.length >= 10 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);
const generatePassword = () => crypto.randomBytes(12).toString("base64url") + "A1!";

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

module.exports = { getJwtSecret, generateToken, generateOTP, hashPassword, isStrongPassword, generatePassword, AppError };
