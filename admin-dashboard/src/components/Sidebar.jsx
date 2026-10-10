import { NavLink } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { canAccess, navModuleKey } from '../auth/permissions.js';
import { NAV_ITEMS } from '../nav.js';
import Icon from './Icon.jsx';

export default function Sidebar() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((i) => canAccess(user, i.module ?? navModuleKey(i.path)));

  return (
    <aside className="fixed left-0 top-0 z-40 flex h-full w-sidebar-width flex-col border-r border-outline-variant bg-surface-container-lowest py-lg shadow-sm">
      <div className="mb-lg flex items-center gap-3 px-lg">
        <img
          src={`${import.meta.env.BASE_URL}logo.png`}
          alt=""
          className="h-10 w-10 rounded-lg bg-white object-contain p-0.5"
        />
        <div className="leading-tight">
          <p className="text-headline-md font-bold text-primary" style={{ fontSize: 20 }}>
            Matsya Sathi
          </p>
          <p className="text-label-md text-on-surface-variant">Admin Console</p>
        </div>
      </div>

      <nav className="custom-scrollbar flex-1 space-y-1 overflow-y-auto px-2">
        {items.map((item) => (
          <NavLink
            key={item.path || 'dashboard'}
            to={`/${item.path}`}
            end={item.end}
            className={({ isActive }) =>
              [
                'mx-2 flex items-center gap-3 rounded-full px-4 py-3 text-label-lg font-medium transition-colors',
                isActive
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-on-surface-variant hover:bg-surface-container-high',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon name={item.icon} filled={isActive} />
                {item.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
