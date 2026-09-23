/**
 * Build a simple multi-page PDF (Helvetica) and trigger a file download.
 * Byte offsets are computed with UTF-8 so the xref table stays valid.
 *
 * @param {string} filename
 * @param {{
 *   title?: string,
 *   subtitle?: string,
 *   sections: {
 *     heading: string,
 *     rows?: string[][],
 *     chart?: { kind?: 'bar' | 'hbar', items: { label: string, value: number }[] },
 *   }[],
 * }} doc
 */
export function downloadPdf(filename, doc) {
  const pageW = 595;
  const pageH = 842;
  const margin = 48;
  const fontSize = 10;
  const titleSize = 16;
  const headingSize = 12;
  const lineH = 14;
  const maxY = pageH - margin;
  const usable = pageW - margin * 2;

  const BAR = [0, 0.408, 0.463]; // #006876
  const BAR_TRACK = [0.867, 0.91, 0.918];
  const PLOT_BG = [0.957, 0.984, 0.992];
  const AXIS = [0.733, 0.788, 0.8];
  const INK = [0.086, 0.114, 0.118];

  const pages = [];
  let y = margin;
  let lines = [];

  const newPage = () => {
    pages.push(lines);
    lines = [];
    y = margin;
  };

  const addLine = (text, size, opts = {}) => {
    if (y + size + 4 > maxY) newPage();
    lines.push({ type: 'text', text: String(text ?? ''), size, y, ...opts });
    y += size + (opts.gap ?? 6);
  };

  const addRect = (x, top, w, h, fill) => {
    lines.push({ type: 'rect', x, y: top, w, h, fill });
  };

  const wrap = (text, size, width) => {
    const avg = size * 0.5;
    const maxChars = Math.max(12, Math.floor(width / avg));
    const words = String(text ?? '').split(/\s+/);
    const out = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > maxChars && cur) {
        out.push(cur);
        cur = w;
      } else {
        cur = next;
      }
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
  };

  const clipLabel = (text, maxChars) => {
    const s = String(text ?? '');
    return s.length > maxChars ? `${s.slice(0, Math.max(1, maxChars - 1))}...` : s;
  };

  const addBarChart = (items) => {
    const data = (items ?? []).map((d) => ({
      label: String(d.label ?? ''),
      value: Number(d.value) || 0,
    }));
    if (!data.length) {
      addLine('No data for this period.', fontSize, { color: 'gray', gap: 14 });
      return;
    }

    const plotH = 160;
    const valueH = 12;
    const axisH = 14;
    const padX = 10;
    const padTop = 10;
    const padBottom = 6;
    const chartH = padTop + valueH + plotH + padBottom + axisH;
    if (y + chartH + 8 > maxY) newPage();

    const top = y;
    addRect(margin, top, usable, chartH, PLOT_BG);

    const n = data.length;
    const innerW = usable - padX * 2;
    const gap = n > 20 ? 2 : n > 10 ? 4 : 8;
    const barW = Math.max(4, (innerW - gap * (n + 1)) / n);
    const maxVal = Math.max(1, ...data.map((d) => d.value));
    const labelStep = Math.max(1, Math.ceil(n / 12));
    const showValues = n <= 16;

    const axisY = top + padTop + valueH + plotH;
    addRect(margin + padX, axisY, innerW, 0.8, AXIS);

    data.forEach((d, i) => {
      const x = margin + padX + gap + i * (barW + gap);
      const barH = d.value > 0 ? Math.max(3, Math.round((d.value / maxVal) * plotH)) : 0;
      const barTop = axisY - barH;
      addRect(x, barTop, barW, barH, BAR);
      if (showValues) {
        lines.push({
          type: 'text',
          text: String(d.value),
          size: 8,
          y: barTop - 2,
          x: x + Math.max(0, barW / 2 - 6),
          color: 'ink',
        });
      }
      if (i % labelStep === 0 || i === n - 1) {
        const label = clipLabel(d.label, barW < 18 ? 3 : barW < 28 ? 5 : 8);
        lines.push({
          type: 'text',
          text: label,
          size: 8,
          y: axisY + 11,
          x,
          color: 'gray',
        });
      }
    });

    y = top + chartH + 16;
  };

  const addHBarChart = (items) => {
    const data = (items ?? []).map((d) => ({
      label: String(d.label ?? ''),
      value: Number(d.value) || 0,
    }));
    if (!data.length) {
      addLine('No data for this period.', fontSize, { color: 'gray', gap: 14 });
      return;
    }

    const rowH = 22;
    const labelW = 120;
    const valueW = 36;
    const barGap = 8;
    const maxVal = Math.max(1, ...data.map((d) => d.value));
    const barMaxW = usable - labelW - valueW - barGap * 2;

    for (const d of data) {
      if (y + rowH + 4 > maxY) newPage();
      const rowTop = y;
      lines.push({
        type: 'text',
        text: clipLabel(d.label, 22),
        size: 9,
        y: rowTop + 12,
        x: margin,
        color: 'ink',
      });
      const trackX = margin + labelW;
      const trackY = rowTop + 6;
      addRect(trackX, trackY, barMaxW, 10, BAR_TRACK);
      const barW = d.value > 0 ? Math.max(4, (d.value / maxVal) * barMaxW) : 0;
      if (barW) addRect(trackX, trackY, barW, 10, BAR);
      lines.push({
        type: 'text',
        text: String(d.value),
        size: 9,
        y: rowTop + 12,
        x: trackX + barMaxW + barGap,
        bold: true,
        color: 'ink',
      });
      y += rowH;
    }
    y += 10;
  };

  addLine(doc.title || 'Matsya Sathi Report', titleSize, { bold: true, gap: 4 });
  if (doc.subtitle) addLine(doc.subtitle, 9, { color: 'gray', gap: 16 });

  for (const section of doc.sections ?? []) {
    if (y + 48 > maxY) newPage();
    addLine(section.heading, headingSize, { bold: true, gap: 10 });

    if (section.chart) {
      if (section.chart.kind === 'hbar') addHBarChart(section.chart.items);
      else addBarChart(section.chart.items);
      continue;
    }

    const table = section.rows ?? [];
    if (!table.length) {
      addLine('No data.', fontSize, { color: 'gray', gap: 12 });
      continue;
    }
    const cols = Math.max(...table.map((r) => r.length));
    const colW = usable / cols;
    for (const row of table) {
      const wrappedCols = row.map((cell) => wrap(cell, fontSize, colW - 8));
      const rowLines = Math.max(...wrappedCols.map((c) => c.length));
      if (y + rowLines * lineH + 4 > maxY) newPage();
      const startY = y;
      for (let i = 0; i < rowLines; i += 1) {
        for (let c = 0; c < cols; c += 1) {
          const piece = wrappedCols[c]?.[i] ?? '';
          lines.push({
            type: 'text',
            text: piece,
            size: fontSize,
            y: startY + i * lineH,
            x: margin + c * colW,
            bold: row === table[0],
          });
        }
      }
      y = startY + rowLines * lineH + 4;
    }
    y += 10;
  }

  pages.push(lines);

  const bytes = buildPdf(pages, pageW, pageH, margin, INK);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  triggerDownload(blob, filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

/** Map common punctuation to WinAnsi so Helvetica can show it. */
function winAnsi(s) {
  return String(s ?? '')
    .replace(/\u2014/g, '--')
    .replace(/\u2013/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E]/g, '?');
}

function pdfEscape(s) {
  return winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function rgbOp(rgb) {
  return `${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`;
}

function buildPdf(pages, pageW, pageH, margin, ink) {
  const encoder = new TextEncoder();
  const objects = [null]; // 1-based

  const add = (body) => {
    objects.push(body);
    return objects.length - 1;
  };

  const contentIds = pages.map((pageLines) => {
    const ops = pageLines
      .map((l) => {
        if (l.type === 'rect') {
          const pdfY = pageH - l.y - l.h;
          return `${rgbOp(l.fill)} ${l.x.toFixed(1)} ${pdfY.toFixed(1)} ${l.w.toFixed(1)} ${l.h.toFixed(1)} re f`;
        }
        const x = l.x ?? margin;
        const baseline = pageH - l.y;
        const font = l.bold ? '/F2' : '/F1';
        const color =
          l.color === 'gray' ? rgbOp([0.45, 0.45, 0.45]) : l.color === 'ink' ? rgbOp(ink) : '0 0 0 rg';
        return `${color}\nBT ${font} ${l.size} Tf ${x.toFixed(1)} ${baseline.toFixed(1)} Td (${pdfEscape(l.text)}) Tj ET`;
      })
      .join('\n');
    const stream = encoder.encode(ops);
    return add({
      dict: `<< /Length ${stream.length} >>`,
      stream,
    });
  });

  const font1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const font2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pagesId = objects.length + contentIds.length;
  const pageIds = contentIds.map((contentId) =>
    add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >> >>`,
    ),
  );

  const actualPagesId = add(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  );
  if (actualPagesId !== pagesId) {
    throw new Error('PDF page tree id mismatch');
  }

  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  const chunks = [encoder.encode('%PDF-1.4\n')];
  const xref = [0];
  let offset = chunks[0].length;

  for (let i = 1; i < objects.length; i += 1) {
    xref[i] = offset;
    const obj = objects[i];
    let block;
    if (obj && typeof obj === 'object' && obj.stream) {
      const head = encoder.encode(`${i} 0 obj\n${obj.dict}\nstream\n`);
      const tail = encoder.encode('\nendstream\nendobj\n');
      block = concatBytes(head, obj.stream, tail);
    } else {
      block = encoder.encode(`${i} 0 obj\n${obj}\nendobj\n`);
    }
    chunks.push(block);
    offset += block.length;
  }

  const xrefStart = offset;
  let xrefTable = `xref\n0 ${objects.length}\n`;
  xrefTable += '0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i += 1) {
    xrefTable += `${String(xref[i]).padStart(10, '0')} 00000 n \n`;
  }
  chunks.push(encoder.encode(xrefTable));
  chunks.push(
    encoder.encode(
      `trailer\n<< /Size ${objects.length} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
    ),
  );

  return concatBytes(...chunks);
}

function concatBytes(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 2000);
}
