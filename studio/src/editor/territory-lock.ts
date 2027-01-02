import {
  EditorState,
  Range,
  StateEffect,
  StateField,
  Transaction,
} from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { iconHtml } from '../icons';
import type { LockView } from '../types';

export const setLocksEffect = StateEffect.define<LockView[]>();

export interface TerritoryLockCallbacks {
  onBlockedEdit: (lock: LockView) => void;
  onTakeOver: (taskId: string) => void;
}

export const activeLocksField = StateField.define<LockView[]>({
  create: () => [],
  update(locks, tr) {
    let next = locks;
    // Remap lock bounds optimistically through local CM6 ChangeSet so highlight never lags by even 1 frame
    if (tr.docChanged && next.length > 0) {
      next = next.map((l) => ({
        ...l,
        from: tr.changes.mapPos(l.from, 1),
        to: tr.changes.mapPos(l.to, -1),
      }));
    }
    for (const eff of tr.effects) {
      if (eff.is(setLocksEffect)) next = eff.value;
    }
    return next;
  },
});

class LockHeaderWidget extends WidgetType {
  constructor(
    private readonly lock: LockView,
    private readonly onTakeOver: (taskId: string) => void
  ) {
    super();
  }
  eq(other: LockHeaderWidget): boolean {
    return (
      other.lock.lockId === this.lock.lockId &&
      other.lock.blockLabel === this.lock.blockLabel
    );
  }
  toDOM(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'ft-lock-banner';
    const label = document.createElement('span');
    label.className = 'ft-lock-banner-label';
    label.innerHTML = `${iconHtml('lock')}<span>AI territory: ${this.lock.blockLabel} · Soft-locked while reviewing</span>`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ft-lock-takeover-btn';
    btn.innerHTML = `${iconHtml('stop')}<span>Take Over (Esc)</span>`;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onTakeOver(this.lock.taskId);
    });

    bar.append(label, btn);
    return bar;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

export function createTerritoryLockExtension(callbacks: TerritoryLockCallbacks) {
  const lockDecorationsField = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(decos, tr) {
      if (!tr.docChanged && !tr.effects.some((e) => e.is(setLocksEffect))) {
        return decos;
      }
      const locks = tr.state.field(activeLocksField);
      if (locks.length === 0) return Decoration.none;

      const doc = tr.state.doc;
      const docLen = doc.length;
      const ranges: Range<Decoration>[] = [];

      for (const lock of locks) {
        const from = Math.max(0, Math.min(lock.from, docLen));
        const to = Math.max(from, Math.min(lock.to, docLen));
        if (to <= from) continue;

        const startLine = doc.lineAt(from);
        const endLine = doc.lineAt(Math.max(from, to - 1));

        ranges.push(
          Decoration.widget({
            widget: new LockHeaderWidget(lock, callbacks.onTakeOver),
            block: true,
            side: -1,
          }).range(startLine.from)
        );

        for (let ln = startLine.number; ln <= endLine.number && ln <= doc.lines; ln++) {
          ranges.push(Decoration.line({ class: 'ft-lock-line' }).range(doc.line(ln).from));
        }
      }
      return Decoration.set(ranges, true);
    },
    provide: (f) => EditorView.decorations.from(f),
  });

  // Soft-lock guard: intercepts accidental human edits overlapping a locked AI span
  // while leaving every other region of the document 100% fluid and editable!
  const softLockFilter = EditorState.transactionFilter.of((tr: Transaction) => {
    if (!tr.docChanged) return tr;
    // Allow remote/AI/Yjs sync transactions through
    if (!tr.isUserEvent('input') && !tr.isUserEvent('delete') && !tr.isUserEvent('move')) {
      return tr;
    }
    const locks = tr.startState.field(activeLocksField);
    if (locks.length === 0) return tr;

    let blockedLock: LockView | null = null;
    tr.changes.iterChangedRanges((fromA, toA) => {
      if (blockedLock) return;
      for (const lock of locks) {
        if (fromA < lock.to && toA > lock.from) {
          blockedLock = lock;
          break;
        }
        // Also guard point insertions strictly inside a locked span
        if (fromA === toA && fromA > lock.from && fromA < lock.to) {
          blockedLock = lock;
          break;
        }
      }
    });

    if (blockedLock) {
      callbacks.onBlockedEdit(blockedLock);
      return [];
    }
    return tr;
  });

  return [activeLocksField, lockDecorationsField, softLockFilter];
}
