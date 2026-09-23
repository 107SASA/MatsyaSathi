import { Navigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext.jsx';
import { canAccess, firstAllowedPath } from '../auth/permissions.js';

/** Gate a route by sidebar module key. Super Admin always passes. */
export default function RequirePermission({ module, children }) {
  const { user } = useAuth();
  if (canAccess(user, module)) return children;
  return <Navigate to={firstAllowedPath(user)} replace />;
}
