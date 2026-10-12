import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { useList } from '../hooks/useList.js';
import BroadcastComposer from '../components/broadcasts/BroadcastComposer.jsx';
import BroadcastHistory from '../components/broadcasts/BroadcastHistory.jsx';
import TemplateManager from '../components/broadcasts/TemplateManager.jsx';
import Icon from '../components/Icon.jsx';
import PageHeader from '../components/PageHeader.jsx';
import StatusBadge from '../components/StatusBadge.jsx';

const TABS = [
  { id: 'compose', label: 'New broadcast', icon: 'edit_square' },
  { id: 'history', label: 'History', icon: 'history' },
  { id: 'templates', label: 'Templates', icon: 'note_stack' },
];

const QUALITY = {
  GREEN: { label: 'High', variant: 'success' },
  YELLOW: { label: 'Medium', variant: 'neutral' },
  RED: { label: 'Low', variant: 'error' },
  UNKNOWN: { label: 'Not rated yet', variant: 'neutral' },
};

/** Sending number, Meta quality rating and daily limit at a glance. */
function AccountStrip({ account, loading }) {
  if (loading && !account) {
    return <div className="mb-lg h-[68px] animate-pulse rounded-xl bg-surface-container-low" />;
  }
  if (!account) return null;
  const phone = account.phoneNumber;
  const quality = QUALITY[phone?.qualityRating] ?? QUALITY.UNKNOWN;

  return (
    <div className="mb-lg flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border border-outline-variant bg-surface-container-lowest px-lg py-3 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-tertiary-fixed text-tertiary">
          <Icon name="chat" filled />
        </span>
        <div>
          <p className="text-title-md text-on-surface">{phone?.verifiedName ?? 'WhatsApp number'}</p>
          <p className="text-label-md text-on-surface-variant">{phone?.displayPhoneNumber ?? '—'}</p>
        </div>
      </div>
      {phone ? (
        <>
          <div>
            <p className="text-label-md text-on-surface-variant">Quality rating</p>
            <StatusBadge variant={quality.variant}>{quality.label}</StatusBadge>
          </div>
          <div>
            <p className="text-label-md text-on-surface-variant">Daily limit</p>
            <p className="text-title-md text-on-surface">
              {phone.messagingLimitTier === 'TIER_UNLIMITED'
                ? 'Unlimited'
                : phone.dailyLimit == null
                  ? 'Unknown'
                  : `${phone.dailyLimit.toLocaleString('en-IN')} / 24h`}
            </p>
          </div>
        </>
      ) : (
        <p className="text-label-md text-error">{account.error ?? 'Could not read the number status.'}</p>
      )}
      {account.mode === 'mock' && (
        <span className="ml-auto">
          <StatusBadge variant="info" icon="science">
            Mock mode
          </StatusBadge>
        </span>
      )}
    </div>
  );
}

export default function BroadcastsPage() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'compose';
  const openId = params.get('b');

  const go = (next, extra = {}) => setParams({ ...(next === 'compose' ? {} : { tab: next }), ...extra }, { replace: true });

  const account = useList('/whatsapp-broadcasts/account');
  const [refresh, setRefresh] = useState(false);
  const templateParams = useMemo(() => (refresh ? { refresh: 'true' } : {}), [refresh]);
  const templates = useList('/whatsapp-broadcasts/templates', templateParams);
  const reloadTemplates = () => (refresh ? templates.refetch() : setRefresh(true));

  return (
    <div>
      <PageHeader
        title="WhatsApp Broadcast"
        description="Send approved WhatsApp templates to your farmers. Replies arrive in the WhatsApp Inbox."
      />

      <AccountStrip account={account.data} loading={account.loading} />

      <div className="mb-lg inline-flex rounded-full border border-outline-variant bg-surface-container-low p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => go(t.id)}
            className={`flex items-center gap-2 rounded-full px-4 py-2 text-label-lg font-medium transition-colors ${
              tab === t.id
                ? 'bg-primary-container text-on-primary-container shadow-sm'
                : 'text-on-surface-variant hover:bg-surface-container-high'
            }`}
          >
            <Icon name={t.icon} size={18} />
            <span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>

      {tab === 'compose' && (
        <BroadcastComposer
          templates={templates.data?.items}
          templatesLoading={templates.loading}
          templatesError={templates.error}
          onRetryTemplates={reloadTemplates}
          account={account.data}
          onManageTemplates={() => go('templates')}
          onCreated={(b) => go('history', { b: b.id })}
        />
      )}
      {tab === 'history' && (
        <BroadcastHistory openId={openId} onOpen={(id) => go('history', id ? { b: id } : {})} />
      )}
      {tab === 'templates' && (
        <TemplateManager
          templates={templates.data?.items}
          loading={templates.loading}
          error={templates.error}
          onRefresh={reloadTemplates}
        />
      )}
    </div>
  );
}
