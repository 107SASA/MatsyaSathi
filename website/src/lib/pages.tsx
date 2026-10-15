import fs from 'node:fs';
import path from 'node:path';
import type { CSSProperties, ReactElement } from 'react';
import { createElement } from 'react';
import { HTMLElement, NodeType, parse } from 'node-html-parser';

import manifest from '../../content/pages.json';

/**
 * Pages are the approved static design, imported verbatim by
 * scripts/import-design.mjs. Each content/pages/<slug>.html file holds a page's
 * <body> markup; this module turns its top-level elements into React elements
 * (attributes converted, inner markup passed through untouched), so the DOM is
 * exactly the original design with no wrapper elements.
 *
 * The site's behaviour lives in public/js/site.js (plain DOM script loaded at the
 * end of <body>, as in the original). Links are plain <a> tags, so every
 * navigation is a full page load and site.js initialises each page itself.
 */

export type PageMeta = { title: string; description: string; page: string };

const PAGES = manifest as Record<string, PageMeta>;
const CONTENT_DIR = path.join(process.cwd(), 'content', 'pages');

/** URL segments → content slug. `/` is the home page (index.html). */
export function slugFromParams(slug?: string[]): string | null {
  if (!slug || slug.length === 0) return 'index';
  if (slug.length !== 1 || slug[0] === 'index') return null;
  return Object.hasOwn(PAGES, slug[0]) ? slug[0] : null;
}

export function allSlugParams(): { slug: string[] }[] {
  return Object.keys(PAGES).map((s) => ({ slug: s === 'index' ? [] : [s] }));
}

export function pageMeta(slug: string): PageMeta {
  return PAGES[slug];
}

// ---------- body markup → React ----------

const toCamel = (prop: string) => prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function styleObject(css: string): CSSProperties {
  const out: Record<string, string> = {};
  for (const decl of css.split(';')) {
    const i = decl.indexOf(':');
    if (i === -1) continue;
    const prop = decl.slice(0, i).trim();
    const value = decl.slice(i + 1).trim();
    if (prop) out[prop.startsWith('--') ? prop : toCamel(prop)] = value;
  }
  return out as CSSProperties;
}

const RENAMED: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  crossorigin: 'crossOrigin',
};
const BOOLEAN = new Set(['hidden', 'defer', 'async', 'open', 'disabled']);

function reactProps(el: HTMLElement): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(el.attributes)) {
    if (name === 'style') props.style = styleObject(value);
    else if (BOOLEAN.has(name)) props[name] = true;
    else props[RENAMED[name] ?? name] = value;
  }
  return props;
}

/** Exact source slice between the element's open and close tags. */
function rawInner(source: string, el: HTMLElement): string {
  const [start, end] = el.range;
  const open = source.indexOf('>', start) + 1;
  const close = source.lastIndexOf('</', end);
  if (open <= 0 || close < open || !source.slice(close, end).startsWith(`</${el.rawTagName}`)) {
    throw new Error(`Unexpected markup around <${el.rawTagName}> at ${start}`);
  }
  return source.slice(open, close);
}

const bodyCache = new Map<string, ReactElement[]>();
// In dev, re-read every request so `npm run import-design` shows up without a restart.
const CACHE_BODIES = process.env.NODE_ENV === 'production';

export function pageBody(slug: string): ReactElement[] {
  const cached = CACHE_BODIES ? bodyCache.get(slug) : undefined;
  if (cached) return cached;

  const source = fs.readFileSync(path.join(CONTENT_DIR, `${slug}.html`), 'utf8');
  const root = parse(source, {
    comment: true,
    blockTextElements: { script: true, noscript: true, style: true, pre: true },
  });

  const out: ReactElement[] = [];
  root.childNodes.forEach((node, i) => {
    if (node.nodeType !== NodeType.ELEMENT_NODE) {
      if (node.nodeType === NodeType.TEXT_NODE && node.rawText.trim()) {
        throw new Error(`${slug}.html: stray text at top level of <body>`);
      }
      return; // whitespace and comments between top-level blocks
    }
    const el = node as HTMLElement;
    const tag = el.rawTagName.toLowerCase();
    const inner = rawInner(source, el);
    const props: Record<string, unknown> = { key: i, ...reactProps(el) };
    if (inner) {
      props.dangerouslySetInnerHTML = { __html: inner };
      // The browser's re-serialised innerHTML never matches the source string
      // byte-for-byte (entities, void tags), and site.js edits these blocks
      // before hydration; React never patches inner HTML anyway, so the dev
      // warning is noise.
      props.suppressHydrationWarning = true;
    }
    out.push(createElement(tag, props));
  });

  bodyCache.set(slug, out);
  return out;
}
