// The worker that turns Typst into PDF: the compiler, its fonts and the package for formulas come the first time from
// their own addresses (about 9 MB, then kept by the browser). What is typed stays here

self.window = self; // the library looks for a page
const NPM = 'https://cdn.jsdelivr.net/npm/@myriaddreamin/', VERSION = '0.7.0';
const CMU = 'https://cdn.jsdelivr.net/gh/dreampulse/computer-modern-web-font@master/font/';
const FONTS = [
    'https://cdn.jsdelivr.net/gh/typst/typst-assets@v0.13.1/files/fonts/NewCMMath-Regular.otf',
    ...['Sans/cmunss', 'Sans/cmunsx', 'Sans/cmunsi', 'Sans/cmunso', 'Typewriter/cmuntt'].map(font => `${CMU}${font}.ttf`)
];

const ready = (async () => {
    const [{ $typst, TypstSnippet }, library] = await Promise.all([
        import(`${NPM}typst.ts@${VERSION}/dist/esm/contrib/all-in-one-lite.bundle.js`),
        fetch('../../typst/fancytests.typ').then(answer => answer.text())
    ]);
    $typst.setCompilerInitOptions({ getModule: () => `${NPM}typst-ts-web-compiler@${VERSION}/pkg/typst_ts_web_compiler_bg.wasm` });
    $typst.use(TypstSnippet.disableDefaultFontAssets(), TypstSnippet.preloadFonts(FONTS), TypstSnippet.fetchPackageRegistry());
    await $typst.addSource('/fancytests.typ', library);
    return $typst;
})();

// Only the last request counts: what was typed in between is skipped
let wanted = null, busy = false;
self.onmessage = async ({ data }) => {
    if (data.keep) return answer(data); // a file to save is never skipped
    wanted = data;
    if (busy) return;
    busy = true;
    while (wanted) {
        const now = wanted;
        wanted = null;
        await answer(now);
    }
    busy = false;
};

async function answer({ id, source, keep }) {
    try {
        const pdf = await (await ready).pdf({ mainContent: source });
        if (!pdf) throw new Error('no pages');
        self.postMessage({ id, keep, pdf }, [pdf.buffer]);
    } catch (error) {
        const text = String(error?.message || error), said = [...text.matchAll(/severity: Error,.*?message: "((?:[^"\\]|\\.)*)"/g)].map(match => match[1]);
        self.postMessage({ id, keep, error: said.join('. ').replace(/plugin errored with: (error: )?/g, '').replace(/\\\\+/g, '\\') || text.slice(0, 300) });
    }
}
