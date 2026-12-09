/**
 * PDF -> Markdown conversion engine.
 *
 * Uses the LEGACY pdf.js build: it ships polyfills (e.g. the ES2025
 * Uint8Array.prototype.toHex used for document fingerprints) so conversion
 * also works in browsers that lack the newest built-ins. The modern build
 * crashes there with "a.toHex is not a function" inside the worker.
 *
 * The pdf.js loading part runs in the browser only (dynamic import so the
 * module is also safe to import in Node for tests). All text-shaping logic
 * (line grouping, heading detection, paragraphs, lists, de-hyphenation) is
 * exported as pure functions so it can be unit-tested without a browser.
 */

const WORKER_URL = '/pdf.worker.min.mjs'; // served from public/, legacy build

let pdfjsPromise = null;

/** Load pdf.js (browser only). The worker file is served from /public. */
export function loadPdfjs() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('PDF conversion runs in the browser only.'));
  }
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = WORKER_URL;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

/* ------------------------------------------------------------------ */
/* Pure helpers (unit-testable)                                        */
/* ------------------------------------------------------------------ */

const GLYPH_BULLETS = '\u2022\u2023\u2043\u2219\u00B7\u25AA\u25AB\u25CF\u25CB\u25E6\u25A0\u25AC\u25BA\u25C9\u2605\u2606\u27A2\u27A3\u2751\u2752\u2756\u2764\u2776-\u277F\uF0A7\uF0B7\uF0D8\uF0E0';
const GLYPH_BULLET_RE = new RegExp('^[\\s\\u00A0]*[' + GLYPH_BULLETS + '][\\s\\u00A0]+');
const DASH_BULLET_RE = /^[ \u00A0]*[-*+\u2013\u2014][ \u00A0]+\S/;
const NUMBERED_RE = /^[ \u00A0]*(\d{1,3})[.)\]][ \u00A0]+(.+)$/;
const PAGE_NUMBER_RE = /^[ \u00A0]*\d{1,4}[ \u00A0]*$/;
const PAGE_LABEL_RE = /^[ \u00A0]*page\s+\d+(\s*(of|\/)\s*\d+)?[ \u00A0]*$/i;

function isBoldItem(item, styles) {
  const s = styles ? styles[item.fontName] : null;
  if (!s) return false;
  const fam = [s.fontFamily, s.fontSubstitution, s.fontWeight].filter(Boolean).join(' ');
  return /bold|black|heavy|semib|\b600\b|\b700\b|\b800\b|\b900\b/i.test(fam);
}

/** Group raw pdf.js text items into visual lines (top-to-bottom, left-to-right). */
export function extractPageLines(tc) {
  const styles = tc.styles || {};
  const items = [];
  for (const it of tc.items) {
    if (typeof it.str !== 'string' || it.str.length === 0) continue;
    const tr = it.transform || [1, 0, 0, 1, 0, 0];
    const h = it.height || Math.hypot(tr[1], tr[3]) || 10;
    items.push({
      str: it.str,
      x: tr[4] || 0,
      y: tr[5] || 0,
      w: it.width || 0,
      h,
      bold: isBoldItem(it, styles),
    });
  }
  items.sort((a, b) => b.y - a.y || a.x - b.x);

  const lines = [];
  let cur = null;
  for (const it of items) {
    const tol = Math.max(2, Math.max(cur ? cur.h : 0, it.h) * 0.45);
    if (cur && Math.abs(cur.y - it.y) <= tol) {
      cur.items.push(it);
      if (it.h > cur.h) cur.h = it.h;
      cur.bold = cur.bold && it.bold;
    } else {
      cur = { y: it.y, h: it.h, items: [it], bold: it.bold };
      lines.push(cur);
    }
  }
  return lines;
}

/** Rebuild the text of one visual line, inserting spaces where the glyph gaps require it. */
export function lineText(line) {
  const sorted = [...line.items].sort((a, b) => a.x - b.x);
  let text = '';
  let prevEnd = null;
  for (const it of sorted) {
    if (prevEnd !== null) {
      const gap = it.x - prevEnd;
      if (gap > it.h * 0.18 || gap < -it.h * 0.5) text += ' ';
    }
    text += it.str;
    prevEnd = it.x + (it.w || 0);
  }
  return text.replace(/\s+/g, ' ').trim();
}

/** Median font size across the whole document (used as the body-size baseline). */
export function medianFontSize(lines) {
  const sizes = [];
  for (const L of lines) {
    for (const it of L.items) {
      if (it.str.trim()) sizes.push(it.h);
    }
  }
  if (!sizes.length) return 12;
  sizes.sort((a, b) => a - b);
  const mid = Math.floor(sizes.length / 2);
  return sizes.length % 2 ? sizes[mid] : (sizes[mid - 1] + sizes[mid]) / 2;
}

export function matchBullet(text) {
  const m = text.match(GLYPH_BULLET_RE);
  if (m) return { content: text.slice(m[0].length).trim() };
  const d = text.match(DASH_BULLET_RE);
  if (d) return { content: text.slice(d[0].length).trim() };
  return null;
}

export function matchNumbered(text) {
  const m = text.match(NUMBERED_RE);
  if (m) return { num: m[1], content: m[2].trim() };
  return null;
}

/** Heading level from font size relative to the body baseline (0 = not a heading).
 *  Numbered text like "1. Overview" can still be a heading - size wins over list markers;
 *  only glyph/dash bullets reliably indicate a list item. */
export function headingLevelFor(e, median) {
  if (!e.text || e.text.length > 110) return 0;
  if (GLYPH_BULLET_RE.test(e.text) || DASH_BULLET_RE.test(e.text)) return 0;
  if (PAGE_NUMBER_RE.test(e.text) || PAGE_LABEL_RE.test(e.text)) return 0;
  const r = e.h / median;
  if (r >= 1.8) return 1;
  if (r >= 1.35) return 2;
  if (r >= 1.15) return 3;
  return 0;
}

const isListBlock = (b) => b && (b.kind === 'li' || b.kind === 'oli');

/**
 * Count the images painted on a page (these are deliberately EXCLUDED from the
 * conversion - text-only output for now). Counting them makes the exclusion
 * visible in the result so the next iteration can decide on image support.
 * Guarded: image counting is optional metadata and must never break a conversion.
 */
async function countPageImages(page, pdfjs) {
  try {
    const OPS = pdfjs.OPS || {};
    const imageOps = [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintJpegXObject,
      OPS.paintImageMaskXObject,
    ].filter((v) => typeof v === 'number');
    if (!imageOps.length) return 0;
    const ops = await page.getOperatorList();
    let n = 0;
    for (const fn of ops.fnArray) {
      if (imageOps.includes(fn)) n++;
    }
    return n;
  } catch {
    return 0;
  }
}

/** Format one page's visual lines into Markdown blocks. */
export function formatPage(lines, ctx = {}) {
  const median = ctx.median || 12;
  const entries = [];
  for (const L of lines) {
    const text = lineText(L);
    if (!text) continue;
    if (PAGE_NUMBER_RE.test(text) || PAGE_LABEL_RE.test(text)) continue; // drop page numbers
    const sorted = [...L.items].sort((a, b) => a.x - b.x);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    entries.push({
      text,
      h: L.h,
      x: first.x,
      endX: last.x + (last.w || 0),
      y: L.y,
      bold: L.items.every((it) => it.bold),
    });
  }
  if (!entries.length) return '';

  const leftX = Math.min(...entries.map((e) => e.x));
  // Typical right edge of full text lines; the median is robust against short
  // last-lines of paragraphs and headings.
  const longEnds = entries
    .filter((e) => e.text.length >= 30)
    .map((e) => e.endX)
    .sort((a, b) => a - b);
  const medianEndX = longEnds.length >= 3 ? longEnds[Math.floor(longEnds.length / 2)] : 0;
  const blocks = [];

  for (const e of entries) {
    // 1. Headings (font-size based)
    const level = headingLevelFor(e, median);
    if (level) {
      blocks.push({ kind: 'h', text: '#'.repeat(level) + ' ' + e.text });
      continue;
    }
    // 2. Unordered list items
    const bullet = matchBullet(e.text);
    if (bullet) {
      const lvl = Math.max(0, Math.min(3, Math.round((e.x - leftX) / Math.max(e.h * 2, 16))));
      blocks.push({ kind: 'li', text: '  '.repeat(lvl) + '- ' + bullet.content });
      continue;
    }
    // 3. Ordered list items
    const numbered = matchNumbered(e.text);
    if (numbered) {
      blocks.push({ kind: 'oli', text: numbered.num + '. ' + numbered.content });
      continue;
    }
    // 4. Body text: decide whether this line continues the previous paragraph
    const prevBody = blocks.length && blocks[blocks.length - 1]._body ? blocks[blocks.length - 1] : null;
    if (prevBody) {
      const gap = prevBody.y - e.y;
      const endsHyphen = /[A-Za-z]-$/.test(prevBody.text);
      // A line that stops well short of the usual right edge ends a paragraph -
      // except when it ends with a hyphen (that is a word split, not a paragraph end).
      const shortPrev = !endsHyphen && medianEndX > 0 && prevBody.endX < medianEndX - 2 * prevBody.h;
      const newPara = gap > 1.7 * prevBody.h || shortPrev;
      if (!newPara) {
        if (/[a-z]-$/.test(prevBody.text) && /^[a-z]/.test(e.text)) {
          // de-hyphenate a word split across lines: "exam-" + "ple" -> "example"
          prevBody.text = prevBody.text.replace(/-$/, '') + e.text;
        } else {
          prevBody.text = prevBody.text + ' ' + e.text;
        }
        prevBody.y = e.y;
        prevBody.h = e.h;
        prevBody.endX = e.endX;
        prevBody.text = prevBody.text.replace(/\s+/g, ' ').trim();
        continue;
      }
    }
    blocks.push({ kind: 'body', text: e.text, y: e.y, h: e.h, endX: e.endX, _body: true });
  }

  // join blocks: single newline between consecutive list items, blank line otherwise
  let md = '';
  let prevKind = null;
  for (const b of blocks) {
    const sep = md === '' ? '' : isListBlock(b) && isListBlock({ kind: prevKind }) ? '\n' : '\n\n';
    md += sep + b.text;
    prevKind = b.kind;
  }
  return md;
}

/* ------------------------------------------------------------------ */
/* Full document conversion                                            */
/* ------------------------------------------------------------------ */

export async function convertFromData(data, pdfjs, options = {}, onProgress = null) {
  const opts = { detectHeadings: true, pageSeparators: true, excludeImages: true, ...options };
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  } catch (err) {
    if (err && (err.name === 'PasswordException' || /password/i.test(String(err.message || '')))) {
      throw new Error('This PDF is password-protected and cannot be converted.');
    }
    throw err;
  }

  const numPages = pdf.numPages;
  const allLines = [];
  let emptyPages = 0;
  let imagesSkipped = 0;
  const pageWarnings = [];
  const failedPages = [];

  for (let p = 1; p <= numPages; p++) {
    const page = await pdf.getPage(p);
    let lines = [];
    try {
      const tc = await page.getTextContent();
      lines = extractPageLines(tc);
    } catch (err) {
      // one broken page must never fail the whole conversion
      failedPages.push(p);
      pageWarnings.push('Page ' + p + ' could not be parsed (' + (err && err.message ? err.message : 'unknown error') + ') and was skipped.');
    }
    if (!lines.some((L) => lineText(L).length > 0)) emptyPages++;
    imagesSkipped += await countPageImages(page, pdfjs); // guarded, optional
    allLines.push(lines);
    if (onProgress) onProgress(p, numPages);
    page.cleanup();
  }
  if (failedPages.length) {
    pageWarnings.push(failedPages.length + ' page(s) total could not be parsed; the rest was converted.');
  }

  const median = medianFontSize(allLines.flat());
  const parts = [];
  allLines.forEach((lines, idx) => {
    if (idx > 0 && opts.pageSeparators) parts.push('\n\n---\n\n');
    parts.push(formatPage(lines, { median }));
  });

  let md = parts.join('');
  md = md
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  md += '\n';

  const words = md.split(/\s+/).filter(Boolean).length;
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const warnings = [...pageWarnings];
  if (md.replace(/\s/g, '').length < 10) {
    warnings.push(
      imagesSkipped > 0
        ? 'No selectable text was found - this PDF looks scanned or image-only (' +
          imagesSkipped +
          ' image(s) skipped). OCR is not supported yet.'
        : 'No selectable text was found. This PDF looks scanned or image-only - OCR is not supported yet.'
    );
  }

  return {
    markdown: md,
    stats: {
      pages: numPages,
      words,
      chars: md.length,
      emptyPages,
      imagesSkipped,
      durationMs: Math.max(1, Math.round(t1 - t0)),
    },
    warnings,
  };
}

/** Convert a File/Blob chosen in the browser. */
export async function convertPdfToMarkdown(file, options = {}, onProgress = null) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  return convertFromData(data, pdfjs, options, onProgress);
}
