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
  /** Exercise block IDs currently toggled to raw monospace LaTeX code view */
  revealedExercises: string[];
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
export const toggleExerciseRevealEffect = StateEffect.define<string>();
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
    revealedExercises: [],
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
      else if (eff.is(toggleExerciseRevealEffect)) {
        const id = eff.value;
        const exists = next.revealedExercises.includes(id);
        next = {
          ...next,
          revealedExercises: exists
            ? next.revealedExercises.filter((x) => x !== id)
            : [...next.revealedExercises, id],
        };
      } else if (eff.is(stepCommentScopeEffect)) {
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
    private readonly onClickPos?: number,
    private readonly revealExerciseId?: string
  ) {
    super();
  }
  eq(other: PillWidget): boolean {
    return (
      other.html === this.html &&
      other.className === this.className &&
      other.onClickPos === this.onClickPos &&
      other.revealExerciseId === this.revealExerciseId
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
        } else if (action === 'toggle-exercise-code' && target.dataset.exerciseId) {
          view.dispatch({
            effects: toggleExerciseRevealEffect.of(target.dataset.exerciseId),
          });
        }
        return;
      }
      if (this.revealExerciseId) {
        e.preventDefault();
        view.dispatch({
          effects: toggleExerciseRevealEffect.of(this.revealExerciseId),
        });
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

/**
 * Quiet architectural header strip placed ABOVE each \exercise / \bonusexercise.
 * Keeps exercise number, auto-summed points, difficulty, and per-exercise Code toggle
 * completely out of the manual prose-editing flow.
 */
class ExerciseHeaderWidget extends WidgetType {
  constructor(
    private readonly exerciseId: string,
    private readonly label: string,
    private readonly bonus: boolean,
    private readonly title: string | null,
    private readonly metaParts: string[],
    private readonly revealed: boolean
  ) {
    super();
  }
  eq(other: ExerciseHeaderWidget): boolean {
    return (
      other.exerciseId === this.exerciseId &&
      other.label === this.label &&
      other.bonus === this.bonus &&
      other.title === this.title &&
      other.revealed === this.revealed &&
      other.metaParts.join('|') === this.metaParts.join('|')
    );
  }
  toDOM(view: EditorView): HTMLElement {
    const bar = document.createElement('div');
    bar.className = `ft-ex-bar${this.revealed ? ' is-revealed' : ''}${this.bonus ? ' is-bonus' : ''}`;

    const left = document.createElement('div');
    left.className = 'ft-ex-bar-left';

    const num = document.createElement('span');
    num.className = `ft-ex-tag${this.bonus ? ' bonus' : ''}`;
    num.textContent = this.label;
    left.append(num);

    if (this.title) {
      const titleEl = document.createElement('span');
      titleEl.className = 'ft-ex-title';
      titleEl.textContent = this.title;
      left.append(titleEl);
    }

    if (this.metaParts.length > 0) {
      const meta = document.createElement('span');
      meta.className = 'ft-ex-meta';
      meta.textContent = this.metaParts.join(' · ');
      left.append(meta);
    }

    const codeBtn = document.createElement('button');
    codeBtn.type = 'button';
    codeBtn.className = `ft-ex-code-btn${this.revealed ? ' active' : ''}`;
    codeBtn.title = this.revealed
      ? 'Return this exercise to concealed view (⌥E)'
      : 'Reveal raw monospace LaTeX code for this exercise (⌥E)';
    codeBtn.innerHTML = this.revealed
      ? `${iconHtml('eye')}<span>Conceal</span>`
      : `${iconHtml('code')}<span>Code</span>`;
    codeBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ effects: toggleExerciseRevealEffect.of(this.exerciseId) });
    });

    bar.append(left, codeBtn);
    return bar;
  }
  ignoreEvent(): boolean {
    return true;
  }
}

/** Refined Swiss architectural document masthead replacing \testheader[...] */
class DocMastheadWidget extends WidgetType {
  constructor(
    private readonly title: string,
    private readonly meta: string,
    private readonly clickPos: number
  ) {
    super();
  }
  eq(other: DocMastheadWidget): boolean {
    return other.title === this.title && other.meta === this.meta && other.clickPos === this.clickPos;
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('div');
    el.className = 'ft-doc-masthead';
    el.innerHTML = `<span class="ft-doc-masthead-title">${escapeHtml(this.title)}</span>${
      this.meta ? `<span class="ft-doc-masthead-meta">${escapeHtml(this.meta)}</span>` : ''
    }`;
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const pos = Math.min(this.clickPos + 1, view.state.doc.length);
      view.dispatch({ selection: { anchor: pos }, scrollIntoView: true });
      view.focus();
    });
    return el;
  }
}

/** Compact block-level figure strip so TikZ/ftplot chips never shove question prose sideways. */
class FigureStripWidget extends WidgetType {
  constructor(
    private readonly figureId: string,
    private readonly tag: string,
    private readonly label: string,
    private readonly lineCount: number,
    private readonly from: number,
    private readonly to: number,
    private readonly hasSvg: boolean,
    private readonly exerciseId: string | null
  ) {
    super();
  }
  eq(other: FigureStripWidget): boolean {
    return (
      other.figureId === this.figureId &&
      other.tag === this.tag &&
      other.label === this.label &&
      other.lineCount === this.lineCount &&
      other.hasSvg === this.hasSvg &&
      other.exerciseId === this.exerciseId
    );
  }
  toDOM(view: EditorView): HTMLElement {
    const row = document.createElement('div');
    row.className = 'ft-fig-strip';

    const info = document.createElement('span');
    info.className = 'ft-fig-strip-info';
    info.innerHTML = `${iconHtml('graph')}<span class="ft-fig-tag">${escapeHtml(
      this.tag
    )}</span><span>${escapeHtml(this.label)}</span><span class="ft-fig-lines">${
      this.lineCount
    }L</span>`;

    const actions = document.createElement('span');
    actions.className = 'ft-fig-strip-actions';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'ft-fig-preview-btn';
    prevBtn.textContent = this.hasSvg ? 'Hide SVG' : 'Preview';
    prevBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dom.dispatchEvent(
        new CustomEvent('ft-preview-figure', {
          bubbles: true,
          detail: { figureId: this.figureId, from: this.from, to: this.to },
        })
      );
    });
    actions.append(prevBtn);

    if (this.exerciseId) {
      const codeBtn = document.createElement('button');
      codeBtn.type = 'button';
      codeBtn.className = 'ft-fig-code-btn';
      codeBtn.title = 'Reveal exercise LaTeX code to edit this figure';
      codeBtn.innerHTML = `${iconHtml('code')}<span>Edit</span>`;
      codeBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        view.dispatch({ effects: toggleExerciseRevealEffect.of(this.exerciseId!) });
      });
      actions.append(codeBtn);
    }

    row.append(info, actions);
    return row;
  }
  ignoreEvent(): boolean {
    return true;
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
    btn.innerHTML = `${iconHtml('code')}<span>Preamble · ${this.lineCount} lines</span>`;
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

function fmtPts(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/** Inclusive touch (used for inline math / formatting where adjacent cursor should reveal). */
function selectionTouches(state: EditorState, from: number, to: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.from <= to && r.to >= from) return true;
  }
  return false;
}

/**
 * Strict interior touch (used for structural command heads like \exercise[...] and \itemx[...]).
 * Placing the cursor right at the start of the question prose (r.from === hTo) does NOT
 * blow up \itemx[pts=1, ...] in the teacher's face!
 */
function selectionTouchesStrict(state: EditorState, from: number, to: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.empty) {
      if (r.from > from && r.from < to) return true;
    } else if (r.from < to && r.to > from) {
      return true;
    }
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

function sumExercisePoints(node: BlockNode): number | null {
  if (node.kind.kind !== 'exercise') return null;
  if (node.kind.explicitPts !== null) return node.kind.explicitPts;
  let sum = 0;
  let found = false;
  const walk = (children: BlockNode[]) => {
    for (const c of children) {
      if (c.kind.kind === 'item' && c.kind.pts !== null) {
        sum += c.kind.pts;
        found = true;
      }
      if (c.children.length > 0) walk(c.children);
    }
  };
  walk(node.children);
  return found ? sum : null;
}

/** Find the exercise block enclosing a document offset (used by Alt+E shortcut). */
export function findEnclosingExercise(ast: DocumentAst | null, pos: number): BlockNode | null {
  if (!ast) return null;
  const walk = (nodes: BlockNode[]): BlockNode | null => {
    for (const n of nodes) {
      if (n.kind.kind === 'exercise' && pos >= n.span.start && pos <= n.span.end) {
        return n;
      }
      if (n.children.length > 0) {
        const hit = walk(n.children);
        if (hit) return hit;
      }
    }
    return null;
  };
  return walk(ast.blocks);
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

function collectRawCodeRanges(
  cfg: ConcealConfig,
  docLen: number
): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = [];
  const ast = cfg.ast;
  if (!ast) return ranges;

  if (!cfg.preambleCollapsed && ast.preambleSpan) {
    ranges.push({
      from: Math.max(0, Math.min(ast.preambleSpan.start, docLen)),
      to: Math.max(0, Math.min(ast.preambleSpan.end, docLen)),
    });
  }

  if (cfg.revealedExercises.length > 0) {
    const revealedSet = new Set(cfg.revealedExercises);
    const walk = (nodes: BlockNode[]) => {
      for (const n of nodes) {
        if (n.kind.kind === 'exercise' && revealedSet.has(n.id)) {
          ranges.push({
            from: Math.max(0, Math.min(n.span.start, docLen)),
            to: Math.max(0, Math.min(n.span.end, docLen)),
          });
        } else if (n.children.length > 0) {
          walk(n.children);
        }
      }
    };
    walk(ast.blocks);
  }
  return ranges;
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
        ? ` · ⌥↑↓ ${activeScope.stepIndex + 1}/${activeScope.chainLen}`
        : '';
    decos.push(
      Decoration.widget({
        widget: new PillWidget(
          `<span class="ft-ai-scope-label">→ ${escapeHtml(activeScope.label)}${stepHint}</span><button type="button" class="ft-ai-run-btn" data-ft-action="dispatch-ai" data-comment-id="${escapeHtml(comment.id)}" title="Dispatch to AI (⌘↵)">${iconHtml('play')}<span>Run</span></button>`,
          'ft-ai-scope-chip'
        ),
        side: 1,
      }).range(cTo)
    );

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

  // 2. Preamble: fold if collapsed, or render in monospace code style if unfolded
  if (ast.preambleSpan) {
    const pFrom = Math.max(0, Math.min(ast.preambleSpan.start, docLen));
    const pTo = Math.max(pFrom, Math.min(ast.preambleSpan.end, docLen));
    if (cfg.preambleCollapsed) {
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
    } else if (pTo > pFrom) {
      const sLn = doc.lineAt(pFrom).number;
      const eLn = doc.lineAt(Math.max(pFrom, pTo - 1)).number;
      for (let ln = sLn; ln <= eLn && ln <= doc.lines; ln++) {
        decos.push(Decoration.line({ class: 'ft-line-code' }).range(doc.line(ln).from));
      }
    }
  }

  const revealedSet = new Set(cfg.revealedExercises);

  // 3. Walk structural AST blocks
  const visitBlocks = (
    nodes: BlockNode[],
    inParts: boolean,
    currentExerciseId: string | null
  ) => {
    for (const node of nodes) {
      const from = Math.max(0, Math.min(node.span.start, docLen));
      const to = Math.max(from, Math.min(node.span.end, docLen));
      const hFrom = Math.max(0, Math.min(node.headSpan.start, docLen));
      const hTo = Math.max(hFrom, Math.min(node.headSpan.end, docLen));

      switch (node.kind.kind) {
        case 'header': {
          if (hTo > hFrom && !selectionTouchesStrict(state, hFrom, hTo)) {
            const title = ast.setup.title || 'Verifica';
            const meta = [ast.setup.className, ast.setup.date].filter(Boolean).join(' · ');
            decos.push(
              Decoration.replace({
                widget: new DocMastheadWidget(title, meta, hFrom),
              }).range(hFrom, hTo)
            );
          }
          break;
        }
        case 'exercise': {
          const isRevealed = revealedSet.has(node.id);
          const exLine = doc.lineAt(hFrom);
          const totalPts = sumExercisePoints(node);
          const metaParts: string[] = [];
          if (totalPts !== null) metaParts.push(`${fmtPts(totalPts)} pt`);
          if (node.kind.diff) metaParts.push('▪'.repeat(Math.min(3, node.kind.diff)));
          if (node.kind.motivation) metaParts.push(`M:${node.kind.motivation}`);
          if (node.kind.noreduced) metaParts.push('no DSA');

          // Place clean architectural exercise bar ABOVE the exercise line (never inside prose!)
          decos.push(
            Decoration.widget({
              widget: new ExerciseHeaderWidget(
                node.id,
                node.kind.bonus ? 'BONUS' : `EX ${node.kind.index}`,
                node.kind.bonus,
                node.kind.title,
                metaParts,
                isRevealed
              ),
              block: true,
              side: -1,
            }).range(exLine.from)
          );

          if (isRevealed) {
            // Per-exercise Reveal Code: render every line of this exercise in crisp Space Mono!
            const sLn = doc.lineAt(from).number;
            const eLn = doc.lineAt(Math.max(from, to - 1)).number;
            for (let ln = sLn; ln <= eLn && ln <= doc.lines; ln++) {
              decos.push(Decoration.line({ class: 'ft-line-code' }).range(doc.line(ln).from));
            }
            // Do not conceal children while revealed
            break;
          }

          // Concealed exercise: strip \exercise[...] head cleanly since the header bar owns it
          if (hTo > hFrom && !selectionTouchesStrict(state, hFrom, hTo)) {
            let replaceEnd = hTo;
            if (replaceEnd < docLen && doc.sliceString(replaceEnd, replaceEnd + 1) === ' ') {
              replaceEnd += 1;
            }
            if (doc.sliceString(replaceEnd, exLine.to).trim().length === 0) {
              decos.push(Decoration.line({ class: 'ft-line-collapsed-tag' }).range(exLine.from));
            }
            decos.push(Decoration.replace({}).range(hFrom, replaceEnd));
          }
          visitBlocks(node.children, false, node.id);
          break;
        }
        case 'parts': {
          const hasCustomOpts = node.kind.cols > 1 || node.kind.shuffle;
          if (hTo > hFrom && !selectionTouchesLines(state, hFrom, hTo)) {
            if (hasCustomOpts) {
              const meta = [
                node.kind.cols > 1 ? `${node.kind.cols} cols` : '',
                node.kind.shuffle ? 'shuffled' : '',
              ]
                .filter(Boolean)
                .join(' · ');
              decos.push(
                Decoration.replace({
                  widget: new PillWidget(escapeHtml(meta), 'ft-quiet-tag', hFrom),
                }).range(hFrom, hTo)
              );
            } else {
              decos.push(Decoration.line({ class: 'ft-line-collapsed-tag' }).range(doc.lineAt(hFrom).from));
              decos.push(Decoration.replace({}).range(hFrom, hTo));
            }
          }
          if (node.tailSpan) {
            const tFrom = Math.max(0, Math.min(node.tailSpan.start, docLen));
            const tTo = Math.max(tFrom, Math.min(node.tailSpan.end, docLen));
            if (tTo > tFrom && !selectionTouchesLines(state, tFrom, tTo)) {
              decos.push(Decoration.line({ class: 'ft-line-collapsed-tag' }).range(doc.lineAt(tFrom).from));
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
          visitBlocks(node.children, true, currentExerciseId);
          break;
        }
        case 'item': {
          const inlineFig = node.children.find(
            (c) => c.kind.kind === 'figure' && c.kind.inlineOption
          );
          const metaParts: string[] = [];
          if (node.kind.pts !== null) metaParts.push(`${fmtPts(node.kind.pts)} pt`);
          if (node.kind.diff) metaParts.push('▪'.repeat(Math.min(3, node.kind.diff)));
          if (node.kind.noreduced) metaParts.push('no DSA');
          if (node.kind.motivation) metaParts.push(`${node.kind.motivation}L`);

          if (hTo > hFrom && !selectionTouchesStrict(state, hFrom, hTo)) {
            // Keep ONLY the clean letter marker `a)` in front of the question prose!
            // Zero points/difficulty/figure boxes shoving the sentence around.
            let replaceEnd = hTo;
            if (replaceEnd < docLen && doc.sliceString(replaceEnd, replaceEnd + 1) === ' ') {
              replaceEnd += 1;
            }
            decos.push(
              Decoration.replace({
                widget: new PillWidget(
                  `${escapeHtml(node.kind.letter)})`,
                  'ft-item-letter-lead',
                  hFrom + 1
                ),
              }).range(hFrom, replaceEnd)
            );

            // Place quiet, borderless muted metadata out of the way at end of the line
            if (metaParts.length > 0) {
              const headEndLine = doc.lineAt(Math.min(replaceEnd, docLen));
              decos.push(
                Decoration.widget({
                  widget: new PillWidget(
                    escapeHtml(metaParts.join(' · ')),
                    'ft-item-meta-quiet',
                    undefined,
                    currentExerciseId ?? undefined
                  ),
                  side: 1,
                }).range(headEndLine.to)
              );
            }
          }

          // Render inline figure={...} as a clean compact block strip (never crammed inside the question line!)
          if (inlineFig && inlineFig.kind.kind === 'figure') {
            const figLine = doc.lineAt(Math.min(hTo, docLen));
            const hasSvg = Boolean(cfg.figureSvgs[inlineFig.id]);
            decos.push(
              Decoration.widget({
                widget: new FigureStripWidget(
                  inlineFig.id,
                  inlineFig.kind.figureKind === 'ft-plot' ? 'ftplot' : 'TikZ',
                  inlineFig.kind.label,
                  inlineFig.kind.lineCount,
                  hFrom,
                  hTo,
                  hasSvg,
                  currentExerciseId
                ),
                block: true,
                side: 1,
              }).range(figLine.to)
            );
            if (hasSvg) {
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
          }

          visitBlocks(
            node.children.filter((c) => c !== inlineFig),
            inParts,
            currentExerciseId
          );
          break;
        }
        case 'choices': {
          const hasCustomCols = node.kind.cols > 1 || node.kind.shuffle;
          if (hTo > hFrom && !selectionTouchesLines(state, hFrom, hTo)) {
            if (hasCustomCols) {
              const label = [
                node.kind.cols > 1 ? `${node.kind.cols} cols` : '',
                node.kind.shuffle ? 'shuffled' : '',
              ]
                .filter(Boolean)
                .join(' · ');
              decos.push(
                Decoration.replace({
                  widget: new PillWidget(escapeHtml(label), 'ft-quiet-tag', hFrom),
                }).range(hFrom, hTo)
              );
            } else {
              decos.push(Decoration.line({ class: 'ft-line-collapsed-tag' }).range(doc.lineAt(hFrom).from));
              decos.push(Decoration.replace({}).range(hFrom, hTo));
            }
          }
          if (node.tailSpan) {
            const tFrom = Math.max(0, Math.min(node.tailSpan.start, docLen));
            const tTo = Math.max(tFrom, Math.min(node.tailSpan.end, docLen));
            if (tTo > tFrom && !selectionTouchesLines(state, tFrom, tTo)) {
              decos.push(Decoration.line({ class: 'ft-line-collapsed-tag' }).range(doc.lineAt(tFrom).from));
              decos.push(Decoration.replace({}).range(tFrom, tTo));
            }
          }
          visitBlocks(node.children, inParts, currentExerciseId);
          break;
        }
        case 'choice': {
          if (hTo > hFrom && !selectionTouchesStrict(state, hFrom, hTo)) {
            const icon = node.kind.correct
              ? '■'
              : node.kind.fixed
              ? `□${iconHtml('lock')}`
              : '□';
            const cls = node.kind.correct
              ? 'ft-choice-bullet correct'
              : 'ft-choice-bullet wrong';
            const cond = node.kind.condition
              ? `<span class="ft-quiet-tag">if ${escapeHtml(node.kind.condition)}</span>`
              : '';
            decos.push(
              Decoration.replace({
                widget: new PillWidget(`${icon}${cond}`, cls, hFrom + 1),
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
                  from + 1
                ),
              }).range(from, to)
            );
          } else {
            if (hTo > hFrom && !selectionTouchesStrict(state, hFrom, hTo)) {
              decos.push(
                Decoration.replace({
                  widget: new PillWidget('SOL', 'ft-sol-label', hFrom + 1),
                }).range(hFrom, hTo)
              );
            }
            if (node.tailSpan) {
              const tFrom = Math.max(0, Math.min(node.tailSpan.start, docLen));
              const tTo = Math.max(tFrom, Math.min(node.tailSpan.end, docLen));
              if (tTo > tFrom && !selectionTouchesStrict(state, tFrom, tTo)) {
                decos.push(Decoration.replace({}).range(tFrom, tTo));
              }
            }
          }
          break;
        }
        case 'figure': {
          if (!node.kind.inlineOption && to > from && !selectionTouchesStrict(state, from, to)) {
            const tag = node.kind.figureKind === 'ft-plot' ? 'ftplot' : 'TikZ';
            const hasSvg = Boolean(cfg.figureSvgs[node.id]);
            decos.push(
              Decoration.replace({
                widget: new FigureStripWidget(
                  node.id,
                  tag,
                  node.kind.label,
                  node.kind.lineCount,
                  from,
                  to,
                  hasSvg,
                  currentExerciseId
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
          if (hTo > hFrom && !selectionTouchesStrict(state, hFrom, hTo)) {
            const label =
              node.kind.macroName === 'answergrid'
                ? 'Answer Grid'
                : `Final Score${node.kind.style ? ` · ${node.kind.style}` : ''}`;
            decos.push(
              Decoration.replace({
                widget: new PillWidget(escapeHtml(label), 'ft-footer-pill', hFrom + 1),
              }).range(hFrom, hTo)
            );
          }
          break;
        }
        default:
          visitBlocks(node.children, inParts, currentExerciseId);
      }
    }
  };

  visitBlocks(ast.blocks, false, null);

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
          e.is(toggleExerciseRevealEffect) ||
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

/* ---- Viewport-only Inline KaTeX + Monospace LaTeX Token Styling (O(visible lines)!) ---- */

function buildViewportDecorations(view: EditorView): DecorationSet {
  const state = view.state;
  const cfg = state.field(concealConfigField);
  const doc = state.doc;
  const docLen = doc.length;
  const decos: Range<Decoration>[] = [];
  const rawCodeRanges = collectRawCodeRanges(cfg, docLen);

  const inRawCode = (pos: number): boolean => {
    if (!cfg.concealEnabled) return true;
    for (const r of rawCodeRanges) {
      if (pos >= r.from && pos < r.to) return true;
    }
    return false;
  };

  for (const { from, to } of view.visibleRanges) {
    const text = doc.sliceString(from, to);
    const len = text.length;
    let i = 0;

    while (i < len) {
      const ch = text[i];

      // Line comment % ... (always monospace!)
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
          if (!inRawCode(absFrom) && !selectionTouches(state, absFrom, absTo)) {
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
          if (!inRawCode(absFrom) && !selectionTouches(state, absFrom, absTo)) {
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

      // LaTeX commands & inline formatting macros
      if (ch === '\\') {
        const m = text.slice(i).match(/^\\([a-zA-Z@]+\*?)/);
        if (m) {
          const cmd = m[1];
          const cmdEnd = i + m[0].length;
          const absFrom = from + i;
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
              const absTo = from + k;
              const innerFrom = from + cmdEnd + 1;
              const innerTo = from + k - 1;
              if (!inRawCode(absFrom) && !selectionTouches(state, absFrom, absTo)) {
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

          // Standard LaTeX command in monospace
          decos.push(Decoration.mark({ class: 'tok-tex-cmd' }).range(absFrom, from + cmdEnd));

          // Also style any immediately following `[...]` option block in monospace so code options never render in proportional font!
          let scan = cmdEnd;
          if (text[scan] === '[') {
            let depth = 1;
            let k = scan + 1;
            while (k < len && depth > 0 && text[k] !== '\n') {
              if (text[k] === '\\') {
                k += 2;
                continue;
              }
              if (text[k] === '[') depth++;
              else if (text[k] === ']') depth--;
              k++;
            }
            if (depth === 0) {
              decos.push(Decoration.mark({ class: 'tok-tex-opt' }).range(from + scan, from + k));
              scan = k;
            }
          }

          // For pure code commands (\begin{...}, \end{...}, \qty{...}{...}, \unit{...}, \num{...}, \useval{...}, \randint{...}),
          // keep their `{...}` arguments in monospace too!
          if (
            cmd === 'begin' ||
            cmd === 'end' ||
            cmd === 'qty' ||
            cmd === 'unit' ||
            cmd === 'num' ||
            cmd === 'useval' ||
            cmd === 'randint' ||
            cmd === 'inteval' ||
            cmd === 'bonusexercisescore' ||
            cmd === 'usepackage' ||
            cmd === 'documentclass' ||
            cmd === 'testsetup' ||
            cmd === 'testheader'
          ) {
            while (text[scan] === '{') {
              let depth = 1;
              let k = scan + 1;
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
                decos.push(Decoration.mark({ class: 'tok-tex-opt' }).range(from + scan, from + k));
                scan = k;
              } else {
                break;
              }
            }
          }

          i = scan;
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
          tr.effects.some(
            (e) =>
              e.is(setConcealEnabledEffect) ||
              e.is(setAstEffect) ||
              e.is(setPreambleCollapsedEffect) ||
              e.is(toggleExerciseRevealEffect)
          )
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
