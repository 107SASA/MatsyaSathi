import { Routes, Route, Navigate } from 'react-router-dom';

import ProtectedLayout from './components/ProtectedLayout.jsx';
import RequirePermission from './components/RequirePermission.jsx';

import LoginPage from './pages/LoginPage.jsx';
import DashboardHome from './pages/DashboardHome.jsx';
import FarmersPage from './pages/FarmersPage.jsx';
import DoctorsPage from './pages/DoctorsPage.jsx';
import CategoriesPage from './pages/CategoriesPage.jsx';
import EnquiriesPage from './pages/EnquiriesPage.jsx';
import TutorialsPage from './pages/TutorialsPage.jsx';
import InboxPage from './pages/InboxPage.jsx';
import NotificationsPage from './pages/NotificationsPage.jsx';
import BroadcastsPage from './pages/BroadcastsPage.jsx';
import AlertsPage from './pages/AlertsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import AdminManagementPage from './pages/AdminManagementPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedLayout />}>
        <Route
          index
          element={
            <RequirePermission module="dashboard">
              <DashboardHome />
            </RequirePermission>
          }
        />
        <Route
          path="farmers"
          element={
            <RequirePermission module="farmers">
              <FarmersPage />
            </RequirePermission>
          }
        />
        <Route
          path="doctors"
          element={
            <RequirePermission module="doctors">
              <DoctorsPage />
            </RequirePermission>
          }
        />
        <Route
          path="categories"
          element={
            <RequirePermission module="categories">
              <CategoriesPage />
            </RequirePermission>
          }
        />
        <Route
          path="enquiries"
          element={
            <RequirePermission module="enquiries">
              <EnquiriesPage />
            </RequirePermission>
          }
        />
        <Route
          path="inbox"
          element={
            <RequirePermission module="inbox">
              <InboxPage />
            </RequirePermission>
          }
        />
        <Route
          path="broadcasts"
          element={
            <RequirePermission module="broadcasts">
              <BroadcastsPage />
            </RequirePermission>
          }
        />
        <Route
          path="tutorials"
          element={
            <RequirePermission module="tutorials">
              <TutorialsPage />
            </RequirePermission>
          }
        />
        <Route
          path="notifications"
          element={
            <RequirePermission module="notifications">
              <NotificationsPage />
            </RequirePermission>
          }
        />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route
          path="reports"
          element={
            <RequirePermission module="reports">
              <ReportsPage />
            </RequirePermission>
          }
        />
        <Route
          path="admin-users"
          element={
            <RequirePermission module="admin-users">
              <AdminManagementPage />
            </RequirePermission>
          }
        />
        <Route path="admin-roles" element={<Navigate to="/admin-users?tab=roles" replace />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
