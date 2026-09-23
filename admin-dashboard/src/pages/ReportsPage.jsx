import { useMemo, useState } from 'react';

import { useList } from '../hooks/useList.js';
import { compactNumber, formatDateTime } from '../lib/format.js';
import { downloadPdf } from '../lib/pdf.js';
import BarChart from '../components/BarChart.jsx';
import DataTable from '../components/DataTable.jsx';
import Icon from '../components/Icon.jsx';
import MetricCard from '../components/MetricCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { TextField } from '../components/fields.jsx';

const CATEGORY_TONE = ['text-primary', 'text-tertiary', 'text-primary-fixed-dim', 'text-error'];

function monthLabel(yyyyMm) {
  if (!yyyyMm) return '';
  const [y, m] = String(yyyyMm).split('-');
  const d = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(d.getTime())) return yyyyMm;
  return d.toLocaleString('en-IN', { month: 'short' });
}

function downloadCsv(filename, rows) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join(
    '\n',
  );
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function fmtRating(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n.toFixed(1) : '-';
}

function exportPdf({ rangeLabel, overview, farmersTrend, enquiryTrend, byCategory, doctors }) {
  const stamp = formatDateTime(new Date());
  downloadPdf(`matsya-sathi-report-${new Date().toISOString().slice(0, 10)}.pdf`, {
    title: 'Matsya Sathi Reports & Analytics',
    subtitle: `Generated ${stamp}${rangeLabel ? ` | ${rangeLabel}` : ''}`,
    sections: [
      {
        heading: 'Overview',
        rows: [
          ['Metric', 'Value'],
          ['Total farmers', String(overview?.farmers?.total ?? '-')],
          ['Blocked farmers', String(overview?.farmers?.blocked ?? '-')],
          ['Active doctors', String(overview?.doctors?.active ?? '-')],
          ['Total enquiries', String(overview?.enquiries?.total ?? '-')],
          ['Enquiries (30d)', String(overview?.enquiries?.last30d ?? '-')],
        ],
      },
      {
        heading: 'Farmer Growth (new registrations / month)',
        chart: {
          kind: 'bar',
          items: (farmersTrend ?? []).map((r) => ({
            label: monthLabel(r.month),
            value: r.count,
          })),
        },
      },
      {
        heading: 'Enquiry Trends',
        chart: {
          kind: 'bar',
          items: (enquiryTrend ?? []).map((r) => ({
            label: r.date?.slice(5) ?? r.date,
            value: r.count,
          })),
        },
      },
      {
        heading: 'Enquiry Volume by Category',
        chart: {
          kind: 'hbar',
          items: (byCategory ?? []).map((c) => ({
            label: c.name,
            value: c.count,
          })),
        },
      },
      {
        heading: 'Doctor Performance',
        rows: [
          ['Doctor', 'Specialization', 'Enquiries', 'Rating', 'Status'],
          ...(doctors ?? []).map((d) => [
            d.name,
            (d.categories ?? []).join(', ') || '-',
            String(d.enquiryCount ?? 0),
            fmtRating(d.rating),
            d.isActive ? 'Active' : 'Inactive',
          ]),
        ],
      },
    ],
  });
}

export default function ReportsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [exportError, setExportError] = useState('');

  const rangeParams = useMemo(() => {
    const p = {};
    if (from) p.from = from;
    if (to) p.to = to;
    return p;
  }, [from, to]);

  const trendDays = useMemo(() => {
    if (from && to) {
      const a = new Date(from);
      const b = new Date(to);
      const days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
      return Math.min(365, Math.max(1, days));
    }
    return 14;
  }, [from, to]);

  const overview = useList('/reports/overview');
  const byCategory = useList('/reports/enquiries-by-category', rangeParams);
  const farmersTrend = useList('/reports/farmers-trend', { months: 6 });
  const enquiryTrend = useList('/reports/enquiries-trend', { days: trendDays });
  const topDoctors = useList('/reports/top-doctors', { limit: 10 });

  const o = overview.data;
  const avgRating =
    topDoctors.items.length > 0
      ? (
          topDoctors.items.reduce((s, d) => s + (d.rating || 0), 0) /
          topDoctors.items.filter((d) => d.rating).length || 0
        ).toFixed(1)
      : '—';

  const rangeLabel = [from, to].filter(Boolean).join(' to ');

  const exportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const rows = [
      ...Object.entries({
        'Total farmers': o?.farmers?.total,
        'Blocked farmers': o?.farmers?.blocked,
        'Active doctors': o?.doctors?.active,
        'Total enquiries': o?.enquiries?.total,
        'Enquiries last 30d': o?.enquiries?.last30d,
      }).map(([label, value]) => ({ section: 'overview', label, value })),
      ...farmersTrend.items.map((r) => ({
        section: 'farmer-growth',
        label: r.month,
        value: r.count,
      })),
      ...enquiryTrend.items.map((r) => ({
        section: 'enquiry-trends',
        label: r.date,
        value: r.count,
      })),
      ...byCategory.items.map((c) => ({
        section: 'enquiries-by-category',
        label: c.name,
        value: c.count,
      })),
      ...topDoctors.items.map((d) => ({
        section: 'doctor-performance',
        label: d.name,
        value: `${d.enquiryCount} enquiries | rating ${d.rating ? d.rating.toFixed(1) : '—'} | ${(d.categories ?? []).join(' / ')}`,
      })),
    ];
    downloadCsv(`matsya-sathi-report-${stamp}.csv`, rows);
  };

  const columns = [
    {
      key: 'name',
      header: 'Doctor',
      render: (d) => (
        <div>
          <p className="font-medium text-on-surface">{d.name}</p>
          <p className="text-label-md text-on-surface-variant">{d.qualification}</p>
        </div>
      ),
    },
    {
      key: 'categories',
      header: 'Specialization',
      render: (d) => (
        <span className="text-on-surface-variant">{(d.categories ?? []).join(', ') || '—'}</span>
      ),
    },
    { key: 'enquiryCount', header: 'Enquiries', align: 'right', render: (d) => d.enquiryCount },
    {
      key: 'rating',
      header: 'Rating',
      align: 'right',
      render: (d) => (
        <span className="inline-flex items-center gap-1">
          <Icon name="star" filled size={16} className="text-yellow-500" />
          {d.rating ? d.rating.toFixed(1) : '—'}
        </span>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (d) =>
        d.isActive ? (
          <StatusBadge variant="success">Active</StatusBadge>
        ) : (
          <StatusBadge variant="neutral">Inactive</StatusBadge>
        ),
    },
  ];

  return (
    <div>
      <PageHeader title="Reports & Analytics" description="Platform-wide insights across farming operations.">
        <div className="flex flex-wrap items-end gap-2">
          <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <div className="flex overflow-hidden rounded-lg border border-outline-variant">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1 border-r border-outline-variant bg-surface-container-lowest px-4 py-2 text-label-md font-medium text-primary hover:bg-surface-container-low"
            >
              <Icon name="download" size={18} /> CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setExportError('');
                try {
                  exportPdf({
                    rangeLabel,
                    overview: o,
                    farmersTrend: farmersTrend.items,
                    enquiryTrend: enquiryTrend.items,
                    byCategory: byCategory.items,
                    doctors: topDoctors.items,
                  });
                } catch (err) {
                  setExportError(err?.message || 'Could not create the PDF. Try again.');
                }
              }}
              className="inline-flex items-center gap-1 bg-surface-container-lowest px-4 py-2 text-label-md font-medium text-primary hover:bg-surface-container-low"
            >
              <Icon name="picture_as_pdf" size={18} /> PDF
            </button>
          </div>
        </div>
      </PageHeader>
      {exportError ? <p className="mb-md text-body-md text-error">{exportError}</p> : null}

      <div className="grid grid-cols-1 gap-lg sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total Farmers" icon="person_apron" loading={overview.loading} value={compactNumber(o?.farmers.total)} delta={o ? `${o.farmers.blocked} blocked` : null} />
        <MetricCard label="Active Doctors" icon="medical_services" tone="tertiary" loading={overview.loading} value={compactNumber(o?.doctors.active)} />
        <MetricCard label="Total Enquiries" icon="contact_support" tone="error" loading={overview.loading} value={compactNumber(o?.enquiries.total)} delta={o ? `${o.enquiries.last30d} in 30d` : null} deltaDir="up" />
        <MetricCard label="Avg. Doctor Rating" icon="star" tone="secondary" loading={topDoctors.loading} value={avgRating} />
      </div>

      <div className="mt-lg grid grid-cols-1 gap-lg lg:grid-cols-2">
        <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm">
          <h2 className="mb-md text-title-md text-on-surface">Farmer Growth (new registrations / month)</h2>
          {farmersTrend.error ? (
            <p className="text-body-md text-error">{farmersTrend.error}</p>
          ) : (
            <BarChart
              data={farmersTrend.items.map((r) => ({
                label: monthLabel(r.month),
                value: r.count,
              }))}
              height={260}
            />
          )}
        </section>

        <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm">
          <h2 className="mb-md text-title-md text-on-surface">Enquiry Trends</h2>
          {enquiryTrend.error ? (
            <p className="text-body-md text-error">{enquiryTrend.error}</p>
          ) : (
            <BarChart
              data={(enquiryTrend.items ?? []).map((d) => ({
                label: d.date?.slice(5) ?? '',
                value: d.count,
              }))}
              height={260}
            />
          )}
        </section>
      </div>

      <section className="mt-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm">
        <h2 className="mb-md text-title-md text-on-surface">Enquiry Volume by Category</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {byCategory.loading && <p className="text-body-md text-on-surface-variant">Loading…</p>}
          {!byCategory.loading && byCategory.items.length === 0 && (
            <p className="text-body-md text-on-surface-variant">No enquiries in this period.</p>
          )}
          {byCategory.items.map((c, i) => (
            <div
              key={c.categoryId}
              className="flex items-center justify-between rounded-lg border border-outline-variant/40 bg-surface-container-low p-3"
            >
              <span className="flex items-center gap-2 text-body-md text-on-surface">
                <Icon name="category" size={18} className={CATEGORY_TONE[i % CATEGORY_TONE.length]} />
                {c.name}
              </span>
              <span className="text-title-md font-semibold text-on-surface">{c.count}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-lg">
        <h2 className="mb-3 text-title-md text-on-surface">Doctor Performance Detail</h2>
        <DataTable
          columns={columns}
          rows={topDoctors.items}
          loading={topDoctors.loading}
          empty={{ icon: 'medical_services', title: 'No doctor data yet' }}
        />
      </section>
    </div>
  );
}
