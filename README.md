# PDF → Markdown Converter (pdf_to_md)

Convert PDF documents into clean, structured **Markdown** entirely in your browser.
No uploads, no server, no tracking — your files never leave your device.

## Features

- **File access options** — click to browse (File System Access API with classic picker fallback) or drag & drop PDFs onto the dropzone
- **Batch queue** — convert multiple PDFs at once with per-file status, progress, Re-run and Remove
- **Text-only conversion** — images inside the PDF are deliberately excluded for now (counted and reported as "N image(s) excluded")
- **Smart structure detection**
  - Headings from relative font size (H1 / H2 / H3)
  - Bullet lists (glyph and dash markers) with indentation-aware nesting
  - Numbered lists
  - Paragraph reconstruction from line spacing and line length (median right-edge heuristic)
  - De-hyphenation of words split across lines or page breaks
  - Page-number / "Page x of y" footer removal
- **Options** — toggle heading detection and `---` page separators
- **Output** — copy to clipboard or download as `.md` (Save-As dialog where supported)
- **Friendly errors** — password-protected PDFs, scanned/image-only PDFs and non-PDF files are detected and reported clearly
- **100% client-side** — powered by Mozilla PDF.js running in a web worker

## Privacy

Conversion happens locally in your browser. The PDF you pick is read with the
File API, decoded by PDF.js inside a worker, and never sent anywhere.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
```

The PDF.js worker is copied into `public/` automatically (`postinstall`, and as
part of `dev` / `build` via `scripts/copy-worker.mjs`), so there is nothing else
to set up. The generated `public/pdf.worker.min.mjs` is git-ignored.

> Why the **legacy** PDF.js build? It bundles polyfills for very new ES
> built-ins such as `Uint8Array.prototype.toHex` (used for document
> fingerprints). The modern build crashes in browsers that do not ship it yet
> with `a.toHex is not a function` inside the worker. Both the API and the
> worker here intentionally use `pdfjs-dist/legacy/build/*`.

## Tests

```bash
# pure unit test of the markdown-shaping heuristics (no fixtures needed)
node scripts/test-heuristics.mjs

# end-to-end conversion on a real PDF (generate the fixture first)
python3 scripts/make_sample_pdf.py
node scripts/test-e2e-node.mjs scripts/sample.pdf

# image-exclusion behaviour
python3 scripts/make_sample_images_pdf.py
node scripts/test-images-excluded.mjs scripts/sample_images.pdf
```

## Deploy to Vercel

1. Import this repository on [vercel.com/new](https://vercel.com/new)
2. Framework preset: **Next.js** (auto-detected) — no configuration needed
3. Deploy

`npm run build` copies the PDF.js worker before `next build`, so the generated
worker file never has to be committed to the repository.

## Tech stack

- Next.js 16 (App Router, statically prerendered) + React 19
- pdfjs-dist 6 (legacy build) in a web worker
- Plain CSS (`app/globals.css`) — visual design pass pending

## Roadmap

- Optional image extraction (files or placeholders)
- OCR for scanned PDFs
- Table detection
