// Pure helpers for WhatsApp message templates: which {{variables}} a template
// needs, how a broadcast fills them per farmer, the Graph `components` that
// sendTemplate expects, a rendered preview, and the definition submitted to
// Meta for review. No database or network here (unit-tested).

import { badRequest } from '../../lib/httpError.js';

const VAR_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

// Template parameters may not contain newlines/tabs or >4 consecutive spaces.
const PARAM_MAX = 1024;
const HEADER_PARAM_MAX = 60;

/** Where a variable's value comes from. Farmer fields are filled per recipient. */
export const VARIABLE_SOURCES = Object.freeze([
  'text',
  'farmer_name',
  'farmer_district',
  'farmer_state',
  'farmer_village',
]);

const FARMER_FIELD = Object.freeze({
  farmer_name: 'name',
  farmer_district: 'district',
  farmer_state: 'state',
  farmer_village: 'village',
});

const SOURCE_PLACEHOLDER = Object.freeze({
  farmer_name: '[Farmer name]',
  farmer_district: '[District]',
  farmer_state: '[State]',
  farmer_village: '[Village]',
});

const MEDIA_HEADER_FORMATS = new Set(['IMAGE', 'VIDEO', 'DOCUMENT']);
const UNSUPPORTED_BUTTONS = new Set(['FLOW', 'OTP', 'COPY_CODE', 'CATALOG', 'MPM']);

/** Distinct variable names in order of first appearance. */
export function variablesIn(text) {
  const names = [];
  for (const match of String(text ?? '').matchAll(VAR_RE)) {
    if (!names.includes(match[1])) names.push(match[1]);
  }
  return names;
}

export function toTemplateParam(text, max = PARAM_MAX) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

const byNumber = (a, b) => Number(a) - Number(b);

function exampleFor(examples, name, index) {
  if (!examples) return null;
  if (Array.isArray(examples)) return examples[/^\d+$/.test(name) ? Number(name) - 1 : index] ?? null;
  return null;
}

/**
 * Normalise a Graph template object and list the inputs ("slots") a
 * broadcast must provide. Slot keys: `header.<var>`, `header.media`,
 * `body.<var>`, `button.<index>` (dynamic URL suffix).
 */
export function describeTemplate(raw) {
  const components = raw.components ?? [];
  const header = components.find((c) => c.type === 'HEADER') ?? null;
  const body = components.find((c) => c.type === 'BODY') ?? null;
  const footer = components.find((c) => c.type === 'FOOTER') ?? null;
  const buttons = components.find((c) => c.type === 'BUTTONS')?.buttons ?? [];
  const parameterFormat = raw.parameter_format === 'NAMED' ? 'NAMED' : 'POSITIONAL';

  const slots = [];
  let unsupportedReason = null;

  if (header?.format === 'TEXT') {
    variablesIn(header.text).forEach((name, i) => {
      slots.push({
        key: `header.${name}`,
        component: 'header',
        name,
        kind: 'text',
        example: exampleFor(header.example?.header_text, name, i),
      });
    });
  } else if (MEDIA_HEADER_FORMATS.has(header?.format)) {
    slots.push({ key: 'header.media', component: 'header', name: 'media', kind: 'media', format: header.format });
  } else if (header?.format) {
    unsupportedReason = `${header.format.toLowerCase()} headers are not supported for broadcasts.`;
  }

  const bodyNames = variablesIn(body?.text);
  const namedExamples = body?.example?.body_text_named_params;
  bodyNames.forEach((name, i) => {
    slots.push({
      key: `body.${name}`,
      component: 'body',
      name,
      kind: 'text',
      example: namedExamples
        ? (namedExamples.find((p) => p.param_name === name)?.example ?? null)
        : exampleFor(body?.example?.body_text?.[0], name, i),
    });
  });

  buttons.forEach((button, index) => {
    if (UNSUPPORTED_BUTTONS.has(button.type)) {
      unsupportedReason = `${button.type.toLowerCase()} buttons are not supported for broadcasts.`;
    }
    if (button.type === 'URL' && variablesIn(button.url).length) {
      slots.push({
        key: `button.${index}`,
        component: 'button',
        name: '1',
        index,
        kind: 'url_suffix',
        example: button.example?.[0] ?? null,
      });
    }
  });

  return {
    id: raw.id ? String(raw.id) : null,
    name: raw.name,
    language: raw.language,
    status: raw.status,
    category: raw.category,
    parameterFormat,
    rejectedReason: raw.rejected_reason && raw.rejected_reason !== 'NONE' ? raw.rejected_reason : null,
    header: header ? { format: header.format, text: header.text ?? null } : null,
    body: body?.text ?? '',
    footer: footer?.text ?? null,
    buttons: buttons.map((b) => ({ type: b.type, text: b.text, url: b.url ?? null, phoneNumber: b.phone_number ?? null })),
    slots,
    supported: !unsupportedReason,
    unsupportedReason,
  };
}

/**
 * Check a broadcast's `variables` map against the template's slots.
 * Throws a 400 listing every problem as "variables.<slot>: message".
 */
export function validateVariables(template, variables = {}) {
  const problems = [];
  const keys = new Set(template.slots.map((s) => s.key));
  for (const key of Object.keys(variables)) {
    if (!keys.has(key)) problems.push(`variables.${key}: this template has no such variable`);
  }
  for (const slot of template.slots) {
    const spec = variables[slot.key];
    const where = `variables.${slot.key}`;
    if (!spec || typeof spec !== 'object') {
      problems.push(`${where}: a value is required`);
      continue;
    }
    const value = String(spec.value ?? '').trim();
    if (slot.kind === 'media') {
      if (spec.source !== 'text' || !/^https:\/\/\S+$/i.test(value)) {
        problems.push(`${where}: enter a public https:// link to the ${slot.format.toLowerCase()}`);
      }
      continue;
    }
    if (slot.kind === 'url_suffix' && spec.source !== 'text') {
      problems.push(`${where}: link variables must be fixed text`);
      continue;
    }
    if (!VARIABLE_SOURCES.includes(spec.source)) {
      problems.push(`${where}: unknown source`);
      continue;
    }
    if (!value) {
      problems.push(
        spec.source === 'text'
          ? `${where}: enter the text to send`
          : `${where}: enter a fallback for farmers with no value saved`,
      );
    } else if (value.length > (slot.component === 'header' ? HEADER_PARAM_MAX : PARAM_MAX)) {
      problems.push(`${where}: too long`);
    }
  }
  if (problems.length) throw badRequest(problems.join('; '));
}

/** The value for one slot: a farmer field (or its fallback), or fixed text. */
export function resolveValue(spec, farmer) {
  const field = FARMER_FIELD[spec?.source];
  if (field) {
    const own = farmer?.[field];
    return String(own ?? '').trim() || String(spec.value ?? '').trim();
  }
  return String(spec?.value ?? '').trim();
}

/** Like resolveValue, but shows "[Farmer name]" when there is no farmer. */
function previewValue(spec, farmer) {
  if (!farmer && FARMER_FIELD[spec?.source]) return SOURCE_PLACEHOLDER[spec.source];
  return resolveValue(spec, farmer);
}

function textParam(template, slot, text) {
  const value = toTemplateParam(text, slot.component === 'header' ? HEADER_PARAM_MAX : PARAM_MAX);
  if (!value) throw badRequest(`No value for {{${slot.name}}}`);
  return template.parameterFormat === 'NAMED'
    ? { type: 'text', parameter_name: slot.name, text: value }
    : { type: 'text', text: value };
}

function sortedSlots(template, component) {
  const slots = template.slots.filter((s) => s.component === component);
  if (template.parameterFormat === 'POSITIONAL' && slots.every((s) => /^\d+$/.test(s.name))) {
    slots.sort((a, b) => byNumber(a.name, b.name));
  }
  return slots;
}

/**
 * Graph `components` for sendTemplate, filled for one farmer.
 * @param {ReturnType<typeof describeTemplate>} template
 */
export function buildComponents(template, variables, farmer) {
  const components = [];

  const headerSlots = sortedSlots(template, 'header');
  if (headerSlots.length) {
    const [first] = headerSlots;
    if (first.kind === 'media') {
      const type = first.format.toLowerCase();
      components.push({
        type: 'header',
        parameters: [{ type, [type]: { link: String(variables[first.key].value).trim() } }],
      });
    } else {
      components.push({
        type: 'header',
        parameters: headerSlots.map((s) => textParam(template, s, resolveValue(variables[s.key], farmer))),
      });
    }
  }

  const bodySlots = sortedSlots(template, 'body');
  if (bodySlots.length) {
    components.push({
      type: 'body',
      parameters: bodySlots.map((s) => textParam(template, s, resolveValue(variables[s.key], farmer))),
    });
  }

  for (const slot of template.slots.filter((s) => s.component === 'button')) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: String(slot.index),
      parameters: [{ type: 'text', text: toTemplateParam(variables[slot.key].value) }],
    });
  }

  return components;
}

function fill(text, component, variables, farmer) {
  if (!text) return text ?? null;
  return text.replace(VAR_RE, (whole, name) => {
    const spec = variables?.[`${component}.${name}`];
    return spec ? previewValue(spec, farmer) || whole : whole;
  });
}

/** The message as the farmer would see it (placeholders when no farmer). */
export function renderPreview(template, variables, farmer = null) {
  const media = template.slots.find((s) => s.kind === 'media');
  return {
    header: template.header?.format === 'TEXT' ? fill(template.header.text, 'header', variables, farmer) : null,
    headerMedia: media ? { format: media.format, url: variables?.[media.key]?.value ?? null } : null,
    body: fill(template.body, 'body', variables, farmer),
    footer: template.footer,
    buttons: template.buttons.map((b) => b.text),
  };
}

/**
 * Definition submitted to Meta for review. Positional variables only, which
 * must run {{1}}..{{n}} with one example each (Meta rejects templates
 * without samples).
 */
export function buildTemplateDefinition({
  name,
  language,
  category,
  headerText,
  headerExample,
  body,
  bodyExamples = [],
  footer,
  quickReplies = [],
}) {
  const problems = [];

  const bodyVars = variablesIn(body);
  const expected = bodyVars.map((_, i) => String(i + 1));
  if (bodyVars.some((v, i) => v !== expected[i])) {
    problems.push('body: number variables in order: {{1}}, {{2}}, {{3}} …');
  }
  if (/^\s*\{\{[^}]+\}\}/.test(body) || /\{\{[^}]+\}\}\s*$/.test(body)) {
    problems.push('body: Meta rejects templates that start or end with a variable; add text around it');
  }
  const examples = bodyExamples.map((e) => toTemplateParam(e));
  if (examples.length !== bodyVars.length || examples.some((e) => !e)) {
    problems.push(`bodyExamples: give one sample value for each of the ${bodyVars.length} variable(s)`);
  }

  const headerVars = variablesIn(headerText);
  if (headerVars.length > 1 || (headerVars.length === 1 && headerVars[0] !== '1')) {
    problems.push('headerText: a header can have at most one variable, {{1}}');
  }
  if (headerVars.length === 1 && !toTemplateParam(headerExample)) {
    problems.push('headerExample: give a sample value for the header variable');
  }
  if (problems.length) throw badRequest(problems.join('; '));

  const components = [];
  if (headerText) {
    components.push({
      type: 'HEADER',
      format: 'TEXT',
      text: headerText,
      ...(headerVars.length ? { example: { header_text: [toTemplateParam(headerExample)] } } : {}),
    });
  }
  components.push({
    type: 'BODY',
    text: body,
    ...(examples.length ? { example: { body_text: [examples] } } : {}),
  });
  if (footer) components.push({ type: 'FOOTER', text: footer });
  if (quickReplies.length) {
    components.push({ type: 'BUTTONS', buttons: quickReplies.map((text) => ({ type: 'QUICK_REPLY', text })) });
  }

  return { name, language, category, components };
}

/**
 * Farmer.phone is stored as entered ("9876543210", "+919876543210",
 * "09876543210"). Returns the digits Meta expects (country code, no "+"),
 * or null when it cannot be a WhatsApp number. Bare 10-digit numbers are
 * Indian mobiles.
 */
export function toWhatsAppNumber(phone, defaultCountryCode = '91') {
  const raw = String(phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (raw.startsWith('+')) return digits.length >= 8 && digits.length <= 15 ? digits : null;
  if (digits.length === 10) return /^[6-9]/.test(digits) ? `${defaultCountryCode}${digits}` : null;
  if (digits.length === 11 && digits.startsWith('0')) return toWhatsAppNumber(digits.slice(1), defaultCountryCode);
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}
