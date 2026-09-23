/**
 * Turn common share / viewer links into a URL that <img> / RN Image can load.
 * Google Drive "view" links and Dropbox dl=0 links are valid URLs but not image bytes.
 */

function driveFileId(url) {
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

function clean(raw) {
  if (raw == null) return null;
  const url = String(raw).trim().replace(/^['"]+|['"]+$/g, '');
  return url || null;
}

export function imageCandidates(raw) {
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
    if (/[?&]dl=0/.test(url)) return [url.replace(/([?&])dl=0/, '$1raw=1')];
    return [`${url}${url.includes('?') ? '&' : '?'}raw=1`];
  }

  return [url];
}

/** Direct image URL, or null when the input is empty. */
export function toDirectImageUrl(raw) {
  return imageCandidates(raw)[0] ?? null;
}

export function withCacheBust(url, version) {
  if (!url || !version) return url;
  const v = encodeURIComponent(String(version));
  return url.includes('?') ? `${url}&v=${v}` : `${url}?v=${v}`;
}
