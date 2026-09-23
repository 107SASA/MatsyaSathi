import { useMemo, useState } from 'react';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { formatDateTime } from '../lib/format.js';
import { validateNotification } from '../validation/notification.js';
import { INDIA_STATES, districtsForState } from '../data/indiaGeo.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import DataTable from '../components/DataTable.jsx';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { TextAreaField, TextField, SelectField } from '../components/fields.jsx';
import { ErrorState } from '../components/states.jsx';

const EMPTY = { title: '', audience: 'FARMERS', body: '', state: '', district: '' };

function segmentLabel(n) {
  const place = [n.district, n.state].filter(Boolean).join(', ');
  return place || 'All farmers';
}

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const params = useMemo(() => ({ page, pageSize: 12, status: 'sent' }), [page]);
  const { items, meta, loading, error, refetch } = useList('/notifications', params);

  const [values, setValues] = useState(EMPTY);
  const [segmented, setSegmented] = useState(false);
  const [errors, setErrors] = useState({});
  const compose = useMutation((payload) => api.post('/notifications', payload));
  const [deleteTarget, setDeleteTarget] = useState(null);

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  const send = async (e) => {
    e.preventDefault();
    const payload = {
      ...values,
      audience: 'FARMERS',
      state: segmented ? values.state : '',
      district: segmented ? values.district : '',
    };
    const clientErrors = validateNotification(payload, { requireState: segmented });
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;
    try {
      await compose.mutate({
        title: payload.title.trim(),
        body: payload.body.trim(),
        audience: 'FARMERS',
        ...(payload.state.trim() ? { state: payload.state.trim() } : {}),
        ...(payload.district.trim() ? { district: payload.district.trim() } : {}),
        send: true,
      });
      setValues(EMPTY);
      setSegmented(false);
      setErrors({});
      refetch();
    } catch {
      /* compose.fieldErrors */
    }
  };

  const fieldError = (k) => errors[k] ?? compose.fieldErrors?.[k];

  const columns = [
    {
      key: 'sentAt',
      header: 'Sent',
      render: (n) => (
        <span className="text-on-surface-variant">{formatDateTime(n.sentAt)}</span>
      ),
    },
    {
      key: 'title',
      header: 'Message',
      render: (n) => (
        <div className="max-w-sm">
          <p className="text-title-md text-on-surface">{n.title}</p>
          <p className="line-clamp-1 text-label-md text-on-surface-variant">{n.body}</p>
        </div>
      ),
    },
    {
      key: 'segment',
      header: 'Segment',
      render: (n) => (
        <div className="flex items-center gap-1">
          {(n.state || n.district) && <Icon name="place" size={14} className="text-on-surface-variant" />}
          <span className="text-body-md text-on-surface">{segmentLabel(n)}</span>
        </div>
      ),
    },
    {
      key: 'reach',
      header: 'Reach',
      align: 'right',
      render: (n) => (
        <span className="text-on-surface-variant">
          {n.sentCount == null ? '—' : `${n.sentCount} farmer${n.sentCount === 1 ? '' : 's'}`}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (n) => (
        <button
          type="button"
          title="Delete"
          onClick={() => setDeleteTarget(n)}
          className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error"
        >
          <Icon name="delete" size={18} />
        </button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Notification Center"
        description="Compose a push notification for all farmers, or a state / district segment. Sent history is logged here."
      />

      <div className="grid grid-cols-1 gap-lg lg:grid-cols-3">
        <section className="h-fit rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm">
          <h2 className="mb-md flex items-center gap-2 text-title-lg text-on-surface">
            <Icon name="edit_square" className="text-primary" />
            Compose
          </h2>
          <form onSubmit={send} className="space-y-4">
            {compose.fieldErrors?._form && (
              <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
                {compose.fieldErrors._form}
              </p>
            )}
            <TextField
              label="Title"
              required
              value={values.title}
              onChange={set('title')}
              error={fieldError('title')}
              placeholder="e.g. Weather Alert"
            />
            <div>
              <p className="mb-2 text-label-md font-medium text-on-surface">Recipients</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSegmented(false);
                    setValues((v) => ({ ...v, state: '', district: '' }));
                  }}
                  className={`rounded-lg border px-3 py-2 text-label-lg ${
                    !segmented
                      ? 'border-primary bg-primary-fixed text-primary'
                      : 'border-outline-variant text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  All farmers
                </button>
                <button
                  type="button"
                  onClick={() => setSegmented(true)}
                  className={`rounded-lg border px-3 py-2 text-label-lg ${
                    segmented
                      ? 'border-primary bg-primary-fixed text-primary'
                      : 'border-outline-variant text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  Segmented
                </button>
              </div>
            </div>
            {segmented && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <SelectField
                    label="State"
                    required
                    value={values.state}
                    onChange={(e) => {
                      const state = e.target.value;
                      setValues((v) => ({ ...v, state, district: '' }));
                    }}
                    error={fieldError('state')}
                  >
                    <option value="">Select state</option>
                    {INDIA_STATES.map((s) => (
                      <option key={s.state} value={s.state}>
                        {s.state}
                      </option>
                    ))}
                  </SelectField>
                  <SelectField
                    label="District (optional)"
                    value={values.district}
                    onChange={set('district')}
                    error={fieldError('district')}
                    disabled={!values.state}
                  >
                    <option value="">All districts in state</option>
                    {districtsForState(values.state).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </SelectField>
                </div>
                <p className="-mt-1 text-label-md text-on-surface-variant">
                  Leave district blank to reach every farmer in that state.
                </p>
              </>
            )}
            <TextAreaField
              label="Message body"
              required
              rows={4}
              value={values.body}
              onChange={set('body')}
              error={fieldError('body')}
              placeholder="Enter the notification message…"
            />
            <Button type="submit" icon="send" iconFilled busy={compose.busy} className="w-full">
              Send push notification
            </Button>
          </form>
        </section>

        <section className="lg:col-span-2">
          <h2 className="mb-md flex items-center gap-2 text-title-lg text-on-surface">
            <Icon name="history" className="text-secondary" />
            Send history
          </h2>
          {error ? (
            <ErrorState message={error} onRetry={refetch} />
          ) : (
            <DataTable
              columns={columns}
              rows={items}
              loading={loading}
              empty={{
                icon: 'notifications',
                title: 'No notifications sent yet',
                description: 'Broadcasts you send to farmers appear in this log.',
              }}
              footer={<Pagination meta={meta} onPageChange={setPage} />}
            />
          )}
        </section>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this notification?"
        message={`"${deleteTarget?.title}" will be removed from the send history.`}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await api.delete(`/notifications/${deleteTarget.id}`);
          refetch();
        }}
      />
    </div>
  );
}
