import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { useCategoryOptions } from '../hooks/useReferenceData.js';
import { validateDoctor } from '../validation/doctor.js';
import { formatPhone } from '../lib/format.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import Avatar from '../components/Avatar.jsx';
import Button from '../components/Button.jsx';
import ChipsInput from '../components/ChipsInput.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import DataTable from '../components/DataTable.jsx';
import Drawer, { DetailRow } from '../components/Drawer.jsx';
import ListControls from '../components/ListControls.jsx';
import Modal from '../components/Modal.jsx';
import MultiSelect from '../components/MultiSelect.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import { SelectField, TextAreaField, TextField } from '../components/fields.jsx';
import { ErrorState } from '../components/states.jsx';

const EMPTY = {
  name: '',
  qualification: '',
  experienceYears: '',
  about: '',
  photoUrl: '',
  phone: '',
  email: '',
  verificationStatus: 'VERIFIED',
  languages: [],
  categoryIds: [],
};

function toForm(doctor) {
  if (!doctor) return { ...EMPTY };
  return {
    name: doctor.name ?? '',
    qualification: doctor.qualification ?? '',
    experienceYears: String(doctor.experienceYears ?? ''),
    about: doctor.about ?? '',
    photoUrl: doctor.photoUrl ?? '',
    phone: doctor.phone ?? '',
    email: doctor.email ?? '',
    verificationStatus: doctor.verificationStatus ?? 'VERIFIED',
    languages: doctor.languages ?? [],
    categoryIds: (doctor.categories ?? []).map((c) => c.id),
  };
}

function DoctorFormModal({ open, onClose, doctor, categoryOptions, onSaved }) {
  const isEdit = !!doctor;
  const [values, setValues] = useState(toForm(doctor));
  const [errors, setErrors] = useState({});
  const save = useMutation((payload) =>
    isEdit ? api.patch(`/doctors/${doctor.id}`, payload) : api.post('/doctors', payload),
  );

  const fileInputRef = useRef(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState('');

  useEffect(() => {
    if (open) {
      setValues(toForm(doctor));
      setErrors({});
      setUploadError('');
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doctor]);

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file) return;
    setUploadError('');
    setUploadBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/uploads/doctor-photo', formData);
      setValues((v) => ({ ...v, photoUrl: data.url }));
    } catch (err) {
      setUploadError(getApiErrorMessage(err, 'Upload failed. Please try again.'));
    } finally {
      setUploadBusy(false);
    }
  };

  const set = (k) => (e) =>
    setValues((v) => ({ ...v, [k]: e?.target ? e.target.value : e }));

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validateDoctor(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;

    const base = {
      name: values.name.trim(),
      qualification: values.qualification.trim(),
      experienceYears: Number(values.experienceYears),
      languages: values.languages,
      categoryIds: values.categoryIds,
      phone: values.phone.trim(),
      verificationStatus: values.verificationStatus,
    };
    const about = values.about.trim();
    const photoUrl = values.photoUrl.trim();
    const email = values.email.trim();
    const payload = isEdit
      ? {
          ...base,
          about: about || null,
          photoUrl: photoUrl || null,
          email: email || null,
        }
      : { ...base, ...(about && { about }), ...(photoUrl && { photoUrl }), ...(email && { email }) };

    try {
      await save.mutate(payload);
      onSaved();
      onClose();
    } catch {
      /* field errors surface via save.fieldErrors below */
    }
  };

  const fieldError = (k) => errors[k] ?? save.fieldErrors?.[k];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit doctor' : 'Add new doctor'}
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={save.busy} onClick={submit}>
            {isEdit ? 'Save changes' : 'Add doctor'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {save.fieldErrors?._form && (
          <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
            {save.fieldErrors._form}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name" required value={values.name} onChange={set('name')} error={fieldError('name')} />
          <TextField
            label="Qualification"
            required
            value={values.qualification}
            onChange={set('qualification')}
            error={fieldError('qualification')}
          />
          <TextField
            label="Experience (years)"
            required
            type="number"
            min="0"
            max="80"
            value={values.experienceYears}
            onChange={set('experienceYears')}
            error={fieldError('experienceYears')}
          />
          <TextField
            label="Phone / WhatsApp"
            required
            value={values.phone}
            onChange={set('phone')}
            error={fieldError('phone')}
            placeholder="+91 98765 43210"
          />
          <TextField
            label="Email"
            type="email"
            value={values.email}
            onChange={set('email')}
            error={fieldError('email')}
            placeholder="doctor@example.com"
          />
          <SelectField
            label="Verification status"
            required
            value={values.verificationStatus}
            onChange={set('verificationStatus')}
            error={fieldError('verificationStatus')}
          >
            <option value="VERIFIED">Verified</option>
            <option value="PENDING">Pending</option>
            <option value="REJECTED">Rejected</option>
          </SelectField>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-label-md font-medium text-on-surface">Photo</label>
          <div className="flex items-center gap-3">
            <Avatar name={values.name || 'Doctor'} src={values.photoUrl || undefined} size={56} />
            <Button
              type="button"
              variant="secondary"
              icon="upload"
              busy={uploadBusy}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadBusy ? 'Uploading…' : 'Upload from device'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={uploadPhoto}
            />
          </div>
          {uploadError && <p className="text-label-md text-error">{uploadError}</p>}
        </div>
        <TextField
          label="Photo URL"
          value={values.photoUrl}
          onChange={set('photoUrl')}
          error={fieldError('photoUrl')}
          hint="Set automatically after an upload, or paste a Drive/Dropbox share link."
          placeholder="https://…"
        />
        <TextAreaField label="About" value={values.about} onChange={set('about')} error={fieldError('about')} />
        <ChipsInput
          label="Languages"
          value={values.languages}
          onChange={set('languages')}
          error={fieldError('languages')}
          placeholder="Type a language and press Enter"
        />
        <MultiSelect
          label="Categories / specializations"
          options={categoryOptions}
          value={values.categoryIds}
          onChange={set('categoryIds')}
          error={fieldError('categoryIds')}
        />
      </form>
    </Modal>
  );
}

export default function DoctorsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { options: categoryOptions } = useCategoryOptions();

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);

  const params = useMemo(() => {
    const p = { page, pageSize: 15, status };
    if (q) p.q = q;
    if (category) p.category = category;
    return p;
  }, [q, category, status, page]);

  const { items, meta, loading, error, refetch } = useList('/doctors', params);

  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new, doctor = edit
  const [selected, setSelected] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  useEffect(() => {
    if (searchParams.get('new')) {
      setEditing(null);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const activate = async (doctor) => {
    await api.patch(`/doctors/${doctor.id}/activate`);
    refetch();
    setSelected((cur) => (cur?.id === doctor.id ? { ...cur, isActive: true } : cur));
  };

  const detail = selected ? (items.find((d) => d.id === selected.id) ?? selected) : null;

  const verificationBadge = (d) => {
    const status = d.verificationStatus || (d.isActive ? 'VERIFIED' : 'PENDING');
    if (status === 'VERIFIED') return <StatusBadge variant="success">Verified</StatusBadge>;
    if (status === 'REJECTED')
      return (
        <StatusBadge variant="error" icon="cancel">
          Rejected
        </StatusBadge>
      );
    return (
      <StatusBadge variant="neutral" icon="hourglass_empty">
        Pending
      </StatusBadge>
    );
  };

  const columns = [
    {
      key: 'name',
      header: 'Doctor Name',
      render: (d) => (
        <div className="flex items-center gap-3">
          <Avatar name={d.name} src={d.photoUrl || undefined} version={d.updatedAt} size={36} />
          <p className="text-title-md text-on-surface">{d.name}</p>
        </div>
      ),
    },
    {
      key: 'specialization',
      header: 'Specialization',
      render: (d) =>
        (d.categories ?? []).length ? (
          (d.categories ?? []).map((c) => c.name).join(', ')
        ) : (
          <span className="text-on-surface-variant">—</span>
        ),
    },
    {
      key: 'verification',
      header: 'Verification Status',
      render: verificationBadge,
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (d) => (
        <div>
          <p className="text-on-surface">{formatPhone(d.phone)}</p>
          {d.email ? <p className="text-label-md text-on-surface-variant">{d.email}</p> : null}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Doctors"
        description="Veterinary doctors, their specializations and visibility to farmers."
      >
        <Button icon="add" onClick={() => setEditing(null)}>
          Add New Doctor
        </Button>
      </PageHeader>

      <ListControls
        search={q}
        onSearch={(v) => {
          setQ(v);
          setPage(1);
        }}
        searchPlaceholder="Search name, phone, or qualification…"
        filterCount={(category ? 1 : 0) + (status !== 'all' ? 1 : 0)}
        onReset={() => {
          setCategory('');
          setStatus('all');
          setPage(1);
        }}
      >
        <SelectField
          label="Category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All categories</option>
          {categoryOptions.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Visibility"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </SelectField>
      </ListControls>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          loading={loading}
          onRowClick={setSelected}
          empty={{
            icon: 'medical_services',
            title: 'No doctors found',
            description: 'Add a doctor to make them available to farmers.',
            action: (
              <Button icon="add" onClick={() => setEditing(null)}>
                Add New Doctor
              </Button>
            ),
          }}
          footer={<Pagination meta={meta} onPageChange={setPage} />}
        />
      )}

      <DoctorFormModal
        open={editing !== undefined}
        doctor={editing || null}
        categoryOptions={categoryOptions}
        onClose={() => setEditing(undefined)}
        onSaved={() => {
          refetch();
        }}
      />

      <Drawer open={!!detail} onClose={() => setSelected(null)} title="Doctor details">
        {detail && (
          <div>
            <div className="mb-4 flex items-center gap-3">
              <Avatar
                name={detail.name}
                src={detail.photoUrl || undefined}
                version={detail.updatedAt}
                size={56}
              />
              <div>
                <p className="text-title-lg text-on-surface">{detail.name}</p>
                <p className="text-body-md text-on-surface-variant">{detail.qualification}</p>
              </div>
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              {verificationBadge(detail)}
              {detail.isActive ? (
                <StatusBadge variant="success">Visible to farmers</StatusBadge>
              ) : (
                <StatusBadge variant="neutral" icon="visibility_off">
                  Hidden from farmers
                </StatusBadge>
              )}
            </div>
            <DetailRow label="Phone">{formatPhone(detail.phone)}</DetailRow>
            <DetailRow label="Email">{detail.email || '—'}</DetailRow>
            <DetailRow label="Experience">{detail.experienceYears} yrs</DetailRow>
            <DetailRow label="Languages">
              {(detail.languages ?? []).length ? detail.languages.join(', ') : '—'}
            </DetailRow>
            <DetailRow label="Specialization">
              {(detail.categories ?? []).length
                ? detail.categories.map((c) => c.name).join(', ')
                : '—'}
            </DetailRow>
            {detail.about ? (
              <p className="mt-4 text-body-md text-on-surface-variant">{detail.about}</p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-2">
              <Button
                icon="edit"
                onClick={() => {
                  setEditing(detail);
                  setSelected(null);
                }}
              >
                Edit
              </Button>
              {detail.isActive ? (
                <Button variant="secondary" icon="block" onClick={() => setDeactivateTarget(detail)}>
                  Deactivate
                </Button>
              ) : (
                <Button variant="secondary" icon="check_circle" onClick={() => activate(detail)}>
                  Activate
                </Button>
              )}
              <Button
                variant="danger"
                icon="delete"
                onClick={() => setDeleteTarget(detail)}
              >
                Delete doctor
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!deactivateTarget}
        onClose={() => setDeactivateTarget(null)}
        title="Deactivate this doctor?"
        message={`${deactivateTarget?.name} will be hidden from farmers until reactivated.`}
        confirmLabel="Deactivate"
        danger
        onConfirm={async () => {
          await api.patch(`/doctors/${deactivateTarget.id}/deactivate`);
          refetch();
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this doctor permanently?"
        message={`${deleteTarget?.name}'s profile, specializations, enquiries, and associated ratings will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete doctor"
        danger
        onConfirm={async () => {
          await api.delete(`/doctors/${deleteTarget.id}`);
          refetch();
          setSelected(null);
        }}
      />
    </div>
  );
}
