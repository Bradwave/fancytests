import { MergeView } from '@codemirror/merge';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { iconHtml } from '../icons';
import {
  gitCheckAiGuard,
  gitCommit,
  gitFileAtCommit,
  gitGetHeadFile,
  gitHistory,
  gitInitHygiene,
  gitWorkspaceStatus,
} from '../ipc';
import type {
  GitAiGuardWarning,
  GitCommitEntry,
  GitWorkspaceStatus,
  WorkspaceConfig,
} from '../types';

export interface GitDrawerCallbacks {
  onStatusUpdated: (wsId: string, status: GitWorkspaceStatus) => void;
  onRestoreContent: (newContent: string, label: string) => void;
  onNotify: (msg: string, kind?: 'info' | 'ok' | 'warn' | 'err') => void;
}

export class GitDrawerController {
  private mergeView: MergeView | null = null;
  private status: GitWorkspaceStatus | null = null;
  private history: GitCommitEntry[] = [];
  private activeWs: WorkspaceConfig | null = null;
  private activeRelPath: string | null = null;
  private currentText = '';
  private diffAgainstLabel = 'HEAD';
  private diffBaseText: string | null = null;
  private pendingGuardWarnings: GitAiGuardWarning[] = [];
  private pendingCommitMessage = '';

  constructor(
    private readonly mountEl: HTMLElement,
    private readonly cb: GitDrawerCallbacks
  ) {}

  async refresh(
    ws: WorkspaceConfig | null,
    relPath: string | null,
    liveText: string
  ): Promise<void> {
    this.activeWs = ws;
    this.activeRelPath = relPath;
    this.currentText = liveText;
    this.pendingGuardWarnings = [];

    if (!ws) {
      this.destroyMerge();
      this.mountEl.innerHTML = `<div class="drawer-empty">Connect a workspace folder to track raw <code>.tex</code> files with Git.</div>`;
      return;
    }

    try {
      this.status = await gitWorkspaceStatus(ws.id);
      this.cb.onStatusUpdated(ws.id, this.status);
      if (this.status.isRepo && relPath) {
        this.history = await gitHistory(ws.id, relPath, 20);
        this.diffBaseText = await gitGetHeadFile(ws.id, relPath);
        this.diffAgainstLabel = 'HEAD';
      } else {
        this.history = [];
        this.diffBaseText = null;
      }
    } catch (err) {
      this.cb.onNotify(`Git status error: ${String(err)}`, 'err');
    }
    this.render();
  }

  private render(): void {
    this.destroyMerge();
    const ws = this.activeWs;
    const st = this.status;
    if (!ws || !st) return;

    const frag = document.createDocumentFragment();

    // 1. Repo & Hygiene Header Card
    const topCard = document.createElement('div');
    topCard.className = 'drawer-card';
    const headRow = document.createElement('div');
    headRow.className = 'drawer-row-between';

    const title = document.createElement('span');
    title.innerHTML = `<strong>${escapeHtml(ws.name)}</strong> ${
      st.isRepo
        ? `<span class="status-pill">${escapeHtml(st.branch ?? 'main')}</span>`
        : `<span class="status-pill muted">Not a Git repo</span>`
    }`;
    headRow.append(title);

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'mini-btn';
    refreshBtn.innerHTML = `${iconHtml('refresh')}<span>Refresh</span>`;
    refreshBtn.addEventListener('click', () =>
      void this.refresh(this.activeWs, this.activeRelPath, this.currentText)
    );
    headRow.append(refreshBtn);
    topCard.append(headRow);

    if (!st.isRepo || !st.hasGitignoreHygiene) {
      const hyg = document.createElement('div');
      hyg.className = 'git-hygiene-banner';
      hyg.innerHTML = `<span>${
        !st.isRepo
          ? 'Initialize Git in <code>sourcesDir</code> with clean LaTeX <code>.gitignore</code> rules.'
          : `Missing <code>.gitignore</code> rules: ${escapeHtml(
              st.missingGitignorePatterns.join(', ')
            )}`
      }</span>`;
      const fixBtn = document.createElement('button');
      fixBtn.type = 'button';
      fixBtn.className = 'primary-btn';
      fixBtn.textContent = !st.isRepo ? 'Init Git + .gitignore' : 'Fix .gitignore';
      fixBtn.addEventListener('click', async () => {
        try {
          this.status = await gitInitHygiene(ws.id, !st.isRepo);
          this.cb.onStatusUpdated(ws.id, this.status);
          this.cb.onNotify('Git workspace hygiene updated.', 'ok');
          this.render();
        } catch (err) {
          this.cb.onNotify(String(err), 'err');
        }
      });
      hyg.append(fixBtn);
      topCard.append(hyg);
    }
    frag.append(topCard);

    if (!st.isRepo) {
      this.mountEl.replaceChildren(frag);
      return;
    }

    // 2. Modified Files + 1-Click Snapshot Commit (with % @ai guard!)
    const changesCard = document.createElement('div');
    changesCard.className = 'drawer-card';
    const chHead = document.createElement('div');
    chHead.className = 'drawer-section-title';
    chHead.style.marginTop = '0';
    chHead.textContent = `CHANGED FILES (${st.entries.length})`;
    changesCard.append(chHead);

    if (st.entries.length === 0) {
      const clean = document.createElement('div');
      clean.className = 'drawer-muted';
      clean.textContent = 'Working tree clean — all .tex sources committed.';
      changesCard.append(clean);
    } else {
      const list = document.createElement('div');
      list.className = 'git-file-list';
      for (const e of st.entries) {
        const row = document.createElement('div');
        row.className = 'git-file-row';
        const code = e.status[0]?.toUpperCase() ?? 'M';
        row.innerHTML = `<span class="git-badge ${e.status}">${code}</span><span class="git-path">${escapeHtml(
          e.relPath
        )}</span>`;
        list.append(row);
      }
      changesCard.append(list);

      const form = document.createElement('form');
      form.className = 'git-commit-form';
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = 'Snapshot message (e.g. Verifica 3G versione finale)…';
      input.value = this.pendingCommitMessage;
      input.addEventListener('input', () => {
        this.pendingCommitMessage = input.value;
      });
      const commitBtn = document.createElement('button');
      commitBtn.type = 'submit';
      commitBtn.className = 'primary-btn';
      commitBtn.innerHTML = `${iconHtml('check')}<span>Commit Snapshot</span>`;
      form.append(input, commitBtn);

      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const msg = input.value.trim();
        if (!msg) {
          this.cb.onNotify('Enter a commit message first.', 'warn');
          return;
        }
        const rels = st.entries.map((e) => e.relPath);
        const warns = await gitCheckAiGuard(ws.id, rels);
        if (warns.length > 0 && this.pendingGuardWarnings.length === 0) {
          this.pendingGuardWarnings = warns;
          this.render();
          return;
        }
        await this.performCommit(ws.id, msg);
      });
      changesCard.append(form);

      if (this.pendingGuardWarnings.length > 0) {
        const warnBox = document.createElement('div');
        warnBox.className = 'git-ai-guard';
        const summary = this.pendingGuardWarnings
          .map((w) => `${w.relPath} (${w.count})`)
          .join(', ');
        warnBox.innerHTML = `<div class="git-ai-guard-msg">${iconHtml('warn')}<span>Unresolved <code>% @ai</code> comment(s) found in: <strong>${escapeHtml(
          summary
        )}</strong>.</span></div>`;
        const confirmBtn = document.createElement('button');
        confirmBtn.type = 'button';
        confirmBtn.className = 'mini-btn danger';
        confirmBtn.textContent = 'Commit Anyway';
        confirmBtn.addEventListener('click', () =>
          void this.performCommit(ws.id, this.pendingCommitMessage.trim())
        );
        warnBox.append(confirmBtn);
        changesCard.append(warnBox);
      }
    }
    frag.append(changesCard);

    // 3. Visual Diff vs HEAD / Commit using @codemirror/merge
    if (this.activeRelPath && this.diffBaseText !== null) {
      const diffSection = document.createElement('div');
      diffSection.className = 'drawer-card';
      const diffHead = document.createElement('div');
      diffHead.className = 'drawer-row-between';
      diffHead.innerHTML = `<span class="drawer-section-title" style="margin:0">DIFF · ${escapeHtml(
        this.diffAgainstLabel
      )} → CURRENT</span>`;
      if (this.diffAgainstLabel !== 'HEAD') {
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'mini-btn';
        resetBtn.textContent = 'Back to HEAD';
        resetBtn.addEventListener('click', async () => {
          this.diffBaseText = await gitGetHeadFile(ws.id, this.activeRelPath!);
          this.diffAgainstLabel = 'HEAD';
          this.render();
        });
        diffHead.append(resetBtn);
      }
      diffSection.append(diffHead);

      if (this.diffBaseText === this.currentText) {
        const same = document.createElement('div');
        same.className = 'drawer-muted';
        same.style.marginTop = '6px';
        same.textContent = `No differences against ${this.diffAgainstLabel}.`;
        diffSection.append(same);
      } else {
        const mergeHost = document.createElement('div');
        mergeHost.className = 'git-merge-host';
        diffSection.append(mergeHost);
        // Mount CodeMirror MergeView after DOM attachment
        queueMicrotask(() => {
          if (!mergeHost.isConnected) return;
          this.mergeView = new MergeView({
            parent: mergeHost,
            a: {
              doc: this.diffBaseText ?? '',
              extensions: [
                lineNumbers(),
                EditorView.lineWrapping,
                EditorState.readOnly.of(true),
              ],
            },
            b: {
              doc: this.currentText,
              extensions: [
                lineNumbers(),
                EditorView.lineWrapping,
                EditorState.readOnly.of(true),
              ],
            },
            collapseUnchanged: { margin: 2, minSize: 4 },
          });
        });
      }
      frag.append(diffSection);
    }

    // 4. Per-File Timeline & Restore
    const histTitle = document.createElement('div');
    histTitle.className = 'drawer-section-title';
    histTitle.textContent = `FILE TIMELINE (${this.history.length})`;
    frag.append(histTitle);

    if (this.history.length === 0) {
      const noHist = document.createElement('div');
      noHist.className = 'drawer-empty';
      noHist.textContent = 'No commits recorded for this file yet.';
      frag.append(noHist);
    } else {
      for (const c of this.history) {
        const item = document.createElement('div');
        item.className = 'git-commit-row';
        const info = document.createElement('div');
        info.innerHTML = `<div class="git-commit-subj">${escapeHtml(
          c.subject
        )}</div><div class="git-commit-meta"><code>${escapeHtml(
          c.shortHash
        )}</code> · ${escapeHtml(c.date)} · ${escapeHtml(c.author)}</div>`;

        const btns = document.createElement('div');
        btns.className = 'git-commit-btns';

        const diffBtn = document.createElement('button');
        diffBtn.type = 'button';
        diffBtn.className = 'mini-btn';
        diffBtn.textContent = 'Diff';
        diffBtn.addEventListener('click', async () => {
          if (!this.activeRelPath) return;
          this.diffBaseText = await gitFileAtCommit(ws.id, this.activeRelPath, c.hash);
          this.diffAgainstLabel = c.shortHash;
          this.render();
        });

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'mini-btn';
        restoreBtn.textContent = 'Restore';
        restoreBtn.addEventListener('click', async () => {
          if (!this.activeRelPath) return;
          const oldText = await gitFileAtCommit(ws.id, this.activeRelPath, c.hash);
          this.cb.onRestoreContent(oldText, c.shortHash);
        });

        btns.append(diffBtn, restoreBtn);
        item.append(info, btns);
        frag.append(item);
      }
    }

    this.mountEl.replaceChildren(frag);
  }

  private async performCommit(wsId: string, msg: string): Promise<void> {
    try {
      const res = await gitCommit(wsId, msg);
      this.pendingCommitMessage = '';
      this.pendingGuardWarnings = [];
      this.cb.onNotify(`Committed ${res.commitHash}: ${msg}`, 'ok');
      await this.refresh(this.activeWs, this.activeRelPath, this.currentText);
    } catch (err) {
      this.cb.onNotify(`Commit failed: ${String(err)}`, 'err');
    }
  }

  private destroyMerge(): void {
    if (this.mergeView) {
      this.mergeView.destroy();
      this.mergeView = null;
    }
  }

  destroy(): void {
    this.destroyMerge();
    this.mountEl.replaceChildren();
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch)
  );
}
