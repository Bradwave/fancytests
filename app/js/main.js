// Puts the rest together: reads the text, has it typeset, shows the sheet and saves it

let test = readTest(''), version = store.get('fancytests-version') || 'student', shown = null;

/* ---- The typesetter ---- */

const worker = new Worker('app/js/typesetter.js', { type: 'module' });
let count = 0;
const saving = new Map();

const inTypst = (which = version) => testInTypst(test, { version: which }, '/fancytests.typ');
const typeset = () => worker.postMessage({ id: ++count, source: inTypst() });
const typesetNow = which => new Promise((done, fail) => {
    saving.set(++count, { done, fail });
    worker.postMessage({ id: count, source: inTypst(which), keep: true });
});

worker.addEventListener('message', ({ data }) => {
    if (data.keep) {
        const { done, fail } = saving.get(data.id);
        saving.delete(data.id);
        return data.pdf ? done(data.pdf) : fail(new Error(data.error));
    }
    if (data.id !== count) return;
    $('desk').classList.toggle('old', !data.pdf);
    if (data.pdf) showPages(data.pdf);
    else {
        $('says').textContent = say('notTypeset', data.error);
        if (!shown) wait(say('notTypeset', data.error));
    }
});
worker.addEventListener('error', () => wait(say('noTypesetter')));

/* ---- The sheet ---- */

function wait(text) {
    const words = document.createElement('p');
    words.className = 'wait';
    words.textContent = text;
    $('desk').replaceChildren(words);
}

let drawing = 0;
async function showPages(data) {
    const mine = ++drawing, first = !shown;
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    const task = pdfjsLib.getDocument({ data: data.slice(), isEvalSupported: false }), pdf = await task.promise, sheets = [];
    const room = Math.min($('desk').clientWidth - 24, 990) * Math.min(devicePixelRatio, 2);
    for (let i = 1; i <= pdf.numPages && mine === drawing; i++) {
        const page = await pdf.getPage(i), plain = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: Math.max(300, room) / plain.width });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', say('page', i));
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        sheets.push(canvas);
    }
    if (mine === drawing) {
        const { scrollTop } = $('desk');
        $('desk').replaceChildren(...sheets);
        $('desk').scrollTop = scrollTop;
        shown = data;
        $('says').textContent = say('says', sheets.length, points());
        $('pdf-btn').disabled = false;
        if (first && sheets[0]) inDots(sheets[0], 900);
    }
    task.destroy();
}

// What the version on screen adds up to, without the bonus
function points() {
    const here = part => version !== 'reduced' || !part.notReduced;
    let sum = 0;
    for (const one of test.exercises) if (here(one) && !one.bonus) sum += one.points ?? one.questions.filter(here).reduce((all, item) => all + (item.points || 0), 0);
    return String(Math.round(sum * 100) / 100).replace('.', inEnglish() ? '.' : ',');
}

/* ---- After every change of the text ---- */

let later;
function changed() {
    test = readTest(source.value);
    store.set('fancytests-text', source.value);
    colour(test.warnings);
    showWarnings();
    showHeading();
    clearTimeout(later);
    later = setTimeout(typeset, 250);
}
source.addEventListener('input', changed);

function showWarnings() {
    $('warnings').hidden = !test.warnings.length;
    $('warnings').replaceChildren(...test.warnings.map(({ line, key, what }) => {
        const button = document.createElement('button'), at = document.createElement('b');
        button.type = 'button';
        at.textContent = say('line', line);
        button.append(at, say(key, ...what));
        button.addEventListener('click', () => goToLine(line));
        return button;
    }));
}

const showSubject = choice('subject', value => setKey('subject', { math: 'matematica', physics: 'fisica' }[value]));
const showLabels = choice('labels', value => setKey('labels', { letters: 'semplici', boxed: 'riquadro', box: 'piene' }[value]));
const showVersion = choice('version', value => {
    version = value;
    store.set('fancytests-version', version);
    typeset();
});
function showHeading() {
    const { settings } = test;
    for (const input of document.querySelectorAll('[data-key]')) if (input !== document.activeElement) input.value = settings[input.dataset.key];
    showSubject(settings.subject);
    showLabels(settings.labels);
    $('copies').value = settings.copies;
    $('copies-val').textContent = settings.copies;
    $('grid').checked = settings.grid;
    $('timing').checked = settings.timing;
}
for (const input of document.querySelectorAll('[data-key]')) input.addEventListener('change', () => setKey(input.dataset.key, input.value.trim()));
$('copies').addEventListener('input', () => { $('copies-val').textContent = $('copies').value; });
$('copies').addEventListener('change', () => setKey('copies', $('copies').value));
for (const id of ['grid', 'timing']) $(id).addEventListener('change', () => setKey(id, $(id).checked ? 'sì' : 'no'));

for (const button of $('pieces').children) button.addEventListener('click', () => putPiece(button.dataset.piece));

/* ---- Files ---- */

const fileName = (which, end) => [test.settings.type, test.title.replace(/[$\\{}]/g, ''), test.settings.class, which && which !== 'student' ? say(which) : ''].filter(Boolean).join(' ').replace(/[\/:*?"<>|]+/g, '-').slice(0, 90) + end;

$('pdf-btn').addEventListener('click', async () => {
    const which = version;
    try { download(await typesetNow(which), fileName(which, '.pdf'), 'application/pdf'); } catch (error) { $('says').textContent = say('notTypeset', error.message); }
});
$('tex-btn').addEventListener('click', () => download(testInLatex(test, { version }), fileName(version, '.tex'), 'text/plain'));
$('typ-btn').addEventListener('click', () => download(testInTypst(test, { version }), fileName(version, '.typ'), 'text/plain'));
$('save-btn').addEventListener('click', () => download(source.value, fileName('', '.md'), 'text/markdown'));
$('open-btn').addEventListener('click', () => $('file-in').click());
$('file-in').addEventListener('change', () => { openText($('file-in').files[0]); $('file-in').value = ''; });

// The text there was comes back with undo
function newText(text) {
    replace(0, source.value.length, text.replace(/\r\n?/g, '\n'));
    source.setSelectionRange(0, 0);
    $('editor').scrollTop = 0;
    $('desk').scrollTop = 0;
}
async function openText(file) {
    if (file) newText(await file.text());
}
const fromOutside = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', e => { if (fromOutside(e)) e.preventDefault(); });
addEventListener('drop', e => { if (fromOutside(e)) { e.preventDefault(); openText(e.dataTransfer.files[0]); } });

const example = async name => (await fetch(`app/examples/${name}.md`)).text();
$('examples').addEventListener('change', async () => {
    const name = $('examples').value;
    $('examples').value = '';
    if (name) newText(name === 'empty' ? say('emptyTest') : await example(name));
});

$('ask-btn').addEventListener('click', async () => {
    const button = $('ask-btn').querySelector('span');
    try { await navigator.clipboard.writeText(say('request')); button.textContent = say('copied'); } catch (e) { download(say('request'), 'fancytests.txt', 'text/plain'); }
    setTimeout(() => { button.textContent = say('ask'); }, 1600);
});

/* ---- The page ---- */

function words() {
    writeWords();
    $('examples').replaceChildren(new Option(say('examples'), ''), new Option(say('mathExample'), 'matematica'), new Option(say('physicsExample'), 'fisica'), new Option(say('empty'), 'empty'));
    showWarnings();
    if (!shown) wait(say('first'));
    else $('says').textContent = say('says', $('desk').children.length, points());
}
$('theme-toggle').addEventListener('click', toggleTheme);
$('lang-btn').addEventListener('click', () => {
    document.documentElement.lang = inEnglish() ? 'it' : 'en';
    store.set('fancytests-lang', document.documentElement.lang);
    words();
    document.dispatchEvent(new Event('fullscreenchange')); // view.js writes its label again
});
$('toggle-sidebar-btn').addEventListener('click', () => {
    document.body.classList.toggle('sidebar-collapsed');
    controlsWord();
});

let resized;
new ResizeObserver(() => {
    clearTimeout(resized);
    resized = setTimeout(() => { if (shown) showPages(shown); }, 200);
}).observe($('desk'));

words();
showVersion(version);
(async () => {
    source.value = store.get('fancytests-text') || await example('matematica');
    changed();
})();
