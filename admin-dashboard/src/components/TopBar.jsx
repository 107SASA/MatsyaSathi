import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { formatRelativeTime, initials } from '../lib/format.js';
import { ALERT_META } from '../lib/adminAlerts.js';
import Icon from './Icon.jsx';

export default function TopBar() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef(null);

  const loadUnread = useCallback(async () => {
    try {
      const { data } = await api.get('/admin-alerts/unread-count');
      setUnread(data.unreadCount ?? 0);
    } catch {
      /* ignore */
    }
  }, []);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin-alerts', { params: { page: 1, pageSize: 8 } });
      setAlerts(data.items ?? []);
      if (data.unreadCount != null) setUnread(data.unreadCount);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUnread();
    const ms = user?.autoRefresh === false ? null : 30_000;
    if (!ms) return undefined;
    const t = setInterval(loadUnread, ms);
    return () => clearInterval(t);
  }, [loadUnread, user?.autoRefresh]);

  useEffect(() => {
    const onClick = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const togglePanel = () => {
    const next = !open;
    setOpen(next);
    if (next) loadAlerts();
  };

  const openAlert = async (alert) => {
    setOpen(false);
    if (!alert.read) {
      try {
        await api.post(`/admin-alerts/${alert.id}/read`);
        setUnread((n) => Math.max(0, n - 1));
      } catch {
        /* still navigate */
      }
    }
    navigate(alert.linkPath || '/alerts');
  };

  const displayName = user?.name?.trim() || user?.userId;

  return (
    <header className="fixed right-0 top-0 z-30 flex h-16 w-[calc(100%-280px)] items-center justify-between border-b border-outline-variant bg-surface px-xl">
      <div className="relative hidden w-72 items-center md:flex">
        <Icon
          name="search"
          size={18}
          className="pointer-events-none absolute left-3 text-on-surface-variant"
        />
        <input
          type="text"
          placeholder="Search…"
          className="w-full rounded-full border border-outline-variant bg-surface-container-lowest py-1.5 pl-10 pr-4 text-body-md text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.currentTarget.value.trim()) {
              navigate(`/farmers?q=${encodeURIComponent(e.currentTarget.value.trim())}`);
            }
          }}
        />
      </div>

      <div className="ml-auto flex items-center gap-4">
        <div className="relative" ref={panelRef}>
          <button
            type="button"
            onClick={togglePanel}
            className="relative grid h-10 w-10 place-items-center rounded-full text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-primary"
            aria-label="Admin notifications"
            aria-expanded={open}
          >
            <Icon name="notifications" filled={unread > 0} />
            {unread > 0 && (
              <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-error px-1 text-[10px] font-semibold leading-none text-on-error">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>

          {open && (
            <div className="absolute right-0 mt-2 w-[380px] overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-lg">
              <div className="flex items-center justify-between border-b border-outline-variant px-4 py-3">
                <p className="text-title-md text-on-surface">Notifications</p>
                <Link
                  to="/alerts"
                  onClick={() => setOpen(false)}
                  className="text-label-md text-primary hover:underline"
                >
                  See all
                </Link>
              </div>
              <div className="custom-scrollbar max-h-[420px] overflow-y-auto">
                {loading && alerts.length === 0 ? (
                  <p className="px-4 py-8 text-center text-body-md text-on-surface-variant">
                    Loading…
                  </p>
                ) : alerts.length === 0 ? (
                  <p className="px-4 py-8 text-center text-body-md text-on-surface-variant">
                    No notifications yet.
                  </p>
                ) : (
                  <ul>
                    {alerts.map((alert) => {
                      const meta = ALERT_META[alert.type] ?? ALERT_META.SYSTEM;
                      return (
                        <li key={alert.id}>
                          <button
                            type="button"
                            onClick={() => openAlert(alert)}
                            className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-container-low ${
                              alert.read ? '' : 'bg-primary-fixed/30'
                            }`}
                          >
                            <span
                              className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${meta.tone}`}
                            >
                              <Icon name={meta.icon} size={18} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-body-md font-medium text-on-surface">
                                {alert.title}
                              </span>
                              <span className="mt-0.5 line-clamp-2 block text-label-md text-on-surface-variant">
                                {alert.body}
                              </span>
                              <span className="mt-1 block text-label-md text-on-surface-variant">
                                {formatRelativeTime(alert.createdAt)}
                              </span>
                            </span>
                            {!alert.read && (
                              <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        <Link
          to="/profile"
          className="grid h-8 w-8 place-items-center overflow-hidden rounded-full border border-outline-variant bg-primary-container text-label-md font-semibold text-on-primary-container"
          aria-label="Admin profile"
          title={displayName}
        >
          {initials(displayName)}
        </Link>
      </div>
    </header>
  );
}
