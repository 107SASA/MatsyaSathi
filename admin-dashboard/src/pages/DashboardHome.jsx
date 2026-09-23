import { useEffect } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { useList } from '../hooks/useList.js';
import { compactNumber, formatDate } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import BarChart from '../components/BarChart.jsx';
import Icon from '../components/Icon.jsx';
import MetricCard from '../components/MetricCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const QUICK_ACTIONS = [
  { to: '/doctors?new=1', icon: 'person_add', title: 'Add Doctor', sub: 'Register a new medical expert' },
  { to: '/notifications?new=1', icon: 'campaign', title: 'Broadcast Notification', sub: 'Send a push alert to all or segmented farmers' },
  { to: '/tutorials?new=1', icon: 'upload_file', title: 'Add Resource', sub: 'Publish new learning material' },
];

export default function DashboardHome() {
  const { user } = useAuth();
  const overview = useList('/reports/overview');
  const trend = useList('/reports/enquiries-trend', { days: 14 });
  const recent = useList('/farmers', { pageSize: 5 });

  useEffect(() => {
    if (user?.autoRefresh === false) return undefined;
    const t = setInterval(() => {
      overview.refetch();
      trend.refetch();
      recent.refetch();
    }, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [user?.autoRefresh, overview.refetch, trend.refetch, recent.refetch]);

  const o = overview.data;

  return (
    <div>
      <PageHeader
        title="Overview"
        description={`Signed in as ${user?.name?.trim() || user?.userId} · ${user?.role}`}
      />

      <div className="grid grid-cols-1 gap-lg sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Farmers"
          icon="person_apron"
          tone="primary"
          loading={overview.loading}
          value={compactNumber(o?.farmers.total)}
          delta={o ? `+${o.farmers.newLast30d} in 30d` : null}
          deltaDir="up"
        />
        <MetricCard
          label="Active Doctors"
          icon="medical_services"
          tone="tertiary"
          loading={overview.loading}
          value={compactNumber(o?.doctors.active)}
          delta={o ? `${o.doctors.total} total` : null}
        />
        <MetricCard
          label="Enquiries (30d)"
          icon="contact_support"
          tone="error"
          loading={overview.loading}
          value={compactNumber(o?.enquiries.last30d)}
          delta={o ? `${o.enquiries.total} all time` : null}
        />
        <MetricCard
          label="Tutorials"
          icon="school"
          tone="secondary"
          loading={overview.loading}
          value={compactNumber(o?.tutorials.total)}
          delta={o ? `${o.notifications.sent} broadcasts` : null}
        />
      </div>

      <div className="mt-lg grid grid-cols-1 gap-lg xl:grid-cols-3">
        <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm xl:col-span-2">
          <div className="mb-md flex items-center justify-between">
            <h2 className="text-title-lg text-on-surface">Enquiry Trends</h2>
            <Link
              to="/reports"
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-label-md text-primary hover:bg-surface-container-low"
            >
              View Report <Icon name="chevron_right" size={16} />
            </Link>
          </div>
          {trend.error ? (
            <p className="text-body-md text-error">{trend.error}</p>
          ) : (
            <BarChart
              data={(trend.items ?? []).map((d) => ({
                label: d.date?.slice(5) ?? '',
                value: d.count,
              }))}
              height={260}
            />
          )}
        </section>

        <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm">
          <h2 className="mb-md text-title-lg text-on-surface">Quick Actions</h2>
          <div className="flex flex-col gap-3">
            {QUICK_ACTIONS.map((a) => (
              <Link
                key={a.to}
                to={a.to}
                className="group flex items-center gap-3 rounded-lg border border-outline p-4 text-left transition-colors hover:bg-surface-container-high"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-container text-on-primary-container transition-transform group-hover:scale-110">
                  <Icon name={a.icon} size={20} />
                </span>
                <span className="flex flex-col">
                  <span className="text-title-md text-on-surface">{a.title}</span>
                  <span className="text-label-md text-on-surface-variant">{a.sub}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-lg overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm">
        <div className="flex items-center justify-between border-b border-outline-variant bg-surface-bright px-lg py-4">
          <h2 className="text-title-lg text-on-surface">Recent Farmer Activity</h2>
          <Link
            to="/farmers"
            className="flex items-center gap-1 rounded-full px-3 py-1.5 text-label-md text-primary hover:bg-surface-container-low"
          >
            View All <Icon name="arrow_forward" size={16} />
          </Link>
        </div>
        <div className="custom-scrollbar overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-b border-outline-variant text-label-md text-on-surface-variant">
                <th className="px-6 py-3 font-medium">Farmer</th>
                <th className="px-6 py-3 font-medium">Location</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="px-6 py-3 text-right font-medium">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant text-body-md">
              {recent.loading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={4} className="px-6 py-4">
                      <div className="h-4 w-40 animate-pulse rounded bg-surface-container-high" />
                    </td>
                  </tr>
                ))}
              {!recent.loading && recent.items.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-on-surface-variant">
                    No farmers registered yet.
                  </td>
                </tr>
              )}
              {recent.items.map((f) => (
                <tr key={f.id} className="hover:bg-surface-container-low">
                  <td className="px-6 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={f.name} size={32} />
                      <span className="text-on-surface">{f.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-3 text-on-surface-variant">
                    {f.district}, {f.state}
                  </td>
                  <td className="px-6 py-3">
                    {f.blocked ? (
                      <StatusBadge variant="error">Blocked</StatusBadge>
                    ) : (
                      <StatusBadge variant="success">Active</StatusBadge>
                    )}
                  </td>
                  <td className="px-6 py-3 text-right text-on-surface-variant">
                    {formatDate(f.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
