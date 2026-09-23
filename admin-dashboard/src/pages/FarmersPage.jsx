import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { formatDate, formatDateTime } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import DataTable from '../components/DataTable.jsx';
import Drawer, { DetailRow } from '../components/Drawer.jsx';
import Icon from '../components/Icon.jsx';
import ListControls from '../components/ListControls.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { SelectField, TextField } from '../components/fields.jsx';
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

  useEffect(() => {
    const next = searchParams.get('q') ?? '';
    setQ(next);
    setPage(1);
  }, [searchParams]);
  const [stateFilter, setStateFilter] = useState('');
  const [blocked, setBlocked] = useState('');
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const p = { page, pageSize: 15 };
    if (q) p.q = q;
    if (stateFilter) p.state = stateFilter;
    if (blocked) p.blocked = blocked;
    return p;
  }, [q, stateFilter, blocked, page]);

  const { items, meta, loading, error, refetch } = useList('/farmers', params);

  const [detail, setDetail] = useState(null); // { loading, data, error }
  const [blockTarget, setBlockTarget] = useState(null);

  const extraFilterCount = [stateFilter, blocked].filter(Boolean).length;

  const openDetail = async (farmer) => {
    setDetail({ loading: true });
    try {
      const { data } = await api.get(`/farmers/${farmer.id}`);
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
          <Avatar name={f.name} src={f.photoUrl || undefined} version={f.updatedAt} />
          <div>
            <p className="text-title-md text-on-surface">{f.name}</p>
            <p className="text-label-md text-on-surface-variant">{f.phone}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      render: (f) => (
        <div>
          <p className="text-on-surface">{f.state}</p>
          <p className="text-label-md text-on-surface-variant">{f.district}</p>
        </div>
      ),
    },
    { key: 'species', header: 'Primary Species', render: (f) => f.species },
    { key: 'createdAt', header: 'Registered', render: (f) => formatDate(f.createdAt) },
    {
      key: 'status',
      header: 'Status',
      render: (f) =>
        f.blocked ? (
          <StatusBadge variant="error" icon="block">
            Blocked
          </StatusBadge>
        ) : (
          <StatusBadge variant="success">Active</StatusBadge>
        ),
    },
  ];

  const farmer = detail?.data;
  const ratings = farmer?.ratings ?? [];
  const enquiries = farmer?.enquiries ?? [];
  const tutorialViews = farmer?.tutorialViews ?? [];

  return (
    <div>
      <PageHeader
        title="Farmers"
        description="Registered aquaculture farmers. Profiles are self-service; admins can review and block accounts."
      />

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
          setBlocked('');
          setPage(1);
        }}
      >
        <SelectField
          label="Status"
          value={blocked}
          onChange={(e) => {
            setBlocked(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="false">Active</option>
          <option value="true">Blocked</option>
        </SelectField>
        <TextField
          label="State"
          value={stateFilter}
          onChange={(e) => {
            setStateFilter(e.target.value);
            setPage(1);
          }}
          placeholder="e.g. Andhra Pradesh"
        />
      </ListControls>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          loading={loading}
          onRowClick={openDetail}
          empty={{
            icon: 'person_apron',
            title: 'No farmers found',
            description: q || extraFilterCount
              ? 'Try clearing the search or filters.'
              : 'Farmers appear here once they onboard in the app.',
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
            {farmer.blocked && (
              <div className="mb-4">
                <StatusBadge variant="error" icon="block">
                  Account blocked
                </StatusBadge>
              </div>
            )}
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
                variant={farmer.blocked ? 'secondary' : 'danger'}
                icon={farmer.blocked ? 'check_circle' : 'block'}
                onClick={() => setBlockTarget(farmer)}
              >
                {farmer.blocked ? 'Activate' : 'Deactivate'}
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!blockTarget}
        onClose={() => setBlockTarget(null)}
        title={blockTarget?.blocked ? 'Activate this farmer?' : 'Deactivate this farmer?'}
        message={
          blockTarget?.blocked
            ? `${blockTarget?.name} will regain access to the app.`
            : `${blockTarget?.name} will be signed out and unable to use the app until activated again.`
        }
        confirmLabel={blockTarget?.blocked ? 'Activate' : 'Deactivate'}
        danger={!blockTarget?.blocked}
        onConfirm={async () => {
          const blockedNext = !blockTarget.blocked;
          await api.patch(`/farmers/${blockTarget.id}/block`, { blocked: blockedNext });
          refetch();
          setDetail((cur) =>
            cur?.data?.id === blockTarget.id
              ? { ...cur, data: { ...cur.data, blocked: blockedNext } }
              : cur,
          );
        }}
      />
    </div>
  );
}
