import { iconHtml } from '../icons';
import type { DocumentAst } from '../types';

export interface PreambleEditCallbacks {
  onReplaceRange: (from: number, to: number, replacement: string) => void;
  onTogglePreambleFold: () => void;
}

/**
 * Surgically update or insert a `key=value` inside `\testsetup{...}` or `\testheader[...]`
 * without touching surrounding comments or custom \pgfplotsset rules.
 */
function patchKeyInSpan(
  docText: string,
  spanStart: number,
  spanEnd: number,
  key: string,
  value: string,
  wrapBracesIfNeeded: boolean
): { from: number; to: number; replacement: string } {
  const snippet = docText.slice(spanStart, spanEnd);
  const formattedVal =
    wrapBracesIfNeeded && (value.includes(',') || value.includes(' ') || value.includes('['))
      ? `{${value}}`
      : value;

  // Match existing key = {value} or key = value
  const keyRe = new RegExp(`(\\b${key}\\s*=\\s*)(\\{[^{}]*\\}|[^,\\]\\}]+)`, 'm');
  if (keyRe.test(snippet)) {
    const replaced = snippet.replace(keyRe, `$1${formattedVal}`);
    return { from: spanStart, to: spanEnd, replacement: replaced };
  }

  // Otherwise insert before closing delimiter `}` or `]`
  const closeIdx = Math.max(snippet.lastIndexOf('}'), snippet.lastIndexOf(']'));
  if (closeIdx > 0) {
    const before = snippet.slice(0, closeIdx).trimEnd();
    const sep = before.endsWith('{') || before.endsWith('[') ? '' : ', ';
    const replaced = `${before}${sep}${key}=${formattedVal}${snippet.slice(closeIdx)}`;
    return { from: spanStart, to: spanEnd, replacement: replaced };
  }
  return { from: spanStart, to: spanEnd, replacement: snippet };
}

function fmtPts(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export function renderPreambleBar(
  container: HTMLElement,
  ast: DocumentAst | null,
  docText: string,
  preambleCollapsed: boolean,
  callbacks: PreambleEditCallbacks
): void {
  if (!ast) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  const { setup, totals } = ast;

  const frag = document.createDocumentFragment();

  // Fold / Unfold raw preamble button
  const foldBtn = document.createElement('button');
  foldBtn.type = 'button';
  foldBtn.className = 'mini-btn';
  foldBtn.innerHTML = `${iconHtml('chevron', preambleCollapsed ? '' : 'rot-90')}<span>Preamble</span>`;
  foldBtn.title = 'Fold or unfold raw LaTeX preamble';
  foldBtn.addEventListener('click', callbacks.onTogglePreambleFold);
  frag.append(foldBtn);

  // Title chip (edits \testheader[...])
  const titleWrap = document.createElement('label');
  titleWrap.className = 'preamble-field title-field';
  titleWrap.innerHTML = '<span>Title</span>';
  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.value = setup.title ?? '';
  titleInput.placeholder = 'Titolo verifica';
  titleInput.addEventListener('change', () => {
    const span = setup.testheaderSpan ?? setup.testsetupSpan;
    if (!span) return;
    const p = patchKeyInSpan(docText, span.start, span.end, 'title', titleInput.value.trim(), true);
    callbacks.onReplaceRange(p.from, p.to, p.replacement);
  });
  titleWrap.append(titleInput);
  frag.append(titleWrap);

  // Class chip
  const classWrap = document.createElement('label');
  classWrap.className = 'preamble-field short-field';
  classWrap.innerHTML = '<span>Class</span>';
  const classInput = document.createElement('input');
  classInput.type = 'text';
  classInput.value = setup.className ?? '';
  classInput.placeholder = '3G';
  classInput.addEventListener('change', () => {
    const span = setup.testsetupSpan ?? setup.testheaderSpan;
    if (!span) return;
    const p = patchKeyInSpan(docText, span.start, span.end, 'class', classInput.value.trim(), false);
    callbacks.onReplaceRange(p.from, p.to, p.replacement);
  });
  classWrap.append(classInput);
  frag.append(classWrap);

  // Date chip
  const dateWrap = document.createElement('label');
  dateWrap.className = 'preamble-field date-field';
  dateWrap.innerHTML = '<span>Date</span>';
  const dateInput = document.createElement('input');
  dateInput.type = 'text';
  dateInput.value = setup.date ?? '';
  dateInput.placeholder = 'gg/mm/aaaa';
  dateInput.addEventListener('change', () => {
    const span = setup.testheaderSpan ?? setup.testsetupSpan;
    if (!span) return;
    const p = patchKeyInSpan(docText, span.start, span.end, 'date', dateInput.value.trim(), false);
    callbacks.onReplaceRange(p.from, p.to, p.replacement);
  });
  dateWrap.append(dateInput);
  frag.append(dateWrap);

  // Subject select
  const subjWrap = document.createElement('label');
  subjWrap.className = 'preamble-field';
  subjWrap.innerHTML = '<span>Subject</span>';
  const subjSelect = document.createElement('select');
  subjSelect.innerHTML =
    '<option value="math">Matematica</option><option value="physics">Fisica</option>';
  subjSelect.value = setup.subject === 'physics' ? 'physics' : 'math';
  subjSelect.addEventListener('change', () => {
    const span = setup.testsetupSpan ?? setup.usepackageSpan;
    if (!span) return;
    const p = patchKeyInSpan(docText, span.start, span.end, 'subject', subjSelect.value, false);
    callbacks.onReplaceRange(p.from, p.to, p.replacement);
  });
  subjWrap.append(subjSelect);
  frag.append(subjWrap);

  // Copies chip (only shown when \copies is present)
  if (setup.copies !== null && setup.copiesSpan) {
    const copiesWrap = document.createElement('label');
    copiesWrap.className = 'preamble-field short-field';
    copiesWrap.innerHTML = '<span>Copies</span>';
    const copiesInput = document.createElement('input');
    copiesInput.type = 'number';
    copiesInput.min = '1';
    copiesInput.max = '40';
    copiesInput.value = String(setup.copies);
    copiesInput.addEventListener('change', () => {
      const n = Math.max(1, Math.min(40, parseInt(copiesInput.value, 10) || 1));
      const span = setup.copiesSpan!;
      const raw = docText.slice(span.start, span.end);
      const updated = raw.replace(/(\{\s*)\d+(\s*\})/, `$1${n}$2`);
      callbacks.onReplaceRange(span.start, span.end, updated);
    });
    copiesWrap.append(copiesInput);
    frag.append(copiesWrap);
  }

  // Live auto-summed score pills (Full / DSA / Bonus)
  const scoresWrap = document.createElement('div');
  scoresWrap.className = 'preamble-scores';

  const fullPill = document.createElement('span');
  fullPill.className = 'score-chip';
  fullPill.textContent = `${fmtPts(totals.fullPts)} pt`;
  fullPill.title = `${totals.exerciseCount} exercises · ${totals.itemCount} items`;
  scoresWrap.append(fullPill);

  if (totals.reducedPts !== totals.fullPts) {
    const dsaPill = document.createElement('span');
    dsaPill.className = 'score-chip muted';
    dsaPill.textContent = `DSA ${fmtPts(totals.reducedPts)} pt`;
    scoresWrap.append(dsaPill);
  }
  if (totals.bonusPts > 0) {
    const bonusPill = document.createElement('span');
    bonusPill.className = 'score-chip muted';
    bonusPill.textContent = `+${fmtPts(totals.bonusPts)} bonus`;
    scoresWrap.append(bonusPill);
  }

  frag.append(scoresWrap);
  container.replaceChildren(frag);
}
