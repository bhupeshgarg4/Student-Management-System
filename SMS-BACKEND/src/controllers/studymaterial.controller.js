const StudyMaterial = require("../models/StudyMaterial");
const Teacher       = require("../models/Teacher");
const Parent        = require("../models/Parent");
const Class         = require("../models/Class");
const { cloudinary } = require("../config/cloudinary");
const path = require("path");
const fs   = require("fs");

// ── helper: get teacher's assigned class names ─────────────────────────────
const teacherClasses = async (teacherId, schoolId) => {
  const t = await Teacher.findOne({ _id: teacherId, school: schoolId })
    .populate({ path: "assignedClasses", select: "name section", match: { school: schoolId } });
  return t?.assignedClasses ?? [];
};

const mayReadMaterial = async (req, material) => {
  if (String(material.school) !== String(req.schoolId)) return false;
  if (req.userRole === "schooladmin") return true;
  if (req.userRole === "student") return req.user.class === material.class && (!material.section || String(req.user.section || "").toLowerCase() === String(material.section).toLowerCase());
  if (req.userRole === "teacher") {
    const assigned = await teacherClasses(req.user._id, req.schoolId);
    return assigned.some((c) => c.name === material.class && (!material.section || String(c.section).toLowerCase() === String(material.section).toLowerCase()));
  }
  if (req.userRole === "parent") {
    const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId })
      .populate({ path: "students", select: "class section", match: { school: req.schoolId } });
    return parent?.students?.some((student) => student.class === material.class && (!material.section || String(student.section || "").toLowerCase() === String(material.section).toLowerCase())) || false;
  }
  return false;
};

// ── GET /study-materials ──────────────────────────────────────────────────
exports.getMaterials = async (req, res) => {
  try {
    const { class: cls, subject, section } = req.query;
    const query = { school: req.schoolId };

    if (req.userRole === "student") {
      // Students see only their own class materials
      query.class = req.user.class;
      if (req.user.section) {
        query.$or = [{ section: String(req.user.section).toUpperCase() }, { section: "" }];
      }
    } else if (req.userRole === "teacher") {
      // Teachers see only their assigned classes
      const assigned = await teacherClasses(req.user._id, req.schoolId);
      if (assigned.length === 0) return res.json({ success: true, data: [] });
      query.$or = assigned.flatMap((c) => [
        { class: c.name, section: c.section },
        { class: c.name, section: "" },
      ]);
    } else if (req.userRole === "parent") {
      const parent = await Parent.findOne({ _id: req.user._id, school: req.schoolId })
        .populate({ path: "students", select: "class section", match: { school: req.schoolId } });
      const children = parent?.students || [];
      if (children.length === 0) return res.json({ success: true, count: 0, data: [] });
      query.$or = children.flatMap((child) => [
        { class: child.class, section: child.section || "" },
        { class: child.class, section: "" },
      ]);
    } else {
      // Admin: optional filters
      if (cls)     query.class   = cls;
      if (section) query.section = section;
    }

    if (subject) query.subject = { $regex: subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };

    const materials = await StudyMaterial.find(query)
      .populate("uploadedBy", "name teacherId")
      .sort({ createdAt: -1 });

    const apiBase = `${req.protocol}://${req.get("host")}/api/study-materials`;
    const data = materials.map((material) => ({ ...material.toObject(), fileUrl: `${apiBase}/${material._id}/file` }));
    res.json({ success: true, count: data.length, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /study-materials  (multipart/form-data) ──────────────────────────
exports.uploadMaterial = async (req, res) => {
  try {
    const { title, description, subject, class: cls, section, type } = req.body;

    if (!title || !subject || !cls)
      return res.status(400).json({ success: false, message: "title, subject and class are required." });
    if (!req.file)
      return res.status(400).json({ success: false, message: "A file is required." });

    // Extension and reported MIME are user-controlled; validate file signatures too.
    const ext = path.extname(req.file.originalname).toLowerCase();
    const header = fs.readFileSync(req.file.path).subarray(0, 8);
    const pdf = ext === ".pdf" && header.subarray(0, 5).toString("ascii") === "%PDF-";
    const legacyOffice = [".doc", ".ppt", ".xls"].includes(ext) && header.equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    const openXml = [".docx", ".pptx", ".xlsx"].includes(ext) && header.subarray(0, 4).toString("binary") === "PK\x03\x04";
    let plainText = false;
    if (ext === ".txt") {
      try {
        const contents = fs.readFileSync(req.file.path);
        if (!contents.includes(0)) { new TextDecoder("utf-8", { fatal: true }).decode(contents); plainText = true; }
      } catch (_) {}
    }
    if (!(pdf || legacyOffice || openXml || plainText)) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: "File content does not match an allowed document type." });
    }

    // Teacher: verify class is one of their assigned classes
    if (req.userRole === "teacher") {
      const assigned = await teacherClasses(req.user._id, req.schoolId);
      const allowed  = assigned.some((c) => c.name === cls && String(c.section || "").toLowerCase() === String(section || "").toLowerCase());
      if (!allowed) {
        fs.unlinkSync(req.file.path);
        return res.status(403).json({ success: false, message: "You can only upload materials for your assigned classes." });
      }
    }

    const schoolClass = section
      ? await Class.findOne({ school: req.schoolId, name: cls, section: String(section).toUpperCase() })
      : req.userRole === "schooladmin"
        ? await Class.findOne({ school: req.schoolId, name: cls })
        : null;
    if (!schoolClass) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, message: "Select a class and section from this school." });
    }

    const material = new StudyMaterial({
      school:        req.schoolId,
      title,
      description:   description || "",
      subject,
      class:         cls,
      section:       section || "",
      type:          type || "pdf",
      fileUrl: "pending",
      filePublicId:  req.file.filename,
      fileName:      req.file.originalname,
      uploadedBy:    req.user._id,
      uploaderModel: req.userRole === "schooladmin" ? "Admin" : "Teacher",
      uploaderName:  req.user.name,
    });
    material.fileUrl = `${req.protocol}://${req.get("host")}/api/study-materials/${material._id}/file`;
    await material.save();

    res.status(201).json({ success: true, message: "Material uploaded.", data: material });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── PATCH /study-materials/:id/download ───────────────────────────────────
exports.incrementDownload = async (req, res) => {
  try {
    const material = await StudyMaterial.findOne({ _id: req.params.id, school: req.schoolId });
    if (!material) return res.status(404).json({ success: false, message: "Material not found." });
    if (!(await mayReadMaterial(req, material))) return res.status(403).json({ success: false, message: "You cannot access this material." });
    material.downloads += 1;
    await material.save();
    res.json({ success: true, data: { downloads: material.downloads, fileUrl: material.fileUrl } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /study-materials/:id/file ────────────────────────────────────────
exports.downloadMaterial = async (req, res) => {
  try {
    const material = await StudyMaterial.findOne({ _id: req.params.id, school: req.schoolId });
    if (!material) return res.status(404).json({ success: false, message: "Material not found." });
    if (!(await mayReadMaterial(req, material))) return res.status(403).json({ success: false, message: "You cannot access this material." });

    const uploadRoot = path.resolve(__dirname, "../../uploads/study-materials");
    const filePath = path.resolve(uploadRoot, path.basename(material.filePublicId || ""));
    if (!filePath.startsWith(uploadRoot + path.sep) || !fs.existsSync(filePath))
      return res.status(404).json({ success: false, message: "Material file not found." });

    res.download(filePath, path.basename(material.fileName || "study-material"));
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── DELETE /study-materials/:id ───────────────────────────────────────────
exports.deleteMaterial = async (req, res) => {
  try {
    const query = { _id: req.params.id, school: req.schoolId };
    if (req.userRole === "teacher") query.uploadedBy = req.user._id;

    const material = await StudyMaterial.findOne(query);
    if (!material) return res.status(404).json({ success: false, message: "Material not found or access denied." });

    // Delete local file
    if (material.filePublicId) {
      try {
        const filePath = path.join(__dirname, "../../uploads/study-materials", material.filePublicId);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch (_) {}
    }

    await material.deleteOne();
    res.json({ success: true, message: "Material deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
