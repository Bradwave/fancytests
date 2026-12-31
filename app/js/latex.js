// The same test, written for fancytests.sty: to go on by hand, on Overleaf or TeXlyre

const inLatex = text => text.replace(/\\/g, '\\textbackslash{}').replace(/[#%&_{}]/g, sign => '\\' + sign).replace(/\^/g, '\\textasciicircum{}').replace(/~/g, '\\textasciitilde{}').replace(/\[/g, '{[}').replace(/\]/g, '{]}');
const latexWork = tree => `\\num{\\fpeval{round(${formulaInLatex(tree, name => `\\useval{${name}}`)}, 6)}}`;

const latexPieces = pieces => pieces.map(piece => {
    switch (piece.kind) {
        case 'text': return inLatex(piece.text);
        case 'tex': return piece.tex;
        case 'bold': return `\\textbf{${latexPieces(piece.pieces)}}`;
        case 'italic': return `\\emph{${latexPieces(piece.pieces)}}`;
        case 'draw': return `\\randint[${piece.name}]{${piece.low}}{${piece.high}}`;
        case 'work': return latexWork(piece.tree);
        case 'break': return '\n\n';
        case 'display': return `\n\\[ ${latexPieces(piece.pieces)} \\]\n`;
        default: return `$${latexPieces(piece.pieces)}$`;
    }
}).join('');
const latexText = text => latexPieces(readText(text));

function latexGraph({ x, y, curves }, width = '\\linewidth') {
    const lines = curves.map(({ name, tree }) => `        \\fplot[domain=${x[0]}:${x[1]}, samples=150]{${formulaInLatex(tree, n => n, true)}}${name ? `[$${name}$]` : ''}`);
    return `\\begin{ftplot}[width=${width}, height=4.6cm, xmin=${x[0]}, xmax=${x[1]}, ymin=${y[0]}, ymax=${y[1]}]\n${lines.join('\n')}\n      \\end{ftplot}`;
}

const latexKeys = keys => Object.entries(keys).filter(([, value]) => value).map(([key, value]) => value === true ? key : `${key}=${value}`).join(', ');
const latexSolution = (text, space) => text ? `\n${space}\\begin{solution} ${latexText(text)} \\end{solution}` : '';

function testInLatex(test, { version = 'student', seed = 101 } = {}) {
    const { settings: set } = test, quizzes = test.exercises.some(one => one.questions.some(item => item.choices.length));

    const item = one => {
        const keys = latexKeys({ pts: one.points, diff: one.level, motivation: one.lines, noreduced: one.notReduced, figure: one.graph && `{%\n      ${latexGraph(one.graph)}}` });
        const choices = one.choices.map(choice => `      ${choice.right ? '\\correct' : choice.fixed ? '\\choice[fixed]' : '\\choice'} ${latexText(choice.text)}`).join('\n');
        return `  \\itemx${keys ? `[${keys}]` : ''} ${latexText(one.text)}${choices ? `\n    \\begin{choices}\n${choices}\n    \\end{choices}` : ''}${latexSolution(one.solution, '    ')}`;
    };

    const exercise = one => {
        const lines = [`\\${one.bonus ? 'bonusexercise' : 'exercise'}${one.level ? `[diff=${one.level}]` : ''} ${latexText(one.text)}`];
        const parts = one.questions.length && `\\begin{parts}${one.columns > 1 ? `[cols=${one.columns}]` : one.graph ? '[ragged]' : ''}\n${one.questions.map(item).join('\n')}\n\\end{parts}`;
        const beside = (width, inside) => `\\begin{minipage}[c]{${width}\\linewidth}\n${inside}\n\\end{minipage}`;
        if (one.graph) lines.push(parts ? `\\medskip\\noindent\n${beside('.32', latexGraph(one.graph))}\\hfill\n${beside('.66', parts)}` : `\\begin{center}\n${latexGraph(one.graph, '6.5cm')}\n\\end{center}`);
        else if (parts) lines.push(parts);
        if (one.lines && !parts) lines.push(`\\vspace*{${one.lines}\\baselineskip}`);
        if (one.solution) lines.push(latexSolution(one.solution, '').trim());
        if (one.bonus) lines.push(`\\bonusexercisescore${one.points === null ? '' : `[${one.points}]`}`, '\\bonusexercisenote');
        else if (one.points !== null) lines.push(`\\exercisescore[${one.points}]`);
        return lines.join('\n');
    };

    const option = { teacher: '[answers]', reduced: '[reduced]' }[version] || '';
    const setup = latexKeys({
        class: `{${inLatex(set.class)}}`, subject: `{${set.subject}}`, type: `{${inLatex(set.type)}}`, dsa: set.dsa || (version === 'reduced' ? 'dsa' : 'none'), style: 'compact', labels: set.labels,
        decimal: '{,}', timing: String(set.timing), 'grade-min': set.grades[0], 'grade-max': set.grades[1], mcq: set.grid && quizzes ? 'band' : null,
        footer: true, showversion: set.copies > 1, 'diff-marks': 'teacher'
    });
    const header = latexKeys({ date: `{${inLatex(set.date)}}`, title: `{${latexText(test.title)}}`, recovery: set.recovery && `{${inLatex(set.recovery)}}` });

    return `\\documentclass[10pt]{article}
% fancytests.sty: https://github.com/Bradwave/fancytests
\\usepackage${option}{fancytests}
\\usepackage[T1]{fontenc}
\\usepackage{lmodern}
\\renewcommand*\\familydefault{\\sfdefault}
\\geometry{a4paper, top=15mm, bottom=17mm, left=17.5mm, right=17.5mm}
\\linespread{1.25}

\\testsetup{${setup}}

\\newcommand{\\verifica}{%
\\testheader[${header}]

${test.exercises.map(exercise).join('\n\n')}

\\vfill
${set.grid && quizzes ? '\\answergrid\n' : ''}\\finalscore}

\\begin{document}
\\copies[seed=${seed}]{${set.copies}}{\\verifica}
\\end{document}
`;
}
