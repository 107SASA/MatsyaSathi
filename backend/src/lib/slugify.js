/**
 * Lowercase, ASCII, hyphen-separated slug. Strips accents and any character
 * that is not a letter, number or space, then collapses whitespace to "-".
 */
export function slugify(input) {
  return String(input)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export default slugify;
