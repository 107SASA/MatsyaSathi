import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { formatDate, formatDateTime, formatPhone } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import DataTable from '../components/DataTable.jsx';
import Drawer, { DetailRow } from '../components/Drawer.jsx';
import Icon from '../components/Icon.jsx';
import ListControls from '../components/ListControls.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import RosterImportModal from '../components/RosterImportModal.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { TextField } from '../components/fields.jsx';
import { ErrorState } from '../components/states.jsx';

function Stars({ value }) {
  const n = Number(value) || 0;
  return (
    <span className="inline-flex items-center gap-0.5" title={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon
          key={i}
          name="star"
          filled={i <= n}
          size={16}
          className={i <= n ? 'text-yellow-500' : 'text-outline-variant'}
        />
      ))}
    </span>
  );
}

function ActivityList({ empty, children }) {
  if (!children?.length) {
    return <p className="text-body-md text-on-surface-variant">{empty}</p>;
  }
  return <ul className="space-y-2">{children}</ul>;
}

export default function FarmersPage() {
  const [searchParams] = useSearchParams();
  const [q, setQ] = useState(searchParams.get('q') ?? '');

  const urlQ = searchParams.get('q') ?? '';
  useEffect(() => {
    setQ(urlQ);
    setPage(1);
  }, [urlQ]);
  const [stateFilter, setStateFilter] = useState('');
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const p = { page, pageSize: 15 };
    if (q) p.q = q;
    if (stateFilter) p.state = stateFilter;
    return p;
  }, [q, stateFilter, page]);

  // One list of every farmer: app users and farmers imported from a CSV.
  const { items, meta, loading, error, refetch } = useList('/farmers/directory', params);

  // CSV import (any admin with Farmer Management) / export (Super Admin only,
  // enforced by the API too: a full export is every farmer's personal data).
  const { user } = useAuth();
  const canExport = user?.role === 'SUPER_ADMIN';
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const exportCsv = async () => {
    setExporting(true);
    setExportError('');
    try {
      const { data } = await api.get('/farmers/export', { params: { type: 'all' }, responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `matsya-farmers-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(getApiErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  const [detail, setDetail] = useState(null); // { loading, data, error }
  const [deleteTarget, setDeleteTarget] = useState(null);

  const extraFilterCount = stateFilter ? 1 : 0;

  // Imported farmers have only a name and phone, so there is no profile to open.
  const openDetail = async (row) => {
    if (row.kind !== 'farmer') return;
    setDetail({ loading: true });
    try {
      const { data } = await api.get(`/farmers/${row.id}`);
      setDetail({ loading: false, data });
    } catch (err) {
      setDetail({ loading: false, error: getApiErrorMessage(err) });
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Farmer',
      render: (f) => (
        <div className="flex items-center gap-3">
          <Avatar
            name={f.name}
            src={f.kind === 'farmer' ? f.photoUrl || undefined : undefined}
            version={f.updatedAt}
          />
          <div>
            <p className="text-title-md text-on-surface">{f.name}</p>
            <p className="text-label-md text-on-surface-variant">
              {f.kind === 'farmer' ? f.phone : formatPhone(f.phone)}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      render: (f) =>
        f.kind === 'farmer' ? (
          <div>
            <p className="text-on-surface">{f.state}</p>
            <p className="text-label-md text-on-surface-variant">{f.district}</p>
          </div>
        ) : (
          <span className="text-on-surface-variant">—</span>
        ),
    },
    {
      key: 'species',
      header: 'Primary Species',
      render: (f) => (f.kind === 'farmer' ? f.species : <span className="text-on-surface-variant">—</span>),
    },
    {
      key: 'createdAt',
      header: 'Registered',
      render: (f) => (
        <div>
          <p className="text-on-surface">{formatDate(f.createdAt)}</p>
        </div>
      ),
    },
  ];

  const farmer = detail?.data;
  const ratings = farmer?.ratings ?? [];
  const enquiries = farmer?.enquiries ?? [];
  const tutorialViews = farmer?.tutorialViews ?? [];

  const resetPage = (fn) => (e) => {
    fn(e.target.value);
    setPage(1);
  };

  return (
    <div>
      <PageHeader
        title="Registered Farmers"
        description="All registered farmers. Farmers imported from a CSV are added here too."
      >
        <Button variant="secondary" icon="upload_file" onClick={() => setImportOpen(true)}>
          Import CSV
        </Button>
        {canExport && (
          <Button variant="secondary" icon="download" busy={exporting} onClick={exportCsv}>
            Export CSV
          </Button>
        )}
      </PageHeader>

      {exportError && (
        <p className="mb-md rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
          {exportError}
        </p>
      )}

      <RosterImportModal open={importOpen} onClose={() => setImportOpen(false)} onImported={refetch} />

      <p className="mb-md text-body-md text-on-surface-variant">
        <span className="text-on-surface">{(meta?.total ?? 0).toLocaleString()}</span> registered farmers
      </p>

      <ListControls
        search={q}
        onSearch={(v) => {
          setQ(v);
          setPage(1);
        }}
        searchPlaceholder="Search name, phone, village…"
        filterCount={extraFilterCount}
        onReset={() => {
          setStateFilter('');
          setPage(1);
        }}
      >
        <TextField
          label="State"
          value={stateFilter}
          onChange={resetPage(setStateFilter)}
          placeholder="e.g. Andhra Pradesh"
        />
      </ListControls>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          rowKey={(r) => `${r.kind}:${r.id}`}
          loading={loading}
          onRowClick={openDetail}
          empty={{
            icon: 'person_apron',
            title: 'No farmers found',
            description: q || extraFilterCount
              ? 'Try clearing the search or filters.'
              : 'Farmers appear here once they register in the app or are imported from a CSV.',
          }}
          footer={<Pagination meta={meta} onPageChange={setPage} />}
        />
      )}

      <Drawer open={!!detail} onClose={() => setDetail(null)} title="Farmer profile" wide>
        {detail?.loading && <p className="text-body-md text-on-surface-variant">Loading…</p>}
        {detail?.error && <p className="text-body-md text-error">{detail.error}</p>}
        {farmer && (
          <div>
            <div className="mb-4 flex items-center gap-3">
              <Avatar
                name={farmer.name}
                src={farmer.photoUrl || undefined}
                version={farmer.updatedAt}
                size={56}
              />
              <div>
                <p className="text-title-lg text-on-surface">{farmer.name}</p>
                <p className="text-body-md text-on-surface-variant">{farmer.phone}</p>
              </div>
            </div>
            <DetailRow label="Gender">{farmer.gender}</DetailRow>
            <DetailRow label="State">{farmer.state}</DetailRow>
            <DetailRow label="District">{farmer.district}</DetailRow>
            <DetailRow label="Village">{farmer.village}</DetailRow>
            <DetailRow label="Primary species">{farmer.species}</DetailRow>
            <DetailRow label="Pond size">{farmer.pondSize}</DetailRow>
            <DetailRow label="Stocking density">{farmer.stockingDensity}</DetailRow>
            <DetailRow label="Registered">{formatDate(farmer.createdAt)}</DetailRow>

            <section className="mt-6">
              <h3 className="mb-2 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
                Ratings given ({ratings.length})
              </h3>
              <ActivityList empty="This farmer has not rated any doctor yet.">
                {ratings.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center gap-3 rounded-lg border border-outline-variant/60 bg-surface-container-low p-3"
                  >
                    <Avatar name={r.doctor?.name} src={r.doctor?.photoUrl || undefined} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-title-md text-on-surface">
                        {r.doctor?.name ?? 'Doctor'}
                      </p>
                      <p className="text-label-md text-on-surface-variant">
                        {r.category?.name || r.doctor?.qualification || 'Consultation'}
                        {' · '}
                        {formatDate(r.createdAt)}
                      </p>
                    </div>
                    <Stars value={r.rating} />
                  </li>
                ))}
              </ActivityList>
            </section>

            <section className="mt-6">
              <h3 className="mb-2 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
                Enquiries ({farmer._count?.enquiries ?? enquiries.length})
              </h3>
              <ActivityList empty="No enquiries logged from the app.">
                {enquiries.map((e) => (
                  <li
                    key={e.id}
                    className="rounded-lg border border-outline-variant/60 bg-surface-container-low p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-title-md text-on-surface">
                          {e.doctor?.name ?? 'Doctor'}
                        </p>
                        <p className="text-label-md text-on-surface-variant">
                          {e.category?.name || 'General'} · {formatDateTime(e.createdAt)}
                        </p>
                      </div>
                      {e.status === 'RESOLVED' ? (
                        <StatusBadge variant="success">Resolved</StatusBadge>
                      ) : (
                        <StatusBadge variant="error">Pending</StatusBadge>
                      )}
                    </div>
                    {e.messagePreview ? (
                      <p className="mt-2 line-clamp-3 text-body-md text-on-surface-variant">
                        {e.messagePreview}
                      </p>
                    ) : null}
                    {e.rating != null ? (
                      <div className="mt-2">
                        <Stars value={e.rating} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ActivityList>
            </section>

            <section className="mt-6">
              <h3 className="mb-2 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
                Tutorials viewed ({farmer._count?.tutorialViews ?? tutorialViews.length})
              </h3>
              <ActivityList empty="No learning material opened yet.">
                {tutorialViews.map((v) => (
                  <li
                    key={`${v.tutorialId}-${v.viewedAt}`}
                    className="flex items-start gap-3 rounded-lg border border-outline-variant/60 bg-surface-container-low p-3"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-container text-on-primary-container">
                      <Icon name="school" size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-title-md text-on-surface">{v.title}</p>
                      <p className="text-label-md text-on-surface-variant">
                        {[v.categoryName, formatDateTime(v.viewedAt)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </li>
                ))}
              </ActivityList>
            </section>

            <div className="mt-6">
              <Button
                variant="danger"
                icon="delete"
                onClick={() => setDeleteTarget(farmer)}
              >
                Delete farmer
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this farmer permanently?"
        message={`${deleteTarget?.name}'s profile, enquiries, ratings, and learning activity will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete farmer"
        danger
        onConfirm={async () => {
          await api.delete(`/farmers/${deleteTarget.id}`);
          refetch();
          setDetail(null);
        }}
      />
    </div>
  );
}
