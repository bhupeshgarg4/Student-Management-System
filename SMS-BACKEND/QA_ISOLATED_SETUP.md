# Isolated QA school

`qa-setup.js` creates the `EduFlow QA Academy` fixture in a separate MongoDB database, then seeds the school with test data. It does not change the database named in the original `MONGO_URI`; `QA_DB_NAME` must name a different database. The test admin is marked verified inside this isolated database so the app can be exercised without changing the real email verification flow.

From `SMS-BACKEND` in PowerShell, choose a unique test password (at least 16 characters):

```powershell
$env:QA_SETUP_APPROVED = "YES"
$env:QA_DB_NAME = "eduflow_qa_codex"
$env:QA_ADMIN_EMAIL = "qa.admin@example.com"
$env:QA_ADMIN_PASSWORD = "choose-a-unique-qa-password"
$env:QA_SEED_TEACHERS = "20"
$env:QA_SEED_STUDENTS = "100"
node qa-setup.js
```

This creates 20 teachers, 100 students, 100 parents, six classes, attendance history, fee records, exams and results, homework, notices, study material, timetable data, library and transport data, events, permissions, badges, challenges, and a chat fixture. All seeded teacher, parent, and student accounts use `QA_ADMIN_PASSWORD`.

Start the QA API separately from the normal API:

```powershell
$env:QA_SETUP_APPROVED = "YES"
$env:QA_DB_NAME = "eduflow_qa_codex"
node qa-server.js
```

The QA API listens on port 5001 and allows the frontend origin `http://localhost:8081`. The normal server remains on its existing database and port.

Login identifiers:

- Admin: `qa.admin@example.com`
- Teacher: `qa.teacher001@example.com`
- Parent: `qa.parent001@example.com`
- Student: `QAS-<current-year>-0001`

Use the test password chosen for `QA_ADMIN_PASSWORD`. The QA database, pre-verified admin, and all generated identities are fixtures for testing only.
