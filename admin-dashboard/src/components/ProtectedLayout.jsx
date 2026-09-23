import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';

/**
 * Auth gate + MD3 shell for the whole dashboard. Unauthenticated users are sent
 * to /login (remembering where they were headed).
 */
export default function ProtectedLayout() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="grid h-full place-items-center text-body-md text-on-surface-variant">
        Loading…
      </div>
    );
  }

  if (status === 'anon') {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <TopBar />
      <main className="ml-sidebar-width mt-16 p-md md:p-xl">
        <div className="mx-auto max-w-container-max">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
