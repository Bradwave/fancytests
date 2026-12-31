// The text that is being written: its colours, the pieces to put in, the lines of the heading

const source = $('source');

/* ---- Colours: a copy of the text under the typed one ---- */

const asHtml = text => text.replace(/[&<>]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]);
const formulas = line => asHtml(line).replace(/\$\$[^$]*\$\$|\$[^$]*\$/g, '<u>$&</u>');

function colourLine(line, wrong) {
    let html;
    if (/^\s*#/.test(line)) html = `<b>${formulas(line)}</b>`;
    else if (/^\s*(>|\/\/)/.test(line)) html = `<i>${asHtml(line)}</i>`;
    else if (/^\s*(?:[-*]\s+)?\[[xX]\]/.test(line)) html = `<u>${asHtml(line)}</u>`;
    else {
        const [, start, middle, notes] = line.match(/^(\s*(?:[-*]\s|\[[ =]\]|\p{L}+:(?=\s))?)(.*?)(\s*\([^()$]*\))?\s*$/u) || [, '', line, ''];
        const end = line.slice(start.length + middle.length);
        html = `${start.trim() ? `<i>${asHtml(start)}</i>` : start}${formulas(middle)}${notes && Object.keys(readNotes(notes).notes).length ? `<i>${asHtml(end)}</i>` : formulas(end)}`;
    }
    return wrong ? `<s>${html}</s>` : html;
}

function colour(warnings) {
    const wrong = new Set(warnings.map(warning => warning.line));
    $('colours').innerHTML = source.value.split('\n').map((line, i) => colourLine(line, wrong.has(i + 1))).join('\n') + '\n';
}

/* ---- Changes that the keys can undo ---- */

function replace(from, to, text) {
    source.focus({ preventScroll: true });
    source.setSelectionRange(from, to);
    if (!document.execCommand('insertText', false, text)) { // where it is gone, at least the change is there
        source.setRangeText(text, from, to, 'end');
        source.dispatchEvent(new Event('input'));
    }
}

const startOfLine = line => source.value.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
const lineOf = at => source.value.slice(0, at).split('\n').length;

// Brings a line in view and selects it
function goToLine(line) {
    const from = startOfLine(line), end = source.value.indexOf('\n', from);
    source.focus({ preventScroll: true });
    source.setSelectionRange(from, end < 0 ? source.value.length : end);
    showCaret();
}
function showCaret() {
    const range = document.createRange(), walker = document.createTreeWalker($('colours'), NodeFilter.SHOW_TEXT);
    let left = source.selectionStart;
    for (let node; (node = walker.nextNode()); left -= node.length) {
        if (left > node.length) continue;
        range.setStart(node, left);
        range.setEnd(node, left);
        const { top } = range.getBoundingClientRect(), box = $('editor').getBoundingClientRect();
        if (top && (top < box.top + 20 || top > box.bottom - 40)) $('editor').scrollTop += top - box.top - box.height / 3;
        return;
    }
}

/* ---- Pieces ---- */

// Under the line of the caret, or after the choices and the solution of its question; the part between ‹ › stays selected
function putPiece(name) {
    const piece = say('piece_' + name);
    if (name === 'chance') {
        const at = source.selectionStart, inFormula = (source.value.slice(source.value.lastIndexOf('\n', at - 1) + 1, at).match(/\$/g) || []).length % 2;
        return put(at, source.selectionEnd, inFormula ? piece : `$${piece}$`);
    }
    const lines = source.value.split('\n');
    let line = lineOf(source.selectionStart);
    const isStart = text => /^\s*(#|-\s)/.test(text);
    if (name === 'exercise') while (line < lines.length && !/^\s*##/.test(lines[line])) line++;
    else while (line < lines.length && !isStart(lines[line]) && !(name === 'graph' && /^\s*\[/.test(lines[line])) && !(name === 'choices' && /^\s*>/.test(lines[line]))) line++;
    while (line > 1 && !lines[line - 1].trim()) line--;
    const at = startOfLine(line) + lines[line - 1].length, gap = name === 'exercise' || (name === 'question' && !/^\s*##/.test(lines[line - 1])) ? '\n\n' : '\n';
    put(at, at, (source.value.trim() ? gap : '') + piece);
}
function put(from, to, text) {
    const start = text.indexOf('‹'), end = text.indexOf('›') - 1;
    replace(from, to, text.replace(/[‹›]/g, ''));
    if (start >= 0) source.setSelectionRange(from + start, from + end);
    showCaret();
}

// Enter goes on with the same kind of line; on an empty one it stops
source.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || source.selectionStart !== source.selectionEnd) return;
    const at = source.selectionStart, from = source.value.lastIndexOf('\n', at - 1) + 1, line = source.value.slice(from, at);
    const [, sign, rest] = line.match(/^(\s*(?:-|\[[ xX=]\]|>)\s+)(.*)$/) || [];
    if (!sign) return;
    e.preventDefault();
    if (!rest.trim()) replace(from, at, '');
    else replace(at, at, '\n' + sign.replace(/\[[xX=]\]/, '[ ]'));
    showCaret();
});

/* ---- The heading: the boxes write in the text, the text is read in the boxes ---- */

const WORD_OF = { class: 'classe', date: 'data', subject: 'materia', labels: 'lettere', copies: 'copie', grid: 'tabella', timing: 'orari' };

function setKey(key, value) {
    const lines = source.value.split('\n'), first = lines.findIndex(line => /^\s*##/.test(line)), end = first < 0 ? lines.length : first;
    const at = lines.slice(0, end).findIndex(line => KEYS[(line.match(/^\s*(\p{L}+)\s*:/u) || [])[1]?.toLowerCase()] === key);
    const caret = document.activeElement;
    if (at >= 0) {
        const from = startOfLine(at + 1), word = lines[at].match(/^\s*\p{L}+/u)[0];
        replace(from, from + lines[at].length, `${word}: ${value}`);
    } else {
        // after the last line of the heading, or after the title
        let after = -1;
        for (let i = 0; i < end; i++) if (/^\s*#\s/.test(lines[i]) || KEYS[(lines[i].match(/^\s*(\p{L}+)\s*:/u) || [])[1]?.toLowerCase()]) after = i;
        const text = `${WORD_OF[key]}: ${value}`, place = after < 0 ? 0 : startOfLine(after + 1) + lines[after].length;
        replace(place, place, after < 0 ? text + '\n' : '\n' + text);
    }
    if (caret !== source) caret?.focus({ preventScroll: true });
}
