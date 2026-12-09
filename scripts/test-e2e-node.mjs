/**
 * End-to-end conversion test in Node: generate a real PDF (Python + reportlab),
 * then run it through pdfjs-dist + convertFromData (same code path as the browser).
 * Usage: node scripts/test-e2e-node.mjs <sample.pdf>
 */
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { convertFromData } from '../lib/pdfToMarkdown.js';

const path = process.argv[2];
if (!path) {
  console.error('usage: node scripts/test-e2e-node.mjs <sample.pdf>');
  process.exit(1);
}

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const data = new Uint8Array(await readFile(path));

let lastProgress = null;
const result = await convertFromData(
  data,
  pdfjs,
  { detectHeadings: true, pageSeparators: true },
  (p, total) => {
    lastProgress = { p, total };
  }
);

console.log('--- markdown output ---');
console.log(result.markdown);
console.log('--- stats ---');
console.log(JSON.stringify(result.stats, null, 2));
console.log('progress events fired, last:', JSON.stringify(lastProgress));
console.log('--- assertions ---');

const md = result.markdown;
assert.equal(result.stats.pages, 2, 'two pages');
assert.ok(md.includes('# Quarterly Report Sample'), 'title -> H1');
assert.ok(md.includes('## 1. Overview'), 'overview heading -> H2');
assert.ok(md.includes('## 2. Results'), 'results heading on page 2 -> H2');
assert.ok(md.includes('- Alpha feature'), 'bullet alpha');
assert.ok(md.includes('- Beta feature'), 'bullet beta');
assert.ok(md.includes('  - Gamma nested'), 'nested bullet');
assert.ok(md.includes('1. Prepare the data'), 'ordered list item 1');
assert.ok(md.includes('2. Run the pipeline'), 'ordered list item 2');
assert.ok(md.includes('renderer: conversion cleanly across the page break'), 'de-hyphenated word across lines');
assert.ok(md.includes('---'), 'page separator present');
assert.ok(!/^2$/m.test(md), 'bare page number on page 2 dropped');
assert.ok(lastProgress && lastProgress.p === 2 && lastProgress.total === 2, 'progress callback works');
assert.equal(result.stats.imagesSkipped, 0, 'text-only sample has no images to skip');
console.log('ALL E2E NODE TESTS PASSED');
