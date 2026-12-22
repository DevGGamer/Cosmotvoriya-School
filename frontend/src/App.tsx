import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ScrollToTop from "./components/ScrollToTop";
import Index from "./pages/Index";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import CourseDetail from "./pages/CourseDetail";
import Privacy from "./pages/legal/Privacy";
import Consent from "./pages/legal/Consent";
import Offer from "./pages/legal/Offer";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./contexts/AuthContext";
import { DarkThemeProvider } from "./contexts/ThemeContext";
import { MotionConfig } from "framer-motion";

// Dashboard pages
import Dashboard from "./pages/dashboard/Dashboard";
import MyCourses from "./pages/dashboard/MyCourses";
import CurrentCourse from "./pages/dashboard/CurrentCourse";
import ProgressPage from "./pages/dashboard/ProgressPage";
import Schedule from "./pages/dashboard/Schedule";
import MyProjects from "./pages/dashboard/MyProjects";
import Profile from "./pages/dashboard/Profile";
import VideoLesson from "./pages/dashboard/VideoLesson";
import LessonGuide from "./pages/dashboard/LessonGuide";
import AssignmentView from "./pages/dashboard/AssignmentView";
import AssignmentSubmit from "./pages/dashboard/AssignmentSubmit";
import AssignmentFeedback from "./pages/dashboard/AssignmentFeedback";
import Achievements from "./pages/dashboard/Achievements";
import AchievementsAdmin from "./pages/dashboard/AchievementsAdmin";
import AdminPanel from "./pages/dashboard/AdminPanel";
import MethodologistPanel from "./pages/dashboard/MethodologistPanel";
import CourseBuilder from "./pages/dashboard/CourseBuilder";
import LeadsInbox from "./pages/dashboard/LeadsInbox";
import Clients from "./pages/dashboard/Clients";
import ClientCard from "./pages/dashboard/ClientCard";
import Analytics from "./pages/dashboard/Analytics";
import ManagerCourses from "./pages/dashboard/ManagerCourses";
import ReviewSubmissions from "./pages/dashboard/ReviewSubmissions";
import TeacherTrials from "./pages/dashboard/TeacherTrials";
import ParentChildren from "./pages/dashboard/ParentChildren";
import ParentChildCard from "./pages/dashboard/ParentChildCard";
import TeacherStudents from "./pages/dashboard/TeacherStudents";
import Shop from "./pages/dashboard/Shop";
import ShopAdmin from "./pages/dashboard/ShopAdmin";
import Moderation from "./pages/dashboard/Moderation";
import PlatformFeedback from "./pages/dashboard/PlatformFeedback";

const queryClient = new QueryClient();

const P = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute>{children}</ProtectedRoute>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <DarkThemeProvider>
    <MotionConfig reducedMotion="user">
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ScrollToTop />
        <AuthProvider>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<Index />} />
          <Route path="/login" element={<Login />} />
          <Route path="/course/:courseSlug" element={<CourseDetail />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/consent" element={<Consent />} />
          <Route path="/offer" element={<Offer />} />

          {/* Protected dashboard routes */}
          <Route path="/dashboard" element={<P><Dashboard /></P>} />
          <Route path="/dashboard/profile" element={<P><Profile /></P>} />
          <Route path="/dashboard/schedule" element={<P><Schedule /></P>} />
          <Route path="/dashboard/courses" element={<P><MyCourses /></P>} />
          <Route path="/dashboard/courses/:courseId" element={<P><CurrentCourse /></P>} />
          <Route path="/dashboard/courses/:courseId/lesson/:lessonId" element={<P><VideoLesson /></P>} />
          <Route path="/dashboard/courses/:courseId/lesson/:lessonId/guide" element={
            <ProtectedRoute allowedRoles={["teacher", "methodologist", "admin"]}>
              <LessonGuide />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/courses/:courseId/assignment/:assignmentId" element={<P><AssignmentView /></P>} />
          <Route path="/dashboard/courses/:courseId/assignment/:assignmentId/submit" element={<P><AssignmentSubmit /></P>} />
          <Route path="/dashboard/courses/:courseId/assignment/:assignmentId/feedback" element={<P><AssignmentFeedback /></P>} />
          <Route path="/dashboard/progress" element={<P><ProgressPage /></P>} />
          <Route path="/dashboard/projects" element={<P><MyProjects /></P>} />
          <Route path="/dashboard/achievements" element={<P><Achievements /></P>} />

          {/* Admin-only routes */}
          <Route path="/dashboard/achievements-admin" element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AchievementsAdmin />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/admin" element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminPanel />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/methodologist" element={
            <ProtectedRoute allowedRoles={["admin", "methodologist"]}>
              <MethodologistPanel />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/course-builder/:courseId" element={
            <ProtectedRoute allowedRoles={["admin", "methodologist"]}>
              <CourseBuilder />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/leads" element={
            <ProtectedRoute allowedRoles={["admin", "manager"]}>
              <LeadsInbox />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/clients" element={
            <ProtectedRoute allowedRoles={["admin", "manager"]}>
              <Clients />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/clients/:id" element={
            <ProtectedRoute allowedRoles={["admin", "manager"]}>
              <ClientCard />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/analytics" element={
            <ProtectedRoute allowedRoles={["admin", "manager"]}>
              <Analytics />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/catalog" element={
            <ProtectedRoute allowedRoles={["admin", "manager"]}>
              <ManagerCourses />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/review" element={
            <ProtectedRoute allowedRoles={["admin", "teacher"]}>
              <ReviewSubmissions />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/trials" element={
            <ProtectedRoute allowedRoles={["admin", "teacher"]}>
              <TeacherTrials />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/my-students" element={
            <ProtectedRoute allowedRoles={["admin", "teacher"]}>
              <TeacherStudents />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/shop" element={<P><Shop /></P>} />
          <Route path="/dashboard/moderation" element={
            <ProtectedRoute allowedRoles={["admin", "methodologist", "manager"]}>
              <Moderation />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/platform-feedback" element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <PlatformFeedback />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/shop-admin" element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <ShopAdmin />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/children" element={
            <ProtectedRoute allowedRoles={["parent"]}>
              <ParentChildren />
            </ProtectedRoute>
          } />
          <Route path="/dashboard/children/:id" element={
            <ProtectedRoute allowedRoles={["parent"]}>
              <ParentChildCard />
            </ProtectedRoute>
          } />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
    </MotionConfig>
    </DarkThemeProvider>
  </QueryClientProvider>
);

export default App;
