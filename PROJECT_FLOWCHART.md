# School Management System: Project Flowcharts

These diagrams summarize the code currently in `SMS-FRONTEND` and `SMS-BACKEND`. The system has a React/Vite browser client, an Express/Socket.IO API, MongoDB via Mongoose, and optional integrations for email, AI, and Cloudinary uploads.

## 1. Application and request flow

```mermaid
flowchart LR
  Browser[React + TypeScript + Vite<br/>port 8080] --> Router[React Router]
  Router --> AuthUI[AuthContext<br/>token and user in localStorage]
  AuthUI -->|Axios with Bearer token| API[Express API<br/>port 5000]
  Browser <-->|Socket.IO chat events| API
  API --> Rate[Global request limit]
  Rate --> CORS[CORS, JSON, uploads middleware]
  CORS --> AuthMW[JWT authentication and role/permission checks]
  AuthMW --> Routes[Feature route modules]
  Routes --> Controllers[Controllers: validate, authorize, perform operations]
  Controllers --> Models[Mongoose models]
  Models <--> DB[(MongoDB Atlas/local MongoDB)]
  Controllers --> Mail[SMTP email: OTPs and account credentials]
  Controllers --> Groq[Groq AI features]
  Controllers --> Cloud[Cloudinary file storage]
```

## 2. Login, signup, and access flow

```mermaid
flowchart TD
  Start[Open app] --> Login[Login page: choose role and enter credentials]
  Login --> Role{Selected role}
  Role -->|Admin| AdminLogin[POST /api/auth/admin/login by email]
  Role -->|Teacher| TeacherLogin[POST /api/auth/teacher/login by email]
  Role -->|Student| StudentLogin[POST /api/auth/student/login by student ID]
  Role -->|Parent| ParentLogin[POST /api/auth/parent/login by email]
  AdminLogin --> Check[Backend checks password, verification and active status]
  TeacherLogin --> Check
  StudentLogin --> Check
  ParentLogin --> Check
  Check -->|Valid| Token[Return JWT and user details]
  Token --> Store[Save token and user in localStorage]
  Store --> Home[Protected route / role dashboard]
  Check -->|Invalid| Failure[Show login error]
  Login --> Forgot[Forgot password: request OTP then reset password]
  Login --> Signup[School signup: school/admin details and password]
  Signup --> OTP[Email OTP verification]
  OTP -->|Verified| Token
  OTP -->|Invalid/expired| Failure
  Home --> Request[API request carries JWT]
  Request --> Verify{JWT and role/permission allowed?}
  Verify -->|Yes| Feature[Run requested feature]
  Verify -->|No or expired| Denied[Reject request; expired session returns to login]
```

Login endpoints share an in-memory limit of 8 authentication requests per IP per 15 minutes. The frontend must send the selected role to avoid trying multiple login endpoints in sequence.

## 3. Role dashboards and feature areas

```mermaid
flowchart TD
  Home[Authenticated user] --> Role{Role}
  Role -->|School admin| Admin[Admin dashboard]
  Role -->|Teacher| Teacher[Teacher dashboard]
  Role -->|Student| Student[Student dashboard]
  Role -->|Parent| Parent[Parent dashboard]
  Admin --> Manage[School operations]
  Manage --> People[Students, teachers, classes]
  Manage --> Academics[Attendance, subjects, timetable, tests/exams/results, homework]
  Manage --> Finance[Fee structures, payments, concessions, analytics]
  Manage --> Ops[Notices, library/study materials, transport, events, documents]
  Manage --> Config[Profile/settings, roles and teacher permissions]
  Teacher --> Teach[Assigned classes and students]
  Teach --> TFeatures[Attendance, homework, exams/marks, notices, timetable, study materials]
  Student --> Learn[Learning and self-service]
  Learn --> SFeatures[Attendance, fees, exams/results, progress, homework, timetable, AI, gamification]
  Parent --> Family[Linked child information]
  Family --> PFeatures[Dashboard, attendance, fees, results, notices, communication]
  Admin --> Shared[Shared modules: reports, communication, AI insights, search]
  Teacher --> Shared
  Student --> Shared
  Parent --> Shared
  Shared --> Chat[REST chat history + Socket.IO real-time messaging]
  Shared --> AI[AI assistant, quiz/summary, lesson plans, risk/fee insights]
```

## 4. Add student workflow

```mermaid
flowchart LR
  Admin[Admin signed in] --> Students[Students screen]
  Students --> Form[Add Student form]
  Form --> Data[Name, email, class; optional roll number and parent/contact/address details]
  Data --> Submit[POST /api/admin/students with JWT]
  Submit --> Guard[JWT + schooladmin role guard]
  Guard --> Controller[Admin student controller validates and creates records]
  Controller --> DB[(MongoDB: student and linked parent data)]
  Controller --> Email[Optional credential email]
  DB --> Refresh[Return success and refresh student list]
  Guard -->|Unauthorized/forbidden| Error[Show API error]
```

The current UI's student screen is protected by authentication; the backend's student creation route is admin-only. Teachers have a separate student creation endpoint subject to teacher permissions.

## 5. Backend feature catalogue

| Feature area | Main capabilities represented in routes/controllers |
|---|---|
| Authentication | School signup and OTP verification, role logins, password reset/change, profile |
| School administration | School profile/stats, student and teacher CRUD, classes, teacher assignment/permissions |
| Academic records | Subjects/assignments, attendance, exams/results, scheduled exams/tests, progress/report cards |
| Student work | Homework, study materials, notices, timetable and periods |
| Finance | Fee structures, collections/payments, pending fees, concessions, analytics |
| Student services | Library, transport, events, documents/certificates, dashboard reports |
| AI and engagement | Study assistant, quiz/summary/tips, lesson plans and insights, badges/challenges/mood/leaderboard |
| Communication | Contacts/conversations/messages over REST; real-time chat, typing/read/online events via Socket.IO |
| Cross-cutting | School-scoped MongoDB data, JWT authentication, role restrictions, teacher permission checks, rate limits |

## 6. Important implementation observations

- The frontend has protected routes, but most role enforcement happens on the backend. A user being authenticated does not imply every feature is permitted.
- Frontend API calls are hard-coded to `http://localhost:5000/api`; the Vite development server is configured for port `8080`.
- The backend starts listening and then connects to MongoDB. A database connection error terminates the process.
- Email OTP, AI, and Cloudinary features depend on credentials in `SMS-BACKEND/.env`; basic local application startup needs a working MongoDB connection and JWT secret.
- `SMS-BACKEND/README.md` describes the API and `SEED_README.md` documents the demo seeder. `seed.js` uses a pre-existing admin if present, so its demo password should not be assumed to be that existing admin's password.
