import { useEffect, useMemo, useState } from 'react';

import { api } from '../../lib/api.js';
import { getApiErrorMessage } from '../../lib/apiError.js';
import { INDIA_STATES, districtsForState } from '../../data/indiaGeo.js';
import { useList } from '../../hooks/useList.js';
import { useMutation } from '../../hooks/useMutation.js';
import {
  CATEGORY_LABEL,
  VARIABLE_SOURCES,
  emptyVariables,
  renderPreview,
  slotLabel,
  templateKey,
  variableErrors,
} from '../../lib/whatsappTemplate.js';
import Button from '../Button.jsx';
import Icon from '../Icon.jsx';
import Modal from '../Modal.jsx';
import StatusBadge from '../StatusBadge.jsx';
import { SelectField, TextField } from '../fields.jsx';
import { EmptyState, ErrorState, LoadingState } from '../states.jsx';
import FarmerPicker, { pickKey } from './FarmerPicker.jsx';
import WhatsAppPreview from './WhatsAppPreview.jsx';

const AUDIENCES = [
  { value: 'ALL', label: 'All farmers', icon: 'groups' },
  { value: 'SEGMENT', label: 'By location', icon: 'place' },
  { value: 'SELECTED', label: 'Selected', icon: 'checklist' },
  { value: 'IMPORTED', label: 'Pre-registered', icon: 'contacts' },
];

const fmt = (n) => Number(n ?? 0).toLocaleString('en-IN');
const people = (n) => `${fmt(n)} ${n === 1 ? 'person' : 'people'}`;

function Card({ title, icon, aside, children }) {
  return (
    <section className="rounded-xl border border-outline-variant bg-surface-container-lowest p-lg shadow-sm">
      <div className="mb-md flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-title-md text-on-surface">
          {icon && <Icon name={icon} size={20} className="text-primary" />}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Notice({ tone = 'info', children, action }) {
  const cls =
    tone === 'warn'
      ? 'border-amber-300 bg-amber-50 text-amber-900'
      : tone === 'error'
        ? 'border-error bg-error-container text-on-error-container'
        : 'border-outline-variant bg-surface-container-low text-on-surface-variant';
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-label-md ${cls}`}>
      <Icon name={tone === 'info' ? 'info' : 'warning'} size={16} className="shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export default function BroadcastComposer({
  templates,
  templatesLoading,
  templatesError,
  onRetryTemplates,
  account,
  onCreated,
  onManageTemplates,
}) {
  const approved = useMemo(
    () => (templates ?? []).filter((t) => t.status === 'APPROVED' && t.supported && t.category !== 'AUTHENTICATION'),
    [templates],
  );

  const [name, setName] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [variables, setVariables] = useState({});
  const [audience, setAudience] = useState('ALL');
  const [geo, setGeo] = useState({ state: '', district: '' });
  const [picked, setPicked] = useState(() => new Map());
  const [includeContacts, setIncludeContacts] = useState(false);
  const [contactSource, setContactSource] = useState('');
  // "Send to the next N": a list bigger than today's limit goes out in batches.
  const [batchSize, setBatchSize] = useState(null);
  const sources = useList('/whatsapp-broadcasts/contact-sources');
  const preRegisteredTotal = sources.data?.total ?? 0;
  const [pickerOpen, setPickerOpen] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [testPhone, setTestPhone] = useState('');
  const [testResult, setTestResult] = useState(null);
  const testSend = useMutation((payload) => api.post('/whatsapp-broadcasts/test', payload));
  const create = useMutation((payload) => api.post('/whatsapp-broadcasts', payload));

  const template = approved.find((t) => templateKey(t) === selectedKey) ?? null;
  const preview = useMemo(() => renderPreview(template, variables), [template, variables]);
  const varErrors = useMemo(() => variableErrors(template, variables), [template, variables]);

  const chooseTemplate = (key) => {
    setSelectedKey(key);
    setVariables(emptyVariables(approved.find((t) => templateKey(t) === key)));
    setBatchSize(null);
    setShowErrors(false);
    setTestResult(null);
  };

  const setVar = (key, patch) => setVariables((v) => ({ ...v, [key]: { ...v[key], ...patch } }));

  // Any change to who receives it starts over without a batch.
  useEffect(() => setBatchSize(null), [audience, geo, picked, includeContacts, contactSource]);

  const selection = useMemo(() => {
    let base;
    if (audience === 'SEGMENT') {
      if (!geo.state) return null;
      base = { audience, state: geo.state, ...(geo.district ? { district: geo.district } : {}) };
    } else if (audience === 'SELECTED') {
      if (!picked.size) return null;
      const picks = [...picked.values()];
      const farmerIds = picks.filter((p) => p.kind === 'farmer').map((p) => p.id);
      const contactIds = picks.filter((p) => p.kind === 'contact').map((p) => p.id);
      base = { audience, ...(farmerIds.length ? { farmerIds } : {}), ...(contactIds.length ? { contactIds } : {}) };
    } else if (audience === 'IMPORTED') {
      base = { audience, ...(contactSource ? { contactSource } : {}) };
    } else {
      base = { audience, ...(includeContacts ? { includeContacts: true } : {}) };
    }
    return batchSize ? { ...base, batchSize } : base;
  }, [audience, geo, picked, includeContacts, contactSource, batchSize]);

  // ---- audience size (debounced) ----
  const [reach, setReach] = useState({ loading: false, data: null, error: null });
  const selectionKey = JSON.stringify(selection) + (template ? templateKey(template) : '');
  useEffect(() => {
    if (!selection) {
      setReach({ loading: false, data: null, error: null });
      return undefined;
    }
    let live = true;
    setReach((r) => ({ ...r, loading: true }));
    const t = setTimeout(async () => {
      try {
        const { data } = await api.post('/whatsapp-broadcasts/audience-preview', {
          ...selection,
          ...(template ? { templateCategory: template.category, templateName: template.name } : {}),
        });
        if (live) setReach({ loading: false, data, error: null });
      } catch (err) {
        if (live) setReach({ loading: false, data: null, error: getApiErrorMessage(err) });
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const eligible = reach.data?.eligible ?? 0;
  const remaining = reach.data?.dailyRemaining ?? null;
  const dailyLimit = reach.data?.dailyLimit ?? account?.phoneNumber?.dailyLimit ?? null;
  const overLimit = remaining != null && eligible > remaining;
  const quality = account?.phoneNumber?.qualityRating;

  const formProblems = [
    !name.trim() && 'Give the broadcast a name',
    !template && 'Choose an approved template',
    Object.keys(varErrors).length > 0 && 'Fill in every template variable',
    !selection && (audience === 'SEGMENT' ? 'Choose a state' : 'Select at least one farmer'),
    selection && reach.data && eligible === 0 && 'Nobody in this audience can receive it',
    overLimit && `Over today's limit: send to at most ${fmt(remaining)}`,
  ].filter(Boolean);

  const payloadBase = () => ({
    templateName: template.name,
    templateLanguage: template.language,
    variables,
  });

  const runTest = async () => {
    setShowErrors(true);
    setTestResult(null);
    if (!template || Object.keys(varErrors).length) return;
    try {
      const res = await testSend.mutate({ ...payloadBase(), phone: testPhone.trim() });
      setTestResult(res.mode === 'mock' ? 'Logged only (mock mode).' : 'Sent. Check the phone.');
    } catch {
      /* testSend.error */
    }
  };

  const review = () => {
    setShowErrors(true);
    if (!formProblems.length) setConfirmOpen(true);
  };

  const submit = async () => {
    try {
      const created = await create.mutate({ name: name.trim(), ...payloadBase(), ...selection });
      setConfirmOpen(false);
      onCreated(created);
    } catch {
      /* create.error is shown in the dialog */
    }
  };

  if (templatesError) return <ErrorState message={templatesError} onRetry={onRetryTemplates} />;
  if (templatesLoading && !templates) return <LoadingState label="Loading templates…" />;

  if (!approved.length) {
    return (
      <EmptyState
        icon="note_stack"
        title="No approved templates yet"
        description="Create a template and wait for Meta to approve it."
        action={
          <Button icon="add" onClick={onManageTemplates}>
            Create a template
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-lg xl:grid-cols-3">
      <div className="space-y-lg xl:col-span-2">
        <Card
          title="Message"
          icon="chat"
          aside={
            <button type="button" onClick={onManageTemplates} className="text-label-lg text-primary hover:underline">
              Manage templates
            </button>
          }
        >
          <div className="grid gap-4 md:grid-cols-2">
            <TextField
              label="Broadcast name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. App launch – Oct"
              error={showErrors && !name.trim() ? 'Required' : undefined}
              maxLength={120}
            />
            <SelectField
              label="Template"
              required
              value={selectedKey}
              onChange={(e) => chooseTemplate(e.target.value)}
              error={showErrors && !template ? 'Choose a template' : undefined}
            >
              <option value="">Select a template</option>
              {approved.map((t) => (
                <option key={templateKey(t)} value={templateKey(t)}>
                  {t.name} · {t.language} · {CATEGORY_LABEL[t.category] ?? t.category}
                </option>
              ))}
            </SelectField>
          </div>

          {template && template.slots.length > 0 && (
            <div className="mt-md space-y-2 border-t border-outline-variant pt-md">
              {template.slots.map((slot) => {
                const spec = variables[slot.key] ?? { source: 'text', value: '' };
                const fixedOnly = slot.kind !== 'text';
                return (
                  <div key={slot.key} className="grid gap-2 sm:grid-cols-[110px_190px_1fr] sm:items-start">
                    <p className="pt-2 text-label-lg text-on-surface">{slotLabel(slot)}</p>
                    {fixedOnly ? (
                      <span className="pt-2 text-label-md text-on-surface-variant">Same for everyone</span>
                    ) : (
                      <SelectField
                        aria-label="Value source"
                        value={spec.source}
                        onChange={(e) =>
                          setVar(slot.key, {
                            source: e.target.value,
                            value: e.target.value === 'farmer_name' && !spec.value ? 'Farmer' : spec.value,
                          })
                        }
                      >
                        {VARIABLE_SOURCES.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </SelectField>
                    )}
                    <TextField
                      aria-label={slotLabel(slot)}
                      value={spec.value}
                      onChange={(e) => setVar(slot.key, { value: e.target.value })}
                      placeholder={
                        slot.kind === 'media'
                          ? 'https://…'
                          : spec.source === 'text'
                            ? slot.example
                              ? `e.g. ${slot.example}`
                              : 'Text'
                            : 'If missing, e.g. Farmer'
                      }
                      error={showErrors ? varErrors[slot.key] : undefined}
                      maxLength={slot.component === 'header' && slot.kind === 'text' ? 60 : 1024}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card title="Recipients" icon="group">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {AUDIENCES.map((a) => (
              <button
                key={a.value}
                type="button"
                onClick={() => setAudience(a.value)}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-label-lg ${
                  audience === a.value
                    ? 'border-primary bg-primary-fixed text-primary'
                    : 'border-outline-variant text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <Icon name={a.icon} size={18} />
                {a.label}
              </button>
            ))}
          </div>

          <div className="mt-md space-y-3">
            {audience === 'ALL' && preRegisteredTotal > 0 && (
              <label className="flex cursor-pointer items-center gap-2 text-label-lg text-on-surface">
                <input
                  type="checkbox"
                  checked={includeContacts}
                  onChange={(e) => setIncludeContacts(e.target.checked)}
                />
                Include {fmt(preRegisteredTotal)} pre-registered farmers
              </label>
            )}

            {audience === 'SEGMENT' && (
              <div className="grid grid-cols-2 gap-3">
                <SelectField
                  label="State"
                  required
                  value={geo.state}
                  onChange={(e) => setGeo({ state: e.target.value, district: '' })}
                  error={showErrors && !geo.state ? 'Choose a state' : undefined}
                >
                  <option value="">Select state</option>
                  {INDIA_STATES.map((s) => (
                    <option key={s.state} value={s.state}>
                      {s.state}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label="District"
                  value={geo.district}
                  onChange={(e) => setGeo((g) => ({ ...g, district: e.target.value }))}
                  disabled={!geo.state}
                >
                  <option value="">All districts</option>
                  {districtsForState(geo.state).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}

            {audience === 'SELECTED' && (
              <div className="space-y-2">
                <Button variant="secondary" icon="person_add" onClick={() => setPickerOpen(true)}>
                  {picked.size ? `${fmt(picked.size)} selected · Change` : 'Select farmers'}
                </Button>
                {picked.size > 0 && (
                  <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                    {[...picked.values()].map((f) => (
                      <span
                        key={pickKey(f.kind, f.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-surface-container-high py-0.5 pl-2.5 pr-1 text-label-md text-on-surface"
                      >
                        {f.name}
                        {f.kind === 'contact' && <span className="text-[11px] text-on-surface-variant">· pre-reg.</span>}
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => {
                            const next = new Map(picked);
                            next.delete(pickKey(f.kind, f.id));
                            setPicked(next);
                          }}
                          className="grid h-5 w-5 place-items-center rounded-full hover:bg-surface-container-highest"
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {showErrors && !picked.size && <p className="text-label-md text-error">Select at least one farmer</p>}
              </div>
            )}

            {audience === 'IMPORTED' && (sources.data?.items?.length ?? 0) > 1 && (
              <SelectField label="Batch" value={contactSource} onChange={(e) => setContactSource(e.target.value)}>
                <option value="">All ({fmt(preRegisteredTotal)})</option>
                {sources.data.items.map((src) => (
                  <option key={src.source} value={src.source}>
                    {src.source} ({fmt(src.count)})
                  </option>
                ))}
              </SelectField>
            )}
          </div>

          <div className="mt-md flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-lg bg-surface-container-low px-4 py-3">
            {reach.error ? (
              <p className="text-label-md text-error">{reach.error}</p>
            ) : !selection ? (
              <p className="text-label-md text-on-surface-variant">Choose who should receive it.</p>
            ) : reach.loading && !reach.data ? (
              <p className="text-label-md text-on-surface-variant">Counting…</p>
            ) : reach.data ? (
              <>
                <p className="text-title-lg text-on-surface">
                  {fmt(eligible)} <span className="text-body-md text-on-surface-variant">will receive it</span>
                </p>
                <p className="text-label-md text-on-surface-variant">
                  {[
                    reach.data.contacts > 0 && `${fmt(reach.data.farmers)} registered + ${fmt(reach.data.contacts)} pre-registered`,
                    reach.data.optedOut > 0 && `${fmt(reach.data.optedOut)} opted out`,
                    reach.data.recentlyMessaged > 0 && `${fmt(reach.data.recentlyMessaged)} messaged recently`,
                    reach.data.alreadyReceived > 0 && `${fmt(reach.data.alreadyReceived)} already got it`,
                    reach.data.invalidPhone > 0 && `${fmt(reach.data.invalidPhone)} invalid numbers`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </>
            ) : null}
          </div>

          <div className="mt-3 space-y-2">
            {overLimit && (
              <Notice
                tone="error"
                action={
                  remaining > 0 && template ? (
                    <Button variant="secondary" className="!py-1.5" onClick={() => setBatchSize(remaining)}>
                      Send to the next {fmt(remaining)}
                    </Button>
                  ) : null
                }
              >
                WhatsApp allows {fmt(remaining)} more today ({fmt(dailyLimit)} per 24h).
                {!template && ' Choose a template to send in batches.'}
              </Notice>
            )}
            {batchSize && reach.data && (
              <Notice
                action={
                  <button type="button" className="text-label-lg text-primary hover:underline" onClick={() => setBatchSize(null)}>
                    Undo
                  </button>
                }
              >
                Batch: the next {fmt(eligible)} who haven&apos;t received this template.
                {reach.data.later > 0 && ` ${fmt(reach.data.later)} left for another day.`}
              </Notice>
            )}
            {reach.data?.contacts > 0 && (
              <Notice tone="warn">
                Pre-registered farmers haven&apos;t opted in, so spam reports are more likely. Start small and watch the
                quality rating.
              </Notice>
            )}
            {(quality === 'YELLOW' || quality === 'RED') && (
              <Notice tone={quality === 'RED' ? 'error' : 'warn'}>
                Quality rating is {quality}: pause marketing broadcasts for now.
              </Notice>
            )}
          </div>
        </Card>
      </div>

      <aside className="space-y-lg xl:sticky xl:top-4 xl:self-start">
        <Card
          title="Preview"
          icon="smartphone"
          aside={
            template && (
              <StatusBadge variant={template.category === 'MARKETING' ? 'neutral' : 'info'}>
                {CATEGORY_LABEL[template.category] ?? template.category}
              </StatusBadge>
            )
          }
        >
          <WhatsAppPreview preview={preview} />
          <div className="mt-md flex gap-2">
            <TextField
              aria-label="Test phone number"
              className="min-w-0"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              placeholder="Test on your number"
              inputMode="tel"
            />
            <Button variant="secondary" busy={testSend.busy} onClick={runTest} disabled={!testPhone.trim() || !template}>
              Test
            </Button>
          </div>
          {testSend.error && <p className="mt-2 text-label-md text-error">{testSend.error}</p>}
          {testResult && <p className="mt-2 text-label-md text-on-surface-variant">{testResult}</p>}
        </Card>

        <div className="space-y-2">
          {showErrors && formProblems.length > 0 && (
            <ul className="list-inside list-disc text-label-md text-error">
              {formProblems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <Button icon="send" iconFilled className="w-full" onClick={review}>
            Review &amp; send
          </Button>
        </div>
      </aside>

      <FarmerPicker open={pickerOpen} onClose={() => setPickerOpen(false)} selected={picked} onChange={setPicked} />

      <Modal
        open={confirmOpen}
        onClose={create.busy ? () => {} : () => setConfirmOpen(false)}
        title="Send this broadcast?"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={create.busy}>
              Back
            </Button>
            <Button icon="send" iconFilled busy={create.busy} onClick={submit}>
              Send to {people(eligible)}
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-body-md text-on-surface">
          <p>
            <strong>{template?.name}</strong> goes to <strong>{people(eligible)}</strong>
            {reach.data?.contacts > 0 ? ` (${fmt(reach.data.contacts)} pre-registered)` : ''}. Meta bills each
            delivered message. You can cancel while it&apos;s sending.
          </p>
          {create.error && <Notice tone="error">{create.error}</Notice>}
        </div>
      </Modal>
    </div>
  );
}
