import { clean, isKebab, strLen } from './rules.js';

// Mirrors backend/src/modules/categories/categories.validation.js
export function validateCategory(values) {
  return clean({
    name: strLen(values.name, 2, 80, 'Name'),
    slug: values.slug ? isKebab(values.slug, 'Slug') || strLen(values.slug, 2, 80, 'Slug') : null,
  });
}
