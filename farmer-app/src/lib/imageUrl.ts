/**
 * Turn common share / viewer links into URLs that <Image> can actually load.
 * Google Drive "view" links and Dropbox dl=0 links are valid URLs but not
 * image bytes — RN then renders an empty box or a cached previous file.
 */

function driveFileId(url: string): string | null {
  const fromPath = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fromPath) return fromPath[1];
  const fromLh3 = url.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/);
  if (fromLh3) return fromLh3[1];
  if (/drive\.google\.com|docs\.google\.com/.test(url)) {
    const fromQuery = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (fromQuery) return fromQuery[1];
  }
  return null;
}

function clean(raw?: string | null): string | null {
  if (raw == null) return null;
  const url = String(raw).trim().replace(/^['"]+|['"]+$/g, "");
  return url || null;
}

/** Ordered fallbacks — googleusercontent first (works in RN and <img>). */
export function imageCandidates(raw?: string | null): string[] {
  const url = clean(raw);
  if (!url) return [];

  const id = driveFileId(url);
  if (id) {
    return [
      `https://lh3.googleusercontent.com/d/${id}=w1200`,
      `https://drive.google.com/thumbnail?id=${id}&sz=w1200`,
      `https://drive.google.com/uc?export=view&id=${id}`,
    ];
  }

  if (/dropbox\.com/.test(url)) {
    if (/[?&]raw=1/.test(url)) return [url];
    if (/[?&]dl=0/.test(url)) return [url.replace(/([?&])dl=0/, "$1raw=1")];
    return [`${url}${url.includes("?") ? "&" : "?"}raw=1`];
  }

  return [url];
}

/** Best single URL to persist / send to clients. */
export function toDirectImageUrl(raw?: string | null): string | null {
  return imageCandidates(raw)[0] ?? null;
}

/** Bust RN / browser caches when the same Drive file is replaced. */
export function withCacheBust(url: string, version?: string | number | null): string {
  if (!version) return url;
  const v = encodeURIComponent(String(version));
  return url.includes("?") ? `${url}&v=${v}` : `${url}?v=${v}`;
}
