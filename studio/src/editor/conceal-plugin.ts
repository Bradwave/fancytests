import {
  EditorState,
  Range,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  DecorationSet,
  EditorView,
  ViewPlugin,
  ViewUpdate,
  WidgetType,
} from '@codemirror/view';
import { iconHtml } from '../icons';
import type { AiComment, BlockNode, DocumentAst, ScopeTarget } from '../types';
import { renderFancytestsMathToHtml } from './katex-macros';

export interface ConcealConfig {
  ast: DocumentAst | null;
  concealEnabled: boolean;
  showSolutions: boolean;
  preambleCollapsed: boolean;
  /** commentId -> index into comment.scopeChain (adjusted by Alt+Up / Alt+Down) */
  scopeStepOverrides: Record<string, number>;
  /** Custom Cmd+K anchored ranges mapped automatically across document edits */
  anchoredScopes: Record<string, { from: number; to: number }>;
  /** figureId -> inline cached SVG string (toggled via Preview button) */
  figureSvgs: Record<string, string>;
}

export const setAstEffect = StateEffect.define<DocumentAst | null>();
export const setConcealEnabledEffect = StateEffect.define<boolean>();
export const setShowSolutionsEffect = StateEffect.define<boolean>();
export const setPreambleCollapsedEffect = StateEffect.define<boolean>();
export const stepCommentScopeEffect = StateEffect.define<{
  commentId: string;
  delta: number;
  chainLen: number;
}>();
export const setAnchoredScopeEffect = StateEffect.define<{
  commentId: string;
  from: number;
  to: number;
}>();
export const setFigureSvgEffect = StateEffect.define<{
  figureId: string;
  svg: string | null;
}>();

export const concealConfigField = StateField.define<ConcealConfig>({
  create: () => ({
    ast: null,
    concealEnabled: true,
    showSolutions: true,
    preambleCollapsed: true,
    scopeStepOverrides: {},
    anchoredScopes: {},
    figureSvgs: {},
  }),
  update(value, tr) {
    let next = value;
    // Remap Cmd+K anchored ranges cleanly through ChangeSet so concurrent edits never drift!
    if (tr.docChanged && Object.keys(value.anchoredScopes).length > 0) {
      const mapped: Record<string, { from: number; to: number }> = {};
      for (const [id, r] of Object.entries(value.anchoredScopes)) {
        mapped[id] = {
          from: tr.changes.mapPos(r.from, 1),
          to: tr.changes.mapPos(r.to, -1),
        };
      }
      next = { ...next, anchoredScopes: mapped };
    }

    for (const eff of tr.effects) {
      if (eff.is(setAstEffect)) next = { ...next, ast: eff.value };
      else if (eff.is(setConcealEnabledEffect)) next = { ...next, concealEnabled: eff.value };
      else if (eff.is(setShowSolutionsEffect)) next = { ...next, showSolutions: eff.value };
      else if (eff.is(setPreambleCollapsedEffect))
        next = { ...next, preambleCollapsed: eff.value };
      else if (eff.is(stepCommentScopeEffect)) {
        const cur = next.scopeStepOverrides[eff.value.commentId] ?? 0;
        const clamped = Math.max(0, Math.min(eff.value.chainLen - 1, cur + eff.value.delta));
        next = {
          ...next,
          scopeStepOverrides: {
            ...next.scopeStepOverrides,
            [eff.value.commentId]: clamped,
          },
        };
      } else if (eff.is(setAnchoredScopeEffect)) {
        next = {
          ...next,
          anchoredScopes: {
            ...next.anchoredScopes,
            [eff.value.commentId]: { from: eff.value.from, to: eff.value.to },
          },
        };
      } else if (eff.is(setFigureSvgEffect)) {
        const copy = { ...next.figureSvgs };
        if (eff.value.svg === null) delete copy[eff.value.figureId];
        else copy[eff.value.figureId] = eff.value.svg;
        next = { ...next, figureSvgs: copy };
      }
    }
    return next;
  },
});

/* ---- Widgets ---- */

class PillWidget extends WidgetType {
  constructor(
    private readonly html: string,
    private readonly className: string,
    private readonly onClickPos?: number
  ) {
    super();
  }
  eq(other: PillWidget): boolean {
    return (
      other.html === this.html &&
      other.className === this.className &&
      other.onClickPos === this.onClickPos
    );
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('span');
    el.className = this.className;
    el.innerHTML = this.html;
    el.addEventListener('mousedown', (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-ft-action]');
      if (target) {
        e.preventDefault();
        e.stopPropagation();
        const action = target.dataset.ftAction;
        if (action === 'dispatch-ai') {
          view.dom.dispatchEvent(
            new CustomEvent('ft-dispatch-ai', {
              bubbles: true,
              detail: { commentId: target.dataset.commentId },
            })
          );
        } else if (action === 'preview-figure') {
          view.dom.dispatchEvent(
            new CustomEvent('ft-preview-figure', {
              bubbles: true,
              detail: {
                figureId: target.dataset.figureId,
                from: Number(target.dataset.from),
                to: Number(target.dataset.to),
              },
            })
          );
        }
        return;
      }
      if (this.onClickPos !== undefined) {
        e.preventDefault();
        const pos = Math.min(this.onClickPos, view.state.doc.length);
        view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
        view.focus();
      }
    });
    return el;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

class SvgPreviewWidget extends WidgetType {
  constructor(
    private readonly figureId: string,
    private readonly label: string,
    private readonly svg: string
  ) {
    super();
  }
  eq(other: SvgPreviewWidget): boolean {
    return other.figureId === this.figureId && other.svg === this.svg;
  }
  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('div');
    box.className = 'ft-svg-preview-box';
    const head = document.createElement('div');
    head.className = 'ft-svg-preview-head';
    head.innerHTML = `<span>${escapeHtml(this.label)} · Cached SVG Preview</span>`;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tab-close';
    closeBtn.title = 'Close preview';
    closeBtn.innerHTML = iconHtml('close');
    closeBtn.addEventListener('click', () => {
      view.dispatch({ effects: setFigureSvgEffect.of({ figureId: this.figureId, svg: null }) });
    });
    head.append(closeBtn);

    const canvas = document.createElement('div');
    canvas.className = 'ft-svg-preview-canvas';
    canvas.innerHTML = this.svg;
    box.append(head, canvas);
    return box;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

class PreambleFoldWidget extends WidgetType {
  constructor(private readonly lineCount: number) {
    super();
  }
  eq(other: PreambleFoldWidget): boolean {
    return other.lineCount === this.lineCount;
  }
  toDOM(view: EditorView): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ft-preamble-folded';
    btn.textContent = `Preamble (${this.lineCount} lines) · Click to unfold`;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      view.dispatch({ effects: setPreambleCollapsedEffect.of(false) });
      view.focus();
    });
    return btn;
  }
}

class MathWidget extends WidgetType {
  constructor(
    private readonly html: string,
    private readonly displayMode: boolean,
    private readonly clickPos: number
  ) {
    super();
  }
  eq(other: MathWidget): boolean {
    return other.html === this.html && other.displayMode === this.displayMode;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement(this.displayMode ? 'div' : 'span');
    el.className = this.displayMode ? 'ft-math-display' : 'ft-math-inline';
    el.innerHTML = this.html;
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const pos = Math.min(this.clickPos, view.state.doc.length);
      view.dispatch({ selection: { anchor: pos } });
      view.focus();
    });
    return el;
  }
}

/* ---- Helpers ---- */

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (ch) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch] ?? ch)
  );
}

function selectionTouches(state: EditorState, from: number, to: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.from <= to && r.to >= from) return true;
  }
  return false;
}

function selectionTouchesLines(state: EditorState, from: number, to: number): boolean {
  const doc = state.doc;
  const f = Math.max(0, Math.min(from, doc.length));
  const t = Math.max(f, Math.min(to, doc.length));
  const lStart = doc.lineAt(f).from;
  const lEnd = doc.lineAt(t).to;
  return selectionTouches(state, lStart, lEnd);
}

export function resolveActiveScopeForComment(
  comment: AiComment,
  cfg: ConcealConfig,
  docLen: number
): { label: string; from: number; to: number; stepIndex: number; chainLen: number } {
  const anchored = cfg.anchoredScopes[comment.id];
  if (anchored) {
    const from = Math.max(0, Math.min(anchored.from, docLen));
    const to = Math.max(from, Math.min(anchored.to, docLen));
    return {
      label: 'Anchored selection',
      from,
      to,
      stepIndex: 0,
      chainLen: Math.max(1, comment.scopeChain.length),
    };
  }
  const chain = comment.scopeChain.length > 0 ? comment.scopeChain : [comment.defaultTarget];
  const step = Math.max(0, Math.min(chain.length - 1, cfg.scopeStepOverrides[comment.id] ?? 0));
  const target: ScopeTarget = chain[step] ?? comment.defaultTarget;
  return {
    label: target.label,
    from: Math.max(0, Math.min(target.span.start, docLen)),
    to: Math.max(0, Math.min(target.span.end, docLen)),
    stepIndex: step,
    chainLen: chain.length,
  };
}

/* ---- Structural Conceal + % @ai Scope Decorations (StateField for multiline replace support) ---- */

function buildStructuralDecorations(state: EditorState): DecorationSet {
  const cfg = state.field(concealConfigField);
  const ast = cfg.ast;
  const doc = state.doc;
  const docLen = doc.length;
  const decos: Range<Decoration>[] = [];

  if (!ast) return Decoration.none;

  // 1. Always render % @ai draft comment highlights + live scope brackets (even in Raw TeX mode!)
  for (const comment of ast.aiComments) {
    const cFrom = Math.max(0, Math.min(comment.commentSpan.start, docLen));
    const cTo = Math.max(cFrom, Math.min(comment.commentSpan.end, docLen));
    const cLine = doc.lineAt(cFrom);
    decos.push(Decoration.line({ class: 'ft-ai-comment-line' }).range(cLine.from));

    if (comment.closeCommentSpan) {
      const closeLine = doc.lineAt(Math.min(comment.closeCommentSpan.start, docLen));
      decos.push(Decoration.line({ class: 'ft-ai-comment-line' }).range(closeLine.from));
    }

    const activeScope = resolveActiveScopeForComment(comment, cfg, docLen);
    const stepHint =
      activeScope.chainLen > 1 && !comment.explicitBlock
        ? ` · ⌥↑↓ (${activeScope.stepIndex + 1}/${activeScope.chainLen})`
        : '';
    decos.push(
      Decoration.widget({
        widget: new PillWidget(
          `<span>→ ${escapeHtml(activeScope.label)}${stepHint}</span><button type="button" class="ft-ai-run-btn" data-ft-action="dispatch-ai" data-comment-id="${escapeHtml(comment.id)}" title="Dispatch to AI (⌘↵)">${iconHtml('play')}<span>Run</span></button>`,
          'ft-ai-scope-chip'
        ),
        side: 1,
      }).range(cTo)
    );

    // Highlight scope lines when cursor is on this comment line (or always subtly when <= 12 comments)
    if (activeScope.to > activeScope.from) {
      const startLineNo = doc.lineAt(activeScope.from).number;
      const endLineNo = doc.lineAt(Math.max(activeScope.from, activeScope.to - 1)).number;
      for (let ln = startLineNo; ln <= endLineNo && ln <= doc.lines; ln++) {
        const lineObj = doc.line(ln);
        if (lineObj.from !== cLine.from) {
          decos.push(Decoration.line({ class: 'ft-ai-scope-line' }).range(lineObj.from));
        }
      }
    }
  }

  if (!cfg.concealEnabled) {
    return Decoration.set(decos, true);
  }

  // 2. Fold preamble if collapsed and cursor is outside preamble
  if (cfg.preambleCollapsed && ast.preambleSpan) {
    const pFrom = Math.max(0, Math.min(ast.preambleSpan.start, docLen));
    const pTo = Math.max(pFrom, Math.min(ast.preambleSpan.end, docLen));
    if (pTo > pFrom && !selectionTouches(state, pFrom, pTo)) {
      const trimTo = pTo > pFrom && doc.sliceString(pTo - 1, pTo) === '\n' ? pTo - 1 : pTo;
      if (trimTo > pFrom) {
        const lines = ast.preambleSpan.endLine - ast.preambleSpan.startLine + 1;
        decos.push(
          Decoration.replace({
            widget: new PreambleFoldWidget(lines),
          }).range(pFrom, trimTo)
        );
      }
    }
  }

  // 3. Walk structural AST blocks
  const visitBlocks = (nodes: BlockNode[], inParts: boolean) => {
    for (const node of nodes) {
      const from = Math.max(0, Math.min(node.span.start, docLen));
      const to = Math.max(from, Math.min(node.span.end, docLen));
      const hFrom = Math.max(0, Math.min(node.headSpan.start, docLen));
      const hTo = Math.max(hFrom, Math.min(node.headSpan.end, docLen));

      switch (node.kind.kind) {
        case 'header': {
          if (hTo > hFrom && !selectionTouchesLines(state, hFrom, hTo)) {
            const title = ast.setup.title || 'Test Header';
            const date = ast.setup.date ? ` · ${ast.setup.date}` : '';
            decos.push(
              Decoration.replace({
                widget: new PillWidget(
                  `<strong>${escapeHtml(title)}</strong>${escapeHtml(date)}`,
                  'ft-footer-pill',
                  hFrom
                ),
              }).range(hFrom, hTo)
            );
          }
          break;
        }
        case 'exercise': {
          const line = doc.lineAt(hFrom);
          decos.push(Decoration.line({ class: 'ft-line-exercise' }).range(line.from));
          if (hTo > hFrom && !selectionTouches(state, hFrom, hTo)) {
            const stars = node.kind.diff ? '▪'.repeat(Math.min(3, node.kind.diff)) : '';
            const badgeText = node.kind.bonus ? 'Bonus' : `${node.kind.index}.`;
            const extra = [
              node.kind.title ? `<span class="ft-pill">${escapeHtml(node.kind.title)}</span>` : '',
              stars ? `<span class="ft-pill diff">${stars}</span>` : '',
              node.kind.motivation
                ? `<span class="ft-pill">M:${node.kind.motivation}</span>`
                : '',
            ]
              .filter(Boolean)
              .join(' ');
            decos.push(
              Decoration.replace({
                widget: new PillWidget(
                  `${badgeText}${extra ? ' ' + extra : ''}`,
                  node.kind.bonus ? 'ft-ex-badge bonus' : 'ft-ex-badge',
                  hFrom
                ),
              }).range(hFrom, hTo)
            );
          }
          visitBlocks(node.children, false);
          break;
        }
        case 'parts': {
          if (hTo > hFrom && !selectionTouchesLines(state, hFrom, hTo)) {
            const meta = [
              node.kind.cols > 1 ? `${node.kind.cols} cols` : 'parts',
              node.kind.shuffle ? 'shuffled' : '',
            ]
              .filter(Boolean)
              .join(' · ');
            decos.push(
              Decoration.replace({
                widget: new PillWidget(escapeHtml(meta), 'ft-parts-header', hFrom),
              }).range(hFrom, hTo)
            );
          }
          if (node.tailSpan) {
            const tFrom = Math.max(0, Math.min(node.tailSpan.start, docLen));
            const tTo = Math.max(tFrom, Math.min(node.tailSpan.end, docLen));
            if (tTo > tFrom && !selectionTouchesLines(state, tFrom, tTo)) {
              decos.push(Decoration.replace({}).range(tFrom, tTo));
            }
          }
          // Subtle rail along body lines
          const sLn = doc.lineAt(hTo).number + 1;
          const eLn = node.tailSpan
            ? doc.lineAt(Math.min(node.tailSpan.start, docLen)).number - 1
            : doc.lineAt(Math.max(from, to - 1)).number;
          for (let ln = sLn; ln <= eLn && ln <= doc.lines; ln++) {
            decos.push(Decoration.line({ class: 'ft-parts-rail' }).range(doc.line(ln).from));
          }
          visitBlocks(node.children, true);
          break;
        }
        case 'item': {
          // Separate inline figure={...} child if present so head replace doesn't swallow the figure card
          const inlineFig = node.children.find(
            (c) => c.kind.kind === 'figure' && c.kind.inlineOption
          );
          if (hTo > hFrom && !selectionTouches(state, hFrom, hTo)) {
            const ptsStr =
              node.kind.pts !== null
                ? `<span class="ft-pill pts">${node.kind.pts} pt</span>`
                : '';
            const stars = node.kind.diff
              ? `<span class="ft-pill diff" title="Difficoltà ${node.kind.diff}">${'▪'.repeat(Math.min(3, node.kind.diff))}</span>`
              : '';
            const dsa = node.kind.noreduced ? `<span class="ft-pill nodsa">no DSA</span>` : '';
            const lines = node.kind.motivation
              ? `<span class="ft-pill">${node.kind.motivation} righe</span>`
              : '';
            const figHasSvg = inlineFig ? Boolean(cfg.figureSvgs[inlineFig.id]) : false;
            const figChip =
              inlineFig && inlineFig.kind.kind === 'figure'
                ? `<span class="ft-fig-card">${iconHtml('graph')}<span class="ft-fig-tag">${
                    inlineFig.kind.figureKind === 'ft-plot' ? 'plot' : 'TikZ'
                  }</span>${escapeHtml(inlineFig.kind.label)} (${inlineFig.kind.lineCount}L)<button type="button" class="ft-fig-preview-btn" data-ft-action="preview-figure" data-figure-id="${escapeHtml(inlineFig.id)}" data-from="${hFrom}" data-to="${hTo}">${
                    figHasSvg ? 'Hide' : 'Preview'
                  }</button></span>`
                : '';
            decos.push(
              Decoration.replace({
                widget: new PillWidget(
                  `<span class="ft-item-letter">${escapeHtml(node.kind.letter)})</span>${ptsStr}${stars}${dsa}${lines}${figChip}`,
                  'ft-item-badge',
                  hFrom
                ),
              }).range(hFrom, hTo)
            );
          }
          if (inlineFig && inlineFig.kind.kind === 'figure' && cfg.figureSvgs[inlineFig.id]) {
            const figLine = doc.lineAt(Math.min(hTo, docLen));
            decos.push(
              Decoration.widget({
                widget: new SvgPreviewWidget(
                  inlineFig.id,
                  inlineFig.kind.label,
                  cfg.figureSvgs[inlineFig.id]
                ),
                block: true,
                side: 1,
              }).range(figLine.to)
            );
          }
          visitBlocks(
            node.children.filter((c) => c !== inlineFig),
            inParts
          );
          break;
        }
        case 'choices': {
          if (hTo > hFrom && !selectionTouchesLines(state, hFrom, hTo)) {
            const label = node.kind.cols > 1 ? `choices · ${node.kind.cols} cols` : 'choices';
            decos.push(
              Decoration.replace({
                widget: new PillWidget(label, 'ft-parts-header', hFrom),
              }).range(hFrom, hTo)
            );
          }
          if (node.tailSpan) {
            const tFrom = Math.max(0, Math.min(node.tailSpan.start, docLen));
            const tTo = Math.max(tFrom, Math.min(node.tailSpan.end, docLen));
            if (tTo > tFrom && !selectionTouchesLines(state, tFrom, tTo)) {
              decos.push(Decoration.replace({}).range(tFrom, tTo));
            }
          }
          visitBlocks(node.children, inParts);
          break;
        }
        case 'choice': {
          if (hTo > hFrom && !selectionTouches(state, hFrom, hTo)) {
            const icon = node.kind.correct
              ? '■'
              : node.kind.fixed
              ? `□${iconHtml('lock')}`
              : '□';
            const cls = node.kind.correct
              ? 'ft-choice-bullet correct'
              : 'ft-choice-bullet wrong';
            const cond = node.kind.condition
              ? `<span class="ft-pill">if ${escapeHtml(node.kind.condition)}</span>`
              : '';
            decos.push(
              Decoration.replace({
                widget: new PillWidget(`${icon}${cond}`, cls, hFrom),
              }).range(hFrom, hTo)
            );
          }
          break;
        }
        case 'solution': {
          const sLn = doc.lineAt(from).number;
          const eLn = doc.lineAt(Math.max(from, to - 1)).number;
          for (let ln = sLn; ln <= eLn && ln <= doc.lines; ln++) {
            decos.push(Decoration.line({ class: 'ft-line-solution' }).range(doc.line(ln).from));
          }
          if (!cfg.showSolutions && to > from && !selectionTouches(state, from, to)) {
            decos.push(
              Decoration.replace({
                widget: new PillWidget(
                  'Soluzione nascosta · ⌘⇧S',
                  'ft-sol-hidden',
                  from
                ),
              }).range(from, to)
            );
          } else {
            if (hTo > hFrom && !selectionTouches(state, hFrom, hTo)) {
              decos.push(
                Decoration.replace({
                  widget: new PillWidget('Soluzione', 'ft-sol-label', hFrom),
                }).range(hFrom, hTo)
              );
            }
            if (node.tailSpan) {
              const tFrom = Math.max(0, Math.min(node.tailSpan.start, docLen));
              const tTo = Math.max(tFrom, Math.min(node.tailSpan.end, docLen));
              if (tTo > tFrom && !selectionTouches(state, tFrom, tTo)) {
                decos.push(Decoration.replace({}).range(tFrom, tTo));
              }
            }
          }
          break;
        }
        case 'figure': {
          if (!node.kind.inlineOption && to > from && !selectionTouches(state, from, to)) {
            const tag = node.kind.figureKind === 'ft-plot' ? 'ftplot' : 'TikZ';
            const hasSvg = Boolean(cfg.figureSvgs[node.id]);
            decos.push(
              Decoration.replace({
                widget: new PillWidget(
                  `<span class="ft-fig-tag">${tag}</span> ${escapeHtml(node.kind.label)} · ${node.kind.lineCount} lines<button type="button" class="ft-fig-preview-btn" data-ft-action="preview-figure" data-figure-id="${escapeHtml(node.id)}" data-from="${from}" data-to="${to}">${
                    hasSvg ? 'Hide' : 'Preview'
                  }</button>`,
                  'ft-fig-card',
                  from
                ),
              }).range(from, to)
            );
          }
          if (!node.kind.inlineOption && cfg.figureSvgs[node.id]) {
            const figLine = doc.lineAt(Math.min(to, docLen));
            decos.push(
              Decoration.widget({
                widget: new SvgPreviewWidget(
                  node.id,
                  node.kind.label,
                  cfg.figureSvgs[node.id]
                ),
                block: true,
                side: 1,
              }).range(figLine.to)
            );
          }
          break;
        }
        case 'footer': {
          if (hTo > hFrom && !selectionTouches(state, hFrom, hTo)) {
            const label =
              node.kind.macroName === 'answergrid'
                ? 'Answer Grid'
                : `Final Score${node.kind.style ? ` · ${node.kind.style}` : ''}`;
            decos.push(
              Decoration.replace({
                widget: new PillWidget(escapeHtml(label), 'ft-footer-pill', hFrom),
              }).range(hFrom, hTo)
            );
          }
          break;
        }
        default:
          visitBlocks(node.children, inParts);
      }
    }
  };

  visitBlocks(ast.blocks, false);

  return Decoration.set(decos, true);
}

export const structuralConcealField = StateField.define<DecorationSet>({
  create: (state) => buildStructuralDecorations(state),
  update(decos, tr) {
    if (
      tr.docChanged ||
      tr.selection ||
      tr.effects.some(
        (e) =>
          e.is(setAstEffect) ||
          e.is(setConcealEnabledEffect) ||
          e.is(setShowSolutionsEffect) ||
          e.is(setPreambleCollapsedEffect) ||
          e.is(stepCommentScopeEffect) ||
          e.is(setAnchoredScopeEffect) ||
          e.is(setFigureSvgEffect)
      )
    ) {
      return buildStructuralDecorations(tr.state);
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/* ---- Viewport-only Inline KaTeX + LaTeX Token Styling (O(visible lines)!) ---- */

function buildViewportDecorations(view: EditorView): DecorationSet {
  const state = view.state;
  const cfg = state.field(concealConfigField);
  const doc = state.doc;
  const decos: Range<Decoration>[] = [];

  for (const { from, to } of view.visibleRanges) {
    const text = doc.sliceString(from, to);
    const len = text.length;
    let i = 0;

    while (i < len) {
      const ch = text[i];

      // Line comment % ...
      if (ch === '%' && (i === 0 || text[i - 1] !== '\\')) {
        const start = i;
        while (i < len && text[i] !== '\n') i++;
        decos.push(Decoration.mark({ class: 'tok-tex-comment' }).range(from + start, from + i));
        continue;
      }

      // Display math \[ ... \]
      if (ch === '\\' && text[i + 1] === '[') {
        const endIdx = text.indexOf('\\]', i + 2);
        if (endIdx !== -1) {
          const absFrom = from + i;
          const absTo = from + endIdx + 2;
          const inner = text.slice(i + 2, endIdx);
          if (cfg.concealEnabled && !selectionTouches(state, absFrom, absTo)) {
            const html = renderFancytestsMathToHtml(inner, true);
            if (html) {
              decos.push(
                Decoration.replace({
                  widget: new MathWidget(html, true, absFrom + 2),
                }).range(absFrom, absTo)
              );
            }
          } else {
            decos.push(Decoration.mark({ class: 'tok-tex-math' }).range(absFrom, absTo));
          }
          i = endIdx + 2;
          continue;
        }
      }

      // Inline math $ ... $ (single line, skipping \$ and $$)
      if (ch === '$' && (i === 0 || text[i - 1] !== '\\') && text[i + 1] !== '$') {
        let j = i + 1;
        while (j < len && text[j] !== '\n') {
          if (text[j] === '\\') {
            j += 2;
            continue;
          }
          if (text[j] === '$') break;
          j++;
        }
        if (j < len && text[j] === '$' && j > i + 1) {
          const absFrom = from + i;
          const absTo = from + j + 1;
          const inner = text.slice(i + 1, j);
          if (cfg.concealEnabled && !selectionTouches(state, absFrom, absTo)) {
            const html = renderFancytestsMathToHtml(inner, false);
            if (html) {
              decos.push(
                Decoration.replace({
                  widget: new MathWidget(html, false, absFrom + 1),
                }).range(absFrom, absTo)
              );
            }
          } else {
            decos.push(Decoration.mark({ class: 'tok-tex-math' }).range(absFrom, absTo));
          }
          i = j + 1;
          continue;
        }
      }

      // Inline formatting macros \tbf{...}, \textbf{...}, \tit{...}, \textit{...}, \emph{...}, \red{...}, \highlight{...}
      if (ch === '\\') {
        const m = text.slice(i).match(/^\\([a-zA-Z@]+\*?)/);
        if (m) {
          const cmd = m[1];
          const cmdEnd = i + m[0].length;
          const styleClass =
            cmd === 'tbf' || cmd === 'textbf'
              ? 'ft-style-bold'
              : cmd === 'tit' || cmd === 'textit' || cmd === 'emph'
              ? 'ft-style-italic'
              : cmd === 'red' || cmd === 'blue' || cmd === 'bred' || cmd === 'bblue'
              ? 'ft-style-accent'
              : cmd === 'highlight' || cmd === 'hlc'
              ? 'ft-style-highlight'
              : null;

          if (styleClass && text[cmdEnd] === '{') {
            let depth = 1;
            let k = cmdEnd + 1;
            while (k < len && depth > 0 && text[k] !== '\n') {
              if (text[k] === '\\') {
                k += 2;
                continue;
              }
              if (text[k] === '{') depth++;
              else if (text[k] === '}') depth--;
              k++;
            }
            if (depth === 0) {
              const absFrom = from + i;
              const absTo = from + k;
              const innerFrom = from + cmdEnd + 1;
              const innerTo = from + k - 1;
              if (cfg.concealEnabled && !selectionTouches(state, absFrom, absTo)) {
                decos.push(Decoration.replace({}).range(absFrom, innerFrom));
                if (innerTo > innerFrom) {
                  decos.push(Decoration.mark({ class: styleClass }).range(innerFrom, innerTo));
                }
                decos.push(Decoration.replace({}).range(innerTo, absTo));
              } else {
                decos.push(Decoration.mark({ class: 'tok-tex-cmd' }).range(absFrom, from + cmdEnd));
              }
              i = k;
              continue;
            }
          }

          // Standard LaTeX command highlighting
          decos.push(Decoration.mark({ class: 'tok-tex-cmd' }).range(from + i, from + cmdEnd));
          i = cmdEnd;
          continue;
        }
      }

      i++;
    }
  }

  return Decoration.set(decos, true);
}

export const viewportMathAndHighlightPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildViewportDecorations(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.selectionSet ||
        update.transactions.some((tr) =>
          tr.effects.some((e) => e.is(setConcealEnabledEffect) || e.is(setAstEffect))
        )
      ) {
        this.decorations = buildViewportDecorations(update.view);
      }
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);
