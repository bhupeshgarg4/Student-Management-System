require("dotenv").config();
const express    = require("express");
const cors       = require("cors");
const http       = require("http");
const { Server } = require("socket.io");
const connectDB  = require("./src/config/connectdb");
const { getJwtSecret } = require("./src/utils/helpers");
const { tenantContext, installTenantScoping } = require("./src/middleware/tenantScope");
const createMongoRateLimit = require("./src/middleware/mongoRateLimit");
installTenantScoping();

const app    = express();
app.disable("x-powered-by");
const server = http.createServer(app);
const PORT   = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === "production";
app.set("trust proxy", isProduction ? 1 : false);
const clientOrigin = (process.env.CLIENT_URL || (isProduction ? "" : "http://localhost:8080")).replace(/\/$/, "");
if (!clientOrigin || clientOrigin === "*") throw new Error("Set CLIENT_URL to the exact trusted frontend origin.");
if (isProduction && !clientOrigin.startsWith("https://")) throw new Error("CLIENT_URL must use HTTPS in production.");
getJwtSecret();

// ── SOCKET.IO SETUP ──────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: clientOrigin,
    methods: ["GET", "POST"],
    credentials: true,
  },
  pingTimeout:  60000,
  pingInterval: 25000,
});
require("./src/socket/chatSocket")(io);
app.use((req, _res, next) => { req.io = io; next(); });

// ── MIDDLEWARE ───────────────────────────────────────────────
// The app makes several API calls per page. A low per-IP global ceiling blocks
// an entire school sharing one network, so keep a broad abuse ceiling here and
// leave strict per-role budgets to the auth route limiters.
const limiter = createMongoRateLimit({ scope: "global", windowMs: 15 * 60 * 1000, limit: 2000 });
app.use(limiter);
app.use(cors({ origin: clientOrigin, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], allowedHeaders: ["Content-Type", "X-Requested-With"] }));
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (isProduction) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
});
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    if (req.get("origin") !== clientOrigin || req.get("x-requested-with") !== "XMLHttpRequest")
      return res.status(403).json({ success: false, message: "Request origin check failed." });
  }
  next();
});
app.use((req, res, next) => tenantContext.run({ schoolId: null }, next));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "100kb" }));
app.get("/", (_req, res) =>
  res.json({ success: true, message: "School Management API Running" })
);

// ── EXISTING ROUTES (unchanged) ──────────────────────────────
app.use("/api/auth",         require("./src/routes/auth.routes"));
app.use("/api/search",       require("./src/routes/search.routes"));
app.use("/api/admin",        require("./src/routes/admin.routes"));
app.use("/api/teachers",     require("./src/routes/teacher.routes"));
app.use("/api/students",     require("./src/routes/student.routes"));
app.use("/api/attendance",   require("./src/routes/attendance.routes"));
app.use("/api/fees",         require("./src/routes/fee.routes"));
app.use("/api/exams",        require("./src/routes/exam.routes"));
app.use("/api/notices",      require("./src/routes/notice.routes"));
app.use("/api/homework",     require("./src/routes/homework.routes"));
app.use("/api/timetable",    require("./src/routes/timetable.routes"));
app.use("/api/dashboard",    require("./src/routes/dashboard.routes"));
app.use("/api/ai",           require("./src/routes/ai.routes"));
app.use("/api/gamification", require("./src/routes/gamification.routes"));
app.use("/api/library",      require("./src/routes/library.routes"));
app.use("/api/transport",    require("./src/routes/transport.routes"));
app.use("/api/events",       require("./src/routes/event.routes"));
app.use("/api/documents",    require("./src/routes/document.routes"));

// ── NEW: CHAT ROUTE ──────────────────────────────────────────
app.use("/api/chat",         require("./src/routes/chat.routes"));

// ── PERMISSIONS ──────────────────────────────────────────────
app.use("/api/permissions",  require("./src/routes/permissions.routes"));
app.use("/api/periods",      require("./src/routes/periods.routes"));

// ── SUBJECTS ─────────────────────────────────────────────────
app.use("/api/subjects",      require("./src/routes/subject.routes"));

// ── TESTS & SCHEDULED EXAMS ──────────────────────────────────
app.use("/api/tests",         require("./src/routes/test.routes"));
app.use("/api/school-exams",  require("./src/routes/scheduledexam.routes"));

// ── STUDY MATERIALS ───────────────────────────────────────────
app.use("/api/study-materials", require("./src/routes/studymaterial.routes"));

// ── PROGRESS ──────────────────────────────────────────────────
app.use("/api/progress",        require("./src/routes/progress.routes"));

// ── ERROR HANDLERS ───────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ success: false, message: "Route not found" }));
app.use((err, _req, res, _next) => {
  console.error("Error:", err.message);
  const status = err.statusCode || (err.name === "MulterError" || err.message?.startsWith("File type not allowed") ? 400 : 500);
  res.status(status).json({ success: false, message: status >= 500 && isProduction ? "Internal server error" : err.message || "Internal server error" });
});

// ── START ────────────────────────────────────────────────────
connectDB().then(async () => {
  await createMongoRateLimit.ensureStoreIndexes();
  server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Socket.io ready for real-time chat`);
  });
}).catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});
