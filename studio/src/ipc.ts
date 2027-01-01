import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import * as Y from 'yjs';
import type {
  AiMode,
  BlockNode,
  Diagnostic,
  DocSyncResult,
  DocumentAst,
  OpenDocSnapshot,
  ScoreSummary,
  Span,
  StudioConfig,
  WorkspaceConfig,
  WorkspaceFileEntry,
} from './types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/* ---- Native Tauri IPC API ---- */

export async function getConfig(): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('get_config');
  return browserMock.getConfig();
}

export async function addWorkspace(workspace: WorkspaceConfig): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('add_workspace', { workspace });
  return browserMock.addWorkspace(workspace);
}

export async function removeWorkspace(workspaceId: string): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('remove_workspace', { workspaceId });
  return browserMock.removeWorkspace(workspaceId);
}

export async function setAiMode(mode: AiMode): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('set_ai_mode', { mode });
  return browserMock.setAiMode(mode);
}

export async function listFiles(workspaceId: string): Promise<WorkspaceFileEntry[]> {
  if (isTauriRuntime()) return invoke<WorkspaceFileEntry[]>('list_files', { workspaceId });
  return browserMock.listFiles(workspaceId);
}

export async function newExamFile(
  workspaceId: string,
  relPath: string,
  title: string,
  className: string,
  subject: string
): Promise<OpenDocSnapshot> {
  if (isTauriRuntime()) {
    return invoke<OpenDocSnapshot>('new_exam_file', {
      workspaceId,
      relPath,
      title,
      className,
      subject,
    });
  }
  return browserMock.newExamFile(workspaceId, relPath, title, className, subject);
}

export async function openDoc(absPath: string): Promise<OpenDocSnapshot> {
  if (isTauriRuntime()) return invoke<OpenDocSnapshot>('open_doc', { absPath });
  return browserMock.openDoc(absPath);
}

export async function closeDoc(fileId: string): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('close_doc', { fileId });
  browserMock.closeDoc(fileId);
}

export async function applyYjsUpdate(
  fileId: string,
  update: Uint8Array
): Promise<DocSyncResult> {
  if (isTauriRuntime()) {
    return invoke<DocSyncResult>('apply_yjs_update', {
      fileId,
      update: Array.from(update),
    });
  }
  return browserMock.applyYjsUpdate(fileId, update);
}

export async function replaceDocRange(
  fileId: string,
  from: number,
  to: number,
  replacement: string
): Promise<DocSyncResult> {
  if (isTauriRuntime()) {
    return invoke<DocSyncResult>('replace_doc_range', {
      fileId,
      from,
      to,
      replacement,
    });
  }
  return browserMock.replaceDocRange(fileId, from, to, replacement);
}

export async function saveDoc(fileId: string): Promise<boolean> {
  if (isTauriRuntime()) return invoke<boolean>('save_doc', { fileId });
  return browserMock.saveDoc(fileId);
}

export async function pickFolder(title: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openDialog({ directory: true, multiple: false, title });
  return typeof selected === 'string' ? selected : null;
}

/* ---- Lightweight Browser-Only Dev Fallback (so `npm run dev` works outside Tauri too) ---- */

const DEMO_PHYSICS_TEX = String.raw`\documentclass[10pt]{article}
\usepackage[subject=physics, seed=2026]{fancytests}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\renewcommand*\familydefault{\sfdefault}
\geometry{a4paper, top=15mm, bottom=15mm, left=17.5mm, right=17.5mm}
\linespread{1.25}

\testsetup{class=3G, dsa=none, labels=letters, mcq=margin, decimal={,}, diff-marks=teacher}

\begin{document}

\testheader[date=22/05/2026, title={Forze, moto ed energia}]

\noindent Dove serve, usa $g = \qty{9.81}{m/s^2}$.

\exercise[motivation=1] Rispondi ai seguenti quesiti (punteggio parziale per risposte errate ma motivate).
\begin{parts}
  % @ai change the setting from an inclined plane to a ski lift and recheck forces
  \itemx[pts=1, diff=1, figure={%
      \begin{tikzpicture}[scale=.95]
        \draw[thick] (0,0) -- (4.2,0) -- (4.2,2.42) -- cycle;
        \draw[surface] (0,0) -- (4.2,0);
        \node[body, minimum size=6.5mm, rotate=30] (b) at (2.05,1.58) {};
        \draw[force] (b.center) -- ++(0,-1) node[right] {$m\vb{g}$};
      \end{tikzpicture}}]
    Un blocco di massa $m$ è fermo su un piano inclinato. Quanto vale il modulo della forza normale esercitata dal piano?
    \begin{choices}
      \correct $mg \cos\theta$
      \choice $mg \sin\theta$
      \choice $mg \tan\theta$
      \choice $mg$
    \end{choices}
    \begin{solution} La forza normale equilibra la componente del peso perpendicolare al piano. \end{solution}

  \itemx[pts=1, diff=2] Una molla di costante elastica $k = \qty{200}{N/m}$ viene allungata di $\randint[n]{3}{8}\,\unit{cm}$. Quanto vale la forza elastica?
    \begin{choices}
      \correct $\inteval{2*\useval{n}}\,\unit{N}$
      \choice $\inteval{20*\useval{n}}\,\unit{N}$
      \choice $\inteval{200*\useval{n}}\,\unit{N}$
      \choice[fixed] Nessuna delle precedenti
    \end{choices}
    \begin{solution} $F = kx = 200 \cdot \num{0.0\useval{n}} = \inteval{2*\useval{n}}\,\unit{N}$. \end{solution}
\end{parts}

\exercise Un'automobile di massa $\qty{1200}{kg}$ viaggia a $\qty{72}{km/h}$ su una strada orizzontale e frena in $\qty{40}{m}$ con accelerazione costante.
\begin{parts}[cols=2, stretch=1.4]
  \itemx[pts=1] Calcola il modulo dell'accelerazione.
    \begin{solution} $v = \qty{20}{m/s}$; $a = \frac{v^2}{2\Delta x} = \qty{5.0}{m/s^2}$. \end{solution}
  \itemx[pts=1.5, diff=3, noreduced] Quanto lavoro compie la forza frenante?
    \begin{solution} $L = -\frac{1}{2}mv^2 = \qty{-2.4e5}{J}$. \end{solution}
\end{parts}

\bonusexercise In ascensore, una persona di massa $\qty{70}{kg}$ sale su una bilancia che le applica una forza di $\qty{600}{N}$. Determina modulo e verso dell'accelerazione.
\bonusexercisescore[1]
\begin{solution} $mg - N = ma \implies a = \qty{1.2}{m/s^2}$ verso il basso. \end{solution}

\vfill
\finalscore[style=table]
\end{document}
`;

const DEMO_MATH_TEX = String.raw`\documentclass[10pt]{article}
\usepackage{fancytests}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\renewcommand*\familydefault{\sfdefault}
\geometry{a4paper, top=15mm, bottom=17mm, left=17.5mm, right=17.5mm}
\linespread{1.25}

\testsetup{class=4M, dsa=none, style=compact, labels=boxed, mcq=band, showversion, diff-marks=teacher}

\begin{document}
\newcommand{\verifica}{%
\testheader[date=20/03/2026, title={Esponenziali e logaritmi}]

\exercise Risolvi le seguenti equazioni e disequazioni.
\begin{parts}[cols=2]
  \itemx[pts=1] $4^x - 5 \cdot 2^x + 4 = 0$
    \begin{solution} $t = 2^x$: $t^2 - 5t + 4 = 0 \implies x = 0 \lor x = 2$. \end{solution}
  \itemx[pts=1, diff=2, noreduced] $\left(\dfrac{1}{2}\right)^{x^2 - 3x} \geq \dfrac{1}{16}$
    \begin{solution} Base minore di $1$: $-1 \leq x \leq 4$. \end{solution}
\end{parts}

\exercise Rispondi ai seguenti quesiti.
\begin{parts}
  \itemx[pts=0.5, diff=2] Se $\log_2 a = \randint[n]{4}{7}$, quanto vale $\log_2(8a^2)$?
    \begin{choices}
      \correct $\inteval{3 + 2*\useval{n}}$
      \choice $\inteval{8 + 2*\useval{n}}$
      \choice $\inteval{6*\useval{n}}$
      \choice $\inteval{3 + \useval{n}*\useval{n}}$
    \end{choices}
    \begin{solution} $\log_2 8 + 2\log_2 a = 3 + 2\cdot\useval{n}$. \end{solution}
\end{parts}

\vfill
\answergrid
\finalscore}

\copies[seed=101]{2}{\verifica}
\end{document}
`;

function lineOfOffset(text: string, pos: number): number {
  let ln = 1;
  for (let i = 0; i < pos && i < text.length; i++) if (text[i] === '\n') ln++;
  return ln;
}

function makeSpan(text: string, start: number, end: number): Span {
  return {
    start,
    end,
    startLine: lineOfOffset(text, start),
    endLine: lineOfOffset(text, Math.max(start, end - 1)),
  };
}

function scanBraced(src: string, start: number): number | null {
  if (start >= src.length || src[start] !== '{') return null;
  let i = start;
  let depth = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '%') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) return i + 1;
    }
    i++;
  }
  return null;
}

function scanBracketed(src: string, start: number): number | null {
  if (start >= src.length || src[start] !== '[') return null;
  let i = start + 1;
  let braceDepth = 0;
  let bracketDepth = 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '%') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (ch === '{') {
      braceDepth++;
    } else if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
    } else if (ch === '[' && braceDepth === 0) {
      bracketDepth++;
    } else if (ch === ']' && braceDepth === 0) {
      bracketDepth--;
      if (bracketDepth === 0) return i + 1;
    }
    i++;
  }
  return null;
}

function parseBalancedKv(raw?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /[\s,]/.test(raw[i])) i++;
    if (i >= raw.length) break;
    if (raw[i] === '%') {
      while (i < raw.length && raw[i] !== '\n') i++;
      continue;
    }
    const kStart = i;
    while (i < raw.length && !/[\s=,}]/.test(raw[i])) i++;
    const key = raw.slice(kStart, i).trim();
    while (i < raw.length && /[ \t]/.test(raw[i])) i++;
    if (raw[i] === '=') {
      i++;
      while (i < raw.length && /[\s]/.test(raw[i])) i++;
      if (raw[i] === '{') {
        const end = scanBraced(raw, i);
        if (end !== null) {
          out[key] = raw.slice(i + 1, end - 1).trim();
          i = end;
          continue;
        }
      }
      const vStart = i;
      let bDepth = 0;
      while (i < raw.length) {
        if (raw[i] === '{') bDepth++;
        else if (raw[i] === '}') bDepth = Math.max(0, bDepth - 1);
        else if (raw[i] === ',' && bDepth === 0) break;
        i++;
      }
      out[key] = raw.slice(vStart, i).trim();
    } else if (key) {
      out[key] = 'true';
    }
  }
  return out;
}

/** Browser-only fallback parser (mirrors Rust `studio-core` AST when running `npm run dev` outside Tauri). */
function parseFallbackAst(text: string): DocumentAst {
  const blocks: BlockNode[] = [];
  const diagnostics: Diagnostic[] = [];
  const totals: ScoreSummary = {
    fullPts: 0,
    reducedPts: 0,
    bonusPts: 0,
    exerciseCount: 0,
    itemCount: 0,
    reducedItemCount: 0,
    mcqCount: 0,
  };

  const pkgM = text.match(/\\usepackage(?:\[([^\]]*)\])?\{fancytests\}/);
  const setupM = text.match(/\\testsetup\{([\s\S]*?)\}/);
  const headerIdx = text.indexOf('\\testheader');
  let headerSpan: Span | null = null;
  let headerRawOpts = '';
  if (headerIdx >= 0) {
    let end = headerIdx + '\\testheader'.length;
    if (text[end] === '[') {
      const bEnd = scanBracketed(text, end);
      if (bEnd !== null) {
        headerRawOpts = text.slice(end + 1, bEnd - 1);
        end = bEnd;
      }
    }
    headerSpan = makeSpan(text, headerIdx, end);
    blocks.push({
      id: 'header',
      kind: { kind: 'header' },
      span: headerSpan,
      headSpan: headerSpan,
      tailSpan: null,
      children: [],
    });
  }

  const copiesM = text.match(/\\copies(?:\[([^\]]*)\])?\{(\d+)\}\{[^}]*\}/);
  const docBegin = text.indexOf('\\begin{document}');
  const verificaM = text.match(/\\newcommand\{\\verifica\}\{%?\s*\n?/);
  let preambleEnd = docBegin >= 0 ? docBegin + '\\begin{document}'.length : 0;
  if (verificaM && verificaM.index !== undefined) {
    preambleEnd = Math.max(preambleEnd, verificaM.index + verificaM[0].length);
  }

  const pkgKv = parseBalancedKv(pkgM?.[1]);
  const setupKv = parseBalancedKv(setupM?.[1]);
  const headerKv = parseBalancedKv(headerRawOpts);

  // Locate \exercise and \bonusexercise
  const exMatches: { start: number; headEnd: number; bonus: boolean; opts: string }[] = [];
  for (const m of text.matchAll(/\\(bonusexercise|exercise)\b/g)) {
    const start = m.index!;
    let headEnd = start + m[0].length;
    let opts = '';
    if (text[headEnd] === '[') {
      const bEnd = scanBracketed(text, headEnd);
      if (bEnd !== null) {
        opts = text.slice(headEnd + 1, bEnd - 1);
        headEnd = bEnd;
      }
    }
    exMatches.push({ start, headEnd, bonus: m[1] === 'bonusexercise', opts });
  }

  const footerRe = /\\(finalscore|answergrid)(?:\[([^\]]*)\])?/g;
  const firstFooterIdx = text.search(footerRe);
  const docEndIdx = text.indexOf('\\end{document}');
  const bodyLimit =
    firstFooterIdx >= 0 ? firstFooterIdx : docEndIdx >= 0 ? docEndIdx : text.length;

  let exIdx = 0;
  let bonusIdx = 0;
  const allItems: { node: BlockNode; parentEx: BlockNode }[] = [];

  const trimTrailingWs = (start: number, end: number): number => {
    let e = end;
    while (e > start && /\s/.test(text[e - 1])) e--;
    return e;
  };

  for (let i = 0; i < exMatches.length; i++) {
    const em = exMatches[i];
    const nextStart = exMatches[i + 1]?.start ?? bodyLimit;
    const exEnd = trimTrailingWs(em.start, nextStart);
    if (em.bonus) bonusIdx++;
    else exIdx++;
    totals.exerciseCount++;
    const kv = parseBalancedKv(em.opts);
    const exId = em.bonus ? `bonus-${bonusIdx}` : `ex-${exIdx}`;
    const slice = text.slice(em.start, nextStart);
    const exChildren: BlockNode[] = [];

    // Find parts environments inside exercise
    const partsRanges: { start: number; end: number; node: BlockNode }[] = [];
    for (const pm of slice.matchAll(/\\begin\{parts\}/g)) {
      const pStart = em.start + pm.index!;
      let pHeadEnd = pStart + pm[0].length;
      let pOpts = '';
      if (text[pHeadEnd] === '[') {
        const bEnd = scanBracketed(text, pHeadEnd);
        if (bEnd !== null) {
          pOpts = text.slice(pHeadEnd + 1, bEnd - 1);
          pHeadEnd = bEnd;
        }
      }
      const endTag = '\\end{parts}';
      const endPos = text.indexOf(endTag, pHeadEnd);
      if (endPos >= 0 && endPos < nextStart) {
        const pkv = parseBalancedKv(pOpts);
        const pNode: BlockNode = {
          id: `${exId}.parts-${partsRanges.length + 1}`,
          kind: {
            kind: 'parts',
            cols: pkv.cols ? parseInt(pkv.cols, 10) || 1 : 1,
            stretch: pkv.stretch ? parseFloat(pkv.stretch) || null : null,
            shuffle: pkv.shuffle === 'true',
          },
          span: makeSpan(text, pStart, endPos + endTag.length),
          headSpan: makeSpan(text, pStart, pHeadEnd),
          tailSpan: makeSpan(text, endPos, endPos + endTag.length),
          children: [],
        };
        partsRanges.push({ start: pStart, end: endPos + endTag.length, node: pNode });
        exChildren.push(pNode);
      }
    }

    // Find \itemx inside exercise using balanced bracket scanner
    const itemStarts: { start: number; headEnd: number; opts: string }[] = [];
    for (const im of slice.matchAll(/\\itemx\b/g)) {
      const iStart = em.start + im.index!;
      let iHeadEnd = iStart + im[0].length;
      let iOpts = '';
      if (text[iHeadEnd] === '[') {
        const bEnd = scanBracketed(text, iHeadEnd);
        if (bEnd !== null) {
          iOpts = text.slice(iHeadEnd + 1, bEnd - 1);
          iHeadEnd = bEnd;
        }
      }
      itemStarts.push({ start: iStart, headEnd: iHeadEnd, opts: iOpts });
    }

    const exNode: BlockNode = {
      id: exId,
      kind: {
        kind: 'exercise',
        index: em.bonus ? bonusIdx : exIdx,
        bonus: em.bonus,
        diff: kv.diff ? parseInt(kv.diff, 10) : null,
        title: kv.title ?? null,
        motivation: kv.motivation ? parseInt(kv.motivation, 10) : null,
        explicitPts: null,
        noreduced: false,
      },
      span: makeSpan(text, em.start, exEnd),
      headSpan: makeSpan(text, em.start, em.headEnd),
      tailSpan: null,
      children: exChildren,
    };

    for (let j = 0; j < itemStarts.length; j++) {
      const it = itemStarts[j];
      const enclosingParts = partsRanges.find((p) => it.start >= p.start && it.start < p.end);
      const rawItemEnd = Math.min(
        itemStarts[j + 1]?.start ?? nextStart,
        enclosingParts ? enclosingParts.node.tailSpan!.start : nextStart
      );
      const itemEnd = trimTrailingWs(it.start, rawItemEnd);
      totals.itemCount++;
      const ikv = parseBalancedKv(it.opts);
      const pts = ikv.pts ? parseFloat(ikv.pts) : null;
      const noreduced = ikv.noreduced === 'true';
      if (!noreduced && !em.bonus) totals.reducedItemCount++;
      if (pts !== null && !Number.isNaN(pts)) {
        if (em.bonus) totals.bonusPts += pts;
        else {
          totals.fullPts += pts;
          if (!noreduced) totals.reducedPts += pts;
        }
      }

      const itemChildren: BlockNode[] = [];
      if (ikv.figure) {
        const figText = ikv.figure;
        const isPlot = figText.includes('ftplot') || figText.includes('axis');
        const lineCount = figText.split('\n').length;
        itemChildren.push({
          id: `${exId}.item-${j + 1}.fig`,
          kind: {
            kind: 'figure',
            figureKind: isPlot ? 'ft-plot' : 'tikz-picture',
            label: isPlot ? 'Grafico' : 'Figura TikZ',
            lineCount,
            inlineOption: true,
          },
          span: makeSpan(text, it.start, it.headEnd),
          headSpan: makeSpan(text, it.start, it.headEnd),
          tailSpan: null,
          children: [],
        });
      }

      const itemSlice = text.slice(it.headEnd, itemEnd);
      // Nested choices inside item
      for (const chEnv of itemSlice.matchAll(/\\begin\{choices\}/g)) {
        const cStart = it.headEnd + chEnv.index!;
        let cHeadEnd = cStart + chEnv[0].length;
        let cOpts = '';
        if (text[cHeadEnd] === '[') {
          const bEnd = scanBracketed(text, cHeadEnd);
          if (bEnd !== null) {
            cOpts = text.slice(cHeadEnd + 1, bEnd - 1);
            cHeadEnd = bEnd;
          }
        }
        const cEndTag = '\\end{choices}';
        const cEndPos = text.indexOf(cEndTag, cHeadEnd);
        if (cEndPos >= 0 && cEndPos < itemEnd) {
          totals.mcqCount++;
          const ckv = parseBalancedKv(cOpts);
          const chChildren: BlockNode[] = [];
          const innerChoices = text.slice(cHeadEnd, cEndPos);
          for (const cm of innerChoices.matchAll(/\\(correct|choice)(?:\[([^\]]*)\])?/g)) {
            const s = cHeadEnd + cm.index!;
            const e = s + cm[0].length;
            chChildren.push({
              id: `ch-${s}`,
              kind: {
                kind: 'choice',
                correct: cm[1] === 'correct',
                fixed: Boolean(cm[2]?.includes('fixed')),
                condition: null,
                textPreview: '',
              },
              span: makeSpan(text, s, e),
              headSpan: makeSpan(text, s, e),
              tailSpan: null,
              children: [],
            });
          }
          itemChildren.push({
            id: `${exId}.item-${j + 1}.choices`,
            kind: {
              kind: 'choices',
              cols: ckv.cols ? parseInt(ckv.cols, 10) || 1 : 1,
              shuffle: ckv.noshuffle !== 'true',
            },
            span: makeSpan(text, cStart, cEndPos + cEndTag.length),
            headSpan: makeSpan(text, cStart, cHeadEnd),
            tailSpan: makeSpan(text, cEndPos, cEndPos + cEndTag.length),
            children: chChildren,
          });
        }
      }

      // Nested solutions inside item
      for (const sm of itemSlice.matchAll(/\\begin\{solution\}([\s\S]*?)\\end\{solution\}/g)) {
        const s = it.headEnd + sm.index!;
        const e = s + sm[0].length;
        itemChildren.push({
          id: `sol-${s}`,
          kind: { kind: 'solution' },
          span: makeSpan(text, s, e),
          headSpan: makeSpan(text, s, s + '\\begin{solution}'.length),
          tailSpan: makeSpan(text, e - '\\end{solution}'.length, e),
          children: [],
        });
      }

      const itemNode: BlockNode = {
        id: `${exId}.item-${j + 1}`,
        kind: {
          kind: 'item',
          letter: String.fromCharCode(97 + j),
          pts: pts !== null && !Number.isNaN(pts) ? pts : null,
          ptsRaw: ikv.pts ?? null,
          diff: ikv.diff ? parseInt(ikv.diff, 10) : null,
          noreduced,
          motivation: ikv.motivation ? parseInt(ikv.motivation, 10) : null,
        },
        span: makeSpan(text, it.start, itemEnd),
        headSpan: makeSpan(text, it.start, it.headEnd),
        tailSpan: null,
        children: itemChildren,
      };
      allItems.push({ node: itemNode, parentEx: exNode });
      if (enclosingParts) enclosingParts.node.children.push(itemNode);
      else exChildren.push(itemNode);
    }

    // Solutions directly on exercise (e.g., bonusexercise without \itemx)
    if (itemStarts.length === 0) {
      for (const sm of slice.matchAll(/\\begin\{solution\}([\s\S]*?)\\end\{solution\}/g)) {
        const s = em.start + sm.index!;
        const e = s + sm[0].length;
        exChildren.push({
          id: `sol-${s}`,
          kind: { kind: 'solution' },
          span: makeSpan(text, s, e),
          headSpan: makeSpan(text, s, s + '\\begin{solution}'.length),
          tailSpan: makeSpan(text, e - '\\end{solution}'.length, e),
          children: [],
        });
      }
    }

    const bonusScoreM = slice.match(/\\bonusexercisescore\[([\d.]+)\]/);
    if (em.bonus && bonusScoreM) {
      totals.bonusPts += parseFloat(bonusScoreM[1]);
    }

    blocks.push(exNode);
  }

  // Footer macros (\answergrid, \finalscore)
  for (const fm of text.matchAll(/\\(finalscore|answergrid)(?:\[([^\]]*)\])?/g)) {
    const s = fm.index!;
    const e = s + fm[0].length;
    const fkv = parseBalancedKv(fm[2]);
    blocks.push({
      id: `footer-${s}`,
      kind: { kind: 'footer', macroName: fm[1], style: fkv.style ?? null },
      span: makeSpan(text, s, e),
      headSpan: makeSpan(text, s, e),
      tailSpan: null,
      children: [],
    });
  }

  // % @ai comments with lexical sibling-first scope targeting (matching Rust studio-core)
  const aiComments: DocumentAst['aiComments'] = [];
  let aiIdx = 0;
  for (const am of text.matchAll(/^[ \t]*%\s*@ai\s+(.*)$/gm)) {
    aiIdx++;
    const s = am.index!;
    const e = s + am[0].length;
    const cSpan = makeSpan(text, s, e);
    const docTarget = {
      blockId: 'document',
      label: 'Whole document',
      span: makeSpan(text, 0, text.length),
    };

    const nextItem = allItems.find(
      ({ node, parentEx }) =>
        node.span.start >= e && s >= parentEx.span.start && s <= parentEx.span.end
    );
    const enclosingEx = blocks.find(
      (b) => b.kind.kind === 'exercise' && b.span.start <= s && b.span.end >= s
    );
    const nextEx = blocks.find((b) => b.kind.kind === 'exercise' && b.span.start >= e);

    const chain: DocumentAst['aiComments'][number]['scopeChain'] = [];
    if (nextItem && nextItem.node.kind.kind === 'item') {
      const exLabel =
        nextItem.parentEx.kind.kind === 'exercise'
          ? nextItem.parentEx.kind.bonus
            ? 'Bonus'
            : `Exercise ${nextItem.parentEx.kind.index}`
          : nextItem.parentEx.id;
      chain.push({
        blockId: nextItem.node.id,
        label: `Item ${nextItem.node.kind.letter})`,
        span: nextItem.node.span,
      });
      chain.push({
        blockId: nextItem.parentEx.id,
        label: exLabel,
        span: nextItem.parentEx.span,
      });
    } else if (enclosingEx && enclosingEx.kind.kind === 'exercise') {
      chain.push({
        blockId: enclosingEx.id,
        label: enclosingEx.kind.bonus ? 'Bonus' : `Exercise ${enclosingEx.kind.index}`,
        span: enclosingEx.span,
      });
    } else if (nextEx && nextEx.kind.kind === 'exercise') {
      chain.push({
        blockId: nextEx.id,
        label: nextEx.kind.bonus ? 'Bonus' : `Exercise ${nextEx.kind.index}`,
        span: nextEx.span,
      });
    }
    chain.push(docTarget);

    aiComments.push({
      id: `ai-${aiIdx}`,
      prompt: am[1].trim(),
      commentSpan: cSpan,
      closeCommentSpan: null,
      explicitBlock: false,
      defaultTarget: chain[0],
      scopeChain: chain,
    });
  }

  return {
    preambleSpan: preambleEnd > 0 ? makeSpan(text, 0, preambleEnd) : null,
    preambleStylesHash: 'browser-dev',
    setup: {
      className: setupKv.class ?? headerKv.class ?? null,
      subject: setupKv.subject ?? pkgKv.subject ?? 'math',
      date: headerKv.date ?? setupKv.date ?? null,
      title: headerKv.title ?? setupKv.title ?? null,
      dsa: setupKv.dsa ?? null,
      style: setupKv.style ?? null,
      labels: setupKv.labels ?? null,
      mcq: setupKv.mcq ?? null,
      copies: copiesM ? parseInt(copiesM[2], 10) : null,
      seed: pkgKv.seed ?? null,
      diffMarks: setupKv['diff-marks'] ?? null,
      recovery: headerKv.recovery ?? null,
      testsetupSpan: setupM ? makeSpan(text, setupM.index!, setupM.index! + setupM[0].length) : null,
      testheaderSpan: headerSpan,
      copiesSpan: copiesM ? makeSpan(text, copiesM.index!, copiesM.index! + copiesM[0].length) : null,
      usepackageSpan: pkgM ? makeSpan(text, pkgM.index!, pkgM.index! + pkgM[0].length) : null,
    },
    blocks,
    aiComments,
    totals,
    diagnostics,
  };
}

const browserMock = (() => {
  const cfg: StudioConfig = {
    fancytestsRepoPath: '/fancytests',
    aiMode: 'acp',
    workspaces: [
      {
        id: 'ws-demo',
        name: 'Examples (Preview)',
        sourcesDir: '/fancytests/examples',
        exportsDir: '/fancytests/verifiche',
        defaultSubject: 'physics',
        extraStyleGuides: [],
      },
    ],
  };

  const files = new Map<string, string>([
    ['/fancytests/examples/02-verifica-fisica.tex', DEMO_PHYSICS_TEX],
    ['/fancytests/examples/01-verifica-matematica.tex', DEMO_MATH_TEX],
  ]);

  const docs = new Map<string, { yDoc: Y.Doc; rev: number; saved: string }>();

  return {
    getConfig: async () => structuredClone(cfg),
    addWorkspace: async (ws: WorkspaceConfig) => {
      cfg.workspaces.push(ws);
      return structuredClone(cfg);
    },
    removeWorkspace: async (id: string) => {
      cfg.workspaces = cfg.workspaces.filter((w) => w.id !== id);
      return structuredClone(cfg);
    },
    setAiMode: async (mode: AiMode) => {
      cfg.aiMode = mode;
      return structuredClone(cfg);
    },
    listFiles: async (wsId: string): Promise<WorkspaceFileEntry[]> => {
      if (wsId !== 'ws-demo') return [];
      return [...files.keys()].map((abs) => ({
        workspaceId: wsId,
        relPath: abs.split('/').pop()!,
        absPath: abs,
        name: abs.split('/').pop()!,
        isDir: false,
        children: [],
      }));
    },
    newExamFile: async (
      wsId: string,
      relPath: string,
      title: string,
      className: string,
      subject: string
    ): Promise<OpenDocSnapshot> => {
      const abs = `/fancytests/examples/${relPath}`;
      const content = `\\documentclass[10pt]{article}\n\\usepackage[subject=${subject}]{fancytests}\n\\testsetup{class=${className}}\n\\begin{document}\n\\testheader[title={${title}}]\n\n\\exercise Primo esercizio.\n\\begin{parts}\n  \\itemx[pts=1] Quesito.\n    \\begin{solution} Soluzione. \\end{solution}\n\\end{parts}\n\\finalscore\n\\end{document}\n`;
      files.set(abs, content);
      void wsId;
      return browserMock.openDoc(abs);
    },
    openDoc: async (absPath: string): Promise<OpenDocSnapshot> => {
      let entry = docs.get(absPath);
      if (!entry) {
        const raw = files.get(absPath) ?? '';
        const yDoc = new Y.Doc();
        yDoc.getText('content').insert(0, raw);
        entry = { yDoc, rev: 1, saved: raw };
        docs.set(absPath, entry);
      }
      const text = entry.yDoc.getText('content').toString();
      return {
        fileId: absPath,
        path: absPath,
        yjsState: Array.from(Y.encodeStateAsUpdate(entry.yDoc)),
        text,
        dirty: text !== entry.saved,
        rev: entry.rev,
        ast: parseFallbackAst(text),
      };
    },
    closeDoc: (id: string) => {
      docs.get(id)?.yDoc.destroy();
      docs.delete(id);
    },
    applyYjsUpdate: async (id: string, update: Uint8Array): Promise<DocSyncResult> => {
      const entry = docs.get(id)!;
      Y.applyUpdate(entry.yDoc, update);
      entry.rev++;
      const text = entry.yDoc.getText('content').toString();
      return {
        fileId: id,
        dirty: text !== entry.saved,
        rev: entry.rev,
        ast: parseFallbackAst(text),
        yjsUpdate: null,
      };
    },
    replaceDocRange: async (
      id: string,
      from: number,
      to: number,
      replacement: string
    ): Promise<DocSyncResult> => {
      const entry = docs.get(id)!;
      const svBefore = Y.encodeStateVector(entry.yDoc);
      const yText = entry.yDoc.getText('content');
      entry.yDoc.transact(() => {
        if (to > from) yText.delete(from, to - from);
        if (replacement) yText.insert(from, replacement);
      });
      const diff = Y.encodeStateAsUpdate(entry.yDoc, svBefore);
      entry.rev++;
      const text = yText.toString();
      return {
        fileId: id,
        dirty: text !== entry.saved,
        rev: entry.rev,
        ast: parseFallbackAst(text),
        yjsUpdate: Array.from(diff),
      };
    },
    saveDoc: async (id: string) => {
      const entry = docs.get(id);
      if (!entry) return false;
      const text = entry.yDoc.getText('content').toString();
      entry.saved = text;
      files.set(id, text);
      return true;
    },
  };
})();
