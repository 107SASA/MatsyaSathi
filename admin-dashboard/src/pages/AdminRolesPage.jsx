import { useEffect, useState } from 'react';

import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ALL_MODULE_KEYS, DEFAULT_STAFF_MODULES } from '../auth/permissions.js';
import { useList } from '../hooks/useList.js';
import { useMutation } from '../hooks/useMutation.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { validateRole } from '../validation/adminUser.js';
import Button from '../components/Button.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import PermissionChecks from '../components/PermissionChecks.jsx';
import { TextField } from '../components/fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/states.jsx';

function CreateRoleModal({ open, onClose, onSaved }) {
  const [values, setValues] = useState({ name: '', permissions: [...DEFAULT_STAFF_MODULES] });
  const [errors, setErrors] = useState({});
  const save = useMutation((payload) => api.post('/admin-roles', payload));

  useEffect(() => {
    if (open) {
      setValues({ name: '', permissions: [...DEFAULT_STAFF_MODULES] });
      setErrors({});
      save.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validateRole(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;
    try {
      const created = await save.mutate({
        name: values.name.trim(),
        permissions: values.permissions,
      });
      onSaved(created);
      onClose();
    } catch {
      /* field errors */
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create role"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={save.busy} onClick={submit}>
            Create role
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
          label="Role name"
          required
          value={values.name}
          onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
          error={errors.name ?? save.fieldErrors?.name}
          placeholder="e.g. Content Admin"
        />
        <PermissionChecks
          selected={values.permissions}
          onToggle={(key) =>
            setValues((v) => ({
              ...v,
              permissions: v.permissions.includes(key)
                ? v.permissions.filter((k) => k !== key)
                : [...v.permissions, key],
            }))
          }
        />
      </form>
    </Modal>
  );
}

export default function AdminRolesPage({ embedded = false }) {
  const { user, setUser } = useAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteRole, setDeleteRole] = useState(null);
  const [selectedRoleId, setSelectedRoleId] = useState('');
  const [draftName, setDraftName] = useState('');
  const [draftPerms, setDraftPerms] = useState([]);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const roles = useList('/admin-roles');
  const roleItems = roles.items ?? [];
  const selectedRole = roleItems.find((r) => r.id === selectedRoleId) ?? roleItems[0] ?? null;
  const roleLocked = selectedRole?.privilege === 'SUPER_ADMIN';

  useEffect(() => {
    if (selectedRole && !selectedRoleId) setSelectedRoleId(selectedRole.id);
  }, [selectedRole?.id, selectedRoleId]);

  useEffect(() => {
    if (!selectedRole) return;
    setDraftName(selectedRole.name);
    setDraftPerms(
      selectedRole.privilege === 'SUPER_ADMIN' ? [...ALL_MODULE_KEYS] : [...(selectedRole.permissions ?? [])],
    );
    setSaveError('');
  }, [selectedRole?.id, selectedRole?.updatedAt]);

  const saveRole = async () => {
    if (!selectedRole) return;
    setSaving(true);
    setSaveError('');
    try {
      await api.patch(`/admin-roles/${selectedRole.id}`, {
        ...(!selectedRole.isSystem && draftName.trim() !== selectedRole.name
          ? { name: draftName.trim() }
          : {}),
        permissions: roleLocked ? ALL_MODULE_KEYS : draftPerms,
      });
      roles.refetch();
      if (user?.roleProfileId === selectedRole.id) {
        const me = await api.get('/auth/me');
        setUser(me.data.user);
      }
    } catch (err) {
      setSaveError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {embedded ? (
        <div className="mb-lg flex justify-end">
          <Button icon="shield_person" onClick={() => setCreateOpen(true)}>
            Create Role
          </Button>
        </div>
      ) : (
        <PageHeader
          title="Roles & Permissions"
          description="Define roles and the sidebar modules each role can open. Assign roles to users on Admin Users."
        >
          <Button icon="shield_person" onClick={() => setCreateOpen(true)}>
            Create Role
          </Button>
        </PageHeader>
      )}

      {roles.error ? (
        <ErrorState message={roles.error} onRetry={roles.refetch} />
      ) : roles.loading && !roleItems.length ? (
        <LoadingState label="Loading roles…" />
      ) : roleItems.length === 0 ? (
        <EmptyState icon="shield_person" title="No roles yet" />
      ) : (
        <div className="grid grid-cols-1 gap-lg xl:grid-cols-3">
          <div className="space-y-md xl:col-span-1">
            {roleItems.map((r) => {
              const active = selectedRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRoleId(r.id)}
                  className={`w-full rounded-xl border bg-surface-container-lowest p-md text-left shadow-sm transition-shadow hover:shadow-md ${
                    r.privilege === 'SUPER_ADMIN'
                      ? 'border-outline-variant border-l-4 border-l-primary'
                      : 'border-outline-variant'
                  } ${active ? 'ring-2 ring-primary' : ''}`}
                >
                  <p className="text-title-md text-on-surface">{r.name}</p>
                  <p className="mt-1 text-label-md text-on-surface-variant">
                    {r.userCount ?? 0} user{(r.userCount ?? 0) === 1 ? '' : 's'}
                    {r.isSystem ? ' · built-in' : ''}
                  </p>
                </button>
              );
            })}
          </div>

          <section className="flex h-fit flex-col overflow-hidden rounded-xl border border-outline-variant bg-surface-container-lowest shadow-sm xl:col-span-2">
            {selectedRole ? (
              <>
                <div className="space-y-6 p-lg">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-full bg-primary-container text-on-primary-container">
                      <Icon name="shield_person" />
                    </span>
                    <div>
                      <h3 className="text-title-lg text-on-surface">{selectedRole.name}</h3>
                      <p className="text-body-md text-on-surface-variant">
                        {selectedRole.userCount ?? 0} user
                        {(selectedRole.userCount ?? 0) === 1 ? '' : 's'} on this role
                      </p>
                    </div>
                  </div>
                  <TextField
                    label="Role name"
                    value={draftName}
                    disabled={selectedRole.isSystem}
                    onChange={(e) => setDraftName(e.target.value)}
                  />
                  <PermissionChecks
                    locked={roleLocked}
                    selected={draftPerms}
                    onToggle={(key) =>
                      setDraftPerms((cur) =>
                        cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key],
                      )
                    }
                  />
                  {saveError ? <p className="text-label-md text-error">{saveError}</p> : null}
                </div>
                <div className="flex flex-wrap justify-end gap-3 border-t border-outline-variant/50 bg-surface-container-low p-lg">
                  {!selectedRole.isSystem ? (
                    <Button variant="danger" onClick={() => setDeleteRole(selectedRole)}>
                      Delete role
                    </Button>
                  ) : null}
                  <Button busy={saving} onClick={saveRole}>
                    Save Changes
                  </Button>
                </div>
              </>
            ) : (
              <p className="p-lg text-body-md text-on-surface-variant">Select a role to edit.</p>
            )}
          </section>
        </div>
      )}

      <CreateRoleModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={(created) => {
          roles.refetch();
          if (created?.id) setSelectedRoleId(created.id);
        }}
      />

      <ConfirmDialog
        open={!!deleteRole}
        onClose={() => setDeleteRole(null)}
        title="Delete this role?"
        message={`"${deleteRole?.name}" will be removed. Users on this role must be reassigned first.`}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await api.delete(`/admin-roles/${deleteRole.id}`);
          setSelectedRoleId('');
          roles.refetch();
        }}
      />
    </div>
  );
}
