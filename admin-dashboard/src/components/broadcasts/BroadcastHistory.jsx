import { useCallback, useEffect, useMemo, useState } from 'react';

import { api } from '../../lib/api.js';
import { useList } from '../../hooks/useList.js';
import { formatDateTime, formatPhone } from '../../lib/format.js';
import { BROADCAST_STATUS, CATEGORY_LABEL, RECIPIENT_STATUS } from '../../lib/whatsappTemplate.js';
import Button from '../Button.jsx';
import ConfirmDialog from '../ConfirmDialog.jsx';
import DataTable from '../DataTable.jsx';
import Drawer from '../Drawer.jsx';
import Icon from '../Icon.jsx';
import Pagination from '../Pagination.jsx';
import StatusBadge from '../StatusBadge.jsx';
import { ErrorState, LoadingState } from '../states.jsx';
import WhatsAppPreview from './WhatsAppPreview.jsx';

const POLL_MS = 5_000;

function audienceLabel(b) {
  if (b.audience === 'SEGMENT') return [b.district, b.state].filter(Boolean).join(', ');
  if (b.audience === 'SELECTED') return 'Selected farmers';
  if (b.audience === 'IMPORTED') return b.contactSource ? `Pre-registered: ${b.contactSource}` : 'Pre-registered farmers';
  return b.includeContacts ? 'All farmers + pre-registered' : 'All farmers';
}

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

/**
 * Stacked bar: sent / failed / skipped, remainder queued. Only what our own
 * send calls know for sure; delivery and read receipts depend on Meta's
 * webhook reaching this server, so they are not shown.
 */
function ProgressBar({ stats }) {
  const total = stats.total || 1;
  const parts = [
    { n: stats.sent, cls: 'bg-primary' },
    { n: stats.failed, cls: 'bg-error' },
    { n: stats.skipped, cls: 'bg-outline' },
  ];
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-container-high">
      {parts.map((p, i) =>
        p.n > 0 ? <div key={i} className={p.cls} style={{ width: `${(p.n / total) * 100}%` }} /> : null,
      )}
    </div>
  );
}

const STAT_TILES = [
  { key: 'total', label: 'Recipients', icon: 'groups' },
  { key: 'sent', label: 'Sent', icon: 'done' },
  { key: 'failed', label: 'Failed', icon: 'error' },
  { key: 'skipped', label: 'Skipped', icon: 'block' },
];

const RECIPIENT_FILTERS = [
  { value: '', label: 'All' },
  { value: 'queued', label: 'Queued' },
  { value: 'sent', label: 'Sent' },
  { value: 'failed', label: 'Failed' },
  { value: 'skipped', label: 'Skipped' },
];

function BroadcastDetail({ id, onChanged }) {
  const { data: broadcast, error, loading, refetch } = useList(`/whatsapp-broadcasts/${id}`);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const recipientParams = useMemo(
    () => ({ page, pageSize: 20, ...(filter ? { status: filter } : {}) }),
    [page, filter],
  );
  const recipients = useList(`/whatsapp-broadcasts/${id}/recipients`, recipientParams);
  const refetchRecipients = recipients.refetch;
  const [confirm, setConfirm] = useState(null);

  const reload = useCallback(() => {
    refetch();
    refetchRecipients();
  }, [refetch, refetchRecipients]);

  const sending = broadcast?.status === 'SENDING';
  useEffect(() => {
    if (!sending) return undefined;
    const t = setInterval(reload, POLL_MS);
    return () => clearInterval(t);
  }, [sending, reload]);

  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (loading && !broadcast) return <LoadingState />;
  if (!broadcast) return null;

  const { stats } = broadcast;
  const status = BROADCAST_STATUS[broadcast.status] ?? { label: broadcast.status, variant: 'neutral' };

  const act = async (action) => {
    await api.post(`/whatsapp-broadcasts/${id}/${action}`, {});
    reload();
    onChanged();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge variant={status.variant}>{status.label}</StatusBadge>
        <span className="text-label-md text-on-surface-variant">
          {broadcast.templateName} · {broadcast.templateLanguage} ·{' '}
          {CATEGORY_LABEL[broadcast.templateCategory] ?? broadcast.templateCategory}
        </span>
      </div>

      {broadcast.status === 'SENDING' && broadcast.lastError && (
        <div className="flex gap-2 rounded-lg bg-surface-container-low px-3 py-2 text-label-md text-on-surface-variant">
          <Icon name="schedule" size={16} className="mt-0.5 shrink-0" />
          <p>{broadcast.lastError}</p>
        </div>
      )}

      {broadcast.status === 'PAUSED' && broadcast.lastError && (
        <div className="rounded-lg border border-error bg-error-container px-3 py-2 text-label-md text-on-error-container">
          <p className="font-medium">Sending paused</p>
          <p>{broadcast.lastError}</p>
          <p className="mt-1">Fix it, then resume. Nobody is messaged twice.</p>
        </div>
      )}

      <div className="grid grid-cols-4 gap-2">
        {STAT_TILES.map((t) => (
          <div key={t.key} className="rounded-lg bg-surface-container-low px-3 py-2">
            <p className="flex items-center gap-1 text-label-md text-on-surface-variant">
              <Icon name={t.icon} size={14} /> {t.label}
            </p>
            <p className="text-title-lg text-on-surface">
              {stats[t.key].toLocaleString()}
              {t.key !== 'total' && stats.total > 0 && (
                <span className="ml-1 text-label-md text-on-surface-variant">{pct(stats[t.key], stats.total)}%</span>
              )}
            </p>
          </div>
        ))}
      </div>
      <ProgressBar stats={stats} />
      {stats.queued > 0 && (
        <p className="-mt-3 text-label-md text-on-surface-variant">{stats.queued.toLocaleString()} still queued…</p>
      )}

      <div className="flex flex-wrap gap-2">
        {broadcast.status === 'PAUSED' && (
          <Button icon="play_arrow" onClick={() => setConfirm('resume')}>
            Resume
          </Button>
        )}
        {(broadcast.status === 'SENDING' || broadcast.status === 'PAUSED') && (
          <Button variant="secondary" icon="stop_circle" onClick={() => setConfirm('cancel')}>
            Cancel remaining
          </Button>
        )}
      </div>

      <div>
        <p className="mb-2 text-label-lg font-medium text-on-surface">Message</p>
        <WhatsAppPreview preview={broadcast.preview} />
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-label-md">
        <dt className="text-on-surface-variant">Audience</dt>
        <dd className="text-on-surface">{audienceLabel(broadcast)}</dd>
        <dt className="text-on-surface-variant">Created</dt>
        <dd className="text-on-surface">{formatDateTime(broadcast.createdAt)}</dd>
        <dt className="text-on-surface-variant">By</dt>
        <dd className="text-on-surface">{broadcast.createdBy?.name || broadcast.createdBy?.userId || '—'}</dd>
        {broadcast.completedAt && (
          <>
            <dt className="text-on-surface-variant">Finished</dt>
            <dd className="text-on-surface">{formatDateTime(broadcast.completedAt)}</dd>
          </>
        )}
      </dl>

      <div>
        <p className="mb-2 text-label-lg font-medium text-on-surface">Recipients</p>
        <div className="mb-2 flex flex-wrap gap-1">
          {RECIPIENT_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => {
                setFilter(f.value);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1 text-label-md ${
                filter === f.value
                  ? 'bg-primary-container text-on-primary-container'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {recipients.error ? (
          <ErrorState message={recipients.error} onRetry={recipients.refetch} />
        ) : (
          <ul className="divide-y divide-outline-variant rounded-lg border border-outline-variant">
            {recipients.items.map((r) => {
              const s = RECIPIENT_STATUS[r.status] ?? { label: r.status, variant: 'neutral' };
              return (
                <li key={r.id} className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body-md text-on-surface">
                        {r.farmer?.name ?? r.contact?.name ?? 'Unknown'}
                        {r.contact && !r.farmer && (
                          <span className="ml-2 rounded bg-surface-container-high px-1.5 py-0.5 text-label-md text-on-surface-variant">
                            Pre-registered
                          </span>
                        )}
                      </p>
                      <p className="text-label-md text-on-surface-variant">{formatPhone(r.phone)}</p>
                    </div>
                    <StatusBadge variant={s.variant}>{s.label}</StatusBadge>
                  </div>
                  {r.error && <p className="mt-1 text-label-md text-on-surface-variant">{r.error}</p>}
                </li>
              );
            })}
            {!recipients.loading && !recipients.items.length && (
              <li className="px-3 py-6 text-center text-label-md text-on-surface-variant">Nobody here.</li>
            )}
          </ul>
        )}
        <div className="mt-2">
          <Pagination meta={recipients.meta} onPageChange={setPage} />
        </div>
      </div>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title={confirm === 'cancel' ? 'Cancel the remaining messages?' : 'Resume sending?'}
        message={
          confirm === 'cancel'
            ? `${stats.queued.toLocaleString()} queued farmers will not be messaged. Messages already sent cannot be recalled.`
            : 'Sending continues with the farmers who have not been messaged yet.'
        }
        confirmLabel={confirm === 'cancel' ? 'Cancel broadcast' : 'Resume'}
        danger={confirm === 'cancel'}
        onConfirm={() => act(confirm)}
      />
    </div>
  );
}

export default function BroadcastHistory({ openId, onOpen }) {
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ page, pageSize: 10 }), [page]);
  const { items, meta, loading, error, refetch } = useList('/whatsapp-broadcasts', params);

  const anySending = items.some((b) => b.status === 'SENDING');
  useEffect(() => {
    if (!anySending) return undefined;
    const t = setInterval(refetch, POLL_MS);
    return () => clearInterval(t);
  }, [anySending, refetch]);

  const columns = [
    {
      key: 'createdAt',
      header: 'Created',
      render: (b) => <span className="whitespace-nowrap text-on-surface-variant">{formatDateTime(b.createdAt)}</span>,
    },
    {
      key: 'name',
      header: 'Broadcast',
      render: (b) => (
        <div className="max-w-xs">
          <p className="truncate text-title-md text-on-surface">{b.name}</p>
          <p className="truncate text-label-md text-on-surface-variant">
            {b.templateName} · {CATEGORY_LABEL[b.templateCategory] ?? b.templateCategory}
          </p>
        </div>
      ),
    },
    {
      key: 'audience',
      header: 'Audience',
      render: (b) => <span className="text-body-md text-on-surface">{audienceLabel(b)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => {
        const s = BROADCAST_STATUS[b.status] ?? { label: b.status, variant: 'neutral' };
        return <StatusBadge variant={s.variant}>{s.label}</StatusBadge>;
      },
    },
    {
      key: 'progress',
      header: 'Progress',
      render: (b) => (
        <div className="w-48 space-y-1">
          <ProgressBar stats={b.stats} />
          <p className="text-label-md text-on-surface-variant">
            {b.stats.sent}/{b.stats.total} sent
            {b.stats.failed ? ` · ${b.stats.failed} failed` : ''}
          </p>
        </div>
      ),
    },
  ];

  const open = items.find((b) => b.id === openId);

  return (
    <>
      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          loading={loading && !items.length}
          onRowClick={(b) => onOpen(b.id)}
          empty={{
            icon: 'forward_to_inbox',
            title: 'No broadcasts yet',
            description: 'Broadcasts you send appear here.',
          }}
          footer={<Pagination meta={meta} onPageChange={setPage} />}
        />
      )}
      <Drawer open={!!openId} onClose={() => onOpen(null)} title={open?.name ?? 'Broadcast'} wide>
        {openId && <BroadcastDetail id={openId} onChanged={refetch} />}
      </Drawer>
    </>
  );
}
