import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { NAV_ITEMS } from '../nav.js';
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

  const section = location.pathname.split('/')[1] ?? '';
  const fullBleed = NAV_ITEMS.some((item) => item.path === section && item.layout === 'full');

  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <TopBar />
      {fullBleed ? (
        // Split-pane pages own their scrolling: exactly the viewport under the
        // TopBar. Padding, not margin: a top margin here collapses through the
        // min-h-screen wrapper and makes the whole window scroll by 4rem.
        <main className="ml-sidebar-width box-border h-screen overflow-hidden pt-16">
          <Outlet />
        </main>
      ) : (
        <main className="ml-sidebar-width mt-16 p-md md:p-xl">
          <div className="mx-auto max-w-container-max">
            <Outlet />
          </div>
        </main>
      )}
    </div>
  );
}
