import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";

type RoleKey = "school_admin" | "teacher" | "student" | "parent";
const roleNames: Record<RoleKey, string> = {
  school_admin: "Admin",
  teacher: "Teacher",
  student: "Student",
  parent: "Parent",
};
const apiRole = (role: RoleKey) => role === "school_admin" ? "schooladmin" : role;

export default function ResetPassword() {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { logout } = useAuth();
  const state = location.state as { email?: string; role?: RoleKey } | null;
  const [email, setEmail] = useState(state?.email || "");
  const [role, setRole] = useState<RoleKey>(state?.role && roleNames[state.role] ? state.role : "school_admin");
  const [codeSent, setCodeSent] = useState(Boolean(state?.email && state?.role));
  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const requestCode = async (e?: React.FormEvent | React.MouseEvent<HTMLButtonElement>) => {
    e?.preventDefault();
    setLoading(true);
    try {
      await api.post("/auth/forgot-password", { email: email.trim(), role: apiRole(role) });
      setCodeSent(true);
      toast({ title: "Check your email", description: "If that account has a registered email, a reset code has been sent." });
    } catch (err: any) {
      toast({ title: "Could not send reset code", description: err.response?.data?.message || "Please try again.", variant: "destructive" });
    } finally { setLoading(false); }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: "Passwords do not match", description: "Enter the same new password in both fields.", variant: "destructive" });
      return;
    }
    if (newPassword.length < 10 || !/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      toast({ title: "Choose a stronger password", description: "Use at least 10 characters, including uppercase, lowercase, and a number.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/reset-password", { email: email.trim(), otp: otp.trim(), newPassword, role: apiRole(role) });
      logout();
      toast({ title: "Password changed", description: "Sign in with your new password." });
      navigate("/login", { replace: true });
    } catch (err: any) {
      toast({ title: "Password reset failed", description: err.response?.data?.message || "Check the code and try again.", variant: "destructive" });
    } finally { setLoading(false); }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-6" style={{ background: "linear-gradient(135deg, #FFF5EE 0%, #FFFFFF 50%, #FFF0E6 100%)" }}>
      <section className="w-full max-w-md rounded-2xl border border-[#FFE8D6] bg-white p-7 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl btn-gradient flex items-center justify-center"><GraduationCap className="h-6 w-6 text-white" /></div>
          <div><h1 className="text-xl font-bold font-heading">{codeSent ? "Change password" : "Reset your password"}</h1><p className="text-sm text-muted-foreground">EduFlow account recovery</p></div>
        </div>

        {!codeSent ? (
          <form onSubmit={requestCode} className="space-y-4">
            <p className="text-sm text-muted-foreground">We’ll send a one-time code to the email registered with your account.</p>
            <div className="space-y-1"><label htmlFor="reset-role" className="text-sm font-medium">Account type</label>
              <select id="reset-role" value={role} onChange={e => setRole(e.target.value as RoleKey)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                {Object.entries(roleNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><label htmlFor="reset-email" className="text-sm font-medium">Registered email</label><Input id="reset-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={255} /></div>
            <Button type="submit" className="w-full btn-gradient border-0" disabled={loading}>{loading ? "Sending code…" : "Send reset code"}</Button>
          </form>
        ) : (
          <form onSubmit={changePassword} className="space-y-4">
            <p className="text-sm text-muted-foreground">Enter the code sent to <span className="font-medium text-foreground">{email}</span> and choose a new password.</p>
            <div className="space-y-1"><label htmlFor="reset-otp" className="text-sm font-medium">Email code</label><Input id="reset-otp" inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} required minLength={6} maxLength={6} className="text-center tracking-widest" /></div>
            <div className="space-y-1"><label htmlFor="new-password" className="text-sm font-medium">New password</label><Input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={10} maxLength={100} /></div>
            <div className="space-y-1"><label htmlFor="confirm-password" className="text-sm font-medium">Confirm new password</label><Input id="confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={10} maxLength={100} /></div>
            <p className="text-xs text-muted-foreground">Use at least 10 characters, including uppercase, lowercase, and a number.</p>
            <Button type="submit" className="w-full btn-gradient border-0" disabled={loading}>{loading ? "Changing password…" : "Change password"}</Button>
            <button type="button" onClick={requestCode} className="w-full text-sm text-muted-foreground hover:text-foreground" disabled={loading}>Send a new code</button>
          </form>
        )}

        <Link to="/login" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>
      </section>
    </main>
  );
}
