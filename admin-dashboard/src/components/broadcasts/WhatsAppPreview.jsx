import Icon from '../Icon.jsx';

const MEDIA_ICON = { IMAGE: 'image', VIDEO: 'movie', DOCUMENT: 'description' };

// Highlight unfilled {{n}} and per-farmer [placeholders] inside the bubble.
function Highlighted({ text }) {
  const parts = String(text ?? '').split(/(\{\{[^}]+\}\}|\[[^\]]+\])/g);
  return parts.map((part, i) => {
    if (/^\{\{[^}]+\}\}$/.test(part)) {
      return (
        <span key={i} className="rounded bg-amber-100 px-0.5 text-amber-900">
          {part}
        </span>
      );
    }
    if (/^\[[^\]]+\]$/.test(part)) {
      return (
        <span key={i} className="rounded bg-emerald-100 px-0.5 text-emerald-900">
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

/**
 * How a template message looks on the farmer's phone. Colours are WhatsApp's
 * own (light chat theme), so they stay fixed in dark mode.
 */
export default function WhatsAppPreview({ preview, empty = 'Choose a template to see the preview.' }) {
  return (
    <div className="overflow-hidden rounded-xl border border-outline-variant">
      <div className="flex items-center gap-2 bg-[#075e54] px-3 py-2 text-white">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-white/20">
          <Icon name="set_meal" size={16} />
        </span>
        <div className="leading-tight">
          <p className="text-label-lg font-medium">Matsya Sathi</p>
          <p className="text-[11px] opacity-80">Business account</p>
        </div>
      </div>
      <div className="min-h-[180px] bg-[#efeae2] p-3">
        {!preview ? (
          <p className="mt-12 text-center text-label-md text-[#54656f]">{empty}</p>
        ) : (
          <div className="max-w-[92%]">
            <div className="rounded-lg rounded-tl-none bg-white p-2 text-[13px] leading-snug text-[#111b21] shadow-sm">
              {preview.headerMedia && (
                <div className="mb-2 grid h-28 place-items-center overflow-hidden rounded-md bg-[#d1d7db] text-[#54656f]">
                  {preview.headerMedia.format === 'IMAGE' && preview.headerMedia.url ? (
                    <img src={preview.headerMedia.url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Icon name={MEDIA_ICON[preview.headerMedia.format] ?? 'attachment'} size={32} />
                  )}
                </div>
              )}
              {preview.header && (
                <p className="mb-1 font-semibold">
                  <Highlighted text={preview.header} />
                </p>
              )}
              <p className="whitespace-pre-wrap break-words">
                <Highlighted text={preview.body} />
              </p>
              {preview.footer && <p className="mt-1 text-[12px] text-[#667781]">{preview.footer}</p>}
              <p className="mt-1 text-right text-[11px] text-[#667781]">10:30</p>
            </div>
            {preview.buttons?.map((text, i) => (
              <div
                key={i}
                className="mt-0.5 rounded-lg bg-white py-2 text-center text-[13px] font-medium text-[#00a5f4] shadow-sm"
              >
                {text}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
