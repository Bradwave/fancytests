import type {
  AiMode,
  Diagnostic,
  GitWorkspaceStatus,
  StudioConfig,
  WorkspaceConfig,
  WorkspaceFileEntry,
} from '../types';
import { iconHtml } from '../icons';
import { pickFolder } from '../ipc';

export interface SidebarCallbacks {
  onOpenFile: (absPath: string) => void;
  onJumpToDiagnostic: (spanStart: number) => void;
  onAddWorkspace: (ws: WorkspaceConfig) => Promise<void>;
  onCreateExam: (
    wsId: string,
    relPath: string,
    title: string,
    className: string,
    subject: string
  ) => Promise<void>;
  onChangeAiMode: (mode: AiMode) => Promise<void>;
}

export function renderWorkspaceTree(
  container: HTMLElement,
  config: StudioConfig,
  filesByWorkspace: Map<string, WorkspaceFileEntry[]>,
  activeFileId: string | null,
  onOpenFile: (absPath: string) => void,
  gitStatusByWorkspace?: Map<string, GitWorkspaceStatus>
): void {
  const frag = document.createDocumentFragment();

  if (config.workspaces.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ws-meta-path';
    empty.style.padding = '12px 8px';
    empty.textContent = 'No folders connected yet. Click "+ Folder" to add a sources folder.';
    frag.append(empty);
    container.replaceChildren(frag);
    return;
  }

  for (const ws of config.workspaces) {
    const group = document.createElement('div');
    group.className = 'ws-group';

    const wsGit = gitStatusByWorkspace?.get(ws.id);
    const gitByRel = new Map<string, string>();
    if (wsGit) {
      for (const e of wsGit.entries) gitByRel.set(e.relPath, e.status);
    }

    const header = document.createElement('div');
    header.className = 'ws-group-header';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = ws.name;
    header.append(nameSpan);
    if (wsGit?.isRepo && wsGit.entries.length > 0) {
      const cnt = document.createElement('span');
      cnt.className = 'git-tree-count';
      cnt.textContent = `${wsGit.entries.length}`;
      cnt.title = `${wsGit.entries.length} uncommitted change(s)`;
      header.append(cnt);
    }
    header.title = `Sources: ${ws.sourcesDir}\nExports: ${ws.exportsDir}`;
    group.append(header);

    const pathHint = document.createElement('div');
    pathHint.className = 'ws-meta-path';
    pathHint.textContent = ws.sourcesDir;
    group.append(pathHint);

    const entries = filesByWorkspace.get(ws.id) ?? [];
    if (entries.length === 0) {
      const none = document.createElement('div');
      none.className = 'ws-meta-path';
      none.textContent = '(no .tex files)';
      group.append(none);
    } else {
      const renderEntries = (list: WorkspaceFileEntry[], depth: number) => {
        for (const item of list) {
          const row = document.createElement('div');
          row.className = item.isDir
            ? 'tree-row tree-dir'
            : `tree-row${activeFileId === item.absPath ? ' active' : ''}`;
          row.style.paddingLeft = `${8 + depth * 12}px`;

          const icWrap = document.createElement('span');
          icWrap.innerHTML = iconHtml(item.isDir ? 'folder' : 'file');
          const lbl = document.createElement('span');
          lbl.className = 'tree-row-label';
          lbl.textContent = item.name;
          row.append(icWrap.firstElementChild!, lbl);

          if (!item.isDir) {
            const st = gitByRel.get(item.relPath);
            if (st) {
              const badge = document.createElement('span');
              badge.className = `git-tree-badge ${st}`;
              badge.textContent = st === 'untracked' ? 'U' : st[0].toUpperCase();
              badge.title = `Git: ${st}`;
              row.append(badge);
            }
            row.addEventListener('click', () => onOpenFile(item.absPath));
          }
          row.title = item.absPath;
          group.append(row);
          if (item.isDir && item.children.length > 0) {
            renderEntries(item.children, depth + 1);
          }
        }
      };
      renderEntries(entries, 0);
    }

    frag.append(group);
  }

  container.replaceChildren(frag);
}

export function renderDiagnosticsPanel(
  panel: HTMLElement,
  listEl: HTMLElement,
  countEl: HTMLElement,
  diagnostics: Diagnostic[],
  visible: boolean,
  onJump: (pos: number) => void
): void {
  countEl.textContent = String(diagnostics.length);
  panel.hidden = !visible || diagnostics.length === 0;
  if (panel.hidden) return;

  const frag = document.createDocumentFragment();
  for (const d of diagnostics) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'diag-row';

    const dot = document.createElement('span');
    dot.className = `diag-dot ${d.severity}`;
    const msg = document.createElement('span');
    msg.textContent = d.message;
    const ln = document.createElement('span');
    ln.className = 'diag-line';
    ln.textContent = `L${d.span.startLine}`;

    btn.append(dot, msg, ln);
    btn.addEventListener('click', () => onJump(d.span.start));
    frag.append(btn);
  }
  listEl.replaceChildren(frag);
}

export function openAddWorkspaceModal(
  backdrop: HTMLElement,
  onSubmit: (ws: WorkspaceConfig) => Promise<void>
): void {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <h3>Connect Teaching Folder</h3>
    <div class="modal-row">
      <label>Workspace Name</label>
      <input id="ws-name" type="text" placeholder="3G Fisica 2026/27" />
    </div>
    <div class="modal-row">
      <label>Raw Sources Folder (Git-tracked .tex files)</label>
      <div class="modal-input-group">
        <input id="ws-src" type="text" placeholder="/Users/.../verifiche-src" />
        <button type="button" id="browse-src" class="pill-btn">Browse…</button>
      </div>
    </div>
    <div class="modal-row">
      <label>PDF Exports Folder (separate, untracked)</label>
      <div class="modal-input-group">
        <input id="ws-exp" type="text" placeholder="/Users/.../PDF-stampabili" />
        <button type="button" id="browse-exp" class="pill-btn">Browse…</button>
      </div>
    </div>
    <div class="modal-row">
      <label>Default Subject</label>
      <select id="ws-subj">
        <option value="math">Matematica</option>
        <option value="physics">Fisica</option>
      </select>
    </div>
    <div class="modal-footer">
      <button type="button" id="modal-cancel" class="pill-btn">Cancel</button>
      <button type="button" id="modal-save" class="primary-btn">Add Folder</button>
    </div>
  `;

  backdrop.replaceChildren(modal);
  backdrop.hidden = false;

  const close = () => {
    backdrop.hidden = true;
    backdrop.replaceChildren();
  };

  modal.querySelector('#modal-cancel')!.addEventListener('click', close);
  modal.querySelector('#browse-src')!.addEventListener('click', async () => {
    const dir = await pickFolder('Select Sources Folder (.tex)');
    if (dir) {
      (modal.querySelector('#ws-src') as HTMLInputElement).value = dir;
      const nameInput = modal.querySelector('#ws-name') as HTMLInputElement;
      if (!nameInput.value.trim()) nameInput.value = dir.split(/[\\/]/).pop() ?? 'Workspace';
    }
  });
  modal.querySelector('#browse-exp')!.addEventListener('click', async () => {
    const dir = await pickFolder('Select PDF Exports Folder');
    if (dir) (modal.querySelector('#ws-exp') as HTMLInputElement).value = dir;
  });

  modal.querySelector('#modal-save')!.addEventListener('click', async () => {
    const name = (modal.querySelector('#ws-name') as HTMLInputElement).value.trim();
    const sourcesDir = (modal.querySelector('#ws-src') as HTMLInputElement).value.trim();
    const exportsDir =
      (modal.querySelector('#ws-exp') as HTMLInputElement).value.trim() || `${sourcesDir}/pdf`;
    const defaultSubject = (modal.querySelector('#ws-subj') as HTMLSelectElement).value;
    if (!name || !sourcesDir) return;
    const id = `ws-${Date.now().toString(36)}`;
    await onSubmit({
      id,
      name,
      sourcesDir,
      exportsDir,
      defaultSubject,
      extraStyleGuides: [],
    });
    close();
  });
}

export function openNewExamModal(
  backdrop: HTMLElement,
  workspaces: WorkspaceConfig[],
  onSubmit: (
    wsId: string,
    relPath: string,
    title: string,
    className: string,
    subject: string
  ) => Promise<void>
): void {
  if (workspaces.length === 0) return;

  const modal = document.createElement('div');
  modal.className = 'modal';
  const optionsHtml = workspaces
    .map((w) => `<option value="${w.id}">${w.name}</option>`)
    .join('');
  modal.innerHTML = `
    <h3>New fancytests Exam</h3>
    <div class="modal-row">
      <label>Workspace</label>
      <select id="nx-ws">${optionsHtml}</select>
    </div>
    <div class="modal-row">
      <label>File name (.tex)</label>
      <input id="nx-file" type="text" placeholder="3G-dinamica.tex" />
    </div>
    <div class="modal-row">
      <label>Title</label>
      <input id="nx-title" type="text" placeholder="Principi della dinamica" />
    </div>
    <div class="modal-row">
      <label>Class</label>
      <input id="nx-class" type="text" placeholder="3G" />
    </div>
    <div class="modal-row">
      <label>Subject</label>
      <select id="nx-subj">
        <option value="math">Matematica</option>
        <option value="physics">Fisica</option>
      </select>
    </div>
    <div class="modal-footer">
      <button type="button" id="modal-cancel" class="pill-btn">Cancel</button>
      <button type="button" id="modal-save" class="primary-btn">Create Exam</button>
    </div>
  `;

  backdrop.replaceChildren(modal);
  backdrop.hidden = false;

  const wsSelect = modal.querySelector('#nx-ws') as HTMLSelectElement;
  const subjSelect = modal.querySelector('#nx-subj') as HTMLSelectElement;
  const syncSubject = () => {
    const ws = workspaces.find((w) => w.id === wsSelect.value);
    if (ws) subjSelect.value = ws.defaultSubject === 'physics' ? 'physics' : 'math';
  };
  syncSubject();
  wsSelect.addEventListener('change', syncSubject);

  const close = () => {
    backdrop.hidden = true;
    backdrop.replaceChildren();
  };
  modal.querySelector('#modal-cancel')!.addEventListener('click', close);
  modal.querySelector('#modal-save')!.addEventListener('click', async () => {
    let relPath = (modal.querySelector('#nx-file') as HTMLInputElement).value.trim();
    if (!relPath) return;
    if (!relPath.endsWith('.tex')) relPath += '.tex';
    const title =
      (modal.querySelector('#nx-title') as HTMLInputElement).value.trim() || 'Verifica';
    const className =
      (modal.querySelector('#nx-class') as HTMLInputElement).value.trim() || '3A';
    await onSubmit(wsSelect.value, relPath, title, className, subjSelect.value);
    close();
  });
}

export function openSettingsModal(
  backdrop: HTMLElement,
  config: StudioConfig,
  onSaveAiMode: (mode: AiMode) => Promise<void>
): void {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <h3>Studio Settings</h3>
    <div class="modal-row">
      <label>Antigravity Connection Mode (Phase 2)</label>
      <select id="st-ai-mode">
        <option value="acp">Official agy acp (Default · Zero Terminal · Lazy-spawned)</option>
        <option value="external-mcp">External agy in Terminal (MCP-only · Zero Wrapping)</option>
      </select>
    </div>
    <div class="modal-row">
      <label>Detected fancytests Package Repo</label>
      <input type="text" value="${config.fancytestsRepoPath ?? 'Not detected'}" disabled />
    </div>
    <div class="modal-footer">
      <button type="button" id="modal-cancel" class="pill-btn">Close</button>
      <button type="button" id="modal-save" class="primary-btn">Save</button>
    </div>
  `;

  (modal.querySelector('#st-ai-mode') as HTMLSelectElement).value = config.aiMode;
  backdrop.replaceChildren(modal);
  backdrop.hidden = false;

  const close = () => {
    backdrop.hidden = true;
    backdrop.replaceChildren();
  };
  modal.querySelector('#modal-cancel')!.addEventListener('click', close);
  modal.querySelector('#modal-save')!.addEventListener('click', async () => {
    const mode = (modal.querySelector('#st-ai-mode') as HTMLSelectElement).value as AiMode;
    await onSaveAiMode(mode);
    close();
  });
}
