import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { formatDateTime } from '../lib/format.js';
import { ALERT_META, ALERT_TYPES } from '../lib/adminAlerts.js';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { SelectField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

export default function AlertsPage() {
  const navigate = useNavigate();
  const [type, setType] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const p = { page, pageSize: 20 };
    if (type) p.type = type;
    if (unreadOnly) p.unread = true;
    return p;
  }, [type, unreadOnly, page]);

  const { items, meta, data, loading, error, refetch } = useList('/admin-alerts', params);

  const openAlert = async (alert) => {
    if (!alert.read) {
      try {
        await api.post(`/admin-alerts/${alert.id}/read`);
      } catch {
        /* still navigate */
      }
    }
    navigate(alert.linkPath || '/alerts');
    refetch();
  };

  const markAll = async () => {
    await api.post('/admin-alerts/read-all');
    refetch();
  };

  return (
    <div>
      <PageHeader
        title="Admin Notifications"
        description="Consultations, registrations, uploads, reported issues, and system alerts."
      >
        <Button variant="secondary" icon="done_all" onClick={markAll}>
          Mark all read
        </Button>
      </PageHeader>

      <div className="mb-md flex flex-wrap items-center gap-3">
        <SelectField
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All types</option>
          {ALERT_TYPES.map((t) => (
            <option key={t} value={t}>
              {ALERT_META[t].label}
            </option>
          ))}
        </SelectField>
        <label className="flex items-center gap-2 text-body-md text-on-surface">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => {
              setUnreadOnly(e.target.checked);
              setPage(1);
            }}
            className="rounded border-outline-variant text-primary focus:ring-primary"
          />
          Unread only
        </label>
        {data?.unreadCount != null && (
          <span className="text-label-md text-on-surface-variant">
            {data.unreadCount} unread
          </span>
        )}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : loading ? (
        <LoadingState label="Loading notifications…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon="notifications"
          title="No notifications yet"
          description="New farmer activity, consultations, and system alerts will show up here."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
          <ul className="divide-y divide-outline-variant">
            {items.map((alert) => {
              const metaItem = ALERT_META[alert.type] ?? ALERT_META.SYSTEM;
              return (
                <li key={alert.id}>
                  <button
                    type="button"
                    onClick={() => openAlert(alert)}
                    className={`flex w-full items-start gap-4 px-lg py-4 text-left transition-colors hover:bg-surface-container-low ${
                      alert.read ? '' : 'bg-primary-fixed/30'
                    }`}
                  >
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${metaItem.tone}`}
                    >
                      <Icon name={metaItem.icon} size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-3">
                        <span className="text-title-md text-on-surface">{alert.title}</span>
                        <span className="shrink-0 text-label-md text-on-surface-variant">
                          {formatDateTime(alert.createdAt)}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-body-md text-on-surface-variant">
                        {alert.body}
                      </span>
                      <span className="mt-1 inline-block text-label-md text-primary">
                        {metaItem.label}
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
          {meta && meta.totalPages > 1 && (
            <Pagination meta={meta} onPageChange={setPage} />
          )}
        </div>
      )}
    </div>
  );
}
