import { useEffect, useState } from 'react';

import { api } from '../lib/api.js';
import { getApiErrorMessage } from '../lib/apiError.js';
import { formatBytes } from '../lib/format.js';
import Icon from './Icon.jsx';

/**
 * WhatsApp attachments in the admin inbox: rendering inside message bubbles,
 * an image lightbox, and the composer's "about to send" preview.
 *
 * Files are private, so they are fetched through the authenticated API as
 * blobs (an <img src> cannot carry the bearer token) and cached per message
 * for the session.
 */

const blobCache = new Map(); // messageId -> Promise<string object URL>

// Types the browser may display or open. Everything else is download-only so
// a farmer-sent HTML/SVG "document" can never run inside the admin origin.
const VIEWABLE = /^(image\/(jpeg|png|webp|gif)|video\/|audio\/|application\/pdf$)/;

function loadMedia(messageId, mime) {
  if (!blobCache.has(messageId)) {
    const promise = api
      .get(`/inbox/messages/${messageId}/media`, { responseType: 'blob', timeout: 120000 })
      .then(({ data }) => {
        const type = VIEWABLE.test(mime ?? '') ? mime : 'application/octet-stream';
        return URL.createObjectURL(new Blob([data], { type }));
      })
      .catch((err) => {
        blobCache.delete(messageId); // allow a retry
        throw err;
      });
    blobCache.set(messageId, promise);
  }
  return blobCache.get(messageId);
}

/** Object URL for a message's file once it is ready (null while loading). */
function useMediaUrl(messageId, media, enabled = true) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || media?.state !== 'ready') return undefined;
    let alive = true;
    setError(null);
    loadMedia(messageId, media.mime)
      .then((u) => alive && setUrl(u))
      .catch((err) => alive && setError(getApiErrorMessage(err)));
    return () => {
      alive = false;
    };
  }, [messageId, media?.state, media?.mime, enabled, attempt]);

  return { url, error, retry: () => setAttempt((n) => n + 1) };
}

const TYPE_META = {
  IMAGE: { icon: 'image', label: 'Photo' },
  VIDEO: { icon: 'videocam', label: 'Video' },
  AUDIO: { icon: 'mic', label: 'Audio' },
  DOCUMENT: { icon: 'description', label: 'Document' },
  STICKER: { icon: 'sentiment_satisfied', label: 'Sticker' },
};

function documentIcon(mime, fileName) {
  const name = (fileName ?? '').toLowerCase();
  if (mime === 'application/pdf' || name.endsWith('.pdf')) return 'picture_as_pdf';
  if (/sheet|excel/.test(mime ?? '') || /\.(xlsx?|csv)$/.test(name)) return 'table_chart';
  if (/presentation|powerpoint/.test(mime ?? '') || /\.pptx?$/.test(name)) return 'slideshow';
  return 'description';
}

/** Conversation-list preview text for a message with an attachment. */
export function mediaPreviewLabel(message) {
  const meta = TYPE_META[message.mediaType ?? message.media?.type];
  if (!meta) return null;
  const fileName = message.mediaFileName ?? message.media?.fileName;
  const label = meta.label === 'Document' && fileName ? fileName : meta.label;
  return message.body ? `${label} · ${message.body}` : label;
}

/** The attachment part of a message bubble. */
export function MessageAttachment({ message, onOpenImage }) {
  const { media } = message;
  const { url, error, retry } = useMediaUrl(message.id, media);

  if (media.state === 'pending') {
    return (
      <Placeholder icon="downloading" text={`${TYPE_META[media.type]?.label ?? 'File'} is downloading from WhatsApp…`} />
    );
  }
  if (media.state === 'failed') {
    return (
      <Placeholder
        icon="broken_image"
        text={`${TYPE_META[media.type]?.label ?? 'File'} could not be downloaded. Ask the farmer to send it again.`}
      />
    );
  }
  if (error) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-black/5 px-3 py-2 text-label-md">
        <Icon name="error" size={18} className="text-error" />
        <span className="flex-1">{error}</span>
        <button type="button" onClick={retry} className="font-medium text-primary hover:underline">
          Retry
        </button>
      </div>
    );
  }

  if (media.type === 'IMAGE' || media.type === 'STICKER') {
    const sticker = media.type === 'STICKER';
    return url ? (
      <button
        type="button"
        onClick={() => !sticker && onOpenImage({ url, fileName: media.fileName, messageId: message.id })}
        className={`block overflow-hidden rounded-lg ${sticker ? 'cursor-default' : 'cursor-zoom-in'}`}
        aria-label="Open photo"
      >
        <img
          src={url}
          alt={message.body || (sticker ? 'Sticker' : 'Photo from WhatsApp')}
          className={sticker ? 'h-32 w-32 object-contain' : 'max-h-80 w-auto max-w-full object-cover'}
        />
      </button>
    ) : (
      <Skeleton className={sticker ? 'h-32 w-32' : 'h-56 w-72'} />
    );
  }

  if (media.type === 'VIDEO') {
    return url ? (
      <video src={url} controls preload="metadata" className="max-h-80 w-full max-w-sm rounded-lg bg-black" />
    ) : (
      <Skeleton className="h-48 w-72" />
    );
  }

  if (media.type === 'AUDIO') {
    return url ? (
      <audio src={url} controls preload="metadata" className="w-72 max-w-full" />
    ) : (
      <Skeleton className="h-12 w-72" />
    );
  }

  // DOCUMENT
  const viewable = VIEWABLE.test(media.mime ?? '');
  return (
    <div className="flex w-72 max-w-full items-center gap-3 rounded-lg bg-black/5 px-3 py-2.5">
      <Icon name={documentIcon(media.mime, media.fileName)} size={32} className="shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-label-lg font-medium" title={media.fileName ?? undefined}>
          {media.fileName || 'Document'}
        </p>
        <p className="text-label-md opacity-70">
          {[formatBytes(media.size), (media.mime ?? '').split('/')[1]?.toUpperCase()].filter(Boolean).join(' · ')}
        </p>
      </div>
      {url ? (
        <div className="flex shrink-0 gap-1">
          {viewable && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full p-1.5 hover:bg-black/10"
              title="Open"
              aria-label="Open document"
            >
              <Icon name="open_in_new" size={20} />
            </a>
          )}
          <a
            href={url}
            download={media.fileName || 'document'}
            className="rounded-full p-1.5 hover:bg-black/10"
            title="Download"
            aria-label="Download document"
          >
            <Icon name="download" size={20} />
          </a>
        </div>
      ) : (
        <Icon name="progress_activity" size={20} className="shrink-0 animate-spin opacity-60" />
      )}
    </div>
  );
}

function Placeholder({ icon, text }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-black/5 px-3 py-2 text-label-md opacity-80">
      <Icon name={icon} size={18} />
      <span>{text}</span>
    </div>
  );
}

function Skeleton({ className }) {
  return <div className={`animate-pulse rounded-lg bg-black/10 ${className}`} />;
}

/** Full-screen photo viewer, like WhatsApp Web. */
export function ImageLightbox({ image, onClose }) {
  useEffect(() => {
    if (!image) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onClick={onClose}
    >
      <div className="flex items-center justify-end gap-2 p-3" onClick={(e) => e.stopPropagation()}>
        <a
          href={image.url}
          download={image.fileName || `photo-${image.messageId}.jpg`}
          className="rounded-full p-2 text-white hover:bg-white/10"
          title="Download"
          aria-label="Download photo"
        >
          <Icon name="download" />
        </a>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full p-2 text-white hover:bg-white/10"
          title="Close"
          aria-label="Close"
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <img
          src={image.url}
          alt="Full size"
          className="max-h-full max-w-full object-contain"
          onClick={(e) => e.stopPropagation()}
        />
      </div>
    </div>
  );
}

// Mirrors backend src/lib/whatsappMedia.js (the server re-checks real types).
export const ATTACHMENT_ACCEPT = [
  'image/jpeg',
  'image/png',
  'video/mp4',
  'video/3gpp',
  'audio/mpeg',
  'audio/ogg',
  'audio/aac',
  'audio/mp4',
  'audio/amr',
  '.m4a',
  'application/pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
].join(',');

const MB = 1024 * 1024;
const LIMITS = { image: 5 * MB, video: 16 * MB, audio: 16 * MB, document: 25 * MB };

function kindOf(file) {
  if (/^image\/(jpeg|png)$/.test(file.type)) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/') || /\.m4a$/i.test(file.name)) return 'audio';
  return 'document';
}

/** Client-side size check with WhatsApp's limits; returns an error or null. */
export function checkAttachment(file) {
  const kind = kindOf(file);
  if (file.size > LIMITS[kind]) {
    return `${kind[0].toUpperCase()}${kind.slice(1)}s can be at most ${LIMITS[kind] / MB} MB on WhatsApp.`;
  }
  return null;
}

/** The file chosen in the composer, shown above the caption box before sending. */
export function AttachmentDraft({ file, progress, onRemove }) {
  const [preview, setPreview] = useState(null);
  const kind = kindOf(file);

  useEffect(() => {
    if (kind !== 'image' && kind !== 'video') return undefined;
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file, kind]);

  return (
    <div className="mb-2 flex items-center gap-3 rounded-xl border border-outline-variant bg-surface-container-low p-2">
      {kind === 'image' && preview ? (
        <img src={preview} alt="" className="h-16 w-16 rounded-lg object-cover" />
      ) : kind === 'video' && preview ? (
        <video src={preview} muted className="h-16 w-24 rounded-lg bg-black object-cover" />
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-surface-container-high">
          <Icon name={kind === 'audio' ? 'mic' : documentIcon(file.type, file.name)} size={28} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-label-lg font-medium text-on-surface">{file.name}</p>
        <p className="text-label-md text-on-surface-variant">
          {formatBytes(file.size)}
          {progress != null ? ` · Uploading ${progress}%` : ' · Add a caption below (optional)'}
        </p>
        {progress != null && (
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-container-high">
            <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={onRemove}
        disabled={progress != null}
        className="rounded-full p-1.5 text-on-surface-variant hover:bg-surface-container-high disabled:opacity-50"
        title="Remove attachment"
        aria-label="Remove attachment"
      >
        <Icon name="close" size={20} />
      </button>
    </div>
  );
}
