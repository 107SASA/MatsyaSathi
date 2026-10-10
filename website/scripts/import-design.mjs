/**
 * Imports the approved static design (Website-design/aqua-doctor-website) into
 * this Next.js app WITHOUT changing it:
 *
 *   - css/, js/, images/            -> public/ (byte-for-byte copies)
 *   - <body> of every built *.html  -> content/pages/<slug>.html (verbatim)
 *   - <title>, description, data-page -> content/pages.json
 *
 * The only edits are URL rewrites, because Next.js serves clean URLs:
 *   href="about.html#x"  -> href="/about#x"     (index.html -> "/")
 *   site.js "join.html?" -> "/join?"
 * The old *.html URLs still work: next.config.ts 308-redirects them.
 *
 * Design source of truth stays in the design folder: edit src/ there, run
 * `python build.py` there, then `npm run import-design` here.
 *
 * Usage: node scripts/import-design.mjs [path-to-design-folder]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '..');
const DESIGN = path.resolve(process.argv[2] ?? path.join(SITE, '..', 'Website-design', 'aqua-doctor-website'));
const PUBLIC = path.join(SITE, 'public');
const CONTENT = path.join(SITE, 'content');

const fail = (msg) => {
  console.error(`import-design: ${msg}`);
  process.exit(1);
};

if (!fs.existsSync(path.join(DESIGN, 'index.html'))) fail(`no index.html in ${DESIGN}`);

// Every page's <head> comes from src/partials/head.html; only these differ.
const HEAD_TEMPLATE = `<!doctype html>
<html lang="en" class="no-js">
<head>
<meta charset="utf-8">
<script>document.documentElement.className="js";</script>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<title>{{title}}</title>
<meta name="description" content="{{description}}">
<link rel="icon" href="images/logo-mark.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&family=IBM+Plex+Mono:wght@400;500&family=Anek+Bangla:wght@500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="css/site.css">
</head>
<body data-page="{{page}}">
`;

const unescapeHtml = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const pageFiles = fs
  .readdirSync(DESIGN)
  .filter((f) => f.endsWith('.html'))
  .sort();
const slugs = pageFiles.map((f) => f.replace(/\.html$/, ''));

/** about.html#x -> /about#x, index.html -> / ; anything else untouched. */
const PAGE_LINK = new RegExp(`(href=")(${slugs.map(escapeRe).join('|')})\\.html(?=[?#"])`, 'g');
const rewriteLinks = (html) => html.replace(PAGE_LINK, (_, attr, slug) => `${attr}${slug === 'index' ? '/' : `/${slug}`}`);

// ---------- pages ----------
const headRe = new RegExp(
  '^' +
    escapeRe(HEAD_TEMPLATE)
      .replace(escapeRe('{{title}}'), '(?<title>[^<]*)')
      .replace(escapeRe('{{description}}'), '(?<description>[^"]*)')
      .replace(escapeRe('{{page}}'), '(?<page>[^"]*)'),
);

fs.rmSync(path.join(CONTENT, 'pages'), { recursive: true, force: true });
fs.mkdirSync(path.join(CONTENT, 'pages'), { recursive: true });

const manifest = {};
for (const file of pageFiles) {
  const src = fs.readFileSync(path.join(DESIGN, file), 'utf8').replace(/\r\n/g, '\n');
  const m = src.match(headRe);
  if (!m) fail(`${file}: <head> differs from src/partials/head.html; update HEAD_TEMPLATE and app layout together`);
  const end = src.lastIndexOf('</body>');
  if (end === -1 || src.slice(end).trim() !== '</body>\n</html>'.trim()) fail(`${file}: unexpected document end`);

  const slug = file.replace(/\.html$/, '');
  const body = rewriteLinks(src.slice(m[0].length, end));
  const leftover = body.match(new RegExp(`href="(?:${slugs.map(escapeRe).join('|')})\\.html`));
  if (leftover) fail(`${file}: unrewritten page link ${leftover[0]}`);

  fs.writeFileSync(path.join(CONTENT, 'pages', `${slug}.html`), body);
  manifest[slug] = {
    title: unescapeHtml(m.groups.title),
    description: unescapeHtml(m.groups.description),
    page: m.groups.page,
  };
  console.log(`page  ${file} -> /${slug === 'index' ? '' : slug}`);
}
fs.writeFileSync(path.join(CONTENT, 'pages.json'), JSON.stringify(manifest, null, 2) + '\n');

// ---------- static assets ----------
const SKIP = (name) => name.startsWith('_PUT-FILES-HERE') || name === '.DS_Store' || name === 'Thumbs.db';
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (SKIP(entry.name)) continue;
    const a = path.join(from, entry.name);
    const b = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}
for (const dir of ['css', 'js', 'images']) {
  fs.rmSync(path.join(PUBLIC, dir), { recursive: true, force: true });
  copyDir(path.join(DESIGN, dir), path.join(PUBLIC, dir));
  console.log(`copy  ${dir}/`);
}

// site.js builds one page link at runtime.
const siteJs = path.join(PUBLIC, 'js', 'site.js');
const js = fs.readFileSync(siteJs, 'utf8');
const patched = js.replace(/"join\.html\?/g, '"/join?');
if (/\b(?:[a-z-]+)\.html\b/.test(patched.replace(/api\/visits\.js/g, ''))) {
  fail('js/site.js still references a *.html page; extend the rewrite in import-design.mjs');
}
fs.writeFileSync(siteJs, patched);

console.log(`\nImported ${pageFiles.length} pages from ${DESIGN}`);
