// A test, written for typst/fancytests.typ

// Commands of fancytests.sty and siunitx that the reader of formulas does not know
const UNITS = { degreeCelsius: '°C', celsius: '°C', degree: '°', ohm: 'Ω', micro: 'μ', percent: '%', newton: 'N', joule: 'J', watt: 'W', pascal: 'Pa', metre: 'm', meter: 'm', second: 's', kilogram: 'kg', kelvin: 'K', volt: 'V', ampere: 'A', coulomb: 'C', hertz: 'Hz', per: '/', kilo: 'k', squared: '²', cubed: '³' };
const unit = text => `\\mathrm{${text.replace(/\\(\w+)/g, (all, name) => UNITS[name] ?? name).replace(/\.|\\cdot/g, '\\cdot ').replace(/\^(-?\d+)/g, '^{$1}').replace(/\s+/g, '')}}`;
const power10 = number => number.trim().replace(/^(-?[\d.,{}]+)e(-?\d+)$/i, '$1 \\cdot 10^{$2}').replace('.', '{,}');
const MACROS = [
    [/\\qty\s*\{((?:[^{}]|\{[^{}]*\})*)\}\s*\{([^{}]*)\}/g, (all, n, u) => `${power10(n)}\\,${unit(u)}`],
    [/\\num\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (all, n) => power10(n)],
    [/\\unit\s*\{([^{}]*)\}/g, (all, u) => unit(u)],
    [/\\abs\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, '\\left|$1\\right|'],
    [/\\norm\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, '\\left\\|$1\\right\\|'],
    [/\\(?:vb|vect)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, '\\vec{$1}'],
    [/\\sp([RNZQC])(?![a-z])/gi, '\\mathbb{$1}'],
    [/\\(sen|tg|cotg|arcsen|arctg|Dom|Ima)(?![a-z])/gi, '\\operatorname{$1}']
];
const plainLatex = tex => MACROS.reduce((text, [what, into]) => text.replace(what, into), tex).replace(/(\d)\{,\}(?=\d)/g, '$1‚'); // see tex-num in fancytests.typ

const inQuotes = text => JSON.stringify(text);
const inMarkup = text => text.replace(/[\\#$*_`<>@\[\]~\/]/g, sign => '\\' + sign).replace(/^([=+\-])|^(\d+)\./g, (all, sign, n) => sign ? '\\' + sign : n + '\\.');

// The numbers that the question on hand has: one that is not there prints as "?", and the page tells the line
let drawn = {};
const numberName = name => drawn[name] ? 'v.' + name : 'float.nan';

function typstMath({ kind, pieces }) {
    const parts = pieces.map(piece => piece.kind === 'tex' ? inQuotes(plainLatex(piece.tex)) : piece.kind === 'draw' ? `tex-num(v.${piece.name})` : piece.kind === 'text' ? '"?"' : `tex-num(${formulaInTypst(piece.tree, numberName)})`);
    const simple = pieces.length === 1 && pieces[0].kind === 'tex' && !plainLatex(pieces[0].tex).includes('`');
    return `#${kind === 'display' ? 'mitex' : 'mi'}(${simple ? '`' + plainLatex(pieces[0].tex) + '`' : parts.join(' + ')});`; // the semicolon ends the code: what follows is text
}

const typstPieces = pieces => pieces.map(piece => {
    switch (piece.kind) {
        case 'text': return inMarkup(piece.text);
        case 'bold': return `#strong[${typstPieces(piece.pieces)}];`;
        case 'italic': return `#emph[${typstPieces(piece.pieces)}];`;
        case 'draw': return `#num(v.${piece.name});`;
        case 'work': return `#num(${formulaInTypst(piece.tree, numberName)});`;
        case 'break': return '\n\n';
        default: return typstMath(piece);
    }
}).join('');

// With numbers that change it is a function of them
function typstText(text) {
    const pieces = readText(text), changes = allPieces(pieces).some(piece => piece.kind === 'draw' || piece.kind === 'work');
    return `${changes ? 'v => ' : ''}[${typstPieces(pieces)}]`;
}

const typstDraws = draws => `(${Object.entries(draws).map(([name, ends]) => `${name}: (${ends.join(', ')})`).join(', ')})`;
const typstGraph = ({ x, y, curves }) => `graph(x: (${x.join(', ')}), y: (${y.join(', ')}), ${curves.map(({ name, tree }) => `(${name ? `[#mi(\`${name}\`)]` : 'none'}, x => ${formulaInTypst(tree)})`).join(', ')})`;

function typstOptions(one, more = {}) {
    const draws = drawsIn(one.text, ...(one.choices || []).map(choice => choice.text), one.solution);
    const given = {
        points: one.points, level: one.level || null, lines: one.lines || null, 'not-reduced': one.notReduced || null, ...more,
        vars: Object.keys(draws).length ? typstDraws(draws) : null,
        figure: one.graph && typstGraph(one.graph),
        sol: one.solution && typstText(one.solution)
    };
    return Object.entries(given).filter(([, value]) => value !== null && value !== undefined && value !== '').map(([key, value]) => `${key}: ${value}`).join(', ');
}

function typstBody(test, { version = 'student', seed = 101 } = {}) {
    const { settings: set } = test;
    const item = (one, shared) => {
        drawn = { ...shared, ...drawsIn(one.text, one.solution, ...one.choices.map(choice => choice.text)) };
        const choices = one.choices.map(choice => `        ${choice.right ? 'correct' : choice.fixed ? 'fixed' : 'wrong'}${typstCall(choice.text)},`).join('\n');
        return `    item(${typstOptions(one)})(${typstText(one.text)}${choices ? ',\n' + choices + '\n    ' : ''}),`;
    };
    const exercise = one => {
        const shared = drawn = drawsIn(one.text, one.solution);
        const head = typstOptions(one, { columns: one.columns > 1 ? one.columns : null, bonus: one.bonus || null }), text = typstText(one.text);
        return `  exercise(${head})(${text}${one.questions.length ? ',\n' + one.questions.map(question => item(question, shared)).join('\n') + '\n  ' : ''}),`;
    };
    return `#test(
  title: ${typstText(test.title)}, type: ${inQuotes(set.type)}, class: ${inQuotes(set.class)}, subject: ${inQuotes(set.subject)}, date: ${inQuotes(set.date)},
  dsa: ${inQuotes(set.dsa)}, recovery: ${inQuotes(set.recovery)}, version: "${version}", copies: ${set.copies}, seed: ${seed},
  labels: "${set.labels}", timing: ${set.timing}, grid: ${set.grid}, grades: (${set.grades.join(', ')}),

${test.exercises.map(exercise).join('\n\n')}
)
`;
}
const typstCall = text => `(${typstText(text)})`;

const testInTypst = (test, options, where = 'fancytests.typ') => `#import "${where}": *\n\n${typstBody(test, options)}`;
