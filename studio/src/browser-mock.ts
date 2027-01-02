import * as Y from 'yjs';
import type {
  AcceptResult,
  AcpRuntimeStatus,
  AiMode,
  AiTaskView,
  BatchExportResult,
  BlockNode,
  CompileResult,
  Diagnostic,
  DiffHunk,
  DispatchResult,
  DocSyncResult,
  DocumentAst,
  ExamVariant,
  FigureSvgResult,
  GitAiGuardWarning,
  GitCommitEntry,
  GitCommitResult,
  GitWorkspaceStatus,
  LockView,
  McpServerInfo,
  OpenDocSnapshot,
  RevertAiRecord,
  ScoreSummary,
  Span,
  StudioConfig,
  StudioEvent,
  SyncTexPdfTarget,
  SyncTexSourceTarget,
  WorkspaceConfig,
  WorkspaceFileEntry,
} from './types';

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

const DEMO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 140" width="260" height="140">
  <rect width="260" height="140" rx="6" fill="#ffffff"/>
  <path d="M 30 112 L 220 112 L 220 26 Z" fill="#f1f5f9" stroke="#334155" stroke-width="2"/>
  <g transform="translate(128, 60) rotate(-24)">
    <rect x="-15" y="-12" width="30" height="24" rx="2" fill="#0f766e" fill-opacity="0.18" stroke="#0f766e" stroke-width="2"/>
  </g>
  <line x1="128" y1="60" x2="128" y2="112" stroke="#b91c1c" stroke-width="2.2" marker-end="url(#arr)"/>
  <line x1="128" y1="60" x2="108" y2="20" stroke="#0f766e" stroke-width="2.2" marker-end="url(#arr2)"/>
  <text x="135" y="103" font-family="Georgia, serif" font-style="italic" font-size="13" fill="#b91c1c">mg</text>
  <text x="95" y="24" font-family="Georgia, serif" font-style="italic" font-size="13" fill="#0f766e">N</text>
  <text x="58" y="105" font-family="Georgia, serif" font-style="italic" font-size="12" fill="#334155">θ</text>
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#b91c1c"/>
    </marker>
    <marker id="arr2" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f766e"/>
    </marker>
  </defs>
</svg>`;

/** Build a minimal, spec-valid 1-page PDF binary in JS so lazy PDF.js renders cleanly in browser preview mode. */
function buildMockPdfBytes(title: string, variant: ExamVariant): number[] {
  const safe = (s: string) => s.replace(/[()\\]/g, '').replace(/[^\x20-\x7e]/g, ' ');
  const variantLabel =
    variant === 'teacher'
      ? 'DOCENTE (con soluzioni)'
      : variant === 'dsa'
      ? 'VERSIONE RIDOTTA (DSA)'
      : variant === 'teacher-dsa'
      ? 'DOCENTE DSA'
      : 'STUDENTI';
  const stream = [
    'BT',
    '/F1 16 Tf 54 760 Td',
    `(fancytests Studio - ${safe(title)}) Tj`,
    '/F1 10 Tf 0 -22 Td',
    `(Variante: ${variantLabel}   |   Preview mode) Tj`,
    '0 -28 Td',
    '(1. Rispondi ai seguenti quesiti:) Tj',
    '0 -18 Td',
    '(   a) Un blocco di massa m e fermo su un piano inclinato.) Tj',
    '0 -16 Td',
    '(      Quanto vale il modulo della forza normale esercitata dal piano?) Tj',
    '0 -22 Td',
    '(   b) Una molla di costante elastica k = 200 N/m viene allungata...) Tj',
    '0 -28 Td',
    '(2. Un automobile di massa 1200 kg viaggia a 72 km/h e frena in 40 m.) Tj',
    variant === 'teacher' || variant === 'teacher-dsa'
      ? '0 -20 Td (   [Soluzione] a = 5.0 m/s^2 ; L = -2.4e5 J) Tj'
      : '0 -20 Td (   Spazio svolgimento studenti...) Tj',
    'ET',
  ].join('\n');

  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const o of objs) {
    offsets.push(pdf.length);
    pdf += o;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Array.from(new TextEncoder().encode(pdf));
}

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

function computeSimpleDiff(oldText: string, newText: string): DiffHunk[] {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const hunks: DiffHunk[] = [];
  for (let i = Math.max(0, p - 1); i < p; i++) hunks.push({ kind: 'context', text: a[i] });
  for (let i = p; i < a.length - s; i++) hunks.push({ kind: 'remove', text: a[i] });
  for (let i = p; i < b.length - s; i++) hunks.push({ kind: 'add', text: b[i] });
  for (let i = a.length - s; i < Math.min(a.length, a.length - s + 1); i++) {
    hunks.push({ kind: 'context', text: a[i] });
  }
  return hunks;
}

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
        itemChildren.push({
          id: `${exId}.item-${j + 1}.fig`,
          kind: {
            kind: 'figure',
            figureKind: isPlot ? 'ft-plot' : 'tikz-picture',
            label: isPlot ? 'Grafico' : 'Figura TikZ',
            lineCount: figText.split('\n').length,
            inlineOption: true,
          },
          span: makeSpan(text, it.start, it.headEnd),
          headSpan: makeSpan(text, it.start, it.headEnd),
          tailSpan: null,
          children: [],
        });
      }

      const itemSlice = text.slice(it.headEnd, itemEnd);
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
    if (em.bonus && bonusScoreM) totals.bonusPts += parseFloat(bonusScoreM[1]);
    blocks.push(exNode);
  }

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

export const browserMock = (() => {
  const cfg: StudioConfig = {
    fancytestsRepoPath: '/fancytests',
    aiMode: 'acp',
    preferredModel: 'gemini-pro',
    preferredThoughtLevel: 'medium',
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
  const headFiles = new Map<string, string>([
    ['02-verifica-fisica.tex', DEMO_PHYSICS_TEX.replace('Forze, moto ed energia', 'Forze e dinamica')],
    ['01-verifica-matematica.tex', DEMO_MATH_TEX],
  ]);
  const gitCommits = new Map<string, { entry: GitCommitEntry; content: string }[]>([
    [
      '02-verifica-fisica.tex',
      [
        {
          entry: {
            hash: 'a91c4e0',
            shortHash: 'a91c4e0',
            date: '2026-05-19',
            author: 'Prof',
            subject: 'Aggiunto esercizio bonus ascensore',
          },
          content: DEMO_PHYSICS_TEX.replace('Forze, moto ed energia', 'Forze e dinamica'),
        },
        {
          entry: {
            hash: '3f8b211',
            shortHash: '3f8b211',
            date: '2026-05-15',
            author: 'Prof',
            subject: 'Prima bozza verifica 3G fisica',
          },
          content: DEMO_PHYSICS_TEX.replace('Forze, moto ed energia', 'Bozza Dinamica 3G'),
        },
      ],
    ],
  ]);

  const docs = new Map<string, { yDoc: Y.Doc; rev: number; saved: string }>();
  const listeners = new Set<(ev: StudioEvent) => void>();
  const emit = (ev: StudioEvent) => {
    for (const fn of listeners) fn(ev);
  };

  let taskSeq = 0;
  const tasks = new Map<string, AiTaskView>();
  const locks = new Map<string, LockView>();
  let acpRunning = false;
  let gitHygiene = true;

  const mcpInfo: McpServerInfo = {
    url: 'http://127.0.0.1:49152/mcp',
    port: 49152,
    bearerToken: 'preview-local-session-token',
    configSnippet: JSON.stringify(
      {
        mcpServers: {
          'studio-bridge': {
            httpUrl: 'http://127.0.0.1:49152/mcp',
            headers: { Authorization: 'Bearer preview-local-session-token' },
          },
        },
      },
      null,
      2
    ),
  };

  const emitLocksFor = (fileId: string) => {
    emit({
      type: 'locks-changed',
      fileId,
      locks: [...locks.values()].filter((l) => l.fileId === fileId),
    });
  };

  return {
    subscribe: (fn: (ev: StudioEvent) => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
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

    /* ---- Phase 2 Mock ---- */
    dispatchAiTask: async (params: {
      fileId: string;
      commentId: string;
      blockId: string;
      blockLabel: string;
      prompt: string;
      targetFrom: number;
      targetTo: number;
      commentFrom: number;
      commentTo: number;
    }): Promise<DispatchResult> => {
      taskSeq++;
      const taskId = `task-${taskSeq}`;
      const lockId = `lock-${taskSeq}`;
      const now = Date.now();
      const task: AiTaskView = {
        taskId,
        fileId: params.fileId,
        commentId: params.commentId,
        blockId: params.blockId,
        blockLabel: params.blockLabel,
        prompt: params.prompt,
        state: cfg.aiMode === 'external-mcp' ? 'queued' : 'ai-working',
        lockId: cfg.aiMode === 'external-mcp' ? null : lockId,
        from: params.targetFrom,
        to: params.targetTo,
        commentFrom: params.commentFrom,
        commentTo: params.commentTo,
        stale: false,
        revisions: [],
        activeRevision: 0,
        messages: [{ role: 'user', text: params.prompt, timestampMs: now }],
        streamingText: '',
        acpSessionId: 'preview-sess-1',
        errorMessage: null,
        createdAtMs: now,
        updatedAtMs: now,
      };
      tasks.set(taskId, task);

      if (cfg.aiMode === 'external-mcp') {
        emit({ type: 'task-updated', task: structuredClone(task) });
        return {
          task: structuredClone(task),
          externalTrigger: `Process pending fancytests Studio task \`${taskId}\` on \`${params.fileId}\` (target \`${params.blockId}\`) using studio-bridge MCP.`,
        };
      }

      acpRunning = true;
      emit({
        type: 'acp-status',
        running: true,
        sessionId: 'preview-sess-1',
        model: cfg.preferredModel ?? 'gemini-neon',
        thoughtLevel: cfg.preferredThoughtLevel ?? 'high',
        message: 'Connected to Antigravity ACP (preview simulation)',
      });
      locks.set(lockId, {
        lockId,
        taskId,
        fileId: params.fileId,
        blockId: params.blockId,
        blockLabel: params.blockLabel,
        from: params.targetFrom,
        to: params.targetTo,
      });
      emitLocksFor(params.fileId);
      emit({ type: 'task-updated', task: structuredClone(task) });

      // Simulate streaming + proposal so browser UI testing exercises the full workflow!
      window.setTimeout(() => {
        const cur = tasks.get(taskId);
        if (!cur || cur.state !== 'ai-working') return;
        const entry = docs.get(params.fileId);
        const fullText = entry?.yDoc.getText('content').toString() ?? '';
        const original = fullText.slice(cur.from, cur.to);
        const replacement = original
          .replace(
            'Un blocco di massa $m$ è fermo su un piano inclinato.',
            'Uno sciatore di massa $m$ viene trainato a velocità costante su una pista innevata inclinata di angolo $\\theta$ da uno skilift.'
          )
          .replace(
            'la forza normale esercitata dal piano?',
            'la forza normale esercitata dalla pista innevata sugli sci?'
          );
        const finalRep =
          replacement !== original
            ? replacement
            : `${original}\n    % (Revised per: ${params.prompt})`;
        const explanation =
          'Contesto aggiornato a uno skilift a velocità costante su pista inclinata di angolo θ: la forza normale resta N = mg cos θ (la tensione della fune è parallela al pendio e non altera la componente normale).';
        cur.revisions.push({
          version: 1,
          replacementTex: finalRep,
          explanation,
          warnings: [],
          hunks: computeSimpleDiff(original, finalRep),
          createdAtMs: Date.now(),
        });
        cur.activeRevision = 0;
        cur.messages.push({ role: 'assistant', text: explanation, timestampMs: Date.now() });
        cur.state = 'review-ready';
        cur.updatedAtMs = Date.now();
        emit({ type: 'task-updated', task: structuredClone(cur) });
      }, 420);

      return { task: structuredClone(task), externalTrigger: null };
    },
    followupAiTask: async (taskId: string, followupPrompt: string): Promise<AiTaskView> => {
      const cur = tasks.get(taskId)!;
      cur.messages.push({ role: 'user', text: followupPrompt, timestampMs: Date.now() });
      cur.state = 'ai-working';
      emit({ type: 'task-updated', task: structuredClone(cur) });

      window.setTimeout(() => {
        const t = tasks.get(taskId);
        if (!t || t.state !== 'ai-working') return;
        const entry = docs.get(t.fileId);
        const original = (entry?.yDoc.getText('content').toString() ?? '').slice(t.from, t.to);
        const prev = t.revisions[t.revisions.length - 1]?.replacementTex ?? original;
        const nextTex = prev.replace('angolo $\\theta$', 'angolo $\\theta = 25^\\circ$');
        const finalRep =
          nextTex !== prev ? nextTex : `${prev}\n    % Refined: ${followupPrompt}`;
        const explanation = `Revisione v${t.revisions.length + 1} applicata (${followupPrompt}).`;
        t.revisions.push({
          version: t.revisions.length + 1,
          replacementTex: finalRep,
          explanation,
          warnings: [],
          hunks: computeSimpleDiff(original, finalRep),
          createdAtMs: Date.now(),
        });
        t.activeRevision = t.revisions.length - 1;
        t.messages.push({ role: 'assistant', text: explanation, timestampMs: Date.now() });
        t.state = 'review-ready';
        t.updatedAtMs = Date.now();
        emit({ type: 'task-updated', task: structuredClone(t) });
      }, 360);

      return structuredClone(cur);
    },
    acceptAiTask: async (
      taskId: string,
      customTex: string | null,
      allowStale: boolean
    ): Promise<AcceptResult> => {
      void allowStale;
      const t = tasks.get(taskId)!;
      const entry = docs.get(t.fileId)!;
      const yText = entry.yDoc.getText('content');
      const fullText = yText.toString();
      const rep = customTex ?? t.revisions[t.activeRevision]?.replacementTex ?? '';

      // Strip comment line + replace target span atomically
      const cLineStart = fullText.lastIndexOf('\n', t.commentFrom - 1) + 1;
      const cLineEnd = fullText.indexOf('\n', t.commentTo);
      const delEnd = cLineEnd >= 0 ? cLineEnd + 1 : t.commentTo;

      const minPos = Math.min(cLineStart, t.from);
      const maxPos = Math.max(delEnd, t.to);
      const previousFullSlice = fullText.slice(minPos, maxPos);

      const svBefore = Y.encodeStateVector(entry.yDoc);
      entry.yDoc.transact(() => {
        yText.delete(t.from, t.to - t.from);
        yText.insert(t.from, rep);
        if (delEnd <= t.from) {
          yText.delete(cLineStart, delEnd - cLineStart);
        }
      });
      const diff = Y.encodeStateAsUpdate(entry.yDoc, svBefore);
      entry.rev++;
      const newText = yText.toString();
      const deltaLen = newText.length - fullText.length;

      if (t.lockId) locks.delete(t.lockId);
      t.lockId = null;
      t.state = 'resolved';
      emitLocksFor(t.fileId);
      emit({ type: 'task-updated', task: structuredClone(t) });

      return {
        task: structuredClone(t),
        sync: {
          fileId: t.fileId,
          dirty: newText !== entry.saved,
          rev: entry.rev,
          ast: parseFallbackAst(newText),
          yjsUpdate: Array.from(diff),
        },
        revert: {
          taskId,
          fileId: t.fileId,
          blockLabel: t.blockLabel,
          appliedFrom: minPos,
          appliedTo: Math.max(minPos, maxPos + deltaLen),
          previousFullSlice,
        },
      };
    },
    revertAiEdit: async (record: RevertAiRecord): Promise<DocSyncResult> =>
      browserMock.replaceDocRange(
        record.fileId,
        record.appliedFrom,
        record.appliedTo,
        record.previousFullSlice
      ),
    takeoverAiTask: async (taskId: string): Promise<AiTaskView> => {
      const t = tasks.get(taskId)!;
      if (t.lockId) locks.delete(t.lockId);
      t.lockId = null;
      t.state = 'aborted';
      emitLocksFor(t.fileId);
      emit({ type: 'task-updated', task: structuredClone(t) });
      return structuredClone(t);
    },
    rejectAiTask: async (taskId: string): Promise<AiTaskView> => {
      const t = tasks.get(taskId)!;
      if (t.lockId) locks.delete(t.lockId);
      t.lockId = null;
      t.state = 'discarded';
      emitLocksFor(t.fileId);
      emit({ type: 'task-updated', task: structuredClone(t) });
      return structuredClone(t);
    },
    selectAiRevision: async (taskId: string, index: number): Promise<AiTaskView> => {
      const t = tasks.get(taskId)!;
      t.activeRevision = Math.max(0, Math.min(t.revisions.length - 1, index));
      return structuredClone(t);
    },
    listAiTasks: async (fileId?: string): Promise<AiTaskView[]> =>
      [...tasks.values()]
        .filter((t) => !fileId || t.fileId === fileId)
        .map((t) => structuredClone(t)),
    listLocks: async (fileId?: string): Promise<LockView[]> =>
      [...locks.values()].filter((l) => !fileId || l.fileId === fileId),
    getMcpInfo: async (): Promise<McpServerInfo> => structuredClone(mcpInfo),
    getAcpStatus: async (): Promise<AcpRuntimeStatus> => {
      const activeModel = cfg.preferredModel ?? 'gemini-neon';
      const isOrchestrator = activeModel === 'orchestrator';
      return {
        running: acpRunning,
        sessionId: acpRunning ? 'preview-sess-1' : null,
        model: acpRunning ? activeModel : null,
        thoughtLevel: acpRunning && !isOrchestrator ? cfg.preferredThoughtLevel ?? 'high' : null,
        availableModels: acpRunning
          ? [
              { value: 'gemini-neon', label: 'Gemini Neon' },
              { value: 'gemini-helium', label: 'Gemini Helium' },
              { value: 'gemini-carbon', label: 'Gemini Carbon' },
              { value: 'gemini-hydrogen', label: 'Gemini Hydrogen' },
              { value: 'orchestrator', label: 'Orchestrator' },
            ]
          : [],
        availableThoughtLevels:
          acpRunning && !isOrchestrator
            ? [
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
                { value: 'xhigh', label: 'Extra' },
              ]
            : [],
        supportsLoadSession: true,
        lastUsage: null,
      };
    },
    connectAcp: async (): Promise<AcpRuntimeStatus> => {
      acpRunning = true;
      const st = await browserMock.getAcpStatus();
      emit({
        type: 'acp-status',
        running: true,
        sessionId: st.sessionId,
        model: st.model,
        thoughtLevel: st.thoughtLevel,
        message: 'Connected to Antigravity ACP (browser preview)',
      });
      return st;
    },
    setAcpConfig: async (configId: string, value: string): Promise<AcpRuntimeStatus> => {
      acpRunning = true;
      if (configId === 'model') cfg.preferredModel = value;
      if (configId === 'thought_level') cfg.preferredThoughtLevel = value;
      const st = await browserMock.getAcpStatus();
      emit({
        type: 'acp-status',
        running: true,
        sessionId: st.sessionId,
        model: st.model,
        thoughtLevel: st.thoughtLevel,
        message: null,
      });
      return st;
    },
    reapAcpNow: async (): Promise<void> => {
      acpRunning = false;
      emit({
        type: 'acp-status',
        running: false,
        sessionId: 'preview-sess-1',
        model: null,
        thoughtLevel: null,
        message: 'AI process reaped (0 MB RAM)',
      });
    },

    /* ---- Phase 3 Mock ---- */
    compilePreview: async (fileId: string, variant: ExamVariant): Promise<CompileResult> => {
      const text = docs.get(fileId)?.yDoc.getText('content').toString() ?? '';
      const ast = parseFallbackAst(text);
      const title = ast.setup.title ?? fileId.split('/').pop() ?? 'Verifica';
      return {
        ok: true,
        variant,
        pdfPath: `/cache/build/${variant}.pdf`,
        synctexPath: `/cache/build/${variant}.synctex.gz`,
        pdfBytes: buildMockPdfBytes(title, variant),
        durationMs: 380,
        usedFmt: true,
        diagnostics: [],
        logTail: 'Output written on variant.pdf (1 page).',
      };
    },
    exportExamPdfs: async (
      fileId: string,
      variants: ExamVariant[]
    ): Promise<BatchExportResult> => {
      const stem = (fileId.split('/').pop() ?? 'verifica').replace(/\.tex$/, '');
      const list = variants.length ? variants : (['student', 'teacher', 'dsa'] as ExamVariant[]);
      return {
        ok: true,
        exportsDir: '/fancytests/verifiche',
        artifacts: list.map((v) => ({
          variant: v,
          outputPath: `/fancytests/verifiche/${stem}-${v}.pdf`,
          sizeBytes: 42_180,
        })),
        diagnostics: [],
      };
    },
    previewFigureSvg: async (): Promise<FigureSvgResult> => ({
      hash: 'preview-demo-svg',
      svg: DEMO_SVG,
      cached: true,
      svgPath: '/cache/figures/preview-demo-svg.svg',
    }),
    synctexForward: async (_path: string, _file: string, line: number): Promise<SyncTexPdfTarget> => ({
      page: 1,
      x: 54,
      y: Math.min(720, 120 + line * 11),
      width: 460,
      height: 18,
    }),
    synctexInverse: async (
      _path: string,
      _page: number,
      _x: number,
      pdfY: number
    ): Promise<SyncTexSourceTarget> => ({
      file: '/fancytests/examples/02-verifica-fisica.tex',
      line: Math.max(1, Math.min(55, Math.round((pdfY - 60) / 14) + 15)),
    }),
    openPdfExternal: async (): Promise<void> => {},

    /* ---- Phase 4 Mock ---- */
    gitWorkspaceStatus: async (): Promise<GitWorkspaceStatus> => {
      const entries: GitWorkspaceStatus['entries'] = [];
      for (const [abs, content] of files.entries()) {
        const rel = abs.split('/').pop()!;
        const live = docs.get(abs)?.yDoc.getText('content').toString() ?? content;
        const head = headFiles.get(rel);
        if (head === undefined) {
          entries.push({ relPath: rel, status: 'untracked', staged: false });
        } else if (live !== head) {
          entries.push({ relPath: rel, status: 'modified', staged: false });
        }
      }
      return {
        isRepo: true,
        branch: 'main',
        hasGitignoreHygiene: gitHygiene,
        missingGitignorePatterns: gitHygiene ? [] : ['*.pdf', '*.aux'],
        entries,
      };
    },
    gitInitHygiene: async (): Promise<GitWorkspaceStatus> => {
      gitHygiene = true;
      return browserMock.gitWorkspaceStatus();
    },
    gitGetHeadFile: async (_wsId: string, relPath: string): Promise<string> =>
      headFiles.get(relPath) ?? '',
    gitCheckAiGuard: async (_wsId: string, relPaths: string[]): Promise<GitAiGuardWarning[]> => {
      const out: GitAiGuardWarning[] = [];
      for (const rel of relPaths) {
        const abs = `/fancytests/examples/${rel}`;
        const text = docs.get(abs)?.yDoc.getText('content').toString() ?? files.get(abs) ?? '';
        const count = text.split('\n').filter((l) => /^\s*%\s*@ai\b/.test(l)).length;
        if (count > 0) out.push({ relPath: rel, count });
      }
      return out;
    },
    gitCommit: async (_wsId: string, message: string): Promise<GitCommitResult> => {
      const hash = Math.random().toString(16).slice(2, 9);
      const today = new Date().toISOString().slice(0, 10);
      for (const [abs, content] of files.entries()) {
        const rel = abs.split('/').pop()!;
        const live = docs.get(abs)?.yDoc.getText('content').toString() ?? content;
        if (live !== headFiles.get(rel)) {
          headFiles.set(rel, live);
          const hist = gitCommits.get(rel) ?? [];
          hist.unshift({
            entry: { hash, shortHash: hash, date: today, author: 'Prof', subject: message },
            content: live,
          });
          gitCommits.set(rel, hist);
        }
      }
      return { commitHash: hash, summary: `[main ${hash}] ${message}` };
    },
    gitHistory: async (_wsId: string, relPath: string): Promise<GitCommitEntry[]> =>
      (gitCommits.get(relPath) ?? []).map((c) => c.entry),
    gitFileAtCommit: async (
      _wsId: string,
      relPath: string,
      commitHash: string
    ): Promise<string> =>
      (gitCommits.get(relPath) ?? []).find((c) => c.entry.hash === commitHash)?.content ?? '',
  };
})();
