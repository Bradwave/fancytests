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
import type { DocumentAst } from '../types';
import {
  concealConfigField,
  setAnchoredScopeEffect,
  setAstEffect,
  setConcealEnabledEffect,
  setPreambleCollapsedEffect,
  setShowSolutionsEffect,
  stepCommentScopeEffect,
  structuralConcealField,
  viewportMathAndHighlightPlugin,
} from './conceal-plugin';

export interface StudioEditorCallbacks {
  onSave: () => void;
  onToggleConceal: () => void;
  onToggleSolutions: () => void;
  onCursorMove: (line: number, col: number) => void;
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

  // Forward local human updates to Rust `yrs` authority (excluding remote-applied updates).
  const updateHandler = (update: Uint8Array, origin: unknown) => {
    if (origin === 'remote-init' || origin === 'remote-sync') return;
    onLocalYjsUpdate(update);
  };
  yDoc.on('update', updateHandler);

  // Linter sourced directly from Rust DocumentAst diagnostics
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

  // Step active `% @ai` scope up/down with Alt+ArrowUp / Alt+ArrowDown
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

  // Cmd+K: insert `% @ai ` above current selection anchored to that exact Yjs/ChangeSet range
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
          key: 'Mod-Shift-s',
          run: () => {
            callbacks.onToggleSolutions();
            return true;
          },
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
      yDoc.off('update', updateHandler);
      undoManager.destroy();
      view.destroy();
      yDoc.destroy();
    },
  };
}
