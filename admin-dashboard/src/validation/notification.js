import { clean, isBlank, oneOf, strLen } from './rules.js';

/** New broadcasts target farmers only. Location fields segment the list. */
export const AUDIENCES = ['FARMERS'];

export function validateNotification(values, { requireState = false } = {}) {
  const errors = {
    title: strLen(values.title, 2, 120, 'Title'),
    body: strLen(values.body, 1, 2000, 'Message body'),
    audience: oneOf(values.audience, AUDIENCES, 'Audience'),
  };

  if (requireState && isBlank(values.state)) errors.state = 'State is required';
  if (!isBlank(values.state)) errors.state = strLen(values.state, 2, 80, 'State');
  if (!isBlank(values.district)) {
    errors.district = strLen(values.district, 2, 80, 'District');
    if (isBlank(values.state)) errors.state = 'State is required when district is set';
  }

  return clean(errors);
}
