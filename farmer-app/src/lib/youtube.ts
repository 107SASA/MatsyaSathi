// Mirrors admin-dashboard/src/lib/format.js — kept in sync so a tutorial's
// YouTube thumbnail looks the same in the app and the back-office.

const YT_RE =
  /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

/** Extract the 11-char video id from any common YouTube URL shape, else null. */
export function youTubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = String(url).match(YT_RE);
  return m ? m[1] : null;
}

/**
 * A thumbnail URL for a YouTube video, or null if the url isn't YouTube.
 * `hqdefault` (480x360) always exists; `maxresdefault` often 404s, so avoid it.
 */
export function youTubeThumb(url?: string | null): string | null {
  const id = youTubeId(url);
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}
