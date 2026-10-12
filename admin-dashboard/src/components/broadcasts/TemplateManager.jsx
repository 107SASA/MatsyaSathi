import { useMemo, useState } from 'react';

import { api } from '../../lib/api.js';
import { useMutation } from '../../hooks/useMutation.js';
import { CATEGORY_LABEL, TEMPLATE_STATUS, templateKey, variablesIn } from '../../lib/whatsappTemplate.js';
import Button from '../Button.jsx';
import ConfirmDialog from '../ConfirmDialog.jsx';
import DataTable from '../DataTable.jsx';
import Icon from '../Icon.jsx';
import Modal from '../Modal.jsx';
import StatusBadge from '../StatusBadge.jsx';
import { SelectField, TextAreaField, TextField } from '../fields.jsx';
import { ErrorState } from '../states.jsx';
import WhatsAppPreview from './WhatsAppPreview.jsx';

// WhatsApp language codes for the languages farmers use most.
const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'te', label: 'Telugu' },
  { code: 'ta', label: 'Tamil' },
  { code: 'mr', label: 'Marathi' },
  { code: 'gu', label: 'Gujarati' },
  { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'pa', label: 'Punjabi' },
];

const CATEGORIES = [
  {
    value: 'UTILITY',
    label: 'Utility',
    help: 'Alerts and updates farmers need. Cheaper.',
  },
  {
    value: 'MARKETING',
    label: 'Marketing',
    help: 'Offers, events, app promotion, tips.',
  },
];

const EMPTY = {
  name: '',
  language: 'en',
  category: 'UTILITY',
  headerText: '',
  headerExample: '',
  body: '',
  bodyExamples: [],
  footer: 'Reply STOP to unsubscribe',
  quickReplies: [],
};

const toTemplateName = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, 512);

function NewTemplateModal({ open, onClose, onCreated }) {
  const [v, setV] = useState(EMPTY);
  const [reply, setReply] = useState('');
  const create = useMutation((payload) => api.post('/whatsapp-broadcasts/templates', payload));

  const bodyVars = variablesIn(v.body);
  const headerVars = variablesIn(v.headerText);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  const addVariable = () => setV((x) => ({ ...x, body: `${x.body}{{${variablesIn(x.body).length + 1}}}` }));

  const close = () => {
    setV(EMPTY);
    setReply('');
    create.reset();
    onClose();
  };

  const preview = useMemo(() => {
    const sub = (text, examples) =>
      text?.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, n) => examples[Number(n) - 1]?.trim() || whole);
    return {
      header: v.headerText ? sub(v.headerText, [v.headerExample]) : null,
      body: sub(v.body, v.bodyExamples) || 'Your message text…',
      footer: v.footer || null,
      buttons: v.quickReplies,
    };
  }, [v]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      const created = await create.mutate({
        name: v.name,
        language: v.language,
        category: v.category,
        body: v.body.trim(),
        bodyExamples: bodyVars.map((_, i) => v.bodyExamples[i]?.trim() ?? ''),
        ...(v.headerText.trim() ? { headerText: v.headerText.trim() } : {}),
        ...(headerVars.length ? { headerExample: v.headerExample.trim() } : {}),
        ...(v.footer.trim() ? { footer: v.footer.trim() } : {}),
        quickReplies: v.quickReplies,
      });
      onCreated(created);
      close();
    } catch {
      /* create.fieldErrors */
    }
  };

  const err = (k) => create.fieldErrors?.[k];

  return (
    <Modal
      open={open}
      onClose={close}
      title="New WhatsApp template"
      size="xl"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="new-template" icon="send" busy={create.busy}>
            Submit to Meta for review
          </Button>
        </>
      }
    >
      <form id="new-template" onSubmit={submit} className="grid gap-5 md:grid-cols-[1fr_240px]">
        <div className="space-y-4">
          {create.fieldErrors?._form && (
            <p className="rounded-lg bg-error-container px-3 py-2 text-body-md text-on-error-container">
              {create.fieldErrors._form}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Template name"
              required
              value={v.name}
              onChange={(e) => setV((x) => ({ ...x, name: toTemplateName(e.target.value) }))}
              placeholder="disease_alert_oct"
              hint="Lowercase letters, numbers, underscores"
              error={err('name')}
            />
            <SelectField label="Language" value={v.language} onChange={set('language')} error={err('language')}>
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} ({l.code})
                </option>
              ))}
            </SelectField>
          </div>

          <div>
            <p className="mb-2 text-label-md font-medium text-on-surface">Category</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {CATEGORIES.map((c) => (
                <label
                  key={c.value}
                  className={`cursor-pointer rounded-lg border p-3 ${
                    v.category === c.value ? 'border-primary bg-primary-fixed/40' : 'border-outline-variant'
                  }`}
                >
                  <span className="flex items-center gap-2 text-label-lg font-medium text-on-surface">
                    <input
                      type="radio"
                      name="category"
                      checked={v.category === c.value}
                      onChange={() =>
                        setV((x) => ({
                          ...x,
                          category: c.value,
                          quickReplies:
                            c.value === 'MARKETING' && !x.quickReplies.includes('Stop promotions')
                              ? [...x.quickReplies, 'Stop promotions'].slice(0, 3)
                              : x.quickReplies,
                        }))
                      }
                    />
                    {c.label}
                  </span>
                  <span className="mt-1 block text-label-md text-on-surface-variant">{c.help}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Header (optional)"
              value={v.headerText}
              onChange={set('headerText')}
              maxLength={60}
              placeholder="Disease alert for {{1}}"
              error={err('headerText')}
            />
            {headerVars.length > 0 && (
              <TextField
                label="Header sample for {{1}}"
                required
                value={v.headerExample}
                onChange={set('headerExample')}
                maxLength={60}
                error={err('headerExample')}
              />
            )}
          </div>

          <div>
            <TextAreaField
              label="Message body"
              required
              rows={5}
              value={v.body}
              onChange={set('body')}
              maxLength={1024}
              placeholder={'Namaste {{1}}, white spot cases have been reported near {{2}}. Check your ponds today and reply here for advice.'}
              error={err('body')}
              hint="Use {{1}}, {{2}} for parts that change (not at the very start or end)."
            />
            <button type="button" onClick={addVariable} className="mt-1 text-label-md text-primary hover:underline">
              + Add variable {`{{${bodyVars.length + 1}}}`}
            </button>
          </div>

          {bodyVars.length > 0 && (
            <div className="space-y-2 rounded-lg bg-surface-container-low p-3">
              <p className="text-label-md text-on-surface-variant">Sample values for Meta&apos;s review</p>
              {bodyVars.map((name, i) => (
                <TextField
                  key={name}
                  aria-label={`Sample for {{${name}}}`}
                  value={v.bodyExamples[i] ?? ''}
                  onChange={(e) =>
                    setV((x) => {
                      const bodyExamples = [...x.bodyExamples];
                      bodyExamples[i] = e.target.value;
                      return { ...x, bodyExamples };
                    })
                  }
                  placeholder={`{{${name}}} e.g. ${i === 0 ? 'Ramesh' : 'Nellore'}`}
                />
              ))}
              {err('bodyExamples') && <p className="text-label-md text-error">{err('bodyExamples')}</p>}
            </div>
          )}

          <TextField label="Footer (optional)" value={v.footer} onChange={set('footer')} maxLength={60} />

          <div>
            <p className="mb-1 text-label-md font-medium text-on-surface">Quick-reply buttons (optional, up to 3)</p>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {v.quickReplies.map((q) => (
                <span
                  key={q}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-container-high py-0.5 pl-2.5 pr-1 text-label-md"
                >
                  {q}
                  <button
                    type="button"
                    aria-label={`Remove ${q}`}
                    onClick={() => setV((x) => ({ ...x, quickReplies: x.quickReplies.filter((r) => r !== q) }))}
                    className="grid h-5 w-5 place-items-center rounded-full hover:bg-surface-container-highest"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              ))}
            </div>
            {v.quickReplies.length < 3 && (
              <div className="flex gap-2">
                <TextField
                  aria-label="Button text"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  maxLength={25}
                  placeholder="e.g. Talk to an expert"
                />
                <Button
                  variant="secondary"
                  disabled={!reply.trim() || v.quickReplies.includes(reply.trim())}
                  onClick={() => {
                    setV((x) => ({ ...x, quickReplies: [...x.quickReplies, reply.trim()] }));
                    setReply('');
                  }}
                >
                  Add
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-label-lg font-medium text-on-surface">Preview</p>
          <WhatsAppPreview preview={preview} />

        </div>
      </form>
    </Modal>
  );
}

export default function TemplateManager({ templates, loading, error, onRefresh }) {
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [notice, setNotice] = useState(null);

  const columns = [
    {
      key: 'name',
      header: 'Template',
      render: (t) => (
        <div>
          <p className="text-title-md text-on-surface">{t.name}</p>
          <p className="text-label-md text-on-surface-variant">
            {t.language} · {CATEGORY_LABEL[t.category] ?? t.category}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => {
        const s = TEMPLATE_STATUS[t.status] ?? { label: t.status, variant: 'neutral' };
        return (
          <div className="space-y-1">
            <StatusBadge variant={s.variant}>{s.label}</StatusBadge>
            {t.rejectedReason && (
              <p className="text-label-md text-error">{t.rejectedReason.replaceAll('_', ' ').toLowerCase()}</p>
            )}
            {t.status === 'APPROVED' && !t.supported && (
              <p className="text-label-md text-on-surface-variant">{t.unsupportedReason}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'body',
      header: 'Message',
      render: (t) => <p className="line-clamp-2 max-w-md text-body-md text-on-surface-variant">{t.body}</p>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (t) => (
        <button
          type="button"
          title="Delete"
          onClick={() => setDeleteTarget(t)}
          className="grid h-8 w-8 place-items-center rounded-full text-on-surface-variant hover:bg-error-container hover:text-error"
        >
          <Icon name="delete" size={18} />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-lg">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto flex items-center gap-2 text-body-md text-on-surface-variant">
          <Icon name="verified" size={18} className="text-primary" />
          Meta must approve a template before you can send it, usually within minutes.
        </p>
        <Button variant="secondary" icon="refresh" busy={loading} onClick={onRefresh}>
          Refresh
        </Button>
        <Button icon="add" onClick={() => setCreating(true)}>
          New template
        </Button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg bg-primary-fixed px-4 py-2 text-body-md text-on-primary-fixed-variant">
          <Icon name="schedule" size={18} />
          {notice}
          <button type="button" onClick={() => setNotice(null)} className="ml-auto" aria-label="Dismiss">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      {error ? (
        <ErrorState message={error} onRetry={onRefresh} />
      ) : (
        <DataTable
          columns={columns}
          rows={templates ?? []}
          rowKey={templateKey}
          loading={loading && !templates}
          empty={{
            icon: 'note_stack',
            title: 'No templates yet',
            description: 'Create one and submit it for review.',
          }}
        />
      )}

      <NewTemplateModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(created) => {
          setNotice(
            created.status === 'APPROVED'
              ? 'Template approved and ready to send.'
              : 'Template submitted. Meta is reviewing it; refresh in a few minutes to see the result.',
          );
          onRefresh();
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete this template?"
        message={`"${deleteTarget?.name}" will be deleted from WhatsApp. The name can't be reused for 30 days.`}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await api.delete(`/whatsapp-broadcasts/templates/${deleteTarget.name}`);
          onRefresh();
        }}
      />
    </div>
  );
}
