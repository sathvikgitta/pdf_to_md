import { copyFileSync, mkdirSync, existsSync } from 'node:fs';

// Use the LEGACY worker: it bundles polyfills (e.g. Uint8Array.prototype.toHex
// used for document fingerprints) so conversion also works in browsers that
// do not implement the newest ES built-ins yet.
const src = new URL('../node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url);
const dest = new URL('../public/pdf.worker.min.mjs', import.meta.url);

mkdirSync(new URL('../public', import.meta.url), { recursive: true });

if (!existsSync(src)) {
  console.error('ERROR: worker file not found at', src.pathname);
  process.exit(1);
}

copyFileSync(src, dest);
console.log('Copied pdf.worker.min.mjs -> public/');
