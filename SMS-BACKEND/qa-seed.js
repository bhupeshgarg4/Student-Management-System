require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const Admin = require("./src/models/Admin");
const Student = require("./src/models/Student");
const Parent = require("./src/models/Parent");
const Teacher = require("./src/models/Teacher");
const Class = require("./src/models/Class");
const Subject = require("./src/models/Subject");
const Attendance = require("./src/models/Attendance");
const AttendanceRecord = require("./src/models/AttendanceRecord");
const { FeeStructure, FeePayment, Concession } = require("./src/models/Fee");
const { Exam, Result } = require("./src/models/Exam");
const ExamSubject = require("./src/models/ExamSubject");
const Homework = require("./src/models/Homework");
const Notice = require("./src/models/Notice");
const { Book, BookIssue } = require("./src/models/Library");
const ScheduledExam = require("./src/models/ScheduledExam");
const SchoolPeriod = require("./src/models/SchoolPeriod");
const Permission = require("./src/models/Permission");
const StudyMaterial = require("./src/models/StudyMaterial");
const Event = require("./src/models/Event");
const Test = require("./src/models/Test");
const Timetable = require("./src/models/Timetable");
const TimetableEntry = require("./src/models/TimetableEntry");
const BusRoute = require("./src/models/Transport");
const Conversation = require("./src/models/Conversation");
const Message = require("./src/models/Message");
const { Badge, UserBadge, Challenge } = require("./src/models/Badge");

const PASSWORD = (process.env.SEED_PASSWORD || "").trim();
const DEMO_YEAR = new Date().getFullYear();
const SEED_ADMIN_EMAIL = (process.env.SEED_ADMIN_EMAIL || "").trim().toLowerCase();
const SEED_PREFIX = (process.env.SEED_PREFIX || "QA").trim().toUpperCase();
const EMAIL_PREFIX = (process.env.SEED_EMAIL_PREFIX || "qa").trim().toLowerCase();
const TEACHER_COUNT = Number.parseInt(process.env.SEED_TEACHERS || "20", 10);
const STUDENT_COUNT = Number.parseInt(process.env.SEED_STUDENTS || "100", 10);

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const periods = [
  [1, "08:00", "08:45"], [2, "08:45", "09:30"], [3, "09:30", "10:15"],
  [4, "10:30", "11:15"], [5, "11:15", "12:00"], [6, "12:30", "13:15"]
];

function dateOnly(daysAgo = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d;
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function emailSafe(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 18);
}

async function firstOrCreate(model, filter, data) {
  let doc = await model.findOne(filter);
  if (!doc) doc = await model.create(data);
  return doc;
}

async function main() {
  if (!SEED_ADMIN_EMAIL) throw new Error("Set SEED_ADMIN_EMAIL to the verified QA school admin. This fixture never chooses the first school implicitly.");
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required. Refusing to seed an implicit database.");
  if (PASSWORD.length < 16) throw new Error("Set SEED_PASSWORD to a unique password at least 16 characters long.");
  if (!Number.isInteger(TEACHER_COUNT) || TEACHER_COUNT < 1 || TEACHER_COUNT > 100) throw new Error("SEED_TEACHERS must be an integer from 1 to 100.");
  if (!Number.isInteger(STUDENT_COUNT) || STUDENT_COUNT < 6 || STUDENT_COUNT > 1000) throw new Error("SEED_STUDENTS must be an integer from 6 to 1000.");
  if (!/^[A-Z0-9][A-Z0-9_-]{1,15}$/.test(SEED_PREFIX)) throw new Error("SEED_PREFIX must be 2–16 letters, digits, underscores, or hyphens.");
  if (!/^[a-z0-9][a-z0-9._-]{0,30}$/.test(EMAIL_PREFIX)) throw new Error("SEED_EMAIL_PREFIX contains unsupported characters.");
  await mongoose.connect(process.env.MONGO_URI);
  console.log("Connected to MongoDB");

  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  // Always scope fixtures to the explicitly named, verified QA school.
  const admin = await Admin.findOne({ email: SEED_ADMIN_EMAIL, isVerified: true });
  if (!admin) throw new Error(`No verified QA school admin found for ${SEED_ADMIN_EMAIL}.`);
  console.log(`Seeding isolated school: ${admin.schoolName} (${admin._id})`);

  const schoolId = admin._id;
  const teacherEmails = Array.from({ length: TEACHER_COUNT }, (_, i) => `${EMAIL_PREFIX}.teacher${String(i + 1).padStart(3, "0")}@example.com`);
  const teacherIds = Array.from({ length: TEACHER_COUNT }, (_, i) => `${SEED_PREFIX}-TCH-${String(i + 1).padStart(4, "0")}`);
  const parentEmails = Array.from({ length: STUDENT_COUNT }, (_, i) => `${EMAIL_PREFIX}.parent${String(i + 1).padStart(3, "0")}@example.com`);
  const studentEmails = Array.from({ length: STUDENT_COUNT }, (_, i) => `${EMAIL_PREFIX}.student${String(i + 1).padStart(3, "0")}@example.com`);
  const studentIds = Array.from({ length: STUDENT_COUNT }, (_, i) => `${SEED_PREFIX}-${DEMO_YEAR}-${String(i + 1).padStart(4, "0")}`);
  const [foreignTeacher, foreignTeacherId, foreignParent, foreignStudentEmail, foreignStudentId] = await Promise.all([
    Teacher.findOne({ email: { $in: teacherEmails }, school: { $ne: schoolId } }).select("_id"),
    Teacher.findOne({ teacherId: { $in: teacherIds }, school: { $ne: schoolId } }).select("_id"),
    Parent.findOne({ email: { $in: parentEmails }, school: { $ne: schoolId } }).select("_id"),
    Student.findOne({ email: { $in: studentEmails }, school: { $ne: schoolId } }).select("_id"),
    Student.findOne({ studentId: { $in: studentIds }, school: { $ne: schoolId } }).select("_id"),
  ]);
  if (foreignTeacher || foreignTeacherId || foreignParent || foreignStudentEmail || foreignStudentId) {
    throw new Error("The requested QA email prefix or student ID prefix is already used by a different school. Choose a unique SEED_EMAIL_PREFIX and SEED_PREFIX.");
  }

  // 2) Subjects
  const subjectData = [
    ["Mathematics", "MATH", "Core mathematics"],
    ["Science", "SCI", "Physics, chemistry and biology fundamentals"],
    ["English", "ENG", "Language and literature"],
    ["Hindi", "HIN", "Hindi language and literature"],
    ["Social Science", "SST", "History, geography, civics and economics"],
    ["Computer Science", "CS", "Computing and digital skills"],
  ];
  const subjects = [];
  for (const [name, code, description] of subjectData) {
    subjects.push(await firstOrCreate(Subject, { school: schoolId, code }, { name, code, description, school: schoolId }));
  }

  // 3) Teachers
  const teacherData = [
    ["Aarav Sharma", "demo.teacher1@example.com", "Mathematics", "M.Sc Mathematics"],
    ["Priya Verma", "demo.teacher2@example.com", "Science", "M.Sc Physics"],
    ["Rohan Mehta", "demo.teacher3@example.com", "English", "M.A English"],
    ["Neha Singh", "demo.teacher4@example.com", "Hindi", "M.A Hindi"],
    ["Karan Gupta", "demo.teacher5@example.com", "Social Science", "M.A History"],
    ["Ananya Joshi", "demo.teacher6@example.com", "Computer Science", "MCA"],
  ];
  const teachers = [];
  const fullPermissions = {
    canCreateStudent: true, canEditStudent: true, canDeleteStudent: false, canViewAllStudents: true,
    canMarkAttendance: true, canViewAttendance: true, canManageFees: true, canViewFees: true,
    canCreateExam: true, canEnterMarks: true, canViewExams: true, canPostNotice: true,
    canViewNotices: true, canAssignHomework: true, canViewHomework: true, canPostNoticeBoard: true,
    canManageLibrary: true, canDailyChallenge: true, canAwardBadges: true,
  };
  for (let i = 0; i < TEACHER_COUNT; i++) {
    const [baseName, , subjectName, qualification] = teacherData[i % teacherData.length];
    const name = i < teacherData.length ? baseName : `${baseName} ${Math.floor(i / teacherData.length) + 1}`;
    const email = `${EMAIL_PREFIX}.teacher${String(i + 1).padStart(3, "0")}@example.com`;
    let teacher = await Teacher.findOne({ email, school: schoolId });
    if (!teacher) {
      teacher = await Teacher.create({
        name, email, password: passwordHash, school: schoolId,
        subjects: [subjectName], classes: ["Class 9", "Class 10"],
        qualification, experience: `${3 + i} years`, designation: i === 0 ? "Senior Teacher" : "Teacher",
        permissions: fullPermissions, isActive: true, isVerified: true,
        teacherId: `${SEED_PREFIX}-TCH-${String(i + 1).padStart(4, "0")}`,
      });
    } else {
      Object.assign(teacher, {
        name, password: passwordHash, school: schoolId, subjects: [subjectName],
        qualification, experience: `${3 + i} years`, designation: i === 0 ? "Senior Teacher" : "Teacher",
        permissions: fullPermissions, isActive: true, isVerified: true,
        teacherId: `${SEED_PREFIX}-TCH-${String(i + 1).padStart(4, "0")}`,
      });
      await teacher.save();
    }
    teachers.push(teacher);
  }

  // 4) Classes / sections
  const classSpecs = [
    ["Class 6", "A", "101"], ["Class 7", "A", "102"], ["Class 8", "A", "103"],
    ["Class 9", "A", "201"], ["Class 10", "A", "202"], ["Class 10", "B", "203"],
  ];
  const classes = [];
  for (let i = 0; i < classSpecs.length; i++) {
    const [name, section, room] = classSpecs[i];
    const teacher = teachers[i % teachers.length];
    const doc = await firstOrCreate(
      Class,
      { school: schoolId, name, section },
      {
        name, section, room, school: schoolId,
        classTeacher: teacher._id,
        subjects: subjects.map(s => s.name),
        assignedSubjects: subjects.map(s => s._id),
      }
    );
    doc.classTeacher = teacher._id;
    doc.subjects = subjects.map(s => s.name);
    doc.assignedSubjects = subjects.map(s => s._id);
    await doc.save();
    classes.push(doc);
  }

  // Teacher assignments and permissions
  for (let i = 0; i < teachers.length; i++) {
    const teacher = teachers[i];
    const assignedClasses = classes.filter((_class, classIndex) => teachers.length <= classes.length
      ? classIndex % teachers.length === i
      : classIndex === i % classes.length);
    teacher.assignedClasses = assignedClasses.map(c => c._id);
    teacher.classes = assignedClasses.map(c => `${c.name}-${c.section}`);
    await teacher.save();
    await Permission.findOneAndUpdate(
      { teacher: teacher._id },
      { teacher: teacher._id, school: schoolId, assignedBy: admin._id, permissions: Object.keys(fullPermissions).filter(k => fullPermissions[k]) },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
  }

  // 5) Parents
  const parents = [];
  for (let i = 1; i <= STUDENT_COUNT; i++) {
    const email = `${EMAIL_PREFIX}.parent${String(i).padStart(3, "0")}@example.com`;
    let parent = await Parent.findOne({ email, school: schoolId });
    if (!parent) {
      parent = await Parent.create({
        name: [`Rajesh Kumar`, `Sunita Sharma`, `Amit Verma`, `Pooja Singh`][(i - 1) % 4] + ` ${i}`,
        email, password: passwordHash, phone: `98${String(70000000 + i).padStart(8, "0")}`,
        address: "QA Test Environment", occupation: ["Business", "Teacher", "Engineer", "Accountant"][(i - 1) % 4],
        relation: i % 2 ? "father" : "mother", school: schoolId, students: [], isActive: true,
      });
    } else {
      Object.assign(parent, {
        name: [`Rajesh Kumar`, `Sunita Sharma`, `Amit Verma`, `Pooja Singh`][(i - 1) % 4] + ` ${i}`,
        password: passwordHash, phone: `98${String(70000000 + i).padStart(8, "0")}`,
        address: "QA Test Environment", occupation: ["Business", "Teacher", "Engineer", "Accountant"][(i - 1) % 4],
        relation: i % 2 ? "father" : "mother", school: schoolId, isActive: true,
      });
      await parent.save();
    }
    parents.push(parent);
  }

  // 6) Students: deterministic, large QA batch, one parent per student.
  const students = [];
  for (let i = 1; i <= STUDENT_COUNT; i++) {
    const classDoc = classes[(i - 1) % classes.length];
    const parent = parents[(i - 1) % parents.length];
    const teacher = teachers.find(t => t.assignedClasses.some(id => id.toString() === classDoc._id.toString())) || teachers[(i - 1) % teachers.length];
    const studentId = `${SEED_PREFIX}-${DEMO_YEAR}-${String(i).padStart(4, "0")}`;
    const email = `${EMAIL_PREFIX}.student${String(i).padStart(3, "0")}@example.com`;
    let student = await Student.findOne({ studentId, school: schoolId });
    if (!student) student = await Student.findOne({ email, school: schoolId });
    if (!student) {
      student = await Student.create({
        name: ["Aarav", "Vivaan", "Aditya", "Arjun", "Reyansh", "Kabir", "Anaya", "Ishita", "Myra", "Aanya"][i % 10] + ` Demo ${i}`,
        email, password: passwordHash, phone: `97${String(10000000 + i).padStart(8, "0")}`,
        studentId, school: schoolId, class: classDoc.name, section: classDoc.section,
        rollNumber: String(((i - 1) % STUDENT_COUNT) + 1).padStart(3, "0"),
        dateOfBirth: new Date(2010 + (i % 5), i % 12, (i % 25) + 1),
        gender: i % 2 ? "male" : "female", address: "Jaipur, Rajasthan", bloodGroup: ["A+", "B+", "O+", "AB+"][i % 4],
        classTeacher: teacher._id, parent: parent._id, isActive: true, isVerified: true, canUseAI: true,
        points: i * 5, streakDays: i % 8, lastAttendance: dateOnly(0),
      });
    } else {
      Object.assign(student, {
        name: ["Aarav", "Vivaan", "Aditya", "Arjun", "Reyansh", "Kabir", "Anaya", "Ishita", "Myra", "Aanya"][i % 10] + ` Demo ${i}`,
        email, password: passwordHash, school: schoolId, class: classDoc.name,
        section: classDoc.section, classTeacher: teacher._id, parent: parent._id, isActive: true, isVerified: true,
        canUseAI: true, points: Math.max(student.points || 0, i * 5), lastAttendance: dateOnly(0),
      });
      await student.save();
    }
    students.push(student);
  }

  for (const parent of parents) {
    const childIds = students.filter(s => String(s.parent) === String(parent._id)).map(s => s._id);
    parent.students = childIds;
    await parent.save();
  }

  // 7) Attendance (both attendance implementations used by this project)
  // NOTE: Attendance has a unique index on school + class + date (section is not included),
  // so one daily Attendance document is created per class name and contains all sections.
  const classNames = [...new Set(classes.map(c => c.name))];
  for (const className of classNames) {
    const classDocs = classes.filter(c => c.name === className);
    const classStudents = students.filter(s => s.class === className);
    const teacher = teachers.find(t => classDocs.some(c => String(c.classTeacher) === String(t._id))) || teachers[0];
    for (let d = 0; d < 10; d++) {
      const date = dateOnly(d + 1);
      const records = classStudents.map((student, idx) => ({
        student: student._id,
        status: ((idx + d) % 17 === 0) ? "absent" : (((idx + d) % 11 === 0) ? "late" : "present"),
        remark: ((idx + d) % 17 === 0) ? "Demo absence" : "",
      }));
      await Attendance.findOneAndUpdate(
        { school: schoolId, class: className, date },
        { school: schoolId, class: className, section: "", date, markedBy: teacher._id, records },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
      );
      for (const r of records) {
        const student = classStudents.find(s => String(s._id) === String(r.student));
        const classDoc = classDocs.find(c => c.section === student.section) || classDocs[0];
        await AttendanceRecord.findOneAndUpdate(
          { school: schoolId, studentId: r.student, date },
          { school: schoolId, studentId: r.student, classId: classDoc._id, date, status: r.status === "holiday" ? "present" : r.status, markedBy: { id: teacher._id, role: "teacher", name: teacher.name } },
          { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        );
      }
    }
  }

  // 8) Fees
  const feeStructures = [];
  for (const classDoc of classes) {
    const fee = await firstOrCreate(
      FeeStructure,
      { school: schoolId, class: classDoc.name, title: "Annual Tuition Fee" },
      { school: schoolId, class: classDoc.name, title: "Annual Tuition Fee", amount: 36000, dueDate: addDays(dateOnly(0), 15), frequency: "yearly", description: "Demo annual tuition fee", academicYear: `${DEMO_YEAR}-${DEMO_YEAR + 1}`, isActive: true }
    );
    feeStructures.push(fee);
  }
  for (let i = 0; i < students.length; i++) {
    const student = students[i];
    const structure = feeStructures.find(f => f.class === student.class) || feeStructures[0];
    const status = ["pending", "partial", "paid"][i % 3];
    const paid = status === "paid";
    const receiptNo = paid ? `${SEED_PREFIX}-RCP-${DEMO_YEAR}-${String(i + 1).padStart(5, "0")}` : undefined;
    const filter = { school: schoolId, student: student._id, title: "Annual Tuition Fee" };
    const data = {
      ...filter, feeStructure: structure._id, amount: structure.amount, paidAmount: paid ? structure.amount : (status === "partial" ? 12000 : 0),
      dueDate: structure.dueDate, paidDate: paid ? dateOnly((i % 10) + 1) : null, status,
      paymentMode: ["cash", "online", "cheque"][i % 3], receiptNo, remarks: "Demo fee record", collectedBy: teachers[0]._id,
    };
    await FeePayment.findOneAndUpdate(filter, data, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true });
    if (i % 10 === 0) {
      await firstOrCreate(Concession, { school: schoolId, student: student._id, feeStructure: structure._id }, {
        school: schoolId, student: student._id, feeStructure: structure._id, type: "Merit", value: 10, isPct: true, description: "Demo merit concession",
      });
    }
  }

  // 9) Exams, results, tests, scheduled exams
  const examDocs = [];
  for (let i = 0; i < classes.length; i++) {
    const classDoc = classes[i];
    const subject = subjects[i % subjects.length];
    const examTitle = `Demo Mid-Term ${classDoc.name} ${classDoc.section} - ${subject.name}`;
    const exam = await firstOrCreate(Exam, { school: schoolId, title: examTitle }, {
      school: schoolId, title: examTitle, class: classDoc.name, section: classDoc.section, subject: subject.name,
      date: dateOnly(5), startTime: "09:00", endTime: "10:30", totalMarks: 100, passingMarks: 33,
      examType: "mid-term", createdBy: teachers[i % teachers.length]._id, instructions: "Read all questions carefully.", status: "completed",
    });
    examDocs.push(exam);
    const classStudents = students.filter(s => s.class === classDoc.name && s.section === classDoc.section);
    for (let j = 0; j < classStudents.length; j++) {
      const marks = 45 + ((j * 7 + i * 3) % 51);
      const existing = await Result.findOne({ school: schoolId, exam: exam._id, student: classStudents[j]._id });
      const data = { school: schoolId, sourceType: "exam", exam: exam._id, student: classStudents[j]._id, marksObtained: marks, totalMarks: 100, remarks: "DEMO_RESULT", enteredBy: teachers[i % teachers.length]._id, isPublished: true, publishedAt: dateOnly(2) };
      if (existing) { Object.assign(existing, data); await existing.save(); }
      else await Result.create(data);
    }
  }

  for (let i = 0; i < classes.length; i++) {
    const classDoc = classes[i];
    const title = `Demo Annual Examination ${classDoc.name} ${classDoc.section}`;
    const scheduled = await firstOrCreate(ScheduledExam, { school: schoolId, title }, {
      school: schoolId, title, classId: classDoc._id, examType: "annual",
      startDate: addDays(dateOnly(0), 20), endDate: addDays(dateOnly(0), 28), description: "Demo annual exam schedule", status: "upcoming",
    });
    for (let j = 0; j < 3; j++) {
      await firstOrCreate(ExamSubject, { examId: scheduled._id, subjectId: subjects[j]._id }, {
        school: schoolId, examId: scheduled._id, subjectId: subjects[j]._id, date: addDays(dateOnly(0), 20 + j * 2), totalMarks: 100, duration: 120,
      });
    }
  }

  for (let i = 0; i < 6; i++) {
    await firstOrCreate(Test, { school: schoolId, title: `Demo Class Test ${i + 1}` }, {
      school: schoolId, title: `Demo Class Test ${i + 1}`, classId: classes[i]._id, subjectId: subjects[i % subjects.length]._id,
      date: addDays(dateOnly(0), i + 1), totalMarks: 25, duration: 45, description: "Demo weekly assessment", status: "upcoming",
    });
  }

  // 10) Homework, notices, study materials
  for (let i = 0; i < 6; i++) {
    const classDoc = classes[i];
    const subject = subjects[i % subjects.length];
    await firstOrCreate(Homework, { school: schoolId, title: `Demo Homework ${i + 1}` }, {
      school: schoolId, title: `Demo Homework ${i + 1}`, description: `Complete the ${subject.name} practice worksheet.`, subject: subject.name,
      class: classDoc.name, section: classDoc.section, dueDate: addDays(dateOnly(0), 4 + i), assignedBy: teachers[i]._id, assignedByModel: "Teacher",
      attachments: [], maxMarks: 20, isActive: true,
    });
  }
  const notices = [
    ["Welcome to the Demo School ERP", "This database contains linked demo data for testing all major dashboards.", "general"],
    ["Fee Payment Reminder", "Please review pending and partial fee records.", "fee"],
    ["Mid-Term Results Published", "Demo examination results are available in the student and parent portals.", "exam"],
    ["Sports Day", "Annual sports activities will be held in the school ground.", "event"],
  ];
  for (let i = 0; i < notices.length; i++) {
    const [title, content, category] = notices[i];
    await firstOrCreate(Notice, { school: schoolId, title }, {
      school: schoolId, title, content, category, targetRoles: ["all"], postedBy: admin._id, postedByModel: "Admin",
      isUrgent: category === "fee", isPinned: i === 0, expiryDate: addDays(dateOnly(0), 30), views: 12 + i,
    });
  }
  for (let i = 0; i < 8; i++) {
    const classDoc = classes[i % classes.length];
    const subject = subjects[i % subjects.length];
    await firstOrCreate(StudyMaterial, { school: schoolId, title: `Demo ${subject.name} Notes ${i + 1}` }, {
      school: schoolId, title: `Demo ${subject.name} Notes ${i + 1}`, description: "Demo study material entry for portal testing.", subject: subject.name,
      class: classDoc.name, section: classDoc.section, type: i % 2 ? "notes" : "pdf", fileUrl: "https://example.com/demo-study-material.pdf",
      fileName: "demo-study-material.pdf", uploadedBy: teachers[i % teachers.length]._id, uploaderModel: "Teacher", uploaderName: teachers[i % teachers.length].name, downloads: i * 2,
    });
  }

  // 11) Timetable + school periods
  const periodDocs = [];
  for (let i = 0; i < periods.length; i++) {
    const [periodNumber, startTime, endTime] = periods[i];
    const doc = await firstOrCreate(SchoolPeriod, { school: schoolId, periodNumber }, {
      school: schoolId, label: `Period ${periodNumber}`, startTime, endTime, isBreak: false, periodNumber, order: periodNumber,
    });
    periodDocs.push(doc);
  }
  await firstOrCreate(SchoolPeriod, { school: schoolId, label: "Lunch" }, { school: schoolId, label: "Lunch", startTime: "12:00", endTime: "12:30", isBreak: true, periodNumber: null, order: 6.5 });
  for (const classDoc of classes) {
    const classTeachers = teachers.filter(t => t.assignedClasses.some(id => id.toString() === classDoc._id.toString()));
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const entries = periods.map(([periodNo, startTime, endTime], p) => ({
        periodNo, subject: subjects[(p + d) % subjects.length].name, teacher: classTeachers[p % classTeachers.length]._id,
        startTime, endTime, room: classDoc.room,
      }));
      await Timetable.findOneAndUpdate(
        { school: schoolId, class: classDoc.name, section: classDoc.section, day },
        { school: schoolId, class: classDoc.name, section: classDoc.section, day, periods: entries, academicYear: `${DEMO_YEAR}-${DEMO_YEAR + 1}`, isActive: true },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
      );
      for (const entry of entries) {
        await TimetableEntry.findOneAndUpdate(
          { school: schoolId, classId: classDoc._id, day, periodNumber: entry.periodNo },
          { school: schoolId, classId: classDoc._id, teacherId: entry.teacher, day, periodNumber: entry.periodNo, subject: entry.subject, startTime: entry.startTime, endTime: entry.endTime },
          { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        );
      }
    }
  }

  // 12) Events
  const events = [
    ["Demo Sports Day", "sports", 7, 7, "School Ground"],
    ["Demo Parent Teacher Meeting", "meeting", 10, 10, "Auditorium"],
    ["Demo Cultural Day", "cultural", 15, 15, "Main Hall"],
    ["Demo Holiday", "holiday", 22, 22, ""],
  ];
  for (const [title, eventType, start, end, venue] of events) {
    await firstOrCreate(Event, { school: schoolId, title }, { school: schoolId, title, description: `Demo ${eventType} event`, startDate: addDays(dateOnly(0), start), endDate: addDays(dateOnly(0), end), eventType, targetClass: "all", venue, createdBy: admin._id, isPublic: true });
  }

  // 13) Library
  const books = [];
  const bookData = [
    ["Wings of Fire", "A. P. J. Abdul Kalam", "Biography"],
    ["The Story of My Experiments with Truth", "M. K. Gandhi", "Autobiography"],
    ["NCERT Mathematics Class 10", "NCERT", "Mathematics"],
    ["Science Explorer", "School Library", "Science"],
    ["English Grammar Guide", "School Library", "English"],
  ];
  for (let i = 0; i < bookData.length; i++) {
    const [title, author, category] = bookData[i];
    const book = await firstOrCreate(Book, { school: schoolId, title }, { school: schoolId, title, author, isbn: `DEMO-ISBN-${i + 1}`, category, publisher: "Demo Publisher", totalCopies: 5, availableCopies: 4, shelfNumber: `S-${i + 1}`, publishYear: 2020 + i });
    books.push(book);
  }
  for (let i = 0; i < 3; i++) {
    const filter = { school: schoolId, book: books[i]._id, issuedTo: students[i]._id, issuedToModel: "Student" };
    await firstOrCreate(BookIssue, filter, { ...filter, issueDate: dateOnly(2), dueDate: addDays(dateOnly(0), 7), returnDate: null, status: "issued", fine: 0, issuedBy: teachers[0]._id });
  }

  // 14) Transport
  const routeDocs = [];
  for (let i = 1; i <= 2; i++) {
    const route = await firstOrCreate(BusRoute, { school: schoolId, routeNumber: `DEMO-${i}` }, {
      school: schoolId, routeName: `Demo Route ${i}`, routeNumber: `DEMO-${i}`, driverName: ["Mohan Singh", "Rakesh Kumar"][i - 1], driverPhone: `96${String(50000000 + i).padStart(8, "0")}`,
      vehicleNo: `RJ14-DEMO-${i}`, stops: [{ stopName: "Main Gate", timing: "07:30", fare: 1200 }, { stopName: "Central Market", timing: "07:45", fare: 1400 }, { stopName: "Railway Station", timing: "08:00", fare: 1600 }],
      students: students.filter((_, idx) => idx % 2 === i - 1).slice(0, 8).map(s => s._id), isActive: true,
    });
    routeDocs.push(route);
  }

  // 15) Gamification
  const badges = [];
  const badgeData = [
    ["Attendance Star", "Excellent attendance", "calendar-check", 20],
    ["Quiz Champion", "Strong quiz performance", "trophy", 30],
    ["Homework Hero", "Consistent homework submission", "book-open", 25],
  ];
  for (const [name, description, icon, points] of badgeData) {
    badges.push(await firstOrCreate(Badge, { school: schoolId, name }, { school: schoolId, name, description, icon, color: "#FFD700", criteria: description, points }));
  }
  for (let i = 0; i < 6; i++) {
    const student = students[i];
    await firstOrCreate(UserBadge, { school: schoolId, badge: badges[i % badges.length]._id, awardedTo: student._id }, {
      school: schoolId, badge: badges[i % badges.length]._id, awardedTo: student._id, awardedToModel: "Student", awardedBy: teachers[i % teachers.length]._id, reason: "Demo achievement", awardedAt: dateOnly(i),
    });
  }
  await firstOrCreate(Challenge, { school: schoolId, question: "Demo daily challenge" }, {
    school: schoolId, class: classes[0].name, section: classes[0].section, question: "What is 12 x 12?", answer: "144", subject: "Mathematics", points: 10,
    postedBy: teachers[0]._id, responses: [], expiresAt: addDays(dateOnly(0), 1), isActive: true,
  });

  // 16) Chat sample
  const participants = [
    { userId: admin._id, role: "schooladmin", name: admin.name, unread: 0 },
    { userId: teachers[0]._id, role: "teacher", name: teachers[0].name, unread: 1 },
    { userId: parents[0]._id, role: "parent", name: parents[0].name, unread: 0 },
  ];
  let conversation = await Conversation.findOne({ school: schoolId, "participants.userId": teachers[0]._id, "participants.role": "teacher" });
  if (!conversation) {
    conversation = await Conversation.create({ school: schoolId, participants, lastMessage: "Welcome to the demo chat", lastMessageAt: new Date(), lastSenderId: admin._id });
  }
  const existingMessage = await Message.findOne({ conversation: conversation._id, text: "Welcome to the demo chat" });
  if (!existingMessage) {
    await Message.create({ conversation: conversation._id, sender: admin._id, senderRole: "schooladmin", senderName: admin.name, text: "Welcome to the demo chat", read: false, school: schoolId });
  }

  console.log("\n=== QA SEED COMPLETE ===");
  console.log(`School: ${admin.schoolName}`);
  console.log(`School ID: ${schoolId}`);
  console.log(`Teachers: ${teachers.length}; students: ${students.length}; parents: ${parents.length}`);
  console.log("Seeded account passwords were set from SEED_PASSWORD.");
  console.log(`Teacher: ${EMAIL_PREFIX}.teacher001@example.com`);
  console.log(`Parent:  ${EMAIL_PREFIX}.parent001@example.com`);
  console.log(`Student: ${EMAIL_PREFIX}.student001@example.com`);
  console.log("Seeded/updated: subjects, teachers, classes, students, parents, attendance, fees, concessions, exams, results, tests, scheduled exams, homework, notices, study material, timetable, periods, events, library, transport, permissions, badges, challenges and chat.");
}

main()
  .catch(err => {
    console.error("\nSEED FAILED:", err && err.stack ? err.stack : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close();
  });
