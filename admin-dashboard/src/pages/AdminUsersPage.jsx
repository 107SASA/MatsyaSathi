import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { formatDate, initials } from '../lib/format.js';
import { validateAdminUser } from '../validation/adminUser.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import ListControls from '../components/ListControls.jsx';
import Modal from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Pagination from '../components/Pagination.jsx';
import { SelectField, TextField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

function roleLabel(user) {
  return user?.roleProfile?.name || (user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Support Staff');
}

function InviteModal({ open, onClose, roles, onSaved }) {
  const [values, setValues] = useState({
    userId: '',
    password: '',
    name: '',
    roleProfileId: '',
  });
  const [errors, setErrors] = useState({});
  const save = useMutation((payload) => api.post('/admin-users', payload));

  useEffect(() => {
    if (open) {
      setValues({
        userId: '',
        password: '',
        name: '',
        roleProfileId: roles.find((r) => r.slug === 'support-staff')?.id ?? roles[0]?.id ?? '',
      });
      setErrors({});
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, roles]);

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validateAdminUser(values, { mode: 'create' });
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;
    try {
      await save.mutate({
        userId: values.userId.trim().toLowerCase(),
        password: values.password,
        roleProfileId: values.roleProfileId,
        ...(values.name.trim() ? { name: values.name.trim() } : {}),
      });
      onSaved();
      onClose();
    } catch {
      /* field errors */
    }
  };

  const fieldError = (k) => errors[k] ?? save.fieldErrors?.[k];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add admin"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={save.busy} onClick={submit}>
            Create admin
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
        <TextField
          label="User ID"
          required
          value={values.userId}
          onChange={(e) => setValues((v) => ({ ...v, userId: e.target.value }))}
          error={fieldError('userId')}
          hint="Used to sign in. Letters, numbers, . _ -"
          placeholder="e.g. ramesh.kumar"
        />
        <TextField
          label="Display name (optional)"
          value={values.name}
          onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
          error={fieldError('name')}
          placeholder="e.g. Ramesh Kumar"
        />
        <TextField
          label="Password"
          type="password"
          required
          value={values.password}
          onChange={(e) => setValues((v) => ({ ...v, password: e.target.value }))}
          error={fieldError('password')}
          hint="At least 8 characters."
        />
        <SelectField
          label="Role"
          required
          value={values.roleProfileId}
          onChange={(e) => setValues((v) => ({ ...v, roleProfileId: e.target.value }))}
          error={fieldError('roleProfileId')}
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectField>
        <p className="text-label-md text-on-surface-variant">
          The new user will only see sidebar items granted to this role.
        </p>
      </form>
    </Modal>
  );
}

export default function AdminUsersPage({ embedded = false }) {
  const { user, setUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [deleteUser, setDeleteUser] = useState(null);
  const [saveError, setSaveError] = useState('');

  const params = useMemo(() => {
    const p = { page, pageSize: 12 };
    if (q) p.q = q;
    if (roleFilter) p.roleProfileId = roleFilter;
    return p;
  }, [q, roleFilter, page]);

  const { items, meta, loading, error, refetch } = useList('/admin-users', params);
  const roles = useList('/admin-roles');
  const roleItems = roles.items ?? [];

  useEffect(() => {
    if (searchParams.get('new')) {
      setInviteOpen(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const assignRole = async (admin, roleProfileId) => {
    setSaveError('');
    try {
      const { data } = await api.patch(`/admin-users/${admin.id}`, { roleProfileId });
      refetch();
      if (data.id === user?.id) setUser((cur) => (cur ? { ...cur, ...data } : cur));
    } catch (err) {
      setSaveError(getApiErrorMessage(err));
    }
  };

  return (
    <div>
      {embedded ? (
        <div className="mb-lg flex justify-end">
          <Button icon="person_add" onClick={() => setInviteOpen(true)}>
            Add Admin
          </Button>
        </div>
      ) : (
        <PageHeader
          title="Admin Users"
          description="View, add, and assign roles. Each role controls which sidebar items the user can open."
        >
          <Button icon="person_add" onClick={() => setInviteOpen(true)}>
            Add Admin
          </Button>
        </PageHeader>
      )}

      {saveError ? <p className="mb-md text-body-md text-error">{saveError}</p> : null}

      <ListControls
        search={q}
        onSearch={(v) => {
          setQ(v);
          setPage(1);
        }}
        searchPlaceholder="Search by name or user ID…"
        filterCount={roleFilter ? 1 : 0}
        onReset={() => {
          setRoleFilter('');
          setPage(1);
        }}
      >
        <SelectField
          label="Role"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All roles</option>
          {roleItems.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectField>
      </ListControls>

      {error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : loading ? (
        <LoadingState label="Loading admins…" />
      ) : items.length === 0 ? (
        <EmptyState icon="admin_panel_settings" title="No admin users found" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-md md:grid-cols-2 xl:grid-cols-3">
            {items.map((a) => {
              const isSelf = a.id === user?.id;
              return (
                <div
                  key={a.id}
                  className={`rounded-xl border bg-surface-container-lowest p-md text-left shadow-sm ${
                    a.role === 'SUPER_ADMIN'
                      ? 'border-outline-variant border-l-4 border-l-primary'
                      : 'border-outline-variant'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary-container text-title-md font-semibold text-on-primary-container">
                      {initials(a.name || a.userId)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-title-md text-on-surface">
                        {a.name || a.userId}
                        {isSelf && (
                          <span className="ml-1 text-label-md text-on-surface-variant">(you)</span>
                        )}
                      </p>
                      <p className="truncate text-label-md text-on-surface-variant">
                        {a.name ? a.userId : `Added ${formatDate(a.createdAt)}`}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-primary-container px-3 py-1 text-label-md font-medium text-on-primary-container">
                      {roleLabel(a)}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-outline-variant/40 pt-3">
                    <select
                      value={a.roleProfileId ?? ''}
                      onChange={(e) => {
                        if (e.target.value) assignRole(a, e.target.value);
                      }}
                      className="max-w-[55%] rounded-lg border border-outline-variant bg-surface-container-lowest px-2 py-1 text-label-md text-on-surface"
                    >
                      {roleItems.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isSelf) setDeleteUser(a);
                      }}
                      className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error"
                      title={isSelf ? 'You cannot delete your own account' : 'Delete'}
                      disabled={isSelf}
                      style={isSelf ? { opacity: 0.3 } : undefined}
                    >
                      <Icon name="delete" size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {meta && meta.totalPages > 1 && (
            <div className="mt-lg overflow-hidden rounded-xl border border-outline-variant">
              <Pagination meta={meta} onPageChange={setPage} />
            </div>
          )}
        </>
      )}

      <InviteModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roles={roleItems}
        onSaved={refetch}
      />

      <ConfirmDialog
        open={!!deleteUser}
        onClose={() => setDeleteUser(null)}
        title="Delete this admin?"
        message={`${deleteUser?.userId} will lose all access to the admin console.`}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await api.delete(`/admin-users/${deleteUser.id}`);
          refetch();
        }}
      />
    </div>
  );
}
