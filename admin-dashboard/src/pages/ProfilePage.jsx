import { useEffect, useState } from 'react';

import { api } from '../lib/api.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useMutation } from '../hooks/useMutation.js';
import { initials } from '../lib/format.js';
import { validatePasswordChange, validateProfileName } from '../validation/profile.js';
import Button from '../components/Button.jsx';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Toggle from '../components/Toggle.jsx';
import { TextField } from '../components/fields.jsx';

export default function ProfilePage() {
  const { user, logout, setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [nameErrors, setNameErrors] = useState({});
  const [pass, setPass] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passErrors, setPassErrors] = useState({});
  const [passOk, setPassOk] = useState('');
  const [prefError, setPrefError] = useState('');

  const saveProfile = useMutation((payload) => api.patch('/auth/admin/profile', payload));
  const savePassword = useMutation((payload) => api.post('/auth/admin/password', payload));

  useEffect(() => {
    setName(user?.name ?? '');
  }, [user?.name]);

  const patchDarkMode = async (darkMode) => {
    setPrefError('');
    try {
      const data = await saveProfile.mutate({ darkMode });
      if (data.user ?? data) setUser(data.user ?? data);
    } catch (err) {
      setPrefError(err?.response?.data?.error?.message || 'Could not update appearance.');
    }
  };

  const submitName = async (e) => {
    e.preventDefault();
    const errors = validateProfileName(name);
    setNameErrors(errors);
    if (Object.keys(errors).length) return;
    try {
      const data = await saveProfile.mutate({ name: name.trim() });
      if (data.user ?? data) setUser(data.user ?? data);
      setEditing(false);
    } catch {
      /* fieldErrors */
    }
  };

  const submitPassword = async (e) => {
    e.preventDefault();
    setPassOk('');
    const errors = validatePasswordChange(pass);
    setPassErrors(errors);
    if (Object.keys(errors).length) return;
    try {
      await savePassword.mutate({
        currentPassword: pass.currentPassword,
        newPassword: pass.newPassword,
      });
      setPass({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPassOk('Password updated.');
    } catch {
      /* fieldErrors */
    }
  };

  const displayName = user?.name?.trim() || user?.userId || 'Admin';
  const roleName =
    user?.roleProfile?.name || (user?.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Support Staff');
  const nameFieldError = nameErrors.name ?? saveProfile.fieldErrors?.name;
  const passField = (k) => passErrors[k] ?? savePassword.fieldErrors?.[k];

  return (
    <div>
      <PageHeader
        title="Platform Settings"
        description="Manage your account details and password."
      />

      <div className="grid grid-cols-1 gap-xl lg:grid-cols-3">
        <div className="flex flex-col gap-xl lg:col-span-1">
          <section className="flex flex-col items-center rounded-lg border border-outline-variant bg-surface-container-lowest p-xl text-center shadow-sm">
            <span className="mb-4 grid h-24 w-24 place-items-center rounded-full border-4 border-surface-container-highest bg-primary-container text-headline-md font-semibold text-on-primary-container">
              {initials(displayName)}
            </span>
            <h2 className="mb-1 text-title-lg text-on-surface">{displayName}</h2>
            <p className="mb-4 text-body-md text-on-surface-variant">{user?.userId}</p>
            <span className="mb-6 rounded-full bg-primary-container px-3 py-1 text-label-md text-on-primary-container">
              {roleName}
            </span>
            <button
              type="button"
              onClick={() => {
                setName(user?.name ?? '');
                setNameErrors({});
                saveProfile.reset();
                setEditing(true);
              }}
              className="flex w-full items-center justify-center gap-2 rounded border border-primary py-2 px-4 text-label-lg text-primary transition-colors hover:bg-surface-container-highest"
            >
              <Icon name="edit" size={18} />
              Edit Profile
            </button>
            <div className="mt-6 flex w-full items-center justify-between gap-4 border-t border-outline-variant pt-5 text-left">
              <div>
                <p className="text-body-md font-medium text-on-surface">Dark Mode</p>
                <p className="text-label-md text-on-surface-variant">Use a darker console theme</p>
              </div>
              <Toggle
                checked={Boolean(user?.darkMode)}
                onChange={patchDarkMode}
                disabled={saveProfile.busy}
                label="Dark Mode"
              />
            </div>
            {prefError ? <p className="mt-2 text-label-md text-error">{prefError}</p> : null}
          </section>
        </div>

        <div className="flex flex-col gap-xl lg:col-span-2">
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-xl shadow-sm">
            <h3 className="mb-6 border-b border-outline-variant pb-4 text-title-md text-on-surface">
              Change Password
            </h3>
            <form className="max-w-lg space-y-6" onSubmit={submitPassword}>
              {savePassword.fieldErrors?._form && (
                <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
                  {savePassword.fieldErrors._form}
                </p>
              )}
              {passOk && (
                <p className="rounded-lg bg-tertiary-fixed px-3 py-2 text-body-md text-on-tertiary-fixed-variant">
                  {passOk}
                </p>
              )}
              <TextField
                label="Current Password"
                type="password"
                autoComplete="current-password"
                value={pass.currentPassword}
                onChange={(e) => setPass((p) => ({ ...p, currentPassword: e.target.value }))}
                error={passField('currentPassword')}
                placeholder="Enter current password"
              />
              <TextField
                label="New Password"
                type="password"
                autoComplete="new-password"
                value={pass.newPassword}
                onChange={(e) => setPass((p) => ({ ...p, newPassword: e.target.value }))}
                error={passField('newPassword')}
                hint="Must be at least 8 characters."
                placeholder="Enter new password"
              />
              <TextField
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                value={pass.confirmPassword}
                onChange={(e) => setPass((p) => ({ ...p, confirmPassword: e.target.value }))}
                error={passField('confirmPassword')}
                placeholder="Confirm new password"
              />
              <Button type="submit" busy={savePassword.busy}>
                Update Password
              </Button>
            </form>
          </section>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={logout}
              className="flex items-center justify-center gap-2 rounded border border-error px-8 py-3 text-label-lg text-error shadow-sm transition-colors hover:bg-error hover:text-on-error"
            >
              <Icon name="logout" size={20} />
              Logout Session
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Edit Profile"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button busy={saveProfile.busy} onClick={submitName}>
              Save
            </Button>
          </>
        }
      >
        <form onSubmit={submitName} className="space-y-4">
          {saveProfile.fieldErrors?._form && (
            <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
              {saveProfile.fieldErrors._form}
            </p>
          )}
          <TextField
            label="Display name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={nameFieldError}
            placeholder="e.g. Ramesh Kumar"
          />
          <TextField label="User ID" value={user?.userId ?? ''} disabled />
        </form>
      </Modal>
    </div>
  );
}
