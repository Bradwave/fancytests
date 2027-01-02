import { iconHtml } from '../icons';
import {
  compilePreview,
  exportExamPdfs,
  openPdfExternal,
  synctexForward,
  synctexInverse,
} from '../ipc';
import type { CompileResult, ExamVariant, SyncTexPdfTarget } from '../types';

export interface PdfPreviewCallbacks {
  onJumpToLine: (line: number) => void;
  onNotify: (message: string, kind?: 'info' | 'ok' | 'warn' | 'err') => void;
}

/**
 * Lazy-loaded PDF.js preview controller.
 * - ZERO PDF.js code or Web Workers are loaded while the preview pane is closed (0 MB RAM).
 * - Calling `destroy()` terminates the PDF.js Worker, destroys the PDFDocumentProxy,
 *   and zeros all canvas bitmaps immediately.
 */
export class LazyPdfPreview {
  private variant: ExamVariant = 'student';
  private activeFileId: string | null = null;
  private lastResult: CompileResult | null = null;
  private pdfDoc: {
    numPages: number;
    getPage: (n: number) => Promise<any>;
    destroy?: () => Promise<void>;
    cleanup?: () => Promise<void>;
  } | null = null;
  private rawWorker: Worker | null = null;
  private scrollEl: HTMLElement | null = null;
  private pagesEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private diagEl: HTMLElement | null = null;
  private canvases: HTMLCanvasElement[] = [];
  private pageWrappers: Map<number, HTMLElement> = new Map();
  private busy = false;

  constructor(
    private readonly mountEl: HTMLElement,
    private readonly cb: PdfPreviewCallbacks
  ) {}

  mount(fileId: string | null): void {
    this.activeFileId = fileId;
    this.renderShell();
  }

  setFile(fileId: string | null): void {
    if (this.activeFileId === fileId) return;
    this.activeFileId = fileId;
    this.lastResult = null;
    this.clearRenderedCanvases();
    if (this.statusEl) {
      this.statusEl.textContent = fileId
        ? 'On-demand preview · Click Compile when ready'
        : 'No .tex file open';
    }
    if (this.pagesEl) {
      this.pagesEl.innerHTML = `<div class="drawer-empty">On-demand layout preview: click <strong>Compile</strong> to build this exam without touching your <code>sourcesDir</code>.</div>`;
    }
  }

  private renderShell(): void {
    const wrap = document.createElement('div');
    wrap.className = 'pdf-pane';

    // Top controls bar: Variant switcher + Compile + Open Externally + Batch Export
    const bar = document.createElement('div');
    bar.className = 'pdf-toolbar';

    const variantGroup = document.createElement('div');
    variantGroup.className = 'pdf-variant-group';
    const variants: { id: ExamVariant; label: string }[] = [
      { id: 'student', label: 'Student' },
      { id: 'teacher', label: 'Teacher' },
      { id: 'dsa', label: 'DSA' },
      { id: 'teacher-dsa', label: 'Tchr DSA' },
    ];
    for (const v of variants) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `pdf-var-btn${this.variant === v.id ? ' active' : ''}`;
      b.textContent = v.label;
      b.addEventListener('click', () => {
        this.variant = v.id;
        variantGroup.querySelectorAll('.pdf-var-btn').forEach((el) => el.classList.remove('active'));
        b.classList.add('active');
        if (this.lastResult) void this.compile();
      });
      variantGroup.append(b);
    }

    const actions = document.createElement('div');
    actions.className = 'pdf-actions';

    const compileBtn = document.createElement('button');
    compileBtn.type = 'button';
    compileBtn.className = 'primary-btn';
    compileBtn.id = 'pdf-compile-btn';
    compileBtn.innerHTML = `${iconHtml('play')}<span>Compile</span>`;
    compileBtn.addEventListener('click', () => void this.compile());

    const openExtBtn = document.createElement('button');
    openExtBtn.type = 'button';
    openExtBtn.className = 'mini-btn';
    openExtBtn.innerHTML = `${iconHtml('external')}<span>External</span>`;
    openExtBtn.title = 'Open compiled PDF in macOS Preview / Skim / default viewer';
    openExtBtn.addEventListener('click', () => {
      if (this.lastResult?.pdfPath) {
        void openPdfExternal(this.lastResult.pdfPath).catch((err) =>
          this.cb.onNotify(String(err), 'err')
        );
      } else {
        this.cb.onNotify('Compile a preview first before opening externally.', 'warn');
      }
    });

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'mini-btn';
    exportBtn.id = 'pdf-export-btn';
    exportBtn.innerHTML = `${iconHtml('export')}<span>Export PDFs</span>`;
    exportBtn.title = 'Compile & export Student + Teacher + DSA PDFs to exportsDir';
    exportBtn.addEventListener('click', () => void this.handleBatchExport());

    actions.append(compileBtn, openExtBtn, exportBtn);
    bar.append(variantGroup, actions);

    const status = document.createElement('div');
    status.className = 'pdf-status-bar';
    status.textContent = this.activeFileId
      ? 'On-demand preview · 0 MB PDF.js until compiled'
      : 'No .tex file open';
    this.statusEl = status;

    const diags = document.createElement('div');
    diags.className = 'pdf-diags';
    diags.hidden = true;
    this.diagEl = diags;

    const scroll = document.createElement('div');
    scroll.className = 'pdf-scroll';
    this.scrollEl = scroll;

    const pages = document.createElement('div');
    pages.className = 'pdf-pages';
    pages.innerHTML = `<div class="drawer-empty">On-demand layout preview: click <strong>Compile</strong> to render the current variant with SyncTeX click-to-source support.</div>`;
    this.pagesEl = pages;
    scroll.append(pages);

    wrap.append(bar, status, diags, scroll);
    this.mountEl.replaceChildren(wrap);
  }

  async compile(): Promise<void> {
    if (!this.activeFileId || this.busy) return;
    this.busy = true;
    const prevScrollTop = this.scrollEl?.scrollTop ?? 0;
    if (this.statusEl) this.statusEl.textContent = `Compiling (${this.variant})…`;

    try {
      const res = await compilePreview(this.activeFileId, this.variant);
      this.lastResult = res;
      this.renderDiagnostics(res);

      if (!res.ok || !res.pdfBytes) {
        if (this.statusEl) {
          this.statusEl.textContent = `Build failed (${res.durationMs} ms) · ${res.diagnostics.length} log item(s)`;
        }
        return;
      }

      if (this.statusEl) {
        this.statusEl.textContent = `Built ${res.variant} in ${res.durationMs} ms${
          res.usedFmt ? ' (.fmt)' : ''
        } · Click page for SyncTeX`;
      }
      await this.renderPdfBytes(new Uint8Array(res.pdfBytes), prevScrollTop);
    } catch (err) {
      if (this.statusEl) this.statusEl.textContent = `Compile error: ${String(err)}`;
      this.cb.onNotify(String(err), 'err');
    } finally {
      this.busy = false;
    }
  }

  private renderDiagnostics(res: CompileResult): void {
    if (!this.diagEl) return;
    if (res.diagnostics.length === 0 && res.ok) {
      this.diagEl.hidden = true;
      this.diagEl.replaceChildren();
      return;
    }
    this.diagEl.hidden = false;
    const frag = document.createDocumentFragment();
    for (const d of res.diagnostics) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `diag-row`;
      btn.innerHTML = `<span class="diag-dot ${d.severity}"></span><span>${escapeHtml(
        d.message
      )}</span>${d.line ? `<span class="diag-line">L${d.line}</span>` : ''}`;
      if (d.line) {
        btn.addEventListener('click', () => this.cb.onJumpToLine(d.line!));
      }
      frag.append(btn);
    }
    if (!res.ok && res.logTail) {
      const pre = document.createElement('pre');
      pre.className = 'pdf-log-tail';
      pre.textContent = res.logTail;
      frag.append(pre);
    }
    this.diagEl.replaceChildren(frag);
  }

  private async renderPdfBytes(bytes: Uint8Array, restoreScrollTop: number): Promise<void> {
    // Dynamically import pdfjs-dist ONLY on demand (0 MB RAM until Compile is clicked!)
    const pdfjs = await import('pdfjs-dist');
    const workerUrlMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    if (!this.rawWorker) {
      try {
        this.rawWorker = new Worker(workerUrlMod.default, { type: 'module' });
        pdfjs.GlobalWorkerOptions.workerPort = this.rawWorker;
      } catch {
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
      }
    }

    // Release previous document proxy before creating the next one
    if (this.pdfDoc) {
      await this.pdfDoc.destroy?.().catch(() => {});
      this.pdfDoc = null;
    }
    this.clearRenderedCanvases();

    const loadingTask = pdfjs.getDocument({ data: bytes });
    const doc = await loadingTask.promise;
    this.pdfDoc = doc;

    if (!this.pagesEl) return;
    const frag = document.createDocumentFragment();
    const containerWidth = Math.max(260, (this.scrollEl?.clientWidth ?? 420) - 28);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = containerWidth / baseViewport.width;
      const viewport = page.getViewport({ scale });

      const wrapper = document.createElement('div');
      wrapper.className = 'pdf-page-wrap';
      wrapper.style.width = `${Math.floor(viewport.width)}px`;
      wrapper.style.height = `${Math.floor(viewport.height)}px`;

      const canvas = document.createElement('canvas');
      canvas.className = 'pdf-page-canvas';
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
        await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      }

      // Bidirectional SyncTeX inverse search on page click
      wrapper.addEventListener('click', (e) => {
        if (!this.lastResult?.synctexPath) return;
        const rect = wrapper.getBoundingClientRect();
        const pdfX = (e.clientX - rect.left) / scale;
        const pdfY = (e.clientY - rect.top) / scale;
        void synctexInverse(this.lastResult.synctexPath, pageNum, pdfX, pdfY).then((target) => {
          if (target) {
            this.cb.onJumpToLine(target.line);
            this.cb.onNotify(`SyncTeX → Line ${target.line}`, 'info');
          }
        });
      });

      wrapper.append(canvas);
      this.canvases.push(canvas);
      this.pageWrappers.set(pageNum, wrapper);
      frag.append(wrapper);
    }

    this.pagesEl.replaceChildren(frag);
    if (this.scrollEl) {
      this.scrollEl.scrollTop = restoreScrollTop;
    }
  }

  /** Forward SyncTeX: highlight corresponding PDF region for a given `.tex` line. */
  async highlightSourceLine(sourceFile: string, line: number): Promise<void> {
    if (!this.lastResult?.synctexPath) return;
    const target: SyncTexPdfTarget | null = await synctexForward(
      this.lastResult.synctexPath,
      sourceFile,
      line
    );
    if (!target) return;
    const wrap = this.pageWrappers.get(target.page);
    if (!wrap) return;
    wrap.querySelectorAll('.pdf-synctex-hl').forEach((el) => el.remove());
    const scale = wrap.clientWidth / 595; // A4 width ~595 pt
    const hl = document.createElement('div');
    hl.className = 'pdf-synctex-hl';
    hl.style.left = `${Math.max(4, target.x * scale)}px`;
    hl.style.top = `${Math.max(4, (target.y - target.height) * scale)}px`;
    hl.style.width = `${Math.min(wrap.clientWidth - 16, target.width * scale)}px`;
    hl.style.height = `${Math.max(14, target.height * scale)}px`;
    wrap.append(hl);
    wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setTimeout(() => hl.remove(), 2400);
  }

  private async handleBatchExport(): Promise<void> {
    if (!this.activeFileId || this.busy) return;
    this.busy = true;
    if (this.statusEl) this.statusEl.textContent = 'Exporting Student, Teacher & DSA PDFs…';
    try {
      const res = await exportExamPdfs(this.activeFileId, ['student', 'teacher', 'dsa']);
      if (res.ok) {
        const names = res.artifacts.map((a) => a.outputPath.split(/[\\/]/).pop()).join(', ');
        this.cb.onNotify(`Exported to ${res.exportsDir}: ${names}`, 'ok');
        if (this.statusEl) {
          this.statusEl.textContent = `Exported ${res.artifacts.length} PDF(s) → ${res.exportsDir}`;
        }
      } else {
        this.cb.onNotify('Batch export finished with LaTeX errors.', 'err');
      }
    } catch (err) {
      this.cb.onNotify(`Export failed: ${String(err)}`, 'err');
    } finally {
      this.busy = false;
    }
  }

  private clearRenderedCanvases(): void {
    // Explicitly zero canvas dimensions so WebKit/Chromium immediately frees GPU/bitmap RAM!
    for (const c of this.canvases) {
      c.width = 0;
      c.height = 0;
    }
    this.canvases = [];
    this.pageWrappers.clear();
  }

  /** Complete teardown on pane close: drops PDF.js worker + document + bitmaps to 0 MB. */
  async destroy(): Promise<void> {
    this.clearRenderedCanvases();
    if (this.pdfDoc) {
      await this.pdfDoc.destroy?.().catch(() => {});
      await this.pdfDoc.cleanup?.().catch(() => {});
      this.pdfDoc = null;
    }
    if (this.rawWorker) {
      this.rawWorker.terminate();
      this.rawWorker = null;
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerPort = null;
      } catch {
        // ignore
      }
    }
    this.mountEl.replaceChildren();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch)
  );
}
