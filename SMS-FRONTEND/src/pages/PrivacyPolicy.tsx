import { Link } from "react-router-dom";

const sections = [
  {
    title: "Information handled by the service",
    body: "Depending on how a school uses the system, this may include names, contact details, school and class information, attendance, academic records, fee records, account credentials, and information submitted through school features. Passwords are stored as hashes. Users should not enter information that is unnecessary for the school service.",
  },
  {
    title: "How information is used",
    body: "The system uses information to provide school management features, authenticate accounts, manage attendance and academic records, communicate important notices, deliver account verification and password reset messages, and maintain the security and operation of the service.",
  },
  {
    title: "School records and children",
    body: "Schools and their authorized staff are responsible for deciding what student and parent information they enter and for obtaining any permissions required for its use. The service is intended to support school operations; it is not a public directory of students. Contact the relevant school to ask about a student record or exercise a request concerning information managed by that school.",
  },
  {
    title: "Service providers and sharing",
    body: "Information is not sold. It may be processed by the hosting, database, email delivery, file storage, or AI providers configured for the service, only as needed to operate the features being used. Email providers receive the recipient address and message content needed to deliver a message. AI features may process the prompt and relevant context supplied to them. Schools should avoid sending unnecessary personal or sensitive information to AI features.",
  },
  {
    title: "Retention and security",
    body: "Information is retained while needed to provide the service and support school operations. Retention and deletion requests for school records should be directed to the school administrator. Reasonable technical and organizational safeguards are used, but no internet service can guarantee absolute security.",
  },
  {
    title: "Your choices and contact",
    body: "For access, correction, or deletion of information held for a school, contact that school's administrator. For questions about operation of this software or this policy, contact the service operator using the contact details provided during onboarding.",
  },
];

export default function PrivacyPolicy() {
  return (
    <main className="min-h-screen bg-background px-4 py-10 sm:py-16">
      <article className="mx-auto max-w-3xl rounded-2xl border border-[#FFE8D6] bg-white p-6 shadow-sm sm:p-10">
        <Link to="/login" className="text-sm font-medium text-primary hover:underline">← Back to sign in</Link>
        <p className="mt-8 text-sm font-semibold uppercase tracking-wider text-primary">EduFlow School Management System</p>
        <h1 className="mt-2 text-3xl">Privacy Policy</h1>
        <p className="mt-3 text-sm text-muted-foreground">Last updated: December 23, 2026</p>
        <p className="mt-6 leading-7 text-muted-foreground">
          This policy describes how the school management software handles information when schools, administrators, teachers, students, and parents use it. A school may provide additional notices that apply to its own use of the system.
        </p>
        <div className="mt-8 space-y-7">
          {sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg">{section.title}</h2>
              <p className="mt-2 leading-7 text-muted-foreground">{section.body}</p>
            </section>
          ))}
        </div>
        <p className="mt-8 border-t border-border pt-5 text-sm leading-6 text-muted-foreground">
          This is a general service privacy notice. Each school should review it and provide any additional notices required for its location, students, and practices before using the system with real personal information.
        </p>
      </article>
    </main>
  );
}
