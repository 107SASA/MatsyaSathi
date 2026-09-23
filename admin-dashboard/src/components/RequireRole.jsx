import { useAuth } from '../auth/AuthContext.jsx';
import Icon from './Icon.jsx';

/**
 * Gate a route (or any subtree) by role. Must be rendered inside the protected
 * layout, so `user` is guaranteed to be set.
 */
export default function RequireRole({ roles, children }) {
  const { user } = useAuth();
  const allowed = !roles || roles.length === 0 || roles.includes(user?.role);

  if (allowed) return children;

  return (
    <div className="mx-auto max-w-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-10 text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-error-container text-on-error-container">
        <Icon name="lock" />
      </span>
      <h1 className="mt-3 text-title-lg text-on-surface">Not authorised</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">
        Your role (<span className="font-medium">{user?.role ?? 'unknown'}</span>) doesn&apos;t have
        access to this section.
      </p>
    </div>
  );
}
