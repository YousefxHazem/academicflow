import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import TeacherHome from './pages/teacher/TeacherHome';
import Generate from './pages/teacher/Generate';
import { Library, LibraryItem } from './pages/teacher/Library';
import Ask from './pages/teacher/Ask';
import Attendance from './pages/teacher/Attendance';
import Leave from './pages/teacher/Leave';
import Problems from './pages/teacher/Problems';
import { CourseDetail, Courses } from './pages/teacher/Courses';
import Calendar from './pages/teacher/Calendar';
import Inbox from './pages/teacher/Inbox';
import Templates from './pages/Templates';
import AdminTimetables from './pages/admin/AdminTimetables';
import AdminPlans from './pages/admin/AdminPlans';
import AdminMessages from './pages/admin/AdminMessages';
import AdminHome from './pages/admin/AdminHome';
import AdminAttendance from './pages/admin/AdminAttendance';
import AdminLeave from './pages/admin/AdminLeave';
import AdminProblems from './pages/admin/AdminProblems';
import AdminResources from './pages/admin/AdminResources';
import AdminTeachers from './pages/admin/AdminTeachers';
import AdminSettings from './pages/admin/AdminSettings';
import MinistryHome from './pages/ministry/MinistryHome';
import MinistryResources from './pages/ministry/MinistryResources';

function RoleRoute({ role }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={`/${user.role}`} replace />;
  return <Layout />;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center muted">Loading…</div>;
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={`/${user.role}`} replace /> : <Login />} />
      <Route path="/teacher" element={<RoleRoute role="teacher" />}>
        <Route index element={<TeacherHome />} />
        <Route path="generate" element={<Generate />} />
        <Route path="library" element={<Library />} />
        <Route path="library/:id" element={<LibraryItem />} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="leave" element={<Leave />} />
        <Route path="problems" element={<Problems />} />
        <Route path="courses" element={<Courses />} />
        <Route path="courses/:id" element={<CourseDetail />} />
        <Route path="calendar" element={<Calendar />} />
        <Route path="inbox" element={<Inbox />} />
        <Route path="templates" element={<Templates />} />
        <Route path="ask" element={<Ask />} />
      </Route>
      <Route path="/admin" element={<RoleRoute role="admin" />}>
        <Route index element={<AdminHome />} />
        <Route path="attendance" element={<AdminAttendance />} />
        <Route path="leave" element={<AdminLeave />} />
        <Route path="problems" element={<AdminProblems />} />
        <Route path="resources" element={<AdminResources />} />
        <Route path="teachers" element={<AdminTeachers />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="timetables" element={<AdminTimetables />} />
        <Route path="plans" element={<AdminPlans />} />
        <Route path="messages" element={<AdminMessages />} />
        <Route path="templates" element={<Templates />} />
      </Route>
      <Route path="/ministry" element={<RoleRoute role="ministry" />}>
        <Route index element={<MinistryHome />} />
        <Route path="resources" element={<MinistryResources />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? `/${user.role}` : '/login'} replace />} />
    </Routes>
  );
}
