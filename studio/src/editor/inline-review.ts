import { Range, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { iconHtml } from '../icons';
import type { AiTaskView } from '../types';

export const setTasksEffect = StateEffect.define<AiTaskView[]>();

export interface InlineReviewCallbacks {
  onAccept: (taskId: string, customTex: string | null, allowStale: boolean) => void;
  onFollowUp: (taskId: string, reply: string) => void;
  onReject: (taskId: string) => void;
  onTakeOver: (taskId: string) => void;
  onSelectRevision: (taskId: string, index: number) => void;
  onRetry: (task: AiTaskView) => void;
}

export const activeTasksField = StateField.define<AiTaskView[]>({
  create: () => [],
  update(tasks, tr) {
    let next = tasks;
    if (tr.docChanged && next.length > 0) {
      next = next.map((t) => ({
        ...t,
        from: tr.changes.mapPos(t.from, 1),
        to: tr.changes.mapPos(t.to, -1),
        commentFrom: tr.changes.mapPos(t.commentFrom, 1),
        commentTo: tr.changes.mapPos(t.commentTo, -1),
      }));
    }
    for (const eff of tr.effects) {
      if (eff.is(setTasksEffect)) next = eff.value;
    }
    return next;
  },
});

class InlineReviewCardWidget extends WidgetType {
  constructor(
    private readonly task: AiTaskView,
    private readonly cb: InlineReviewCallbacks
  ) {
    super();
  }

  eq(other: InlineReviewCardWidget): boolean {
    return (
      other.task.taskId === this.task.taskId &&
      other.task.state === this.task.state &&
      other.task.updatedAtMs === this.task.updatedAtMs &&
      other.task.activeRevision === this.task.activeRevision &&
      other.task.stale === this.task.stale &&
      other.task.streamingText === this.task.streamingText &&
      other.task.revisions.length === this.task.revisions.length &&
      other.task.messages.length === this.task.messages.length
    );
  }

  toDOM(): HTMLElement {
    const t = this.task;
    const card = document.createElement('div');
    card.className = `ft-review-card state-${t.state}`;
    card.dataset.taskId = t.taskId;

    // Header bar
    const head = document.createElement('div');
    head.className = 'ft-review-head';

    const title = document.createElement('span');
    title.className = 'ft-review-title';
    const stateLabel =
      t.state === 'ai-working'
        ? 'AI Working…'
        : t.state === 'queued'
        ? 'Queued (External MCP)'
        : t.state === 'review-ready'
        ? 'Review Ready'
        : t.state === 'error'
        ? 'Error'
        : t.state;
    title.innerHTML = `<strong>${escapeHtml(t.blockLabel)}</strong> <span class="ft-review-badge ${t.state}">${stateLabel}</span>`;
    head.append(title);

    // Revision stepper (v1 / v2 / ...) when multiple follow-up revisions exist
    if (t.revisions.length > 1) {
      const stepper = document.createElement('div');
      stepper.className = 'ft-rev-stepper';
      t.revisions.forEach((rev, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `ft-rev-btn${idx === t.activeRevision ? ' active' : ''}`;
        b.textContent = `v${rev.version}`;
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          this.cb.onSelectRevision(t.taskId, idx);
        });
        stepper.append(b);
      });
      head.append(stepper);
    }

    card.append(head);

    // Stale warning banner if user edited inside locked region after proposal
    if (t.stale) {
      const staleBar = document.createElement('div');
      staleBar.className = 'ft-review-stale';
      staleBar.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px">${iconHtml('warn')}<span>Region modified since proposal — review before applying.</span></span>`;
      const rebaseBtn = document.createElement('button');
      rebaseBtn.type = 'button';
      rebaseBtn.className = 'mini-btn';
      rebaseBtn.textContent = 'Rebase via AI';
      rebaseBtn.addEventListener('click', () => {
        this.cb.onFollowUp(
          t.taskId,
          'The region was edited manually; please rebase your proposal onto the latest text.'
        );
      });
      staleBar.append(rebaseBtn);
      card.append(staleBar);
    }

    // Error banner
    if (t.state === 'error' && t.errorMessage) {
      const errBox = document.createElement('div');
      errBox.className = 'ft-review-error';
      errBox.textContent = t.errorMessage;
      card.append(errBox);
    }

    // AI rationale / streaming output
    const activeRev = t.revisions[t.activeRevision] ?? null;
    const latestAssistant = [...t.messages].reverse().find((m) => m.role === 'assistant');
    const bodyText =
      t.state === 'ai-working'
        ? t.streamingText || 'Thinking and inspecting fancytests rules…'
        : activeRev?.explanation || latestAssistant?.text || '';

    if (bodyText) {
      const msgEl = document.createElement('div');
      msgEl.className = 'ft-review-body';
      msgEl.textContent = bodyText;
      card.append(msgEl);
    }

    // Warnings attached by AI
    if (activeRev && activeRev.warnings.length > 0) {
      const warnList = document.createElement('div');
      warnList.className = 'ft-review-warnings';
      warnList.innerHTML = `${iconHtml('warn')} <span>${escapeHtml(activeRev.warnings.join(' · '))}</span>`;
      card.append(warnList);
    }

    // Inline red/green hunk diff
    let editArea: HTMLTextAreaElement | null = null;
    if (activeRev && activeRev.hunks.length > 0) {
      const diffBox = document.createElement('div');
      diffBox.className = 'ft-diff-box';
      for (const h of activeRev.hunks) {
        const row = document.createElement('div');
        row.className = `ft-diff-line ${h.kind}`;
        const prefix = h.kind === 'add' ? '+' : h.kind === 'remove' ? '−' : ' ';
        row.textContent = `${prefix} ${h.text}`;
        diffBox.append(row);
      }
      card.append(diffBox);

      // Collapsible "Edit & Accept" textarea
      editArea = document.createElement('textarea');
      editArea.className = 'ft-review-editarea';
      editArea.value = activeRev.replacementTex;
      editArea.rows = Math.min(12, Math.max(4, activeRev.replacementTex.split('\n').length + 1));
      editArea.hidden = true;
      card.append(editArea);
    }

    // Collapsible inline "[Follow up]" reply input
    const followForm = document.createElement('form');
    followForm.className = 'ft-followup-form';
    followForm.hidden = true;
    const followInput = document.createElement('input');
    followInput.type = 'text';
    followInput.placeholder = 'Ask AI to refine (e.g. lower angle to 25° or adjust distractors)…';
    const followSend = document.createElement('button');
    followSend.type = 'submit';
    followSend.className = 'primary-btn';
    followSend.textContent = 'Send';
    followForm.append(followInput, followSend);
    followForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = followInput.value.trim();
      if (!val) return;
      followInput.value = '';
      followForm.hidden = true;
      this.cb.onFollowUp(t.taskId, val);
    });
    card.append(followForm);

    // Action bar
    const actions = document.createElement('div');
    actions.className = 'ft-review-actions';

    if (t.state === 'ai-working' || t.state === 'queued') {
      const takeBtn = document.createElement('button');
      takeBtn.type = 'button';
      takeBtn.className = 'mini-btn danger';
      takeBtn.innerHTML = `${iconHtml('stop')}<span>Take Over (Esc)</span>`;
      takeBtn.addEventListener('click', () => this.cb.onTakeOver(t.taskId));
      actions.append(takeBtn);
    } else if (t.state === 'error') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'primary-btn';
      retryBtn.innerHTML = `${iconHtml('refresh')}<span>Retry</span>`;
      retryBtn.addEventListener('click', () => this.cb.onRetry(t));
      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'mini-btn';
      dismissBtn.textContent = 'Dismiss';
      dismissBtn.addEventListener('click', () => this.cb.onReject(t.taskId));
      actions.append(retryBtn, dismissBtn);
    } else if (t.state === 'review-ready') {
      if (activeRev) {
        const acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.className = 'primary-btn accept-btn';
        acceptBtn.innerHTML = `${iconHtml('check')}<span>${t.stale ? 'Apply Anyway' : 'Accept (⌘Y)'}</span>`;
        acceptBtn.addEventListener('click', () => {
          const custom = editArea && !editArea.hidden ? editArea.value : null;
          this.cb.onAccept(t.taskId, custom, t.stale);
        });
        actions.append(acceptBtn);

        if (editArea) {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'mini-btn';
          editBtn.innerHTML = `${iconHtml('code')}<span>Edit & Accept</span>`;
          editBtn.addEventListener('click', () => {
            editArea!.hidden = !editArea!.hidden;
            if (!editArea!.hidden) editArea!.focus();
          });
          actions.append(editBtn);
        }
      }

      const followBtn = document.createElement('button');
      followBtn.type = 'button';
      followBtn.className = 'mini-btn';
      followBtn.innerHTML = `${iconHtml('reply')}<span>Follow up</span>`;
      followBtn.addEventListener('click', () => {
        followForm.hidden = !followForm.hidden;
        if (!followForm.hidden) followInput.focus();
      });
      actions.append(followBtn);

      const rejectBtn = document.createElement('button');
      rejectBtn.type = 'button';
      rejectBtn.className = 'mini-btn';
      rejectBtn.innerHTML = `${iconHtml('close')}<span>${activeRev ? 'Reject' : 'Dismiss'}</span>`;
      rejectBtn.addEventListener('click', () => this.cb.onReject(t.taskId));
      actions.append(rejectBtn);
    }

    card.append(actions);
    return card;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch)
  );
}

export function createInlineReviewExtension(callbacks: InlineReviewCallbacks) {
  const reviewDecosField = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(decos, tr) {
      if (!tr.docChanged && !tr.effects.some((e) => e.is(setTasksEffect))) {
        return decos;
      }
      const tasks = tr.state.field(activeTasksField);
      const visible = tasks.filter((t) =>
        ['queued', 'ai-working', 'review-ready', 'error'].includes(t.state)
      );
      if (visible.length === 0) return Decoration.none;

      const doc = tr.state.doc;
      const docLen = doc.length;
      const ranges: Range<Decoration>[] = [];

      for (const t of visible) {
        const anchorPos = Math.max(0, Math.min(t.commentTo || t.from, docLen));
        const line = doc.lineAt(anchorPos);
        ranges.push(
          Decoration.widget({
            widget: new InlineReviewCardWidget(t, callbacks),
            block: true,
            side: 1,
          }).range(line.to)
        );
      }

      return Decoration.set(ranges, true);
    },
    provide: (f) => EditorView.decorations.from(f),
  });

  return [activeTasksField, reviewDecosField];
}
