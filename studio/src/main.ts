import 'katex/dist/katex.min.css';
import './styles/studio.css';

import * as Y from 'yjs';
import { iconHtml, mountIconSprite } from './icons';
import {
  acceptAiTask,
  addWorkspace,
  applyYjsUpdate,
  closeDoc,
  connectAcp,
  dispatchAiTask,
  followupAiTask,
  getAcpStatus,
  getConfig,
  getMcpInfo,
  gitWorkspaceStatus,
  listAiTasks,
  listFiles,
  listLocks,
  newExamFile,
  openDoc,
  previewFigureSvg,
  reapAcpNow,
  rejectAiTask,
  replaceDocRange,
  revertAiEdit,
  saveDoc,
  selectAiRevision,
  setAcpConfig,
  setAiMode,
  subscribeStudioEvents,
  takeoverAiTask,
} from './ipc';
import { createStudioEditor, type EditorTabInstance } from './editor/cm-setup';
import {
  concealConfigField,
  resolveActiveScopeForComment,
  setAstEffect,
  setConcealEnabledEffect,
  setFigureSvgEffect,
  setPreambleCollapsedEffect,
  setShowSolutionsEffect,
} from './editor/conceal-plugin';
import { setTasksEffect } from './editor/inline-review';
import { renderPreambleBar } from './editor/preamble-bar';
import { setLocksEffect } from './editor/territory-lock';
import { renderAiDrawer } from './panels/ai-drawer';
import { GitDrawerController } from './panels/git-drawer';
import { LazyPdfPreview } from './panels/pdf-preview';
import {
  openAddWorkspaceModal,
  openNewExamModal,
  openSettingsModal,
  renderDiagnosticsPanel,
  renderWorkspaceTree,
} from './panels/sidebar';
import type {
  AcpRuntimeStatus,
  AiComment,
  AiTaskView,
  DocumentAst,
  GitWorkspaceStatus,
  LockView,
  McpServerInfo,
  RevertAiRecord,
  StudioConfig,
  StudioEvent,
  WorkspaceConfig,
  WorkspaceFileEntry,
} from './types';

type RightPaneKind = 'ai' | 'preview' | 'git' | null;

interface OpenTab {
  fileId: string;
  name: string;
  dirty: boolean;
  ast: DocumentAst;
  mountEl: HTMLElement;
  editor: EditorTabInstance;
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

mountIconSprite();

if (!navigator.platform.toLowerCase().includes('mac')) {
  document.body.classList.add('platform-non-mac');
}

let config: StudioConfig = { fancytestsRepoPath: null, aiMode: 'acp', workspaces: [] };
const filesByWorkspace = new Map<string, WorkspaceFileEntry[]>();
const gitStatusByWorkspace = new Map<string, GitWorkspaceStatus>();
const tabs = new Map<string, OpenTab>();
const tasksByFile = new Map<string, AiTaskView[]>();
const locksByFile = new Map<string, LockView[]>();

let activeTabId: string | null = null;
let concealEnabled = true;
let showSolutions = true;
let showDiagnostics = false;
let activeRightPane: RightPaneKind = null;

let acpStatus: AcpRuntimeStatus = {
  running: false,
  sessionId: null,
  model: null,
  thoughtLevel: null,
  availableModels: [],
  availableThoughtLevels: [],
  supportsLoadSession: true,
  lastUsage: null,
};
let mcpInfo: McpServerInfo | null = null;
let lastRevertRecord: RevertAiRecord | null = null;
let lastExternalTrigger: string | null = null;
let lastBlockedToastAt = 0;

let pdfPreview: LazyPdfPreview | null = null;
const gitDrawer = new GitDrawerController($('rp-panel-git'), {
  onStatusUpdated: (wsId, st) => {
    gitStatusByWorkspace.set(wsId, st);
    renderWorkspaceTree(
      $('workspace-tree'),
      config,
      filesByWorkspace,
      activeTabId,
      (absPath) => void handleOpenFile(absPath),
      gitStatusByWorkspace
    );
  },
  onRestoreContent: (newContent, label) => {
    const tab = activeTab();
    if (!tab) return;
    const len = tab.editor.view.state.doc.length;
    void handleServerRangeEdit(tab.fileId, 0, len, newContent).then(() => {
      showToast(`Restored revision ${label} (unsaved — ⌘S to write to disk).`, 'ok');
    });
  },
  onNotify: (msg, kind) => showToast(msg, kind),
});

// Theme persistence (shared key with bradwave.github.io)
const storedTheme = localStorage.getItem('bradwave-theme') ?? localStorage.getItem('ft-studio-theme');
if (storedTheme === 'dark' || (!storedTheme && matchMedia('(prefers-color-scheme: dark)').matches)) {
  document.documentElement.dataset.theme = 'dark';
} else {
  document.documentElement.dataset.theme = 'light';
}

function activeTab(): OpenTab | null {
  return activeTabId ? tabs.get(activeTabId) ?? null : null;
}

function fmtPts(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function findWorkspaceForTab(tab: OpenTab | null): { ws: WorkspaceConfig; relPath: string } | null {
  if (!tab) return null;
  for (const ws of config.workspaces) {
    const normRoot = ws.sourcesDir.replace(/\\/g, '/').replace(/\/$/, '');
    const normFile = tab.fileId.replace(/\\/g, '/');
    if (normFile.startsWith(normRoot + '/')) {
      return { ws, relPath: normFile.slice(normRoot.length + 1) };
    }
  }
  if (config.workspaces[0]) {
    return { ws: config.workspaces[0], relPath: tab.name };
  }
  return null;
}

/* ---- Toast Notifications ---- */

function showToast(
  message: string,
  kind: 'info' | 'ok' | 'warn' | 'err' = 'info',
  durationMs = 3600
): void {
  const host = $('toast-container');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = message;
  host.append(el);
  window.setTimeout(() => {
    el.classList.add('toast-out');
    window.setTimeout(() => el.remove(), 220);
  }, durationMs);
}

/* ---- Right Pane Lifecycle (Strict 0 MB Teardown When Preview Closes) ---- */

async function setRightPane(pane: RightPaneKind): Promise<void> {
  const prev = activeRightPane;
  const next: RightPaneKind = prev === pane ? null : pane;

  // CRITICAL resource enforcement: destroy PDF.js worker + canvases immediately when leaving Preview!
  if (prev === 'preview' && next !== 'preview' && pdfPreview) {
    await pdfPreview.destroy();
    pdfPreview = null;
  }

  activeRightPane = next;
  const aside = $('right-pane');
  aside.hidden = next === null;

  $('pane-ai-btn').setAttribute('aria-pressed', String(next === 'ai'));
  $('pane-preview-btn').setAttribute('aria-pressed', String(next === 'preview'));
  $('pane-git-btn').setAttribute('aria-pressed', String(next === 'git'));

  $('rp-tab-ai').classList.toggle('active', next === 'ai');
  $('rp-tab-preview').classList.toggle('active', next === 'preview');
  $('rp-tab-git').classList.toggle('active', next === 'git');

  $('rp-panel-ai').hidden = next !== 'ai';
  $('rp-panel-preview').hidden = next !== 'preview';
  $('rp-panel-git').hidden = next !== 'git';

  if (next === 'ai') {
    refreshAiDrawer();
  } else if (next === 'preview') {
    const tab = activeTab();
    pdfPreview = new LazyPdfPreview($('rp-panel-preview'), {
      onJumpToLine: (line) => jumpActiveEditorToLine(line),
      onNotify: (msg, kind) => showToast(msg, kind),
    });
    pdfPreview.mount(tab?.fileId ?? null);
  } else if (next === 'git') {
    await refreshGitDrawer();
  }
}

function jumpActiveEditorToLine(lineNo: number): void {
  const tab = activeTab();
  if (!tab) return;
  const doc = tab.editor.view.state.doc;
  const clamped = Math.max(1, Math.min(lineNo, doc.lines));
  const line = doc.line(clamped);
  tab.editor.view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
  tab.editor.view.focus();
}

function refreshAiDrawer(): void {
  const tab = activeTab();
  const tasks = tab ? tasksByFile.get(tab.fileId) ?? [] : [];
  const draftCount = tab ? tab.ast.aiComments.length : 0;
  renderAiDrawer(
    $('rp-panel-ai'),
    config.aiMode,
    acpStatus,
    mcpInfo,
    tasks,
    draftCount,
    lastRevertRecord && tab && lastRevertRecord.fileId === tab.fileId ? lastRevertRecord : null,
    lastExternalTrigger,
    {
      onJumpToTask: (t) => {
        const cur = tabs.get(t.fileId);
        if (!cur) return;
        activateTab(t.fileId);
        const pos = Math.min(t.commentFrom || t.from, cur.editor.view.state.doc.length);
        cur.editor.view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
        cur.editor.view.focus();
      },
      onAccept: (taskId, customTex, allowStale) =>
        void handleAcceptTask(taskId, customTex, allowStale),
      onFollowUp: (taskId, reply) => void handleFollowUpTask(taskId, reply),
      onReject: (taskId) => void handleRejectTask(taskId),
      onTakeOver: (taskId) => void handleTakeOverTask(taskId),
      onDispatchAllDrafts: () => void handleDispatchAllDrafts(),
      onConnectAcp: () => {
        showToast('Connecting to official agy acp…', 'info', 2000);
        void connectAcp()
          .then((st) => {
            acpStatus = st;
            showToast(
              `Connected · loaded ${st.availableModels.length} model(s) from your agy account.`,
              'ok'
            );
            syncChromeToActiveTab();
          })
          .catch((err) => {
            showToast(String(err), 'err', 6500);
          });
      },
      onChangeAiMode: (mode) => {
        void setAiMode(mode)
          .then((updated) => {
            config = updated;
            showToast(
              mode === 'acp'
                ? 'AI mode: Official agy acp (lazy-spawned)'
                : 'AI mode: External agy in Terminal (MCP-only)',
              'ok'
            );
            syncChromeToActiveTab();
          })
          .catch((err) => showToast(String(err), 'err'));
      },
      onSetAcpConfig: (configId, value) => {
        void setAcpConfig(configId, value)
          .then((st) => {
            acpStatus = st;
            const label =
              configId === 'model'
                ? st.availableModels.find((m) => m.value === value)?.label ?? value
                : st.availableThoughtLevels.find((t) => t.value === value)?.label ?? value;
            showToast(`Updated ${configId === 'model' ? 'model' : 'thinking'} → ${label}`, 'info');
            syncChromeToActiveTab();
          })
          .catch((err) => showToast(String(err), 'err', 5000));
      },
      onReapAcp: () => {
        void reapAcpNow().then(async () => {
          acpStatus = await getAcpStatus();
          showToast('AI process put to sleep (0 MB RAM).', 'ok');
          syncChromeToActiveTab();
        });
      },
      onRevertLastAi: (rec) => void handleRevertAiEdit(rec),
    }
  );
}

async function refreshGitDrawer(): Promise<void> {
  const tab = activeTab();
  const resolved = findWorkspaceForTab(tab);
  await gitDrawer.refresh(
    resolved?.ws ?? config.workspaces[0] ?? null,
    resolved?.relPath ?? null,
    tab ? tab.editor.view.state.doc.toString() : ''
  );
}

/* ---- Rendering UI Chrome ---- */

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
    closeBtn.innerHTML = iconHtml('close');
    closeBtn.title = 'Close tab';
    closeBtn.setAttribute('aria-label', `Close ${tab.name}`);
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

  $('editor-container').classList.toggle('raw-mode', !concealEnabled);
  $('mode-conceal-btn').setAttribute('aria-pressed', String(concealEnabled));
  $('mode-raw-btn').setAttribute('aria-pressed', String(!concealEnabled));
  $('solutions-toggle-btn').setAttribute('aria-pressed', String(showSolutions));

  $('status-ai-mode').textContent =
    config.aiMode === 'external-mcp'
      ? 'MCP-ONLY'
      : acpStatus.running
      ? 'ACP · ACTIVE'
      : 'ACP · IDLE';

  renderWorkspaceTree(
    $('workspace-tree'),
    config,
    filesByWorkspace,
    activeTabId,
    (absPath) => void handleOpenFile(absPath),
    gitStatusByWorkspace
  );
  renderTabs();

  if (activeRightPane === 'ai') refreshAiDrawer();
  if (activeRightPane === 'preview' && pdfPreview) pdfPreview.setFile(tab?.fileId ?? null);

  if (!tab) {
    $('status-subject').textContent = '—';
    $('status-scores').textContent = 'No file open';
    $('status-diags-btn').textContent = '0 issues';
    $('status-diags-btn').className = 'status-item status-btn';
    $('status-ai-comments').textContent = '';
    renderPreambleBar(preambleEl, null, '', true, {
      onReplaceRange: () => {},
      onTogglePreambleFold: () => {},
    });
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
  $('status-subject').textContent = subject === 'physics' ? 'FISICA' : 'MATEMATICA';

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
    diagnostics.length === 0 ? '0 issues' : `${errCount} err · ${warnCount} warn`;
  diagBtn.className = `status-item status-btn${
    errCount > 0 ? ' has-errors' : warnCount > 0 ? ' has-warnings' : ''
  }`;

  const activeLocks = locksByFile.get(tab.fileId) ?? [];
  if (activeLocks.length > 0) {
    $('status-ai-comments').textContent = `${activeLocks.length} AI lock${
      activeLocks.length > 1 ? 's' : ''
    }`;
  } else {
    $('status-ai-comments').textContent =
      aiComments.length > 0
        ? `${aiComments.length} % @ai draft${aiComments.length > 1 ? 's' : ''}`
        : '';
  }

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

/* ---- Phase 2: AI Co-Editing Handlers ---- */

function syncTasksAndLocksToTab(fileId: string): void {
  const tab = tabs.get(fileId);
  if (!tab) return;
  const tasks = tasksByFile.get(fileId) ?? [];
  const locks = locksByFile.get(fileId) ?? [];
  tab.editor.view.dispatch({
    effects: [setTasksEffect.of(tasks), setLocksEffect.of(locks)],
  });
  if (activeTabId === fileId) syncChromeToActiveTab();
}

function upsertTask(task: AiTaskView): void {
  const list = [...(tasksByFile.get(task.fileId) ?? [])];
  const idx = list.findIndex((t) => t.taskId === task.taskId);
  if (idx >= 0) list[idx] = task;
  else list.push(task);
  tasksByFile.set(task.fileId, list);
  syncTasksAndLocksToTab(task.fileId);
}

async function handleDispatchComment(
  fileId: string,
  comment: AiComment,
  scope: { blockId: string; label: string; from: number; to: number }
): Promise<void> {
  try {
    const res = await dispatchAiTask({
      fileId,
      commentId: comment.id,
      blockId: scope.blockId,
      blockLabel: scope.label,
      prompt: comment.prompt,
      targetFrom: scope.from,
      targetTo: scope.to,
      commentFrom: comment.commentSpan.start,
      commentTo: comment.commentSpan.end,
      closeCommentFrom: comment.closeCommentSpan?.start ?? null,
      closeCommentTo: comment.closeCommentSpan?.end ?? null,
    });
    upsertTask(res.task);
    if (res.externalTrigger) {
      lastExternalTrigger = res.externalTrigger;
      void navigator.clipboard?.writeText(res.externalTrigger);
      showToast(
        'Task queued for External agy (MCP) — prompt trigger copied to clipboard.',
        'info',
        4500
      );
      if (activeRightPane !== 'ai') void setRightPane('ai');
      else refreshAiDrawer();
    } else {
      showToast(`AI dispatched on ${scope.label} — keep editing elsewhere freely.`, 'info');
    }
  } catch (err) {
    showToast(`AI dispatch error: ${String(err)}`, 'err');
  }
}

async function handleDispatchAllDrafts(): Promise<void> {
  const tab = activeTab();
  if (!tab) return;
  const cfg = tab.editor.view.state.field(concealConfigField);
  const comments = tab.ast.aiComments;
  if (comments.length === 0) {
    showToast('No % @ai draft comments in this file.', 'info');
    return;
  }
  for (const comment of comments) {
    const scope = resolveActiveScopeForComment(comment, cfg, tab.editor.view.state.doc.length);
    const blockId = comment.scopeChain[scope.stepIndex]?.blockId ?? comment.defaultTarget.blockId;
    await handleDispatchComment(tab.fileId, comment, {
      blockId,
      label: scope.label,
      from: scope.from,
      to: scope.to,
    });
  }
}

async function handleAcceptTask(
  taskId: string,
  customTex: string | null,
  allowStale: boolean
): Promise<void> {
  try {
    const res = await acceptAiTask(taskId, customTex, allowStale);
    const tab = tabs.get(res.sync.fileId);
    if (tab) {
      if (res.sync.yjsUpdate && res.sync.yjsUpdate.length > 0) {
        // Tagged 'remote-sync' so it stays strictly outside human Cmd+Z undo stack!
        Y.applyUpdate(tab.editor.yDoc, new Uint8Array(res.sync.yjsUpdate), 'remote-sync');
      }
      tab.dirty = res.sync.dirty;
      tab.ast = res.sync.ast;
      tab.editor.view.dispatch({ effects: setAstEffect.of(res.sync.ast) });
    }
    lastRevertRecord = res.revert;
    upsertTask(res.task);
    const updatedLocks = await listLocks(res.sync.fileId);
    locksByFile.set(res.sync.fileId, updatedLocks);
    syncTasksAndLocksToTab(res.sync.fileId);
    showToast(
      `Applied AI edit on ${res.revert.blockLabel} & removed % @ai comment.`,
      'ok'
    );
  } catch (err) {
    showToast(`Could not apply AI edit: ${String(err)}`, 'err');
  }
}

async function handleRevertAiEdit(record: RevertAiRecord): Promise<void> {
  try {
    const sync = await revertAiEdit(record);
    const tab = tabs.get(record.fileId);
    if (tab) {
      if (sync.yjsUpdate && sync.yjsUpdate.length > 0) {
        Y.applyUpdate(tab.editor.yDoc, new Uint8Array(sync.yjsUpdate), 'remote-sync');
      }
      tab.dirty = sync.dirty;
      tab.ast = sync.ast;
      tab.editor.view.dispatch({ effects: setAstEffect.of(sync.ast) });
    }
    lastRevertRecord = null;
    syncChromeToActiveTab();
    showToast(`Reverted AI edit on ${record.blockLabel}.`, 'info');
  } catch (err) {
    showToast(`Revert failed: ${String(err)}`, 'err');
  }
}

async function handleFollowUpTask(taskId: string, reply: string): Promise<void> {
  try {
    const updated = await followupAiTask(taskId, reply);
    upsertTask(updated);
    showToast('Follow-up sent on warm AI thread…', 'info');
  } catch (err) {
    showToast(`Follow-up failed: ${String(err)}`, 'err');
  }
}

async function handleRejectTask(taskId: string): Promise<void> {
  try {
    const updated = await rejectAiTask(taskId);
    upsertTask(updated);
    const updatedLocks = await listLocks(updated.fileId);
    locksByFile.set(updated.fileId, updatedLocks);
    syncTasksAndLocksToTab(updated.fileId);
    showToast('AI proposal discarded and lock released.', 'info');
  } catch (err) {
    showToast(String(err), 'err');
  }
}

async function handleTakeOverTask(taskId: string): Promise<void> {
  try {
    const updated = await takeoverAiTask(taskId);
    upsertTask(updated);
    const updatedLocks = await listLocks(updated.fileId);
    locksByFile.set(updated.fileId, updatedLocks);
    syncTasksAndLocksToTab(updated.fileId);
    showToast(`Took over ${updated.blockLabel} — AI cancelled and region unlocked.`, 'warn');
  } catch (err) {
    showToast(String(err), 'err');
  }
}

async function handleSelectRevision(taskId: string, index: number): Promise<void> {
  try {
    const updated = await selectAiRevision(taskId, index);
    upsertTask(updated);
  } catch (err) {
    showToast(String(err), 'err');
  }
}

async function handlePreviewFigure(
  fileId: string,
  figureId: string,
  from: number,
  to: number
): Promise<void> {
  const tab = tabs.get(fileId);
  if (!tab) return;
  const existing = tab.editor.view.state.field(concealConfigField).figureSvgs[figureId];
  if (existing) {
    tab.editor.view.dispatch({ effects: setFigureSvgEffect.of({ figureId, svg: null }) });
    return;
  }

  const rawSlice = tab.editor.view.state.doc.sliceString(from, to);
  // Extract inner TikZ/ftplot code when embedded inside \itemx[..., figure={...}]
  let figureTex = rawSlice;
  const figM = rawSlice.match(/figure\s*=\s*\{([\s\S]*)\}/);
  if (figM) figureTex = figM[1].trim();

  try {
    showToast('Rendering figure SVG preview…', 'info', 1600);
    const res = await previewFigureSvg(fileId, figureTex);
    tab.editor.view.dispatch({ effects: setFigureSvgEffect.of({ figureId, svg: res.svg }) });
  } catch (err) {
    showToast(`Figure preview unavailable: ${String(err)}`, 'warn', 4500);
  }
}

function handleStudioEvent(ev: StudioEvent): void {
  switch (ev.type) {
    case 'task-updated':
      upsertTask(ev.task);
      break;
    case 'locks-changed':
      locksByFile.set(ev.fileId, ev.locks);
      syncTasksAndLocksToTab(ev.fileId);
      break;
    case 'stream-chunk': {
      const list = tasksByFile.get(ev.fileId);
      const t = list?.find((x) => x.taskId === ev.taskId);
      if (t && !ev.isThought) {
        t.streamingText += ev.chunk;
        t.updatedAtMs = Date.now();
        syncTasksAndLocksToTab(ev.fileId);
      }
      break;
    }
    case 'acp-status':
      acpStatus = {
        ...acpStatus,
        running: ev.running,
        sessionId: ev.sessionId ?? acpStatus.sessionId,
        model: ev.model ?? acpStatus.model,
        thoughtLevel: ev.thoughtLevel ?? acpStatus.thoughtLevel,
      };
      syncChromeToActiveTab();
      void getAcpStatus().then((full) => {
        acpStatus = full;
        syncChromeToActiveTab();
      });
      break;
    case 'file-reloaded': {
      const tab = tabs.get(ev.fileId);
      if (tab && ev.yjsUpdate.length > 0) {
        Y.applyUpdate(tab.editor.yDoc, new Uint8Array(ev.yjsUpdate), 'remote-sync');
        showToast(`${tab.name} reloaded from disk.`, 'info');
      }
      break;
    }
  }
}

/* ---- Tab & Document Operations ---- */

function activateTab(fileId: string): void {
  activeTabId = fileId;
  for (const tab of tabs.values()) {
    tab.mountEl.hidden = tab.fileId !== fileId;
  }
  syncChromeToActiveTab();
  if (activeRightPane === 'git') void refreshGitDrawer();
  tabs.get(fileId)?.editor.view.focus();
}

async function handleOpenFile(absPath: string): Promise<void> {
  if (tabs.has(absPath)) {
    activateTab(absPath);
    return;
  }
  const snap = await openDoc(absPath);
  const [tasks, locks] = await Promise.all([
    listAiTasks(snap.fileId),
    listLocks(snap.fileId),
  ]);
  tasksByFile.set(snap.fileId, tasks);
  locksByFile.set(snap.fileId, locks);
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
      onDispatchComment: (comment, scope) => void handleDispatchComment(fileId, comment, scope),
      onDispatchAllDrafts: () => void handleDispatchAllDrafts(),
      onBlockedEdit: (lock) => {
        const now = Date.now();
        if (now - lastBlockedToastAt > 1800) {
          lastBlockedToastAt = now;
          showToast(
            `AI is working on ${lock.blockLabel} — press Esc or click Take Over to edit here.`,
            'warn',
            3200
          );
        }
      },
      onAccept: (taskId, customTex, allowStale) =>
        void handleAcceptTask(taskId, customTex, allowStale),
      onFollowUp: (taskId, reply) => void handleFollowUpTask(taskId, reply),
      onReject: (taskId) => void handleRejectTask(taskId),
      onTakeOver: (taskId) => void handleTakeOverTask(taskId),
      onSelectRevision: (taskId, idx) => void handleSelectRevision(taskId, idx),
      onRetry: (task) => {
        const tab = tabs.get(task.fileId);
        const comment = tab?.ast.aiComments.find((c) => c.id === task.commentId);
        if (comment) {
          void handleDispatchComment(task.fileId, comment, {
            blockId: task.blockId,
            label: task.blockLabel,
            from: task.from,
            to: task.to,
          });
        }
      },
      onPreviewFigure: (figureId, from, to) =>
        void handlePreviewFigure(fileId, figureId, from, to),
    }
  );

  const name = path.split(/[\\/]/).pop() ?? path;
  tabs.set(fileId, { fileId, name, dirty, ast, mountEl, editor });
  syncTasksAndLocksToTab(fileId);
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
    await refreshAllGitStatuses();
    syncChromeToActiveTab();
    if (activeRightPane === 'git') await refreshGitDrawer();
    showToast(`Saved ${tab.name}`, 'ok', 1800);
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

async function refreshAllGitStatuses(): Promise<void> {
  for (const ws of config.workspaces) {
    try {
      const st = await gitWorkspaceStatus(ws.id);
      gitStatusByWorkspace.set(ws.id, st);
    } catch {
      // ignore non-git or unavailable
    }
  }
}

async function refreshWorkspaces(): Promise<void> {
  config = await getConfig();
  filesByWorkspace.clear();
  for (const ws of config.workspaces) {
    const entries = await listFiles(ws.id);
    filesByWorkspace.set(ws.id, entries);
  }
  await refreshAllGitStatuses();
  syncChromeToActiveTab();
}

function setConcealMode(enabled: boolean): void {
  if (concealEnabled === enabled) return;
  concealEnabled = enabled;
  for (const tab of tabs.values()) {
    tab.editor.view.dispatch({ effects: setConcealEnabledEffect.of(concealEnabled) });
  }
  syncChromeToActiveTab();
}

function toggleSidebar(): void {
  const collapsed = $('sidebar').classList.toggle('collapsed');
  $('toggle-sidebar-btn').setAttribute('aria-expanded', String(!collapsed));
}

$('toggle-sidebar-btn').addEventListener('click', toggleSidebar);
$('mode-conceal-btn').addEventListener('click', () => setConcealMode(true));
$('mode-raw-btn').addEventListener('click', () => setConcealMode(false));
$('solutions-toggle-btn').addEventListener('click', toggleSolutions);
$('save-btn').addEventListener('click', () => void handleSaveActive());

$('pane-ai-btn').addEventListener('click', () => void setRightPane('ai'));
$('pane-preview-btn').addEventListener('click', () => void setRightPane('preview'));
$('pane-git-btn').addEventListener('click', () => void setRightPane('git'));
$('rp-tab-ai').addEventListener('click', () => {
  if (activeRightPane !== 'ai') void setRightPane('ai');
});
$('rp-tab-preview').addEventListener('click', () => {
  if (activeRightPane !== 'preview') void setRightPane('preview');
});
$('rp-tab-git').addEventListener('click', () => {
  if (activeRightPane !== 'git') void setRightPane('git');
});
$('close-right-pane-btn').addEventListener('click', () => void setRightPane(null));
$('status-ai-mode').addEventListener('click', () => void setRightPane('ai'));

$('theme-btn').addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('bradwave-theme', next);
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
    showToast(
      mode === 'acp'
        ? 'AI mode set to Official Antigravity ACP (`agy acp`).'
        : 'AI mode set to External terminal `agy` (MCP-only).',
      'info'
    );
  });
});

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    toggleSidebar();
  } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
    e.preventDefault();
    void setRightPane('preview');
  }
});

// Boot
void (async () => {
  await subscribeStudioEvents(handleStudioEvent);
  const [info, status] = await Promise.all([
    getMcpInfo().catch(() => null),
    getAcpStatus().catch(() => acpStatus),
  ]);
  mcpInfo = info;
  acpStatus = status;

  await refreshWorkspaces();
  for (const entries of filesByWorkspace.values()) {
    const firstFile = entries.find((e) => !e.isDir);
    if (firstFile) {
      await handleOpenFile(firstFile.absPath);
      break;
    }
  }
})();
