import 'katex/dist/katex.min.css';
import './styles/studio.css';

import * as Y from 'yjs';
import {
  addWorkspace,
  applyYjsUpdate,
  closeDoc,
  getConfig,
  listFiles,
  newExamFile,
  openDoc,
  replaceDocRange,
  saveDoc,
  setAiMode,
} from './ipc';
import { createStudioEditor, type EditorTabInstance } from './editor/cm-setup';
import {
  concealConfigField,
  setAstEffect,
  setConcealEnabledEffect,
  setPreambleCollapsedEffect,
  setShowSolutionsEffect,
} from './editor/conceal-plugin';
import { renderPreambleBar } from './editor/preamble-bar';
import {
  openAddWorkspaceModal,
  openNewExamModal,
  openSettingsModal,
  renderDiagnosticsPanel,
  renderWorkspaceTree,
} from './panels/sidebar';
import type { DocumentAst, StudioConfig, WorkspaceFileEntry } from './types';

interface OpenTab {
  fileId: string;
  name: string;
  dirty: boolean;
  ast: DocumentAst;
  mountEl: HTMLElement;
  editor: EditorTabInstance;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

// Platform class so Windows/Linux don't add macOS traffic-light padding
if (!navigator.platform.toLowerCase().includes('mac')) {
  document.body.classList.add('platform-non-mac');
}

let config: StudioConfig = { fancytestsRepoPath: null, aiMode: 'acp', workspaces: [] };
const filesByWorkspace = new Map<string, WorkspaceFileEntry[]>();
const tabs = new Map<string, OpenTab>();
let activeTabId: string | null = null;
let concealEnabled = true;
let showSolutions = true;
let showDiagnostics = false;

// Theme persistence
const storedTheme = localStorage.getItem('ft-studio-theme');
if (storedTheme === 'dark' || (!storedTheme && matchMedia('(prefers-color-scheme: dark)').matches)) {
  document.documentElement.dataset.theme = 'dark';
}

function activeTab(): OpenTab | null {
  return activeTabId ? tabs.get(activeTabId) ?? null : null;
}

function fmtPts(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/* ---- Rendering UI chrome ---- */

function renderTabs(): void {
  const bar = $('tab-bar');
  const frag = document.createDocumentFragment();
  for (const tab of tabs.values()) {
    const el = document.createElement('div');
    el.className = `tab${tab.fileId === activeTabId ? ' active' : ''}`;
    el.setAttribute('role', 'tab');

    if (tab.dirty) {
      const dot = document.createElement('span');
      dot.className = 'tab-dirty';
      el.append(dot);
    }

    const label = document.createElement('span');
    label.textContent = tab.name;
    el.append(label);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tab-close';
    closeBtn.textContent = '×';
    closeBtn.title = 'Close tab';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      void handleCloseTab(tab.fileId);
    });
    el.append(closeBtn);

    el.addEventListener('click', () => activateTab(tab.fileId));
    frag.append(el);
  }
  bar.replaceChildren(frag);
}

function syncChromeToActiveTab(): void {
  const tab = activeTab();
  const emptyState = $('empty-state');
  const saveBtn = $<HTMLButtonElement>('save-btn');
  const preambleEl = $('preamble-bar');

  emptyState.hidden = tab !== null;
  saveBtn.disabled = !tab || !tab.dirty;

  // Toggle raw-mode styling class on editor container
  $('editor-container').classList.toggle('raw-mode', !concealEnabled);
  $('conceal-toggle-btn').classList.toggle('active', concealEnabled);
  $('conceal-toggle-btn').textContent = concealEnabled ? 'Conceal' : 'Raw TeX';
  $('solutions-toggle-btn').classList.toggle('active', showSolutions);

  $('status-ai-mode').textContent =
    config.aiMode === 'acp' ? 'AI: agy acp' : 'AI: External MCP';

  renderWorkspaceTree(
    $('workspace-tree'),
    config,
    filesByWorkspace,
    activeTabId,
    (absPath) => void handleOpenFile(absPath)
  );
  renderTabs();

  if (!tab) {
    document.documentElement.dataset.subject = 'math';
    renderPreambleBar(preambleEl, null, '', true, {
      onReplaceRange: () => {},
      onTogglePreambleFold: () => {},
    });
    $('status-subject').textContent = '—';
    $('status-scores').textContent = 'No file open';
    $('status-diags-btn').textContent = '0 issues';
    $('status-diags-btn').className = 'status-item status-btn';
    $('status-ai-comments').textContent = '';
    renderDiagnosticsPanel(
      $('diagnostics-panel'),
      $('diagnostics-list'),
      $('diagnostics-count'),
      [],
      false,
      () => {}
    );
    return;
  }

  const ast = tab.ast;
  const subject = ast.setup.subject === 'physics' ? 'physics' : 'math';
  document.documentElement.dataset.subject = subject;
  $('status-subject').textContent = subject === 'physics' ? 'Fisica' : 'Matematica';

  const { totals, diagnostics, aiComments } = ast;
  const parts: string[] = [`${fmtPts(totals.fullPts)} pt`];
  if (totals.reducedPts !== totals.fullPts) parts.push(`DSA ${fmtPts(totals.reducedPts)} pt`);
  if (totals.bonusPts > 0) parts.push(`+${fmtPts(totals.bonusPts)} bonus`);
  parts.push(`${totals.exerciseCount} ex · ${totals.itemCount} items`);
  $('status-scores').textContent = parts.join('  ·  ');

  const errCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const diagBtn = $('status-diags-btn');
  diagBtn.textContent =
    diagnostics.length === 0
      ? '0 issues'
      : `${errCount} err · ${warnCount} warn`;
  diagBtn.className = `status-item status-btn${
    errCount > 0 ? ' has-errors' : warnCount > 0 ? ' has-warnings' : ''
  }`;

  $('status-ai-comments').textContent =
    aiComments.length > 0 ? `${aiComments.length} % @ai draft${aiComments.length > 1 ? 's' : ''}` : '';

  const preambleCollapsed = tab.editor.view.state.field(concealConfigField).preambleCollapsed;
  renderPreambleBar(
    preambleEl,
    ast,
    tab.editor.view.state.doc.toString(),
    preambleCollapsed,
    {
      onReplaceRange: (from, to, replacement) => {
        void handleServerRangeEdit(tab.fileId, from, to, replacement);
      },
      onTogglePreambleFold: () => {
        const cur = tab.editor.view.state.field(concealConfigField).preambleCollapsed;
        tab.editor.view.dispatch({ effects: setPreambleCollapsedEffect.of(!cur) });
        syncChromeToActiveTab();
      },
    }
  );

  renderDiagnosticsPanel(
    $('diagnostics-panel'),
    $('diagnostics-list'),
    $('diagnostics-count'),
    diagnostics,
    showDiagnostics,
    (pos) => {
      const clamped = Math.min(pos, tab.editor.view.state.doc.length);
      tab.editor.view.dispatch({ selection: { anchor: clamped }, scrollIntoView: true });
      tab.editor.view.focus();
    }
  );
}

/* ---- Tab & Document Operations ---- */

function activateTab(fileId: string): void {
  activeTabId = fileId;
  for (const tab of tabs.values()) {
    tab.mountEl.hidden = tab.fileId !== fileId;
  }
  syncChromeToActiveTab();
  tabs.get(fileId)?.editor.view.focus();
}

async function handleOpenFile(absPath: string): Promise<void> {
  if (tabs.has(absPath)) {
    activateTab(absPath);
    return;
  }
  const snap = await openDoc(absPath);
  mountSnapshotAsTab(snap.fileId, snap.path, new Uint8Array(snap.yjsState), snap.ast, snap.dirty);
}

function mountSnapshotAsTab(
  fileId: string,
  path: string,
  yjsState: Uint8Array,
  ast: DocumentAst,
  dirty: boolean
): void {
  const existing = tabs.get(fileId);
  if (existing) {
    activateTab(fileId);
    return;
  }

  const mountEl = document.createElement('div');
  mountEl.className = 'tab-mount';
  $('editor-container').append(mountEl);

  // Batch rapid keystroke Yjs updates gently (~45ms) so AST parsing never stalls typing
  let pendingUpdates: Uint8Array[] = [];
  let flushTimer: number | null = null;

  const flushUpdates = async () => {
    flushTimer = null;
    if (pendingUpdates.length === 0) return;
    const merged =
      pendingUpdates.length === 1 ? pendingUpdates[0] : Y.mergeUpdates(pendingUpdates);
    pendingUpdates = [];
    const res = await applyYjsUpdate(fileId, merged);
    const t = tabs.get(fileId);
    if (!t) return;
    t.dirty = res.dirty;
    t.ast = res.ast;
    t.editor.view.dispatch({ effects: setAstEffect.of(res.ast) });
    if (activeTabId === fileId) syncChromeToActiveTab();
    else renderTabs();
  };

  const editor = createStudioEditor(
    mountEl,
    yjsState,
    ast,
    concealEnabled,
    showSolutions,
    (update) => {
      pendingUpdates.push(update);
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushTimer = window.setTimeout(() => void flushUpdates(), 45);
    },
    {
      onSave: () => void handleSaveActive(),
      onToggleConceal: toggleConceal,
      onToggleSolutions: toggleSolutions,
      onCursorMove: (ln, col) => {
        if (activeTabId === fileId) {
          $('status-cursor').textContent = `Ln ${ln}, Col ${col}`;
        }
      },
    }
  );

  const name = path.split(/[\\/]/).pop() ?? path;
  tabs.set(fileId, { fileId, name, dirty, ast, mountEl, editor });
  activateTab(fileId);
}

async function handleServerRangeEdit(
  fileId: string,
  from: number,
  to: number,
  replacement: string
): Promise<void> {
  const res = await replaceDocRange(fileId, from, to, replacement);
  const tab = tabs.get(fileId);
  if (!tab) return;
  if (res.yjsUpdate && res.yjsUpdate.length > 0) {
    Y.applyUpdate(tab.editor.yDoc, new Uint8Array(res.yjsUpdate), 'remote-sync');
  }
  tab.dirty = res.dirty;
  tab.ast = res.ast;
  tab.editor.view.dispatch({ effects: setAstEffect.of(res.ast) });
  if (activeTabId === fileId) syncChromeToActiveTab();
}

async function handleSaveActive(): Promise<void> {
  const tab = activeTab();
  if (!tab) return;
  const saved = await saveDoc(tab.fileId);
  if (saved) {
    tab.dirty = false;
    syncChromeToActiveTab();
  }
}

async function handleCloseTab(fileId: string): Promise<void> {
  const tab = tabs.get(fileId);
  if (!tab) return;
  tab.editor.destroy();
  tab.mountEl.remove();
  tabs.delete(fileId);
  await closeDoc(fileId);

  if (activeTabId === fileId) {
    const next = tabs.keys().next().value ?? null;
    if (next) activateTab(next);
    else {
      activeTabId = null;
      syncChromeToActiveTab();
    }
  } else {
    renderTabs();
  }
}

function toggleConceal(): void {
  concealEnabled = !concealEnabled;
  for (const tab of tabs.values()) {
    tab.editor.view.dispatch({ effects: setConcealEnabledEffect.of(concealEnabled) });
  }
  syncChromeToActiveTab();
}

function toggleSolutions(): void {
  showSolutions = !showSolutions;
  for (const tab of tabs.values()) {
    tab.editor.view.dispatch({ effects: setShowSolutionsEffect.of(showSolutions) });
  }
  syncChromeToActiveTab();
}

/* ---- Workspace Loading & Event Wiring ---- */

async function refreshWorkspaces(): Promise<void> {
  config = await getConfig();
  filesByWorkspace.clear();
  for (const ws of config.workspaces) {
    const entries = await listFiles(ws.id);
    filesByWorkspace.set(ws.id, entries);
  }
  syncChromeToActiveTab();
}

$('toggle-sidebar-btn').addEventListener('click', () => {
  $('sidebar').classList.toggle('collapsed');
});
$('conceal-toggle-btn').addEventListener('click', toggleConceal);
$('solutions-toggle-btn').addEventListener('click', toggleSolutions);
$('save-btn').addEventListener('click', () => void handleSaveActive());

$('theme-btn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('ft-studio-theme', next);
});

$('status-diags-btn').addEventListener('click', () => {
  showDiagnostics = !showDiagnostics;
  syncChromeToActiveTab();
});

$('add-workspace-btn').addEventListener('click', () => {
  openAddWorkspaceModal($('modal-backdrop'), async (ws) => {
    await addWorkspace(ws);
    await refreshWorkspaces();
  });
});

$('new-exam-btn').addEventListener('click', () => {
  openNewExamModal($('modal-backdrop'), config.workspaces, async (wsId, rel, title, cls, subj) => {
    const snap = await newExamFile(wsId, rel, title, cls, subj);
    await refreshWorkspaces();
    mountSnapshotAsTab(snap.fileId, snap.path, new Uint8Array(snap.yjsState), snap.ast, snap.dirty);
  });
});

$('settings-btn').addEventListener('click', () => {
  openSettingsModal($('modal-backdrop'), config, async (mode) => {
    config = await setAiMode(mode);
    syncChromeToActiveTab();
  });
});

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    $('sidebar').classList.toggle('collapsed');
  }
});

// Boot
void (async () => {
  await refreshWorkspaces();
  // Auto-open the first available example exam on first launch for immediate feedback
  for (const entries of filesByWorkspace.values()) {
    const firstFile = entries.find((e) => !e.isDir);
    if (firstFile) {
      await handleOpenFile(firstFile.absPath);
      break;
    }
  }
})();
