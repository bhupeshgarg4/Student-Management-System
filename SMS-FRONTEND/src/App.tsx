import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { PermissionsProvider } from "@/contexts/PermissionsContext";
import Login from "./pages/Login";
import ResetPassword from "./pages/ResetPassword";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import RoleDashboard from "./pages/RoleDashboard";
import Students from "./pages/Students";
import StudentProfile from "./pages/StudentProfile";
import Teachers from "./pages/Teachers";
import Classes from "./pages/Classes";
import Attendance from "./pages/Attendance";
import Fees from "./pages/Fees";
import Notices from "./pages/Notices";
import Homework from "./pages/Homework";
import Reports from "./pages/Reports";
import SettingsPage from "./pages/SettingsPage";
import ProgressPage from "./pages/ProgressPage";
import CommunicationPage from "./pages/CommunicationPage";
import LibraryPage from "./pages/LibraryPage";
import Timetable from "./pages/Timetable";
import AiPage from "./pages/AiPage";
import RolesPermissions from "./pages/RolesPermissions";
import SubjectClassAssignment from "./pages/SubjectClassAssignment";
import TestExamPage from "./pages/TestExamPage";
import StudentExamsPage from "./pages/StudentExamsPage";
import ParentFeesPage from "./pages/ParentFeesPage";
import ParentResultsPage from "./pages/ParentResultsPage";
import ParentAttendancePage from "./pages/ParentAttendancePage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

function ProtectedRoute({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: string[] }) {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user?.role || "")) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { isAuthenticated } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/privacy-policy" element={<PrivacyPolicy />} />
      <Route path="/" element={<ProtectedRoute><RoleDashboard /></ProtectedRoute>} />
      <Route path="/students" element={<ProtectedRoute allowedRoles={["school_admin"]}><Students /></ProtectedRoute>} />
      <Route path="/students/:id" element={<ProtectedRoute allowedRoles={["school_admin"]}><StudentProfile /></ProtectedRoute>} />
      <Route path="/teachers" element={<ProtectedRoute allowedRoles={["school_admin"]}><Teachers /></ProtectedRoute>} />
      <Route path="/classes" element={<ProtectedRoute allowedRoles={["school_admin"]}><Classes /></ProtectedRoute>} />
      <Route path="/attendance" element={<ProtectedRoute allowedRoles={["school_admin", "teacher", "student"]}><Attendance /></ProtectedRoute>} />
      <Route path="/exams" element={<Navigate to="/test-exams" replace />} />
      <Route path="/fees" element={<ProtectedRoute allowedRoles={["school_admin"]}><Fees /></ProtectedRoute>} />
      <Route path="/notices" element={<ProtectedRoute><Notices /></ProtectedRoute>} />
      <Route path="/homework" element={<ProtectedRoute allowedRoles={["school_admin", "teacher", "student"]}><Homework /></ProtectedRoute>} />
      <Route path="/reports" element={<ProtectedRoute allowedRoles={["school_admin", "student"]}><Reports /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute allowedRoles={["school_admin"]}><SettingsPage /></ProtectedRoute>} />
      <Route path="/progress" element={<ProtectedRoute><ProgressPage /></ProtectedRoute>} />
      <Route path="/communication" element={<ProtectedRoute><CommunicationPage /></ProtectedRoute>} />
      <Route path="/library" element={<ProtectedRoute allowedRoles={["school_admin", "teacher", "student"]}><LibraryPage /></ProtectedRoute>} />
      <Route path="/timetable" element={<ProtectedRoute allowedRoles={["school_admin", "teacher", "student"]}><Timetable /></ProtectedRoute>} />
      <Route path="/ai" element={<ProtectedRoute allowedRoles={["school_admin", "teacher", "student"]}><AiPage /></ProtectedRoute>} />
      <Route path="/roles-permissions" element={<ProtectedRoute allowedRoles={["school_admin"]}><RolesPermissions /></ProtectedRoute>} />
      <Route path="/subject-class" element={<ProtectedRoute allowedRoles={["school_admin"]}><SubjectClassAssignment /></ProtectedRoute>} />
      <Route path="/test-exams" element={<ProtectedRoute allowedRoles={["school_admin", "teacher"]}><TestExamPage /></ProtectedRoute>} />
      <Route path="/student-exams" element={<ProtectedRoute allowedRoles={["student"]}><StudentExamsPage /></ProtectedRoute>} />
      <Route path="/parent-fees"        element={<ProtectedRoute allowedRoles={["parent"]}><ParentFeesPage /></ProtectedRoute>} />
      <Route path="/parent-results"     element={<ProtectedRoute allowedRoles={["parent"]}><ParentResultsPage /></ProtectedRoute>} />
      <Route path="/parent-attendance"  element={<ProtectedRoute allowedRoles={["parent"]}><ParentAttendancePage /></ProtectedRoute>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
        <PermissionsProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </PermissionsProvider>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
