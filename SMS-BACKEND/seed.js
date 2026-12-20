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

const PASSWORD = "Demo@123";
const SCHOOL_MARKER = "DEMO SCHOOL";
const DEMO_YEAR = new Date().getFullYear();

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
  await mongoose.connect(process.env.MONGO_URI || "mongodb://localhost:27017/school_db");
  console.log("Connected to MongoDB");

  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  // 1) Use the existing school/admin if the database already has one.
  let admin = await Admin.findOne({});
  if (!admin) {
    admin = await Admin.create({
      schoolName: "Demo School",
      schoolAddress: "Jaipur, Rajasthan",
      schoolPhone: "9876543210",
      schoolEmail: "demo.admin@example.com",
      name: "Demo School Admin",
      email: "demo.admin@example.com",
      password: passwordHash,
      role: "schooladmin",
      isActive: true,
      isVerified: true,
    });
    console.log("Created demo admin: demo.admin@example.com");
  } else {
    console.log(`Using existing school: ${admin.schoolName} (${admin._id})`);
  }

  const schoolId = admin._id;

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
  for (let i = 0; i < teacherData.length; i++) {
    const [name, email, subjectName, qualification] = teacherData[i];
    let teacher = await Teacher.findOne({ email });
    if (!teacher) {
      teacher = await Teacher.create({
        name, email, password: passwordHash, school: schoolId,
        subjects: [subjectName], classes: ["Class 9", "Class 10"],
        qualification, experience: `${3 + i} years`, designation: i === 0 ? "Senior Teacher" : "Teacher",
        permissions: fullPermissions, isActive: true, isVerified: true,
        teacherId: `DEMO-TCH-${String(i + 1).padStart(3, "0")}`,
      });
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
  for (const teacher of teachers) {
    teacher.assignedClasses = classes.slice(0, 2).map(c => c._id);
    await teacher.save();
    await Permission.findOneAndUpdate(
      { teacher: teacher._id },
      { teacher: teacher._id, school: schoolId, assignedBy: admin._id, permissions: Object.keys(fullPermissions).filter(k => fullPermissions[k]) },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  // 5) Parents
  const parents = [];
  for (let i = 1; i <= 4; i++) {
    const email = `demo.parent${i}@example.com`;
    let parent = await Parent.findOne({ email });
    if (!parent) {
      parent = await Parent.create({
        name: [`Rajesh Kumar`, `Sunita Sharma`, `Amit Verma`, `Pooja Singh`][i - 1],
        email, password: passwordHash, phone: `98${String(70000000 + i).padStart(8, "0")}`,
        address: "Jaipur, Rajasthan", occupation: ["Business", "Teacher", "Engineer", "Accountant"][i - 1],
        relation: i % 2 ? "father" : "mother", school: schoolId, students: [], isActive: true,
      });
    }
    parents.push(parent);
  }

  // 6) Students: 30 interconnected demo students.
  const students = [];
  for (let i = 1; i <= 30; i++) {
    const classDoc = classes[(i - 1) % classes.length];
    const parent = parents[(i - 1) % parents.length];
    const teacher = teachers[(i - 1) % teachers.length];
    const studentId = `DEMO-${DEMO_YEAR}-${String(i).padStart(4, "0")}`;
    const email = `demo.student${i}@example.com`;
    let student = await Student.findOne({ studentId });
    if (!student) student = await Student.findOne({ email });
    if (!student) {
      student = await Student.create({
        name: ["Aarav", "Vivaan", "Aditya", "Arjun", "Reyansh", "Kabir", "Anaya", "Ishita", "Myra", "Aanya"][i % 10] + ` Demo ${i}`,
        email, password: passwordHash, phone: `97${String(10000000 + i).padStart(8, "0")}`,
        studentId, school: schoolId, class: classDoc.name, section: classDoc.section,
        rollNumber: String(((i - 1) % 30) + 1).padStart(2, "0"),
        dateOfBirth: new Date(2010 + (i % 5), i % 12, (i % 25) + 1),
        gender: i % 2 ? "male" : "female", address: "Jaipur, Rajasthan", bloodGroup: ["A+", "B+", "O+", "AB+"][i % 4],
        classTeacher: teacher._id, parent: parent._id, isActive: true, isVerified: true, canUseAI: true,
        points: i * 5, streakDays: i % 8, lastAttendance: dateOnly(0),
      });
    } else {
      Object.assign(student, {
        email, password: student.password || passwordHash, school: schoolId, class: classDoc.name,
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
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      for (const r of records) {
        const student = classStudents.find(s => String(s._id) === String(r.student));
        const classDoc = classDocs.find(c => c.section === student.section) || classDocs[0];
        await AttendanceRecord.findOneAndUpdate(
          { school: schoolId, studentId: r.student, date },
          { school: schoolId, studentId: r.student, classId: classDoc._id, date, status: r.status === "holiday" ? "present" : r.status, markedBy: { id: teacher._id, role: "teacher", name: teacher.name } },
          { upsert: true, new: true, setDefaultsOnInsert: true }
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
    const paid = i % 3 !== 0;
    const status = paid ? "paid" : (i % 3 === 0 ? "pending" : "partial");
    const receiptNo = paid ? `DEMO-RCP-${DEMO_YEAR}-${String(i + 1).padStart(4, "0")}` : undefined;
    const filter = { school: schoolId, student: student._id, title: "Annual Tuition Fee" };
    const data = {
      ...filter, feeStructure: structure._id, amount: structure.amount, paidAmount: paid ? structure.amount : (i % 2 ? 12000 : 0),
      dueDate: structure.dueDate, paidDate: paid ? dateOnly((i % 10) + 1) : null, status,
      paymentMode: ["cash", "online", "cheque"][i % 3], receiptNo, remarks: "Demo fee record", collectedBy: teachers[0]._id,
    };
    await FeePayment.findOneAndUpdate(filter, data, { upsert: true, new: true, setDefaultsOnInsert: true });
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

  const scheduled = await firstOrCreate(ScheduledExam, { school: schoolId, title: "Demo Annual Examination" }, {
    school: schoolId, title: "Demo Annual Examination", classId: classes[4]._id, examType: "annual",
    startDate: addDays(dateOnly(0), 20), endDate: addDays(dateOnly(0), 28), description: "Demo annual exam schedule", status: "upcoming",
  });
  for (let i = 0; i < 3; i++) {
    await firstOrCreate(ExamSubject, { examId: scheduled._id, subjectId: subjects[i]._id }, {
      school: schoolId, examId: scheduled._id, subjectId: subjects[i]._id, date: addDays(dateOnly(0), 20 + i * 2), totalMarks: 100, duration: 120,
    });
  }

  for (let i = 0; i < 6; i++) {
    await firstOrCreate(Test, { school: schoolId, title: `Demo Class Test ${i + 1}` }, {
      school: schoolId, title: `Demo Class Test ${i + 1}`, classId: classes[i]._id, subjectId: subjects[i % subjects.length]._id,
      date: addDays(dateOnly(0), i + 1), totalMarks: 25, duration: 45, description: "Demo weekly assessment", status: i < 3 ? "completed" : "upcoming",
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
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const entries = periods.map(([periodNo, startTime, endTime], p) => ({
        periodNo, subject: subjects[(p + d) % subjects.length].name, teacher: teachers[(p + d) % teachers.length]._id,
        startTime, endTime, room: classDoc.room,
      }));
      await Timetable.findOneAndUpdate(
        { school: schoolId, class: classDoc.name, section: classDoc.section, day },
        { school: schoolId, class: classDoc.name, section: classDoc.section, day, periods: entries, academicYear: `${DEMO_YEAR}-${DEMO_YEAR + 1}`, isActive: true },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      for (const entry of entries) {
        await TimetableEntry.findOneAndUpdate(
          { school: schoolId, classId: classDoc._id, day, periodNumber: entry.periodNo },
          { school: schoolId, classId: classDoc._id, teacherId: entry.teacher, day, periodNumber: entry.periodNo, subject: entry.subject, startTime: entry.startTime, endTime: entry.endTime },
          { upsert: true, new: true, setDefaultsOnInsert: true }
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
    school: schoolId, class: classes[4].name, section: classes[4].section, question: "What is 12 x 12?", answer: "144", subject: "Mathematics", points: 10,
    postedBy: teachers[0]._id, responses: [{ student: students[0]._id, answer: "144", isCorrect: true, pointsEarned: 10 }], expiresAt: addDays(dateOnly(0), 1), isActive: true,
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

  console.log("\n=== DEMO SEED COMPLETE ===");
  console.log(`School: ${admin.schoolName}`);
  console.log(`School ID: ${schoolId}`);
  console.log("Demo password for seeded accounts: Demo@123");
  console.log("Teacher: demo.teacher1@example.com");
  console.log("Parent:  demo.parent1@example.com");
  console.log("Student: demo.student1@example.com");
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
