/**
 * E2E test for the image-exclusion constraint: a PDF mixing text and raster
 * images must produce text-only Markdown and report how many images were skipped.
 * Usage: node scripts/test-images-excluded.mjs <sample_images.pdf>
 */
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { convertFromData } from '../lib/pdfToMarkdown.js';

const path = process.argv[2];
if (!path) {
  console.error('usage: node scripts/test-images-excluded.mjs <sample_images.pdf>');
  process.exit(1);
}

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const data = new Uint8Array(await readFile(path));
const result = await convertFromData(data, pdfjs, { detectHeadings: true, pageSeparators: true });

console.log('--- markdown output ---');
console.log(result.markdown);
console.log('--- stats ---');
console.log(JSON.stringify(result.stats, null, 2));
console.log('--- assertions ---');

const md = result.markdown;
assert.equal(result.stats.imagesSkipped, 3, 'three painted images counted and skipped');
assert.ok(md.includes('Text before the first image. Images must not appear in the Markdown.'), 'text kept');
assert.ok(md.includes('Text between images.'), 'text kept');
assert.ok(md.includes('Text after the last image ends the document.'), 'text kept');
assert.ok(!/[A-Za-z0-9+/=]{40,}/.test(md), 'no base64 image data leaked into output');
assert.ok(!md.includes('data:image'), 'no data URIs in output');
assert.ok(!/[\uFFFD\u0000-\u0008\u000E-\u001F]/.test(md), 'no binary garbage in output');
console.log('IMAGE EXCLUSION TESTS PASSED');
