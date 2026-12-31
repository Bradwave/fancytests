// From plain text to a test: { title, settings, exercises, warnings }. The page and the two writers only see this
//
// # Title                          then  key: value  lines
// ## Text of an exercise           ## in 2 colonne: …    ## bonus: …
// - Text of a question (1 pt, **, no dsa, righe 4)
// [x] right   [ ] wrong   [=] wrong, stays where it is
// > solution
// grafico: f(x) = 2^x - 2, g(x) = 3 - x; x da -4 a 4; y da -3 a 3

const KEYS = {
    classe: 'class', class: 'class', materia: 'subject', subject: 'subject', data: 'date', date: 'date',
    tipo: 'type', type: 'type', dsa: 'dsa', recupero: 'recovery', recovery: 'recovery', copie: 'copies', copies: 'copies',
    lettere: 'labels', labels: 'labels', orari: 'timing', timing: 'timing', tabella: 'grid', grid: 'grid', voto: 'grades', grades: 'grades'
};
const SUBJECTS = { matematica: 'math', math: 'math', maths: 'math', fisica: 'physics', physics: 'physics' };
const LABELS = { semplici: 'letters', letters: 'letters', riquadro: 'boxed', boxed: 'boxed', piene: 'box', box: 'box' };
const isYes = value => /^(s[iì]|yes|y|true|1)$/i.test(value);
const toNumber = text => +text.replace(',', '.');

// "(1,5 pt, **, no dsa, righe 4)" at the end of a question. Anything else in brackets is text
function readNotes(text) {
    const found = text.match(/\s*\(([^()$]*)\)\s*$/), notes = {};
    if (!found) return { text, notes };
    // the comma also separates decimals: "1,5 pt" is one note
    for (const part of found[1].split(/,(?!\d)|;/).map(p => p.trim())) {
        let match;
        if ((match = part.match(/^(\d+(?:[.,]\d+)?)\s*(?:p|pt|pti|punt[oi]|points?)\.?$/i))) notes.points = toNumber(match[1]);
        else if (/^\*{1,3}$/.test(part)) notes.level = part.length;
        else if (/^(no|non) dsa$/i.test(part)) notes.notReduced = true;
        else if ((match = part.match(/^(?:righe|lines)\s*:?\s*(\d+)$|^(\d+)\s*(?:righe|riga|lines?)$/i))) notes.lines = +(match[1] || match[2]);
        else return { text, notes: {} };
    }
    return { text: text.slice(0, found.index), notes };
}

function readGraph(text) {
    const graph = { curves: [], x: [-5, 5], y: [-5, 5] };
    for (const part of text.split(';').map(p => p.trim()).filter(Boolean)) {
        const range = part.match(/^([xy])\s*(?:da|from|:)?\s*(-?\d+(?:[.,]\d+)?)\s*(?:a|to|\.\.)\s*(-?\d+(?:[.,]\d+)?)$/i);
        if (range) {
            const ends = [toNumber(range[2]), toNumber(range[3])];
            if (!(ends[0] < ends[1])) throw new Error(part);
            graph[range[1].toLowerCase()] = ends;
            continue;
        }
        for (const curve of part.split(/,(?!\d)/).map(c => c.trim()).filter(Boolean)) {
            const [, name, formula] = curve.match(/^(?:([a-z]\w*(?:\(x\))?)\s*=)?\s*(.+)$/i), tree = readFormula(formula);
            if (namesIn(tree).some(n => n !== 'x')) throw new Error(formula);
            graph.curves.push({ name: name === 'y' ? '' : name || '', tree });
        }
    }
    if (!graph.curves.length) throw new Error('');
    return graph;
}

function readTest(source) {
    const test = {
        title: '', exercises: [], warnings: [],
        settings: { class: '', subject: 'math', date: '', type: 'Verifica', dsa: '', recovery: '', copies: 1, labels: 'letters', timing: true, grid: false, grades: [2, 10] }
    };
    const warn = (line, key, ...what) => test.warnings.push({ line, key, what });
    let exercise = null, question = null, last = null, heading = true; // last: what a line without a sign goes on with

    source.split('\n').forEach((raw, i) => {
        const text = raw.trim(), line = i + 1;
        let match;
        if (!text) { last = last && { ...last, gap: true }; return; }
        if (text.startsWith('//')) return;

        if ((match = text.match(/^#\s+(.*)$/))) { test.title = match[1]; return; }

        if (heading && (match = text.match(/^(\p{L}+)\s*:\s*(.*)$/u)) && KEYS[match[1].toLowerCase()]) {
            const key = KEYS[match[1].toLowerCase()], value = match[2].trim(), set = test.settings;
            if (key === 'subject') set.subject = SUBJECTS[value.toLowerCase()] || value;
            else if (key === 'copies') set.copies = Math.min(40, Math.max(1, parseInt(value) || 1));
            else if (key === 'labels') { if (LABELS[value.toLowerCase()]) set.labels = LABELS[value.toLowerCase()]; else warn(line, 'badValue', value); }
            else if (key === 'timing' || key === 'grid') set[key] = isYes(value);
            else if (key === 'grades') { if ((match = value.match(/^(\d+)\D+(\d+)$/)) && +match[1] < +match[2]) set.grades = [+match[1], +match[2]]; else warn(line, 'badValue', value); }
            else if (key === 'dsa') set.dsa = /^(no|none)$/i.test(value) ? '' : value;
            else set[key] = value;
            return;
        }

        if ((match = text.match(/^##+\s*(.*)$/))) {
            heading = false;
            question = null;
            exercise = { line, text: match[1], columns: 1, bonus: false, points: null, level: 0, questions: [], solution: '', graph: null };
            for (let going = true; going;) {
                going = false;
                if ((match = exercise.text.match(/^bonus\s*:?\s*/i))) { exercise.bonus = going = true; exercise.text = exercise.text.slice(match[0].length); }
                if ((match = exercise.text.match(/^(?:in\s+)?([1-4])\s+(?:colonn[ae]|columns?)\s*:?\s*/i))) { exercise.columns = +match[1]; going = true; exercise.text = exercise.text.slice(match[0].length); }
            }
            const { text: rest, notes } = readNotes(exercise.text);
            Object.assign(exercise, { text: rest, points: notes.points ?? null, level: notes.level || 0, lines: notes.lines || 0, notReduced: !!notes.notReduced });
            test.exercises.push(exercise);
            last = { on: exercise, key: 'text' };
            return;
        }

        if (!exercise) { warn(line, 'beforeFirst'); return; }

        if ((match = text.match(/^(?:[-*]\s+)?\[([ xX=])\]\s*(.*)$/))) {
            if (!question) { warn(line, 'choiceAlone'); return; }
            const choice = { line, text: match[2], right: match[1].toLowerCase() === 'x', fixed: match[1] === '=' };
            question.choices.push(choice);
            last = { on: choice, key: 'text' };
            return;
        }

        if ((match = text.match(/^>\s?(.*)$/))) {
            const on = question || exercise;
            on.solution += (on.solution ? '\n' : '') + match[1];
            last = null;
            return;
        }

        if ((match = text.match(/^(?:grafico|graph)\s*:\s*(.*)$/i))) {
            try { (question || exercise).graph = readGraph(match[1]); } catch (e) { warn(line, 'badGraph', match[1]); }
            return;
        }

        if ((match = text.match(/^[-*]\s+(.*)$/))) {
            question = { line, text: match[1], choices: [], solution: '', graph: null };
            exercise.questions.push(question);
            last = { on: question, key: 'text' };
            return;
        }

        if (!last) { warn(line, 'lost', text.slice(0, 30)); return; }
        last.on[last.key] += (last.gap ? '\n\n' : '\n') + text;
        last.gap = false;
    });

    for (const one of test.exercises) {
        for (const item of one.questions) {
            const { text, notes } = readNotes(item.text);
            Object.assign(item, { text, points: notes.points ?? null, level: notes.level || 0, lines: notes.lines || 0, notReduced: !!notes.notReduced });
            const right = item.choices.filter(choice => choice.right).length;
            if (item.choices.length && !right) warn(item.line, 'noRight');
            if (right > 1) warn(item.line, 'manyRight');
            const words = item.choices.map(choice => choice.text.trim());
            if (new Set(words).size < words.length) warn(item.line, 'sameChoices');
            if (item.points === null) warn(item.line, 'noPoints');
        }
        if (!one.questions.length && one.points === null) warn(one.line, 'noPoints');
        checkNumbers(one, [one.text, one.solution], {}, warn);
        for (const item of one.questions) checkNumbers(item, [item.text, item.solution, ...item.choices.map(c => c.text)], drawsIn(one.text), warn);
        if (one.questions.length && one.columns > 1 && one.questions.some(item => item.graph)) one.columns = 1;
    }
    if (source.trim() && !test.exercises.length) warn(1, 'noExercises');
    test.warnings.sort((a, b) => a.line - b.line);
    return test;
}

// A formula that cannot be read is told, and left as it was typed
function checkNumbers(on, texts, known, warn) {
    const names = { ...known };
    for (const text of texts) {
        for (const [, formula] of text.matchAll(/\{=\s*([^{}]+)\}/g)) {
            try { readFormula(formula); } catch (e) { warn(on.line, 'badWork', formula); }
        }
    }
    Object.assign(names, drawsIn(...texts));
    for (const piece of texts.flatMap(text => allPieces(readText(text)))) {
        if (piece.kind === 'work') for (const name of namesIn(piece.tree)) if (!names[name]) warn(on.line, 'noNumber', name);
    }
}

/* ---- The inside of a text ---- */

// Pieces of a text: { kind: 'text' | 'bold' | 'italic' | 'math' | 'display' | 'draw' | 'work' | 'break', … }.
// draw is {n = 4..7}, a number that changes in every copy; work is {= 3 + 2n}, worked out from those
const PIECES = /\$\$([^$]+)\$\$|\$([^$]+)\$|\{\s*([a-z])\s*=\s*(-?\d+)\s*\.\.\s*(-?\d+)\s*\}|\{=\s*([^{}]+)\}|\*\*([^*\n]+)\*\*|\*(?!\s)([^*\n]+)\*|\n\n+/gi;

function readText(text) {
    const pieces = [];
    let from = 0;
    const plain = upTo => { if (upTo > from) pieces.push({ kind: 'text', text: text.slice(from, upTo).replace(/\n/g, ' ') }); };
    for (const match of text.matchAll(PIECES)) {
        plain(match.index);
        from = match.index + match[0].length;
        const [, display, math, name, low, high, work, bold, italic] = match;
        if (display || math) pieces.push({ kind: display ? 'display' : 'math', pieces: readMath((display || math).trim()) });
        else if (name) pieces.push({ kind: 'draw', name, low: +low, high: +high });
        else if (work) pieces.push(readWork(work));
        else if (bold || italic) pieces.push({ kind: bold ? 'bold' : 'italic', pieces: readText(bold || italic) });
        else pieces.push({ kind: 'break' });
    }
    plain(text.length);
    return pieces;
}

// Inside a formula only the numbers that change matter. "0,5" is a decimal, "(1, 5)" two numbers
function readMath(math) {
    const pieces = [];
    let from = 0;
    const plain = upTo => { if (upTo > from) pieces.push({ kind: 'tex', tex: math.slice(from, upTo).replace(/(\d),(?=\d)/g, '$1{,}') }); };
    for (const match of math.matchAll(/\{\s*([a-z])\s*=\s*(-?\d+)\s*\.\.\s*(-?\d+)\s*\}|\{=\s*([^{}]+)\}/gi)) {
        plain(match.index);
        from = match.index + match[0].length;
        pieces.push(match[1] ? { kind: 'draw', name: match[1], low: +match[2], high: +match[3] } : readWork(match[4]));
    }
    plain(math.length);
    return pieces;
}

function readWork(formula) {
    try { return { kind: 'work', tree: readFormula(formula) }; } catch (e) { return { kind: 'text', text: '?' }; }
}

const allPieces = pieces => pieces.flatMap(piece => piece.pieces ? [piece, ...allPieces(piece.pieces)] : [piece]);
const drawsIn = (...texts) => Object.fromEntries(texts.flatMap(text => allPieces(readText(text || '')))
    .filter(piece => piece.kind === 'draw').map(piece => [piece.name, [Math.min(piece.low, piece.high), Math.max(piece.low, piece.high)]]));
