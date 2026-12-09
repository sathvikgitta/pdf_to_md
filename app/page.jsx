'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { convertPdfToMarkdown } from '../lib/pdfToMarkdown';

const OPTION_ITEMS = [
  { key: 'detectHeadings', label: 'Detect headings by font size' },
  { key: 'pageSeparators', label: 'Insert --- between pages' },
];

function fmtBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(1) + ' MB';
}

function fmtDuration(ms) {
  return ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms';
}

function mdName(pdfName) {
  return pdfName.replace(/\.pdf$/i, '') + '.md';
}

function PdfIcon() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M14 2v6h6" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <text
        x="12"
        y="17.5"
        textAnchor="middle"
        fontSize="6.5"
        fontWeight="700"
        fill="currentColor"
        stroke="none"
        fontFamily="inherit"
      >
        PDF
      </text>
    </svg>
  );
}

export default function Home() {
  const [files, setFiles] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const [options, setOptions] = useState({ detectHeadings: true, pageSeparators: true });

  const inputRef = useRef(null);
  const textareaRef = useRef(null);
  const optionsRef = useRef(options);
  const jobsRef = useRef(new Map()); // id -> { file, status }
  const processingRef = useRef(false);

  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  // Prevent the browser from opening dropped files outside the dropzone.
  useEffect(() => {
    const prevent = (e) => e.preventDefault();
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => {
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', prevent);
    };
  }, []);

  const updateFile = useCallback((id, patch) => {
    setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  const runQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      for (;;) {
        const next = [...jobsRef.current.entries()].find(([, j]) => j.status === 'queued');
        if (!next) break;
        const [id, job] = next;
        job.status = 'working';
        updateFile(id, { status: 'working', progress: 0, error: null });
        try {
          const result = await convertPdfToMarkdown(job.file, optionsRef.current, (p, total) => {
            updateFile(id, { progress: total ? Math.round((p / total) * 100) : 0 });
          });
          job.status = 'done';
          updateFile(id, {
            status: 'done',
            progress: 100,
            md: result.markdown,
            stats: result.stats,
            warnings: result.warnings,
          });
          setActiveId((cur) => cur ?? id);
        } catch (err) {
          job.status = 'error';
          updateFile(id, {
            status: 'error',
            error: err && err.message ? err.message : String(err),
          });
        }
      }
    } finally {
      processingRef.current = false;
    }
  }, [updateFile]);

  const addFiles = useCallback(
    (list) => {
      const all = Array.from(list || []);
      const pdfs = all.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
      const rejected = all.filter((f) => !(f.type === 'application/pdf' || /\.pdf$/i.test(f.name)));
      if (!pdfs.length) {
        setNotice(
          rejected.length
            ? 'Not converted - not a PDF file: ' + rejected.map((f) => f.name).join(', ') + '. Only .pdf files are supported.'
            : 'No file selected.'
        );
        return;
      }
      setNotice(
        rejected.length
          ? 'Skipped non-PDF file(s): ' +
            rejected
              .slice(0, 3)
              .map((f) => f.name)
              .join(', ') +
            (rejected.length > 3 ? ' +' + (rejected.length - 3) + ' more' : '')
          : ''
      );
      const entries = pdfs.map((f) => ({
        id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()),
        name: f.name,
        size: f.size,
        status: 'queued',
        progress: 0,
        md: '',
        stats: null,
        warnings: [],
        error: null,
      }));
      pdfs.forEach((f, i) => jobsRef.current.set(entries[i].id, { file: f, status: 'queued' }));
      setFiles((fs) => [...fs, ...entries]);
      runQueue();
    },
    [runQueue]
  );

  const openFiles = useCallback(async () => {
    setNotice('');
    // Prefer the File System Access API when the browser supports it.
    if (typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
      try {
        const handles = await window.showOpenFilePicker({
          multiple: true,
          types: [
            {
              description: 'PDF documents',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        const picked = await Promise.all(handles.map((h) => h.getFile()));
        addFiles(picked);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return; // user cancelled
        // fall through to the classic input picker
      }
    }
    if (inputRef.current) inputRef.current.click();
  }, [addFiles]);

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        addFiles(e.dataTransfer.files);
      }
    },
    [addFiles]
  );

  const removeFile = useCallback(
    (id) => {
      jobsRef.current.delete(id);
      setFiles((fs) => {
        const rest = fs.filter((f) => f.id !== id);
        setActiveId((cur) => (cur === id ? (rest.length ? rest[0].id : null) : cur));
        return rest;
      });
    },
    []
  );

  const clearAll = useCallback(() => {
    jobsRef.current.clear();
    setFiles([]);
    setActiveId(null);
  }, []);

  const rerun = useCallback(
    (id) => {
      const job = jobsRef.current.get(id);
      if (!job) return;
      job.status = 'queued';
      updateFile(id, { status: 'queued', progress: 0, error: null, warnings: [] });
      runQueue();
    },
    [runQueue, updateFile]
  );

  const copyMd = useCallback(async () => {
    const active = files.find((f) => f.id === activeId);
    if (!active || !active.md) return;
    try {
      await navigator.clipboard.writeText(active.md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // fallback for browsers without clipboard-write permission
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.select();
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }
    }
  }, [files, activeId]);

  const downloadMd = useCallback(
    async (file) => {
      if (!file || !file.md) return;
      const name = mdName(file.name);
      const blob = new Blob([file.md], { type: 'text/markdown;charset=utf-8' });
      // Prefer the File System Access API "Save as" dialog when available.
      if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: name,
            types: [{ description: 'Markdown document', accept: { 'text/markdown': ['.md'] } }],
          });
          const w = await handle.createWritable();
          await w.write(blob);
          await w.close();
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          // fall back to a normal download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
    []
  );

  const active = files.find((f) => f.id === activeId) || null;
  const statusChip = (s) =>
    s === 'working' ? 'Converting' : s === 'done' ? 'Done' : s === 'error' ? 'Failed' : 'Queued';

  return (
    <div className="app">
      <header className="app-header">
        <h1>PDF &rarr; Markdown Converter</h1>
        <p>
          Convert PDF documents into clean Markdown with a single click. Everything runs in your browser &mdash;
          your files never leave your device.
        </p>
      </header>

      <main>
        <section className="card" aria-label="File access">
          <div
            className={'dropzone' + (dragging ? ' dragging' : '')}
            onClick={openFiles}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openFiles();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            role="button"
            tabIndex={0}
            aria-label="Open PDF files"
          >
            <div className="dropzone-icon">
              <PdfIcon />
            </div>
            <p className="dropzone-title">Open PDF files</p>
            <p className="dropzone-hint">
              Click to browse, or drag &amp; drop PDFs here. Multiple files are supported. Text-only
              conversion: images inside the PDF are excluded for now.
            </p>
            <span className="btn btn-primary" role="presentation">
              Choose PDF files
            </span>
          </div>

          <div className="options">
            {OPTION_ITEMS.map((o) => (
              <label key={o.key}>
                <input
                  type="checkbox"
                  checked={options[o.key]}
                  onChange={(e) => setOptions((prev) => ({ ...prev, [o.key]: e.target.checked }))}
                />
                {o.label}
                <span aria-hidden="true" />
              </label>
            ))}
            <span className="file-sub" style={{ alignSelf: 'center' }}>
              (changes apply to new conversions &mdash; use Re-run on a file to re-convert)
            </span>
          </div>

          {notice ? <p className="notice">{notice}</p> : null}

          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </section>

        {files.length > 0 && (
          <section className="card" aria-label="Converted files">
            <div className="card-head">
              <h2>
                Files <span className="file-sub">({files.length})</span>
              </h2>
              <button type="button" className="btn btn-ghost" onClick={clearAll}>
                Clear all
              </button>
            </div>
            <ul className="file-list">
              {files.map((f) => (
                <li className="file-row" key={f.id}>
                  <div className="file-main">
                    <div className="file-name">{f.name}</div>
                    <div className="file-sub">{fmtBytes(f.size)}</div>
                    {f.status === 'working' && (
                      <div className="progress">
                        <div style={{ width: (f.progress || 0) + '%' }} />
                      </div>
                    )}
                    {f.status === 'error' && <p className="error-text">{f.error}</p>}
                  </div>
                  <span className={'chip chip-' + f.status}>{statusChip(f.status)}</span>
                  <div className="file-actions">
                    {f.status === 'done' && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setActiveId(f.id)}
                        disabled={f.id === activeId}
                      >
                        View
                      </button>
                    )}
                    {(f.status === 'done' || f.status === 'error') && (
                      <button type="button" className="btn btn-ghost" onClick={() => rerun(f.id)}>
                        Re-run
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost" onClick={() => removeFile(f.id)}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {active && active.status === 'done' && (
          <section className="card" aria-label="Markdown output">
            <div className="card-head output-head">
              <div>
                <h2 className="output-title">{mdName(active.name)}</h2>
                <div className="chips">
                  <span className="stat-chip">{active.stats.pages} pages</span>
                  <span className="stat-chip">{active.stats.words.toLocaleString()} words</span>
                  <span className="stat-chip">{active.stats.chars.toLocaleString()} chars</span>
                  <span className="stat-chip">{fmtDuration(active.stats.durationMs)}</span>
                  {active.stats.emptyPages > 0 && (
                    <span className="stat-chip">{active.stats.emptyPages} page(s) without text</span>
                  )}
                  {active.stats.imagesSkipped > 0 && (
                    <span className="stat-chip">{active.stats.imagesSkipped} image(s) excluded</span>
                  )}
                </div>
              </div>
              <div className="toolbar">
                <button type="button" className="btn" onClick={copyMd}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" className="btn btn-primary" onClick={() => downloadMd(active)}>
                  Download .md
                </button>
              </div>
            </div>
            {active.warnings && active.warnings.length > 0 && (
              <p className="warning" role="alert">
                {active.warnings.join(' ')}
              </p>
            )}
            <textarea
              ref={textareaRef}
              className="markdown-output"
              readOnly
              value={active.md}
              spellCheck={false}
              aria-label="Markdown result"
            />
          </section>
        )}

        {(!active || active.status !== 'done') && files.some((f) => f.status === 'done') && (
          <p className="empty-output">Select a completed file above with &ldquo;View&rdquo; to see its Markdown.</p>
        )}
        {files.length === 0 && (
          <p className="empty-output">No PDFs yet &mdash; open a file above to see the Markdown here.</p>
        )}
      </main>

      <footer className="app-footer">
        Built with PDF.js (Mozilla) &mdash; conversion happens locally in your browser and is text-only:
        images are excluded for now. Headings are inferred from font sizes, lists from bullet glyphs,
        paragraphs from line spacing.
      </footer>
    </div>
  );
}
