import { defaultKeymap, indentWithTab } from '@codemirror/commands';
import { bracketMatching, indentOnInput } from '@codemirror/language';
import { linter, lintGutter, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import * as Y from 'yjs';
import type { AiComment, AiTaskView, DocumentAst, LockView } from '../types';
import {
  concealConfigField,
  findEnclosingExercise,
  resolveActiveScopeForComment,
  setAnchoredScopeEffect,
  setAstEffect,
  setConcealEnabledEffect,
  setPreambleCollapsedEffect,
  setShowSolutionsEffect,
  stepCommentScopeEffect,
  structuralConcealField,
  toggleExerciseRevealEffect,
  viewportMathAndHighlightPlugin,
} from './conceal-plugin';
import {
  activeTasksField,
  createInlineReviewExtension,
  type InlineReviewCallbacks,
} from './inline-review';
import {
  activeLocksField,
  createTerritoryLockExtension,
} from './territory-lock';

export interface StudioEditorCallbacks extends InlineReviewCallbacks {
  onSave: () => void;
  onToggleConceal: () => void;
  onToggleSolutions: () => void;
  onCursorMove: (line: number, col: number) => void;
  onDispatchComment: (
    comment: AiComment,
    resolvedScope: { blockId: string; label: string; from: number; to: number }
  ) => void;
  onDispatchAllDrafts: () => void;
  onBlockedEdit: (lock: LockView) => void;
  onPreviewFigure: (figureId: string, from: number, to: number) => void;
}

export interface EditorTabInstance {
  yDoc: Y.Doc;
  yText: Y.Text;
  undoManager: Y.UndoManager;
  view: EditorView;
  destroy: () => void;
}

export function createStudioEditor(
  parent: HTMLElement,
  initialYjsState: Uint8Array,
  initialAst: DocumentAst,
  concealEnabled: boolean,
  showSolutions: boolean,
  onLocalYjsUpdate: (update: Uint8Array) => void,
  callbacks: StudioEditorCallbacks
): EditorTabInstance {
  const yDoc = new Y.Doc();
  if (initialYjsState.length > 0) {
    Y.applyUpdate(yDoc, initialYjsState, 'remote-init');
  }
  const yText = yDoc.getText('content');

  // Origin-isolated UndoManager: tracks ONLY human edits from y-codemirror (never 'remote-init' or 'ai:*').
  const undoManager = new Y.UndoManager(yText);

  const updateHandler = (update: Uint8Array, origin: unknown) => {
    if (origin === 'remote-init' || origin === 'remote-sync') return;
    onLocalYjsUpdate(update);
  };
  yDoc.on('update', updateHandler);

  const astLinter = linter(
    (view): CmDiagnostic[] => {
      const ast = view.state.field(concealConfigField).ast;
      if (!ast) return [];
      const len = view.state.doc.length;
      return ast.diagnostics.map((d) => {
        const from = Math.max(0, Math.min(d.span.start, len));
        const to = Math.max(from, Math.min(d.span.end, len));
        return {
          from,
          to: to === from && to < len ? to + 1 : to,
          severity: d.severity,
          message: `[${d.code}] ${d.message}`,
        };
      });
    },
    { delay: 120 }
  );

  const stepScope = (view: EditorView, delta: number): boolean => {
    const cfg = view.state.field(concealConfigField);
    const ast = cfg.ast;
    if (!ast) return false;
    const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
    const comment = ast.aiComments.find(
      (c) =>
        cursorLine >= c.commentSpan.startLine &&
        cursorLine <= c.commentSpan.endLine
    );
    if (!comment || comment.scopeChain.length <= 1) return false;
    view.dispatch({
      effects: stepCommentScopeEffect.of({
        commentId: comment.id,
        delta,
        chainLen: comment.scopeChain.length,
      }),
    });
    return true;
  };

  const dispatchCommentById = (view: EditorView, commentId?: string): boolean => {
    const cfg = view.state.field(concealConfigField);
    const ast = cfg.ast;
    if (!ast || ast.aiComments.length === 0) return false;
    let comment: AiComment | undefined;
    if (commentId) {
      comment = ast.aiComments.find((c) => c.id === commentId);
    } else {
      const cursorLine = view.state.doc.lineAt(view.state.selection.main.head).number;
      comment =
        ast.aiComments.find(
          (c) => cursorLine >= c.commentSpan.startLine && cursorLine <= c.commentSpan.endLine
        ) ?? ast.aiComments[0];
    }
    if (!comment) return false;
    const scope = resolveActiveScopeForComment(comment, cfg, view.state.doc.length);
    const targetBlockId =
      comment.scopeChain[scope.stepIndex]?.blockId ?? comment.defaultTarget.blockId;
    callbacks.onDispatchComment(comment, {
      blockId: targetBlockId,
      label: scope.label,
      from: scope.from,
      to: scope.to,
    });
    return true;
  };

  const acceptActiveReview = (view: EditorView): boolean => {
    const tasks: AiTaskView[] = view.state.field(activeTasksField);
    const ready = tasks.filter((t) => t.state === 'review-ready' && t.revisions.length > 0);
    if (ready.length === 0) return false;
    const pos = view.state.selection.main.head;
    const target =
      ready.find((t) => pos >= t.commentFrom && pos <= t.to) ?? ready[ready.length - 1];
    callbacks.onAccept(target.taskId, null, target.stale);
    return true;
  };

  const takeoverOnEsc = (view: EditorView): boolean => {
    const locks = view.state.field(activeLocksField);
    if (locks.length === 0) return false;
    const pos = view.state.selection.main.head;
    const overlapping = locks.find((l) => pos >= l.from && pos <= l.to) ?? locks[0];
    callbacks.onTakeOver(overlapping.taskId);
    return true;
  };

  const anchorCommentOnSelection = (view: EditorView): boolean => {
    const sel = view.state.selection.main;
    const startLine = view.state.doc.lineAt(sel.from);
    const indent = startLine.text.match(/^(\s*)/)?.[1] ?? '';
    const prefix = `${indent}% @ai `;
    const insertText = `${prefix}\n`;
    const anchorFrom = sel.from + insertText.length;
    const anchorTo = sel.to + insertText.length;

    const cfg = view.state.field(concealConfigField);
    const nextId = `ai-${(cfg.ast?.aiComments.length ?? 0) + 1}`;

    view.dispatch({
      changes: { from: startLine.from, insert: insertText },
      selection: { anchor: startLine.from + prefix.length },
      effects:
        sel.to > sel.from
          ? setAnchoredScopeEffect.of({
              commentId: nextId,
              from: anchorFrom,
              to: anchorTo,
            })
          : undefined,
    });
    return true;
  };

  const state = EditorState.create({
    doc: yText.toString(),
    extensions: [
      lineNumbers(),
      lintGutter(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightSelectionMatches(),
      EditorView.lineWrapping,
      concealConfigField,
      structuralConcealField,
      viewportMathAndHighlightPlugin,
      createTerritoryLockExtension({
        onBlockedEdit: callbacks.onBlockedEdit,
        onTakeOver: callbacks.onTakeOver,
      }),
      createInlineReviewExtension({
        onAccept: callbacks.onAccept,
        onFollowUp: callbacks.onFollowUp,
        onReject: callbacks.onReject,
        onTakeOver: callbacks.onTakeOver,
        onSelectRevision: callbacks.onSelectRevision,
        onRetry: callbacks.onRetry,
      }),
      astLinter,
      yCollab(yText, null, { undoManager }),
      keymap.of([
        ...yUndoManagerKeymap,
        ...defaultKeymap,
        ...searchKeymap,
        indentWithTab,
        {
          key: 'Mod-s',
          run: () => {
            callbacks.onSave();
            return true;
          },
        },
        {
          key: 'Mod-e',
          run: () => {
            callbacks.onToggleConceal();
            return true;
          },
        },
        {
          key: 'Alt-e',
          run: (view) => {
            const ast = view.state.field(concealConfigField).ast;
            const ex = findEnclosingExercise(ast, view.state.selection.main.head);
            if (!ex) return false;
            view.dispatch({ effects: toggleExerciseRevealEffect.of(ex.id) });
            return true;
          },
        },
        {
          key: 'Mod-Shift-s',
          run: () => {
            callbacks.onToggleSolutions();
            return true;
          },
        },
        {
          key: 'Mod-Enter',
          run: (view) => dispatchCommentById(view),
        },
        {
          key: 'Mod-Shift-Enter',
          run: () => {
            callbacks.onDispatchAllDrafts();
            return true;
          },
        },
        {
          key: 'Mod-y',
          run: (view) => acceptActiveReview(view),
        },
        {
          key: 'Escape',
          run: (view) => takeoverOnEsc(view),
        },
        {
          key: 'Alt-ArrowUp',
          run: (view) => stepScope(view, 1),
        },
        {
          key: 'Alt-ArrowDown',
          run: (view) => stepScope(view, -1),
        },
        {
          key: 'Mod-k',
          run: (view) => anchorCommentOnSelection(view),
        },
      ]),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet || update.docChanged) {
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          callbacks.onCursorMove(line.number, head - line.from + 1);
        }
      }),
    ],
  });

  const view = new EditorView({ state, parent });

  // Handle widget button CustomEvents (`Run ⌘↵` on % @ai chip and `Preview` on TikZ/ftplot chips)
  const onDispatchEv = (e: Event) => {
    const detail = (e as CustomEvent<{ commentId?: string }>).detail;
    dispatchCommentById(view, detail?.commentId);
  };
  const onPreviewFigEv = (e: Event) => {
    const detail = (e as CustomEvent<{ figureId: string; from: number; to: number }>).detail;
    if (detail) callbacks.onPreviewFigure(detail.figureId, detail.from, detail.to);
  };
  view.dom.addEventListener('ft-dispatch-ai', onDispatchEv);
  view.dom.addEventListener('ft-preview-figure', onPreviewFigEv);

  view.dispatch({
    effects: [
      setAstEffect.of(initialAst),
      setConcealEnabledEffect.of(concealEnabled),
      setShowSolutionsEffect.of(showSolutions),
      setPreambleCollapsedEffect.of(true),
    ],
  });

  return {
    yDoc,
    yText,
    undoManager,
    view,
    destroy: () => {
      view.dom.removeEventListener('ft-dispatch-ai', onDispatchEv);
      view.dom.removeEventListener('ft-preview-figure', onPreviewFigEv);
      yDoc.off('update', updateHandler);
      undoManager.destroy();
      view.destroy();
      yDoc.destroy();
    },
  };
}
