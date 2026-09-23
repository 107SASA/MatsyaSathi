import { useSearchParams } from 'react-router-dom';

import PageHeader from '../components/PageHeader.jsx';
import AdminUsersPage from './AdminUsersPage.jsx';
import AdminRolesPage from './AdminRolesPage.jsx';

const TABS = [
  { id: 'users', label: 'Users' },
  { id: 'roles', label: 'Roles & Permissions' },
];

export default function AdminManagementPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'roles' ? 'roles' : 'users';

  return (
    <div>
      <PageHeader
        title="Admin Management"
        description="Create users and control which sidebar items each role can open."
      />

      <div className="mb-lg inline-flex rounded-full border border-outline-variant bg-surface-container-low p-1">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setParams(t.id === 'users' ? {} : { tab: t.id }, { replace: true })}
              className={`rounded-full px-5 py-2 text-label-lg font-medium transition-colors ${
                active
                  ? 'bg-primary-container text-on-primary-container shadow-sm'
                  : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'roles' ? <AdminRolesPage embedded /> : <AdminUsersPage embedded />}
    </div>
  );
}
