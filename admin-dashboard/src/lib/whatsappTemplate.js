// Client mirror of backend/src/modules/broadcasts/broadcasts.templates.js:
// fills a template's {{variables}} for the live preview and checks the inputs
// before the API does. Templates arrive from GET /whatsapp-broadcasts/templates
// already described (slots, header, body, footer, buttons).

const VAR_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

export const VARIABLE_SOURCES = [
  { value: 'text', label: 'Same for all' },
  { value: 'farmer_name', label: "Farmer's name" },
  { value: 'farmer_district', label: "Farmer's district" },
  { value: 'farmer_state', label: "Farmer's state" },
  { value: 'farmer_village', label: "Farmer's village" },
];

const PLACEHOLDER = {
  farmer_name: '[Farmer name]',
  farmer_district: '[District]',
  farmer_state: '[State]',
  farmer_village: '[Village]',
};

export const templateKey = (t) => `${t.name}|${t.language}`;

export function variablesIn(text) {
  const names = [];
  for (const m of String(text ?? '').matchAll(VAR_RE)) if (!names.includes(m[1])) names.push(m[1]);
  return names;
}

export function slotLabel(slot) {
  if (slot.kind === 'media') return `Header ${slot.format.toLowerCase()} link`;
  if (slot.kind === 'url_suffix') return `Button ${slot.index + 1} link ending`;
  return `${slot.component === 'header' ? 'Header' : 'Body'} {{${slot.name}}}`;
}

export function emptyVariables(template) {
  const out = {};
  for (const slot of template?.slots ?? []) out[slot.key] = { source: 'text', value: '' };
  return out;
}

function valueFor(spec) {
  if (!spec) return null;
  if (spec.source !== 'text') return PLACEHOLDER[spec.source];
  return spec.value?.trim() || null;
}

function fill(text, component, variables) {
  if (!text) return text ?? null;
  return text.replace(VAR_RE, (whole, name) => valueFor(variables?.[`${component}.${name}`]) ?? whole);
}

/** { header, headerMedia, body, footer, buttons } as the farmer would see it. */
export function renderPreview(template, variables) {
  if (!template) return null;
  const media = template.slots.find((s) => s.kind === 'media');
  return {
    header: template.header?.format === 'TEXT' ? fill(template.header.text, 'header', variables) : null,
    headerMedia: media ? { format: media.format, url: variables?.[media.key]?.value?.trim() || null } : null,
    body: fill(template.body, 'body', variables),
    footer: template.footer,
    buttons: template.buttons.map((b) => b.text),
  };
}

/** `{ slotKey: message }` for missing or invalid values. */
export function variableErrors(template, variables) {
  const errors = {};
  for (const slot of template?.slots ?? []) {
    const spec = variables?.[slot.key];
    const value = spec?.value?.trim() ?? '';
    if (slot.kind === 'media') {
      if (!/^https:\/\/\S+$/i.test(value)) errors[slot.key] = 'Enter a public https:// link';
    } else if (!value) {
      errors[slot.key] =
        spec?.source && spec.source !== 'text' ? 'Enter a fallback for farmers with no value saved' : 'Required';
    } else if (slot.component === 'header' && value.length > 60) {
      errors[slot.key] = 'Header values are limited to 60 characters';
    }
  }
  return errors;
}

export const TEMPLATE_STATUS = {
  APPROVED: { label: 'Approved', variant: 'success' },
  PENDING: { label: 'In review', variant: 'info' },
  IN_APPEAL: { label: 'In appeal', variant: 'info' },
  REJECTED: { label: 'Rejected', variant: 'error' },
  PAUSED: { label: 'Paused by Meta', variant: 'error' },
  DISABLED: { label: 'Disabled', variant: 'error' },
  PENDING_DELETION: { label: 'Deleting', variant: 'neutral' },
};

export const CATEGORY_LABEL = {
  MARKETING: 'Marketing',
  UTILITY: 'Utility',
  AUTHENTICATION: 'Authentication',
};

export const BROADCAST_STATUS = {
  SENDING: { label: 'Sending', variant: 'info' },
  PAUSED: { label: 'Paused', variant: 'error' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'neutral' },
};

export const RECIPIENT_STATUS = {
  QUEUED: { label: 'Queued', variant: 'neutral' },
  SENDING: { label: 'Sending', variant: 'neutral' },
  SENT: { label: 'Sent', variant: 'info' },
  // Receipts are not shown in the dashboard; delivered / read count as sent.
  DELIVERED: { label: 'Sent', variant: 'info' },
  READ: { label: 'Sent', variant: 'info' },
  FAILED: { label: 'Failed', variant: 'error' },
  SKIPPED: { label: 'Skipped', variant: 'neutral' },
};
