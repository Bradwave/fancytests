// Loaded first thing in the body: light and dark, icons, words. Nothing here knows about tests

const $ = id => document.getElementById(id);

// What is kept on the device: the text being written, and how it was last looked at
const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* a private window */ } }
};

/* ---- Light and dark, as in all of bradwave.github.io ---- */

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
let onTheme = () => {};
{
    let theme = null;
    try { theme = localStorage.getItem('bradwave-theme'); } catch (e) { /* the one of the device */ }
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
}
darkQuery.addEventListener('change', () => onTheme());

function toggleTheme() {
    const now = document.documentElement.dataset.theme || (darkQuery.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = now === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('bradwave-theme', document.documentElement.dataset.theme); } catch (e) { /* only for now */ }
    onTheme();
}

/* ---- Icons ---- */

const ICONS = {
    panel: '<path d="M3 4H21V20H3Z"/><path class="pane" d="M3 4H9.5V20H3Z"/>',
    exercise: '<path d="M4 5H20M4 12H20M4 19H13"/>',
    question: '<path d="M4 6H6M10 6H20M4 12H6M10 12H20M4 18H6M10 18H16"/>',
    choices: '<path d="M3 4H9V10H3ZM3 14H9V20H3ZM13 7H21M13 17H21"/><path d="M4.5 7L6 8.5L8 5.5"/>',
    solution: '<path d="M4 13L9.5 18.5L20 6"/>',
    graph: '<path d="M4 3V20H21M6 16C10 16 13 13 18 5"/>',
    chance: '<path d="M4 4H20V20H4Z"/><path d="M8.5 8.5h.01M15.5 15.5h.01M12 12h.01" stroke-width="3"/>',
    robot: '<path d="M8 3H20V17H8ZM4 7V21H16"/>',
    save: '<path d="M12 3V15M7 10L12 15L17 10M4 20H20"/>',
    open: '<path d="M12 16V4M7 9L12 4L17 9M4 20H20"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M5 19L7 17M17 7L19 5"/>'
};
document.body.insertAdjacentHTML('afterbegin', `<svg hidden>
    ${Object.entries(ICONS).map(([name, shape]) => `<symbol id="i-${name}" class="line" viewBox="0 0 24 24">${shape}</symbol>`).join('')}
    <symbol id="logo-fancytests" viewBox="0 0 64 64"><rect width="64" height="64" fill="var(--accent)"/><g fill="none" stroke="var(--on-accent)" stroke-width="5" stroke-linejoin="round"><path d="M14 8H50V56H14Z"/><path d="M22 20H42M22 31H34"/><path d="M27 43L33 48L43 37"/></g></symbol>
</svg>`);
const icon = name => `<svg class="ic"><use href="#i-${name}"></use></svg>`;

/* ---- Words ---- */

document.documentElement.lang = store.get('fancytests-lang') || 'it';
const inEnglish = () => document.documentElement.lang === 'en';
const say = (key, ...what) => {
    const text = TEXTS[key][+inEnglish()];
    return typeof text === 'function' ? text(...what) : text;
};

function title(element, text) {
    element.title = text;
    element.setAttribute('aria-label', text);
}

function writeWords() {
    for (const element of document.querySelectorAll('[data-t]')) element.textContent = say(element.dataset.t);
    for (const element of document.querySelectorAll('[data-html]')) element.innerHTML = say(element.dataset.html);
    for (const element of document.querySelectorAll('[data-title]')) {
        if (element.matches('label, .row')) element.title = say(element.dataset.title);
        else title(element, say(element.dataset.title));
    }
    for (const element of document.querySelectorAll('[data-label]')) element.setAttribute('aria-label', say(element.dataset.label));
    $('about').innerHTML = say('aboutText');
    $('lang-btn').textContent = inEnglish() ? 'it' : 'en';
    controlsWord();
}

function controlsWord() {
    const button = $('toggle-sidebar-btn'), open = !document.body.classList.contains('sidebar-collapsed');
    button.dataset.word = say('controls');
    button.setAttribute('aria-expanded', open);
    title(button, say(open ? 'hide' : 'reveal'));
    setTimeout(viewWords);
}

// The buttons that view.js adds speak English
function viewWords() {
    const words = { '.about-btn': 'about', '.close-btn': 'close', '.folder': document.body.classList.contains('sidebar-collapsed') ? 'reveal' : 'hide' };
    for (const [button, word] of Object.entries(words)) if (document.querySelector(button)) title(document.querySelector(button), say(word));
}
addEventListener('DOMContentLoaded', () => setTimeout(viewWords));

/* ---- Controls ---- */

// A row of buttons of which one is chosen: choice('codes', value => …) gives a function that sets it
function choice(id, changed) {
    const buttons = [...$(id).querySelectorAll('[data-value]')];
    const show = value => { for (const button of buttons) button.setAttribute('aria-pressed', button.dataset.value === String(value)); };
    for (const button of buttons) button.addEventListener('click', () => { show(button.dataset.value); changed(button.dataset.value); });
    return show;
}

function download(data, name, type) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
