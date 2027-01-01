import katex from 'katex';

const SI_UNITS: Record<string, string> = {
  degreeCelsius: '^\\circ\\mathrm{C}',
  celsius: '^\\circ\\mathrm{C}',
  degree: '^\\circ',
  ohm: '\\Omega',
  micro: '\\mu',
  percent: '\\%',
  newton: 'N',
  joule: 'J',
  watt: 'W',
  pascal: 'Pa',
  metre: 'm',
  meter: 'm',
  second: 's',
  kilogram: 'kg',
  kelvin: 'K',
  volt: 'V',
  ampere: 'A',
  coulomb: 'C',
  hertz: 'Hz',
  per: '/',
  kilo: 'k',
  milli: 'm',
  centi: 'c',
  nano: 'n',
  squared: '^2',
  cubed: '^3',
};

/** KaTeX custom macros aligned 1:1 with fancytests.sty */
export const FANCYTESTS_KATEX_MACROS: Record<string, string> = {
  '\\spN': '\\mathbb{N}',
  '\\spZ': '\\mathbb{Z}',
  '\\spQ': '\\mathbb{Q}',
  '\\spR': '\\mathbb{R}',
  '\\spC': '\\mathbb{C}',
  '\\abs': '\\left|#1\\right|',
  '\\norm': '\\left\\|#1\\right\\|',
  '\\vb': '\\vec{\\boldsymbol{#1}}',
  '\\vect': '\\overrightarrow{#1}',
  '\\sen': '\\operatorname{sen}',
  '\\tg': '\\operatorname{tg}',
  '\\cotg': '\\operatorname{cotg}',
  '\\arcsen': '\\operatorname{arcsen}',
  '\\arctg': '\\operatorname{arctg}',
  '\\Dom': '\\operatorname{Dom}',
  '\\Ima': '\\operatorname{Ima}',
  '\\lesq': '\\leqslant',
  '\\gesq': '\\geqslant',
  '\\eqdef': '\\stackrel{\\mathrm{def}}{=}',
  '\\eqq': '\\stackrel{?}{=}',
};

function formatSiNumber(raw: string): string {
  const cleaned = raw.trim();
  const sci = cleaned.match(/^([+-]?[\d.,]+)[eE]([+-]?\d+)$/);
  if (sci) {
    return `${sci[1].replace('.', '{,}')} \\cdot 10^{${sci[2]}}`;
  }
  return cleaned.replace(/(\d)\.(\d)/g, '$1{,}$2');
}

function formatSiUnit(raw: string): string {
  let out = raw.trim();
  if (out === '\\degreeCelsius' || out === '\\celsius') {
    return '^\\circ\\mathrm{C}';
  }
  out = out
    .replace(/\\(\w+)/g, (_, name: string) => SI_UNITS[name] ?? name)
    .replace(/\.|\\cdot/g, '\\cdot ')
    .replace(/\^(-?\d+)/g, '^{$1}');
  // Wrap plain unit letters in \mathrm while preserving ^ exponents
  if (out.includes('^\\circ')) return out;
  return `\\mathrm{${out}}`;
}

/**
 * Preprocess fancytests.sty & siunitx helpers that KaTeX doesn't natively expand
 * (\qty, \num, \unit, \unm, \sunm, \randint, \useval, \inteval, \fpeval, \pick).
 */
export function preprocessFancytestsMath(tex: string): string {
  let out = tex;

  // \qty{val}{unit}
  out = out.replace(
    /\\qty\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{([^{}]*)\}/g,
    (_, n: string, u: string) => `${formatSiNumber(n)}\\,${formatSiUnit(u)}`
  );
  // \num{val}
  out = out.replace(/\\num\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, n: string) => formatSiNumber(n));
  // \unit{unit}
  out = out.replace(/\\unit\s*\{([^{}]*)\}/g, (_, u: string) => formatSiUnit(u));
  // \unm{unit} and \sunm[exp]{a}{b}
  out = out.replace(/\\unm\s*\{([^{}]*)\}/g, (_, u: string) => `\\,\\mathrm{${u}}`);
  out = out.replace(
    /\\sunm(?:\[([^\]]*)\])?\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g,
    (_, exp: string | undefined, a: string, b: string) =>
      `\\,\\mathrm{${a}}/${exp ? `\\mathrm{${b}}^{${exp}}` : `\\mathrm{${b}}`}`
  );
  // \spR[2] optional superscript
  out = out.replace(/\\sp([RC])\[([^\]]+)\]/g, (_, set: string, dim: string) => `\\mathbb{${set}}^{${dim}}`);

  // Randomization helpers shown cleanly as readable symbolic previews
  out = out.replace(
    /\\randint(?:\[([^\]]+)\])?\s*\{(-?\d+)\}\s*\{(-?\d+)\}/g,
    (_, name: string | undefined, lo: string, hi: string) =>
      `\\underline{${name ? `${name}\\in[${lo},${hi}]` : `[${lo}..${hi}]`}}`
  );
  out = out.replace(/\\useval\s*\{([^}]+)\}/g, (_, name: string) => `\\underline{${name}}`);
  out = out.replace(/\\(?:inteval|fpeval)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, expr: string) => {
    const clean = expr
      .replace(/\\useval\s*\{([^}]+)\}/g, '$1')
      .replace(/\*/g, '\\cdot ');
    return `\\underline{${clean}}`;
  });
  out = out.replace(/\\pick(?:\[[^\]]+\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, body: string) => {
    const first = body.split('\\or')[0]?.trim() ?? body;
    return `\\underline{${first}}`;
  });

  return out;
}

// Small bounded LRU cache so viewport redraws never re-parse unchanged formulas.
const renderCache = new Map<string, string>();
const MAX_CACHE = 400;

export function renderFancytestsMathToHtml(tex: string, displayMode: boolean): string | null {
  const key = `${displayMode ? 'D' : 'I'}:${tex}`;
  const cached = renderCache.get(key);
  if (cached !== undefined) return cached;

  try {
    const prepared = preprocessFancytestsMath(tex);
    const html = katex.renderToString(prepared, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      macros: { ...FANCYTESTS_KATEX_MACROS },
    });
    if (renderCache.size >= MAX_CACHE) {
      const firstKey = renderCache.keys().next().value;
      if (firstKey !== undefined) renderCache.delete(firstKey);
    }
    renderCache.set(key, html);
    return html;
  } catch {
    return null;
  }
}
