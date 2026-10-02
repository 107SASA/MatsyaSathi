import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { useDoctorOptions, useFarmerOptions } from '../hooks/useReferenceData.js';
import { formatDateTime, formatPhone } from '../lib/format.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/Button.jsx';
import DataTable from '../components/DataTable.jsx';
import Drawer, { DetailRow } from '../components/Drawer.jsx';
import ListControls from '../components/ListControls.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { SelectField, TextField } from '../components/fields.jsx';
import { ErrorState } from '../components/states.jsx';

export default function EnquiriesPage() {
  const { options: doctorOptions, doctors } = useDoctorOptions();
  const { options: farmerOptions } = useFarmerOptions();

  const [q, setQ] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [farmerId, setFarmerId] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const prescriptionInput = useRef(null);

  const params = useMemo(() => {
    const p = { page, pageSize: 15 };
    if (q) p.q = q;
    if (doctorId) p.doctorId = doctorId;
    if (farmerId) p.farmerId = farmerId;
    if (status) p.status = status;
    if (from) p.from = from;
    if (to) p.to = to;
    return p;
  }, [q, doctorId, farmerId, status, from, to, page]);

  const { items, meta, data, loading, error, refetch } = useList('/enquiries', params);
  const pendingCount = data?.pendingCount ?? 0;
  const extraFilterCount = [doctorId, farmerId, status, from, to].filter(Boolean).length;
  const hasFilters = !!(q || extraFilterCount);

  const enquiry = selected ? (items.find((e) => e.id === selected.id) ?? selected) : null;
  const farmer = enquiry?.farmer;
  const doctor = enquiry?.doctor;

  const uploadPrescription = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !enquiry) return;
    setBusy(true);
    setActionError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data: updated } = await api.post(`/enquiries/${enquiry.id}/prescription`, formData);
      setSelected(updated);
      refetch();
    } catch (err) {
      setActionError(getApiErrorMessage(err, 'Could not upload the prescription.'));
    } finally {
      setBusy(false);
    }
  };

  const patchEnquiry = async (body) => {
    if (!enquiry) return;
    setBusy(true);
    setActionError('');
    try {
      const { data: updated } = await api.patch(`/enquiries/${enquiry.id}`, body);
      setSelected(updated);
      refetch();
    } catch (err) {
      setActionError(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    {
      key: 'farmer',
      header: 'Farmer',
      render: (e) => (
        <div className="flex items-center gap-3">
          <Avatar name={e.farmer?.name} src={e.farmer?.photoUrl || undefined} size={36} />
          <div>
            <p className="text-title-md text-on-surface">{e.farmer?.name ?? '—'}</p>
            <p className="text-label-md text-on-surface-variant">{formatPhone(e.farmer?.phone)}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'doctor',
      header: 'Doctor',
      render: (e) => (
        <div>
          <p className="text-on-surface">{e.doctor?.name ?? '—'}</p>
          <p className="text-label-md text-on-surface-variant">
            {e.category?.name || e.doctor?.qualification || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'message',
      header: 'Opening message',
      render: (e) => (
        <p className="max-w-xs truncate text-on-surface-variant">{e.messagePreview || '—'}</p>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date & time',
      render: (e) => (
        <span className="whitespace-nowrap text-on-surface-variant">{formatDateTime(e.createdAt)}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (e) =>
        e.status === 'RESOLVED' ? (
          <StatusBadge variant="success">Resolved</StatusBadge>
        ) : (
          <StatusBadge variant="error">Pending</StatusBadge>
        ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Enquiries"
        description="WhatsApp consultations logged from the farmer app."
      >
        {pendingCount > 0 ? (
          <span className="rounded-full bg-error-container px-3 py-1 text-label-md text-on-error-container">
            {pendingCount} pending
          </span>
        ) : null}
      </PageHeader>

      <ListControls
        search={q}
        onSearch={(v) => {
          setQ(v);
          setPage(1);
        }}
        searchPlaceholder="Search farmer, doctor, or message…"
        filterCount={extraFilterCount}
        onReset={() => {
          setDoctorId('');
          setFarmerId('');
          setStatus('');
          setFrom('');
          setTo('');
          setPage(1);
        }}
      >
        <SelectField
          label="Doctor"
          value={doctorId}
          onChange={(e) => {
            setDoctorId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All doctors</option>
          {doctorOptions.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Farmer"
          value={farmerId}
          onChange={(e) => {
            setFarmerId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All farmers</option>
          {farmerOptions.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </SelectField>
        <TextField
          label="From"
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
        />
        <TextField
          label="To"
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
        />
        <SelectField
          label="Status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="RESOLVED">Resolved</option>
        </SelectField>
      </ListControls>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          loading={loading}
          onRowClick={(row) => {
            setActionError('');
            setSelected(row);
          }}
          empty={{
            icon: 'contact_support',
            title: 'No enquiries found',
            description: hasFilters
              ? 'Try clearing the filters above.'
              : 'Enquiries appear here when a farmer taps Continue to WhatsApp.',
          }}
          footer={<Pagination meta={meta} onPageChange={setPage} />}
        />
      )}

      <Drawer
        open={!!enquiry}
        onClose={() => {
          setSelected(null);
          setActionError('');
        }}
        title="Enquiry details"
      >
        {enquiry && (
          <div>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar name={farmer?.name} src={farmer?.photoUrl || undefined} size={56} />
                <div>
                  <p className="text-title-lg text-on-surface">{farmer?.name ?? '—'}</p>
                  <p className="text-body-md text-on-surface-variant">{formatPhone(farmer?.phone)}</p>
                </div>
              </div>
              {enquiry.status === 'RESOLVED' ? (
                <StatusBadge variant="success">Resolved</StatusBadge>
              ) : (
                <StatusBadge variant="error">Pending</StatusBadge>
              )}
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-label-md">
              <Link
                to={`/farmers?q=${encodeURIComponent(farmer?.phone || farmer?.name || '')}`}
                className="text-primary hover:underline"
              >
                View farmer profile
              </Link>
              {/* Linked by the webhook when the farmer's WhatsApp message arrives. */}
              {enquiry.conversationId ? (
                <Link
                  to={`/inbox?c=${encodeURIComponent(enquiry.conversationId)}`}
                  className="text-primary hover:underline"
                >
                  Open WhatsApp chat
                </Link>
              ) : (
                <span className="text-on-surface-variant">No WhatsApp message received yet</span>
              )}
            </div>

            <DetailRow label="Location">
              {[farmer?.village, farmer?.district, farmer?.state].filter(Boolean).join(', ') || '—'}
            </DetailRow>
            <DetailRow label="Pond / species">
              {[
                farmer?.pondSize != null ? `${farmer.pondSize} acres` : null,
                farmer?.species,
              ]
                .filter(Boolean)
                .join(' · ') || '—'}
            </DetailRow>
            <DetailRow label="Category">{enquiry.category?.name || '—'}</DetailRow>
            <DetailRow label="Logged">{formatDateTime(enquiry.createdAt)}</DetailRow>
            {enquiry.status === 'RESOLVED' ? (
              <DetailRow label="Resolved">{formatDateTime(enquiry.resolvedAt)}</DetailRow>
            ) : null}
            {enquiry.rating != null ? (
              <DetailRow label="Farmer rating">{enquiry.rating}/5</DetailRow>
            ) : null}

            <div className="mt-5">
              <p className="mb-2 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
                Opening message
              </p>
              <p className="whitespace-pre-wrap rounded-lg border border-outline-variant bg-surface-container-low p-3 text-body-md text-on-surface">
                {enquiry.messagePreview || '—'}
              </p>
            </div>

            <div className="mt-5">
              <p className="mb-2 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
                Assigned doctor
              </p>
              <div className="mb-3 flex items-center gap-3">
                <Avatar
                  name={doctor?.name}
                  src={doctor?.photoUrl || undefined}
                  version={doctor?.updatedAt}
                  size={40}
                />
                <div>
                  <p className="text-title-md text-on-surface">{doctor?.name ?? '—'}</p>
                  <p className="text-label-md text-on-surface-variant">
                    {[
                      doctor?.qualification,
                      doctor?.phone ? formatPhone(doctor.phone) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') ||
                      enquiry.category?.name ||
                      'Specialist'}
                  </p>
                </div>
              </div>
              <SelectField
                label="Reassign"
                value={doctor?.id ?? ''}
                disabled={busy}
                onChange={(e) => {
                  if (e.target.value && e.target.value !== doctor?.id) {
                    patchEnquiry({ doctorId: e.target.value });
                  }
                }}
              >
                {doctorOptions.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
                {doctor && !doctors.some((d) => d.id === doctor.id) ? (
                  <option value={doctor.id}>{doctor.name}</option>
                ) : null}
              </SelectField>
            </div>

            <div className="mt-5">
              <p className="mb-2 text-label-md font-medium uppercase tracking-wider text-on-surface-variant">
                Prescription
              </p>
              {enquiry.prescriptionUrl ? (
                <a
                  href={enquiry.prescriptionUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mb-3 block text-label-md text-primary hover:underline"
                >
                  {enquiry.prescriptionFileName || 'View prescription'}
                </a>
              ) : (
                <p className="mb-3 text-body-md text-on-surface-variant">
                  No prescription uploaded yet. The farmer will see it in Consultation History.
                </p>
              )}
              <input
                ref={prescriptionInput}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={uploadPrescription}
              />
              <Button
                variant="secondary"
                icon="upload_file"
                busy={busy}
                disabled={busy}
                onClick={() => prescriptionInput.current?.click()}
              >
                {enquiry.prescriptionUrl ? 'Replace prescription' : 'Add prescription'}
              </Button>
            </div>

            {actionError ? <p className="mt-3 text-label-md text-error">{actionError}</p> : null}

            <div className="mt-6 flex flex-wrap gap-2">
              {enquiry.status === 'RESOLVED' ? (
                <Button
                  variant="secondary"
                  icon="replay"
                  busy={busy}
                  disabled={busy}
                  onClick={() => patchEnquiry({ status: 'PENDING' })}
                >
                  Reopen
                </Button>
              ) : (
                <Button
                  icon="check_circle"
                  busy={busy}
                  disabled={busy}
                  onClick={() => patchEnquiry({ status: 'RESOLVED' })}
                >
                  Mark resolved
                </Button>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
