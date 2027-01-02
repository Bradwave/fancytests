import { iconHtml } from '../icons';
import type {
  AcpRuntimeStatus,
  AiMode,
  AiTaskView,
  McpServerInfo,
  RevertAiRecord,
} from '../types';

export interface AiDrawerCallbacks {
  onJumpToTask: (task: AiTaskView) => void;
  onAccept: (taskId: string, customTex: string | null, allowStale: boolean) => void;
  onFollowUp: (taskId: string, reply: string) => void;
  onReject: (taskId: string) => void;
  onTakeOver: (taskId: string) => void;
  onDispatchAllDrafts: () => void;
  onConnectAcp: () => void;
  onChangeAiMode: (mode: AiMode) => void;
  onSetAcpConfig: (configId: string, value: string) => void;
  onReapAcp: () => void;
  onRevertLastAi: (record: RevertAiRecord) => void;
}

export function renderAiDrawer(
  container: HTMLElement,
  aiMode: AiMode,
  acpStatus: AcpRuntimeStatus,
  mcpInfo: McpServerInfo | null,
  tasks: AiTaskView[],
  draftCount: number,
  lastRevert: RevertAiRecord | null,
  externalTrigger: string | null,
  cb: AiDrawerCallbacks
): void {
  const frag = document.createDocumentFragment();

  // 1. Official Antigravity Connection & Live Account Model Controls
  const statusCard = document.createElement('div');
  statusCard.className = 'drawer-card';

  // Connection mode switcher (`agy acp` | `Terminal MCP`)
  const modeRow = document.createElement('div');
  modeRow.className = 'drawer-row-between';

  const modeChoice = document.createElement('div');
  modeChoice.className = 'choice';
  modeChoice.setAttribute('role', 'group');
  modeChoice.setAttribute('aria-label', 'Antigravity connection mode');

  const acpBtn = document.createElement('button');
  acpBtn.type = 'button';
  acpBtn.className = 'btn';
  acpBtn.setAttribute('aria-pressed', String(aiMode === 'acp'));
  acpBtn.textContent = 'agy acp';
  acpBtn.title = 'Official Antigravity Agent Client Protocol server (lazy-spawned, 0 MB idle)';
  acpBtn.addEventListener('click', () => {
    if (aiMode !== 'acp') cb.onChangeAiMode('acp');
  });

  const extBtn = document.createElement('button');
  extBtn.type = 'button';
  extBtn.className = 'btn';
  extBtn.setAttribute('aria-pressed', String(aiMode === 'external-mcp'));
  extBtn.textContent = 'Terminal MCP';
  extBtn.title = 'Run agy yourself in Terminal and pick models via /model (Studio never spawns agy)';
  extBtn.addEventListener('click', () => {
    if (aiMode !== 'external-mcp') cb.onChangeAiMode('external-mcp');
  });

  modeChoice.append(acpBtn, extBtn);

  const statusPill = document.createElement('span');
  statusPill.className = `status-pill${aiMode === 'acp' && acpStatus.running ? '' : ' muted'}`;
  statusPill.textContent =
    aiMode === 'external-mcp'
      ? 'MCP ONLY'
      : acpStatus.running
      ? 'CONNECTED'
      : 'IDLE · 0 MB';

  modeRow.append(modeChoice, statusPill);
  statusCard.append(modeRow);

  if (aiMode === 'acp') {
    if (!acpStatus.running || acpStatus.availableModels.length === 0) {
      // Lazy 0 MB state: never invent fake hardcoded models — connect to official `agy acp` to read account catalog!
      const connectBox = document.createElement('div');
      connectBox.className = 'drawer-connect-box';

      const note = document.createElement('div');
      note.className = 'drawer-muted';
      note.innerHTML =
        'Models (<strong>Gemini Neon</strong>, <strong>Helium</strong>, <strong>Carbon</strong>, <strong>Orchestrator</strong>, …) are loaded directly from your signed-in <code>agy</code> account.';
      connectBox.append(note);

      const connectBtn = document.createElement('button');
      connectBtn.type = 'button';
      connectBtn.className = 'mini-btn';
      connectBtn.id = 'ai-connect-btn';
      connectBtn.innerHTML = `${iconHtml('refresh')}<span>Connect &amp; Load Account Models</span>`;
      connectBtn.addEventListener('click', () => cb.onConnectAcp());
      connectBox.append(connectBtn);

      statusCard.append(connectBox);
    } else {
      const controls = document.createElement('div');
      controls.className =
        acpStatus.availableThoughtLevels.length > 0
          ? 'drawer-controls-grid'
          : 'drawer-controls-single';

      const modelWrap = document.createElement('label');
      modelWrap.className = 'drawer-field';
      modelWrap.innerHTML = '<span>Model (from agy account)</span>';
      const modelSel = document.createElement('select');
      modelSel.id = 'ai-model-select';
      for (const opt of acpStatus.availableModels) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (acpStatus.model === opt.value) o.selected = true;
        modelSel.append(o);
      }
      modelSel.addEventListener('change', () => cb.onSetAcpConfig('model', modelSel.value));
      modelWrap.append(modelSel);
      controls.append(modelWrap);

      if (acpStatus.availableThoughtLevels.length > 0) {
        const effortWrap = document.createElement('label');
        effortWrap.className = 'drawer-field';
        effortWrap.innerHTML = '<span>Thinking</span>';
        const effortSel = document.createElement('select');
        effortSel.id = 'ai-effort-select';
        for (const opt of acpStatus.availableThoughtLevels) {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = opt.label;
          if (acpStatus.thoughtLevel === opt.value) o.selected = true;
          effortSel.append(o);
        }
        effortSel.addEventListener('change', () =>
          cb.onSetAcpConfig('thought_level', effortSel.value)
        );
        effortWrap.append(effortSel);
        controls.append(effortWrap);
      }
      statusCard.append(controls);

      const footRow = document.createElement('div');
      footRow.className = 'drawer-row-between';
      const hint = document.createElement('span');
      hint.className = 'drawer-safety-note';
      hint.textContent = 'Official agy acp · auto-sleeps after 5m idle';
      const reapBtn = document.createElement('button');
      reapBtn.type = 'button';
      reapBtn.className = 'mini-btn';
      reapBtn.title = 'Stop idle agy process now to drop AI RAM to 0 MB (resumes cleanly on next prompt)';
      reapBtn.innerHTML = `${iconHtml('stop')}<span>Sleep</span>`;
      reapBtn.addEventListener('click', () => cb.onReapAcp());
      footRow.append(hint, reapBtn);
      statusCard.append(footRow);
    }
  } else if (mcpInfo) {
    const extInfo = document.createElement('div');
    extInfo.className = 'drawer-ext-mcp';
    extInfo.innerHTML = `
      <div class="drawer-muted">Studio does not launch <code>agy</code>. Run <code>agy</code> in your own terminal, pick any model with <code>/model</code>, and attach <code>studio-bridge</code>:</div>
      <code class="drawer-code-line">${escapeHtml(mcpInfo.url)}</code>
    `;
    const copyCfgBtn = document.createElement('button');
    copyCfgBtn.type = 'button';
    copyCfgBtn.className = 'mini-btn';
    const copyCfgDefault = `${iconHtml('copy')}<span>Copy mcp_config.json snippet</span>`;
    copyCfgBtn.innerHTML = copyCfgDefault;
    copyCfgBtn.addEventListener('click', () => {
      void navigator.clipboard?.writeText(mcpInfo.configSnippet);
      copyCfgBtn.innerHTML = `${iconHtml('check')}<span>Copied</span>`;
      setTimeout(() => (copyCfgBtn.innerHTML = copyCfgDefault), 1400);
    });
    extInfo.append(copyCfgBtn);

    if (externalTrigger) {
      const trigBtn = document.createElement('button');
      trigBtn.type = 'button';
      trigBtn.className = 'primary-btn';
      trigBtn.style.marginTop = '4px';
      const trigDefault = `${iconHtml('copy')}<span>Copy Trigger for Terminal agy</span>`;
      trigBtn.innerHTML = trigDefault;
      trigBtn.addEventListener('click', () => {
        void navigator.clipboard?.writeText(externalTrigger);
        trigBtn.innerHTML = `${iconHtml('check')}<span>Copied trigger</span>`;
        setTimeout(() => (trigBtn.innerHTML = trigDefault), 1400);
      });
      extInfo.append(trigBtn);
    }
    statusCard.append(extInfo);
  }
  frag.append(statusCard);

  // 2. Quick Actions (Dispatch Drafts + Atomic Revert Last AI Edit)
  const actionBar = document.createElement('div');
  actionBar.className = 'drawer-quick-actions';

  const dispatchAllBtn = document.createElement('button');
  dispatchAllBtn.type = 'button';
  dispatchAllBtn.className = 'primary-btn';
  dispatchAllBtn.disabled = draftCount === 0;
  dispatchAllBtn.innerHTML =
    draftCount > 0
      ? `${iconHtml('play')}<span>Run ${draftCount} % @ai draft${draftCount > 1 ? 's' : ''} (⌘⇧↵)</span>`
      : `${iconHtml('play')}<span>No % @ai drafts</span>`;
  dispatchAllBtn.addEventListener('click', () => cb.onDispatchAllDrafts());
  actionBar.append(dispatchAllBtn);

  if (lastRevert) {
    const revBtn = document.createElement('button');
    revBtn.type = 'button';
    revBtn.className = 'mini-btn';
    revBtn.innerHTML = `${iconHtml('undo')}<span>Revert AI (${escapeHtml(lastRevert.blockLabel)})</span>`;
    revBtn.title = 'Atomically revert the last accepted AI patch without disturbing human undo history';
    revBtn.addEventListener('click', () => cb.onRevertLastAi(lastRevert));
    actionBar.append(revBtn);
  }
  frag.append(actionBar);

  // 3. Thread List
  const listHeader = document.createElement('div');
  listHeader.className = 'drawer-section-title';
  listHeader.textContent = `AI THREADS (${tasks.length})`;
  frag.append(listHeader);

  if (tasks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'drawer-empty';
    empty.innerHTML = `Type <code>% @ai ...</code> above any exercise or item and press <kbd>⌘↵</kbd> to start a conflict-free co-editing thread.`;
    frag.append(empty);
  } else {
    for (const t of [...tasks].reverse()) {
      const card = document.createElement('div');
      card.className = `drawer-thread-card state-${t.state}`;

      const top = document.createElement('div');
      top.className = 'drawer-row-between';
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'drawer-link-btn';
      titleBtn.textContent = `${t.blockLabel}`;
      titleBtn.addEventListener('click', () => cb.onJumpToTask(t));

      const badge = document.createElement('span');
      badge.className = `ft-review-badge ${t.state}`;
      badge.textContent = t.state;
      top.append(titleBtn, badge);
      card.append(top);

      for (const msg of t.messages) {
        const m = document.createElement('div');
        m.className = `drawer-msg ${msg.role}`;
        m.textContent = msg.text;
        card.append(m);
      }

      if (t.state === 'ai-working' && t.streamingText) {
        const st = document.createElement('div');
        st.className = 'drawer-msg assistant streaming';
        st.textContent = t.streamingText;
        card.append(st);
      }

      if (t.state === 'review-ready' || t.state === 'ai-working') {
        const row = document.createElement('div');
        row.className = 'drawer-thread-actions';
        if (t.state === 'review-ready' && t.revisions.length > 0) {
          const acc = document.createElement('button');
          acc.type = 'button';
          acc.className = 'primary-btn accept-btn';
          acc.innerHTML = `${iconHtml('check')}<span>Accept</span>`;
          acc.addEventListener('click', () => cb.onAccept(t.taskId, null, t.stale));
          row.append(acc);
        }
        if (t.state === 'review-ready') {
          const rej = document.createElement('button');
          rej.type = 'button';
          rej.className = 'mini-btn';
          rej.innerHTML = `${iconHtml('close')}<span>Reject</span>`;
          rej.addEventListener('click', () => cb.onReject(t.taskId));
          row.append(rej);
        }
        if (t.state === 'ai-working') {
          const take = document.createElement('button');
          take.type = 'button';
          take.className = 'mini-btn danger';
          take.innerHTML = `${iconHtml('stop')}<span>Take Over</span>`;
          take.addEventListener('click', () => cb.onTakeOver(t.taskId));
          row.append(take);
        }
        card.append(row);
      }

      frag.append(card);
    }
  }

  container.replaceChildren(frag);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch)
  );
}
