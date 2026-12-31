// Formulas typed as on a calculator, "2^x - 2" or "ln(x + 3)/ln(2)": read once, written for Typst or for LaTeX

const FUNCTIONS = ['sqrt', 'abs', 'exp', 'ln', 'log', 'sin', 'cos', 'tan'];
const SAME_FUNCTION = { sen: 'sin', tg: 'tan', log2: 'log2', radq: 'sqrt' };

// A tree: a number, a name, or { op, args }
function readFormula(text) {
    const parts = text.replace(/·|×/g, '*').replace(/−/g, '-').replace(/\*\*/g, '^').match(/\d+(?:[.,]\d+)?|[a-z]+\d*|\S/gi) || [];
    let at = 0;
    const next = what => parts[at] === what && ++at;
    const must = what => { if (!next(what)) throw new Error(what); };

    function sum() {
        let left = product();
        for (let op; (op = '+-'.includes(parts[at] || '?') && parts[at++]);) left = { op, args: [left, product()] };
        return left;
    }
    function product() {
        let left = sign();
        for (;;) {
            if (next('*')) left = { op: '*', args: [left, sign()] };
            else if (next('/')) left = { op: '/', args: [left, sign()] };
            else if (/^[a-z(]/i.test(parts[at] || '')) left = { op: '*', args: [left, power()] }; // 2x, 3(x + 1)
            else return left;
        }
    }
    function sign() {
        return next('-') ? { op: 'neg', args: [sign()] } : next('+') ? sign() : power();
    }
    function power() {
        const base = atom();
        return next('^') ? { op: '^', args: [base, sign()] } : base;
    }
    function atom() {
        const part = parts[at++];
        if (part === undefined) throw new Error('');
        if (part === '(') { const inside = sum(); must(')'); return inside; }
        if (part === '|') { const inside = sum(); must('|'); return { op: 'abs', args: [inside] }; }
        if (/^\d/.test(part)) return +part.replace(',', '.');
        if (!/^[a-z]/i.test(part)) throw new Error(part);
        const name = SAME_FUNCTION[part.toLowerCase()] || part.toLowerCase();
        if (FUNCTIONS.includes(name) || name === 'log2') {
            must('(');
            const inside = sum();
            must(')');
            return { op: name, args: [inside] };
        }
        return part === 'e' || part === 'pi' ? { op: part, args: [] } : part;
    }

    const tree = sum();
    if (at < parts.length) throw new Error(parts[at]);
    return tree;
}

const namesIn = tree => typeof tree === 'string' ? [tree] : typeof tree === 'number' ? [] : tree.args.flatMap(namesIn);

// For Typst: the functions are the ones of typst/fancytests.typ, which give "nan" where the formula has no value
function formulaInTypst(tree, name = n => n) {
    if (typeof tree === 'number') return String(tree);
    if (typeof tree === 'string') return name(tree);
    const [a, b] = tree.args.map(arg => formulaInTypst(arg, name));
    switch (tree.op) {
        case '+': case '-': case '*': return `(${a} ${tree.op} ${b})`;
        case 'neg': return `(-${a})`;
        case '/': return `fn-div(${a}, ${b})`;
        case '^': return `fn-pow(${a}, ${b})`;
        case 'e': case 'pi': return `calc.${tree.op}`;
        default: return `fn-${tree.op}(${a})`;
    }
}

// For LaTeX: pgfplots wants degrees, \fpeval radians
function formulaInLatex(tree, name = n => n, plot = false) {
    if (typeof tree === 'number') return String(tree);
    if (typeof tree === 'string') return name(tree);
    const [a, b] = tree.args.map(arg => formulaInLatex(arg, name, plot));
    switch (tree.op) {
        case '+': case '-': case '*': case '/': case '^': return `(${a}${tree.op}${b})`;
        case 'neg': return `(-${a})`;
        case 'e': return 'exp(1)';
        case 'log': return `(ln(${a})/ln(10))`;
        case 'log2': return `(ln(${a})/ln(2))`;
        case 'sin': case 'cos': case 'tan': return plot ? `${tree.op}(deg(${a}))` : `${tree.op}(${a})`;
        default: return tree.args.length ? `${tree.op}(${a})` : tree.op;
    }
}
