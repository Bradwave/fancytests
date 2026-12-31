// Every word of the page, in Italian and in English. In the page: data-t for the text of an element, data-html if it has
// tags, data-title for its label, data-label for the name of a menu. In the scripts: say('key'), or say('key', 3)

const TEXTS = {
    language: ['Read this in English', 'Leggi in italiano'],
    theme: ['Chiaro o scuro', 'Light or dark'],
    controls: ['Testo', 'Text'],
    hide: ['Nascondi il testo', 'Hide the text'],
    reveal: ['Mostra il testo', 'Show the text'],
    close: ['Chiudi', 'Close'],
    about: ['Come si scrive', 'How to write it'],

    text: ['Testo', 'Text'],
    examples: ['esempi', 'examples'],
    mathExample: ['matematica', 'maths'],
    physicsExample: ['fisica', 'physics'],
    empty: ['vuota', 'empty'],
    open: ['apri', 'open'],
    openHint: ['Apri un testo salvato', 'Open a saved text'],
    save: ['salva', 'save'],
    saveHint: ['Salva il testo sul computer', 'Save the text on the computer'],
    ask: ['per l\'AI', 'for AI'],
    askHint: ['Copia le istruzioni da dare a un\'AI, che scriverà la verifica in questo formato', 'Copy the instructions for an AI, which will write the test in this format'],
    copied: ['copiato', 'copied'],

    exercise: ['esercizio', 'exercise'],
    question: ['quesito', 'question'],
    choices: ['risposte', 'answers'],
    solution: ['soluzione', 'solution'],
    graph: ['grafico', 'graph'],
    chance: ['numero', 'number'],
    chanceHint: ['Un numero che cambia in ogni copia', 'A number that changes in every copy'],
    piece_exercise: ['## ‹Testo dell\'esercizio›\n\n- Primo quesito (1 pt)', '## ‹Text of the exercise›\n\n- First question (1 pt)'],
    piece_question: ['- ‹Testo del quesito› (1 pt)', '- ‹Text of the question› (1 pt)'],
    piece_choices: ['  [x] ‹risposta giusta›\n  [ ] sbagliata\n  [ ] sbagliata 2\n  [=] nessuna delle precedenti', '  [x] ‹right answer›\n  [ ] wrong\n  [ ] wrong 2\n  [=] none of the above'],
    piece_solution: ['  > ‹Soluzione›', '  > ‹Solution›'],
    piece_graph: ['  grafico: ‹f(x) = x^2 - 2›; x da -4 a 4; y da -3 a 5', '  graph: ‹f(x) = x^2 - 2›; x from -4 to 4; y from -3 to 5'],
    piece_chance: ['‹{n = 2..9}›', '‹{n = 2..9}›'],
    emptyTest: ['# Titolo\nclasse: \nmateria: matematica\ndata: \n\n## Risolvi le seguenti equazioni.\n\n- $x^2 = 4$ (1 pt)\n  > $x = \\pm 2$.\n', '# Title\nclasse: \nmateria: matematica\ndata: \n\n## Solve the following equations.\n\n- $x^2 = 4$ (1 pt)\n  > $x = \\pm 2$.\n'],

    heading: ['Intestazione', 'Heading'],
    class: ['classe', 'class'],
    date: ['data', 'date'],
    subject: ['materia', 'subject'],
    math: ['mat', 'maths'],
    physics: ['fis', 'physics'],
    labels: ['lettere', 'letters'],
    labelsLetters: ['Semplici', 'Plain'],
    labelsBoxed: ['Nel riquadro', 'In a box'],
    labelsBox: ['Nel riquadro pieno', 'In a full box'],
    copies: ['copie', 'copies'],
    grid: ['tabella risposte', 'answer table'],
    gridHint: ['In fondo, una tabella dove riportare le risposte dei quiz', 'At the end, a table for the answers of the quizzes'],
    timing: ['orari', 'times'],
    timingHint: ['Lo spazio per l\'ora di inizio, di fine e di consegna', 'Room for when it starts, ends and is handed in'],

    student: ['studente', 'student'],
    teacher: ['docente', 'teacher'],
    teacherHint: ['Con risposte, soluzioni e difficoltà', 'With answers, solutions and difficulty'],
    reduced: ['DSA', 'reduced'],
    reducedHint: ['Senza i quesiti segnati «no dsa»', 'Without the questions marked “no dsa”'],
    texHint: ['Il file LaTeX, da usare con fancytests.sty', 'The LaTeX file, to use with fancytests.sty'],
    typHint: ['Il file Typst, da usare con fancytests.typ', 'The Typst file, to use with fancytests.typ'],
    sheet: ['La verifica', 'The test'],
    page: [n => `Pagina ${n}`, n => `Page ${n}`],
    says: [(n, p) => `${n} ${n === 1 ? 'pagina' : 'pagine'}, ${p} ${p === '1' ? 'punto' : 'punti'}`, (n, p) => `${n} ${n === 1 ? 'page' : 'pages'}, ${p} ${p === '1' ? 'point' : 'points'}`],
    first: ['Preparo il foglio. La prima volta scarico 9 MB, poi è subito pronto.', 'Getting the sheet ready. The first time it downloads 9 MB, then it is ready at once.'],
    notTypeset: [error => `Qualcosa nel testo non va: ${error}`, error => `Something in the text does not work: ${error}`],
    noTypesetter: ['Non riesco a caricare il compositore. Controlla la connessione e ricarica la pagina.', 'The typesetter could not be loaded. Check the connection and reload the page.'],

    line: [n => `riga ${n}`, n => `line ${n}`],
    badValue: [value => `«${value}» non è un valore che conosco`, value => `“${value}” is not a value I know`],
    beforeFirst: ['prima serve un esercizio, che inizia con ##', 'an exercise, which starts with ##, has to come first'],
    choiceAlone: ['una risposta va sotto un quesito, che inizia con -', 'an answer goes under a question, which starts with -'],
    badGraph: [text => `non capisco questo grafico: ${text}`, text => `I cannot read this graph: ${text}`],
    badWork: [text => `non capisco questo calcolo: ${text}`, text => `I cannot read this calculation: ${text}`],
    noNumber: [name => `il numero ${name} non c'è: scrivi per esempio {${name} = 2..9}`, name => `there is no number ${name}: write for example {${name} = 2..9}`],
    lost: [text => `non so a cosa appartiene: ${text}`, text => `I do not know what this belongs to: ${text}`],
    noRight: ['nessuna risposta giusta: segnala con [x]', 'no right answer: mark it with [x]'],
    manyRight: ['più di una risposta giusta', 'more than one right answer'],
    sameChoices: ['due risposte sono uguali', 'two answers are the same'],
    noPoints: ['mancano i punti: per esempio (1 pt)', 'no points: for example (1 pt)'],
    noExercises: ['non c\'è ancora un esercizio: inizia una riga con ##', 'there is no exercise yet: start a line with ##'],

    aboutText: [`
        <p>Scrivi a sinistra, il foglio si aggiorna a destra. Il testo resta sul tuo dispositivo.</p>
        <p><b># Titolo</b> e sotto, una per riga, <b>classe: 4M</b>, <b>data: …</b>, <b>copie: 2</b><br>
        <b>## Testo</b> un esercizio; <b>## in 2 colonne: …</b> oppure <b>## bonus: …</b><br>
        <b>- Testo (1,5 pt)</b> un quesito<br>
        <b>[x]</b> risposta giusta, <b>[ ]</b> sbagliata, <b>[=]</b> sbagliata che resta al suo posto<br>
        <b>&gt; Testo</b> la soluzione, solo nella copia del docente</p>
        <p>Tra le parentesi dei punti: <b>**</b> la difficoltà, <b>no dsa</b> per toglierlo dalla versione DSA, <b>righe 4</b> per lo spazio.</p>
        <p>Le formule sono in LaTeX, tra <b>$</b>. <b>{n = 2..9}</b> è un numero diverso in ogni copia, <b>{= 3 + 2n}</b> un calcolo fatto con quel numero.</p>
        <p><b>grafico: f(x) = x^2 - 2, g(x) = 3 - x; x da -4 a 4; y da -3 a 5</b></p>
        <p>Il PDF è composto con Typst. Per ritoccare la verifica a mano, <b>.tex</b> funziona con <a href="https://github.com/Bradwave/fancytests">fancytests.sty</a>: numeri e ordine delle risposte lì saranno altri.</p>`,
        `
        <p>Write on the left, the sheet follows on the right. The text stays on your device.</p>
        <p><b># Title</b> and under it, one per line, <b>class: 4M</b>, <b>date: …</b>, <b>copies: 2</b><br>
        <b>## Text</b> an exercise; <b>## in 2 columns: …</b> or <b>## bonus: …</b><br>
        <b>- Text (1.5 pt)</b> a question<br>
        <b>[x]</b> right answer, <b>[ ]</b> wrong, <b>[=]</b> wrong and always in its place<br>
        <b>&gt; Text</b> the solution, only in the teacher's copy</p>
        <p>In the brackets with the points: <b>**</b> how hard it is, <b>no dsa</b> to leave it out of the reduced version, <b>lines 4</b> for room to write.</p>
        <p>Formulas are in LaTeX, between <b>$</b>. <b>{n = 2..9}</b> is a number that changes in every copy, <b>{= 3 + 2n}</b> is worked out from it.</p>
        <p><b>graph: f(x) = x^2 - 2, g(x) = 3 - x; x from -4 to 4; y from -3 to 5</b></p>
        <p>The PDF is typeset with Typst. To go on by hand, <b>.tex</b> works with <a href="https://github.com/Bradwave/fancytests">fancytests.sty</a>: there the numbers and the order of the answers will be others. The words printed on the test are Italian.</p>`]
};

// What an AI has to know to write a test in this format
const REQUEST = `Scrivi una verifica nel formato di testo di fancytests, in un unico blocco di codice, senza altro dentro il blocco.

# Titolo della verifica
classe: 4M
materia: matematica   (oppure fisica)
data: 20/03/2026
copie: 2

## in 2 colonne: Testo di un esercizio.

- Testo di un quesito, con formule LaTeX tra dollari: $x^2 = 4$ (1 pt)
  > Soluzione, stampata solo nella copia del docente.
- Un quesito più difficile, tolto dalla versione DSA. (1,5 pt, **, no dsa)
  > Soluzione.

## Testo di un altro esercizio.

- Se $a = {n = 4..7}$, quanto vale $3 + 2a$? (0,5 pt, *)
  [x] \${= 3 + 2n}$
  [ ] \${= 5n}$
  [=] Nessuna delle precedenti
  > $3 + 2 \\cdot {= n} = {= 3 + 2n}$.
- Osserva il grafico: per quali $x$ si ha $f(x) \\leq g(x)$? (1 pt)
  grafico: f(x) = 2^x, g(x) = 3 - x; x da -4 a 4; y da -1 a 7
  > $x \\leq 1$.

## bonus: Testo dell'esercizio bonus. (1 pt)
> Soluzione.

Regole:
- [x] è la risposta giusta (una sola), [ ] una sbagliata, [=] una sbagliata che resta al suo posto. Le altre vengono mescolate: nelle soluzioni non citare la lettera.
- {n = 4..7} è un intero diverso in ogni copia, {= ...} un calcolo con i numeri dello stesso quesito (+ - * / ^, sqrt, abs, ln, log, sin, cos). Controlla che le risposte restino diverse tra loro per ogni valore possibile.
- Nei grafici le funzioni si scrivono come su una calcolatrice: 2^x - 2, ln(x + 3)/ln(2), sqrt(x), sin(x). Al massimo tre curve.
- Tra le parentesi finali: i punti, la difficoltà da * a ***, no dsa, righe 4 per lasciare spazio.
- I decimali si scrivono con la virgola senza spazio, le coppie con lo spazio: $(1, 2)$.
- Risolvi ogni quesito prima di scriverne la soluzione.

La verifica che mi serve: `;
TEXTS.request = [REQUEST, REQUEST];
