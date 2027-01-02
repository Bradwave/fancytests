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

  // 1. Runtime & Model Controls Card
  const statusCard = document.createElement('div');
  statusCard.className = 'drawer-card';
  const statusRow = document.createElement('div');
  statusRow.className = 'drawer-row-between';

  const statusPill = document.createElement('span');
  statusPill.className = `status-pill${acpStatus.running ? '' : ' muted'}`;
  statusPill.textContent =
    aiMode === 'external-mcp'
      ? 'External agy (MCP-only)'
      : acpStatus.running
      ? 'ACP Connected'
      : 'ACP Idle · 0 MB RAM';
  statusRow.append(statusPill);

  if (aiMode === 'acp' && acpStatus.running) {
    const reapBtn = document.createElement('button');
    reapBtn.type = 'button';
    reapBtn.className = 'mini-btn';
    reapBtn.title = 'Terminate idle agy process now to drop AI RAM to 0 MB (session resumes automatically next turn)';
    reapBtn.innerHTML = `${iconHtml('stop')}<span>Sleep Now</span>`;
    reapBtn.addEventListener('click', () => cb.onReapAcp());
    statusRow.append(reapBtn);
  }
  statusCard.append(statusRow);

  if (aiMode === 'acp') {
    const controls = document.createElement('div');
    controls.className = 'drawer-controls-grid';

    const modelWrap = document.createElement('label');
    modelWrap.className = 'drawer-field';
    modelWrap.innerHTML = '<span>Model</span>';
    const modelSel = document.createElement('select');
    const models = acpStatus.availableModels.length
      ? acpStatus.availableModels
      : ['default', 'gemini-pro', 'gemini-flash'];
    for (const m of models) {
      const o = document.createElement('option');
      o.value = m;
      o.textContent = m;
      if ((acpStatus.model ?? 'default') === m) o.selected = true;
      modelSel.append(o);
    }
    modelSel.addEventListener('change', () => cb.onSetAcpConfig('model', modelSel.value));
    modelWrap.append(modelSel);

    const effortWrap = document.createElement('label');
    effortWrap.className = 'drawer-field';
    effortWrap.innerHTML = '<span>Thinking</span>';
    const effortSel = document.createElement('select');
    for (const lvl of ['low', 'medium', 'high']) {
      const o = document.createElement('option');
      o.value = lvl;
      o.textContent = lvl;
      if ((acpStatus.thoughtLevel ?? 'medium') === lvl) o.selected = true;
      effortSel.append(o);
    }
    effortSel.addEventListener('change', () =>
      cb.onSetAcpConfig('thought_level', effortSel.value)
    );
    effortWrap.append(effortSel);

    controls.append(modelWrap, effortWrap);
    statusCard.append(controls);
  } else if (mcpInfo) {
    const extInfo = document.createElement('div');
    extInfo.className = 'drawer-ext-mcp';
    extInfo.innerHTML = `
      <div class="drawer-muted">Studio does not spawn <code>agy</code>. Connect your interactive terminal via <code>studio-bridge</code>:</div>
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
      trigBtn.style.marginTop = '6px';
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

      // Show conversation messages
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
