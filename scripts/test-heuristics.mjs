/**
 * Synthetic unit test for the markdown-shaping heuristics in lib/pdfToMarkdown.js.
 * Builds a fake pdf.js textContent (items with transform/width/height) and checks
 * line grouping, headings, lists, paragraphs, de-hyphenation and page-number removal.
 */
import assert from 'node:assert/strict';
import { extractPageLines, formatPage, lineText, medianFontSize } from '../lib/pdfToMarkdown.js';

// helper: fake pdf.js TextItem
function item(str, x, y, h, extra = {}) {
  return {
    str,
    transform: [1, 0, 0, 1, x, y],
    width: extra.w ?? Math.round(str.length * h * 0.52),
    height: h,
    fontName: extra.font || 'g_f0',
  };
}

const tc = {
  styles: { 'g_f0': { fontFamily: 'sans-serif' } },
  items: [
    // title (22pt -> H1 with median 11)
    item('Sample Document Title', 36, 760, 22),
    // section heading (15pt -> H2)
    item('Section One Heading', 36, 724, 15),
    // paragraph A: 3 lines, leading 16 (= 1.45*h -> same paragraph)
    item('This is the first line of a paragraph that', 36, 700, 11),
    item('wraps across several lines to test the line', 36, 684, 11),
    item('reconstruction logic of the converter.', 36, 668, 11),
    // paragraph B: gap 32 (> 1.7*11 -> new paragraph)
    item('A second paragraph begins after a larger', 36, 636, 11),
    item('vertical gap and is kept separate.', 36, 620, 11),
    // hyphenated word split across lines
    item('We convert the word conver-', 36, 588, 11),
    item('sion cleanly across lines.', 36, 572, 11),
    // bullets
    item('\u2022 Alpha feature', 36, 540, 11),
    item('\u2022 Beta feature', 36, 524, 11),
    item('\u2022 Gamma nested', 54, 508, 11), // indented -> nested bullet
    // numbered list
    item('1. Prepare the data', 36, 480, 11),
    item('2. Run the pipeline', 36, 464, 11),
    // bare page number footer (must be dropped)
    item('1', 300, 30, 9),
    // "Page 1 of 2" style footer (must be dropped)
    item('Page 1 of 2', 260, 16, 9),
  ],
};

const lines = extractPageLines(tc);
const texts = lines.map(lineText);
console.log('--- detected lines ---');
texts.forEach((t) => console.log(JSON.stringify(t)));

const median = medianFontSize(lines);
console.log('median font size:', median);
assert.equal(median, 11, 'median font size should be 11');

const md = formatPage(lines, { median });
console.log('--- markdown ---');
console.log(md);
console.log('--- assertions ---');

assert.ok(md.startsWith('# Sample Document Title'), 'title -> H1');
assert.ok(md.includes('## Section One Heading'), '15pt heading -> H2');
assert.ok(
  md.includes('This is the first line of a paragraph that wraps across several lines to test the line reconstruction logic of the converter.'),
  'paragraph A lines merged into one'
);
assert.ok(
  md.includes('A second paragraph begins after a larger vertical gap and is kept separate.'),
  'paragraph B kept separate'
);
assert.ok(md.includes('conversion cleanly across lines.'), 'de-hyphenation: conver- + sion -> conversion');
assert.ok(md.includes('- Alpha feature'), 'glyph bullet -> list item');
assert.ok(md.includes('  - Gamma nested'), 'indented bullet -> nested list item');
assert.ok(md.includes('1. Prepare the data'), 'numbered item kept');
assert.ok(md.includes('2. Run the pipeline'), 'numbered item kept');
assert.ok(!/^1$/m.test(md), 'bare page number dropped');
assert.ok(!/Page 1 of 2/.test(md), 'page label dropped');
console.log('ALL HEURISTICS TESTS PASSED');
