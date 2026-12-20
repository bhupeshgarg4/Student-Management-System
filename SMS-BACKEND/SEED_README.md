# Isolated QA data

`qa-seed.js` adds repeatable demo data only to the verified school named by `SEED_ADMIN_EMAIL`. It refuses to choose a school automatically, use an implicit database, or reuse generated identities already owned by another school.

It creates 20 teachers, 100 students, 100 parents, six classes, attendance history, fee records, exams and results, homework, notices, study material, timetables, events, library and transport examples, permissions, badges, and a sample chat. Counts can be changed with `SEED_TEACHERS` (1–100) and `SEED_STUDENTS` (6–1000).

Run from `SMS-BACKEND` in PowerShell after verifying the school signup email:

```powershell
$env:SEED_ADMIN_EMAIL = "your-verified-school-admin@example.com"
$env:SEED_EMAIL_PREFIX = "qa"
$env:SEED_PREFIX = "QA"
$env:SEED_TEACHERS = "20"
$env:SEED_STUDENTS = "100"
$env:SEED_PASSWORD = "use-a-unique-password-of-at-least-16-characters"
npm run seed:qa
Remove-Item Env:SEED_ADMIN_EMAIL, Env:SEED_EMAIL_PREFIX, Env:SEED_PREFIX, Env:SEED_TEACHERS, Env:SEED_STUDENTS, Env:SEED_PASSWORD
```

The database connection comes from `MONGO_URI` in `.env`; the script exits if it is missing. It does not print the password. All seeded teacher, parent, and student logins use the supplied `SEED_PASSWORD`. The sample login identifiers are:

- Teacher: `qa.teacher001@example.com`
- Parent: `qa.parent001@example.com`
- Student: `QA-<current-year>-0001`

Use a unique email and ID prefix if a QA fixture with the default prefixes already belongs to another school. The original `seed.js` is a separate legacy script and is not used by `seed:qa`.
