# fancytests: guida per gli assistenti AI

Questa guida è per gli assistenti AI (Claude, ChatGPT, Gemini…) che aiutano un docente
a scrivere una verifica di matematica o fisica con il pacchetto LaTeX `fancytests`
2.0.0. Contiene quello che serve di solito; il manuale completo è
`docs/fancytests-doc.tex` (o `.pdf`).

È un punto di partenza, non un recinto. Insieme a `fancytests` si può usare tutto
LaTeX, TikZ, pgfplots e gli altri pacchetti, e ciò che chiede il docente viene sempre
prima delle impostazioni suggerite qui. Solo, non tirare a indovinare i nomi: se un
comando o una chiave di `fancytests` non è qui, cercalo nel manuale o in
`fancytests.sty`.

## Come lavorare

1. Se mancano classe, argomento, durata o punti, scegli qualcosa di sensato, dillo e
   vai avanti; chiedi solo ciò che non puoi immaginare.
2. Scrivi la verifica in italiano, salvo richiesta diversa, partendo dal modello.
3. Risolvi ogni quesito e metti il risultato in un `solution` dentro il suo `\itemx`.
   Controlla che ogni quesito a risposta multipla abbia una sola opzione corretta, per
   tutti i valori che un numero casuale può assumere.
4. Se qualcosa è incerto (una soluzione, la difficoltà, il tempo), dillo al docente.

## Modello

```latex
\documentclass[10pt]{article}
\usepackage{fancytests}   % opzioni: answers (copia del docente), reduced (versione DSA)
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\renewcommand*\familydefault{\sfdefault}
\geometry{a4paper, top=15mm, bottom=17mm, left=17.5mm, right=17.5mm}
\linespread{1.25}

\testsetup{class=3A, subject=math, dsa=none, style=compact, labels=letters,
  showversion, diff-marks=teacher}

\newcommand{\verifica}{%
  \testheader[date=20/03/2026, title={Equazioni di secondo grado}]

  \exercise Risolvi le seguenti equazioni.
  \begin{parts}[cols=2]
    \itemx[pts=1] $x^2 - 5x + 6 = 0$
      \begin{solution} $x = 2 \lor x = 3$. \end{solution}
    \itemx[pts=1, noreduced, diff=2] $x^2 - 2x - 1 = 0$
      \begin{solution} $x = 1 \pm \sqrt{2}$. \end{solution}
  \end{parts}

  \exercise Rispondi ai seguenti quesiti.
  \begin{parts}
    \itemx[pts=1] Quante soluzioni reali ha l'equazione $x^2 + 4 = 0$?
      \begin{choices}
        \correct Nessuna
        \choice Una
        \choice Due
        \choice[fixed] Infinite
      \end{choices}
      \begin{solution} $x^2 = -4$ è impossibile in $\spR$. \end{solution}
  \end{parts}

  \vfill
  \finalscore}

\begin{document}
\copies[seed=101]{2}{\verifica}   % 2 copie con ordine e numeri diversi
\end{document}
```

Già caricati: babel (italiano), geometry, amsmath, amssymb, mathtools, tabularx,
booktabs, enumitem, xcolor, bm, cancel, tikz, pgfplots, siunitx.

## Struttura

| Comando | Uso |
|---|---|
| `\testsetup{chiavi}` | Impostazioni del documento, nel preambolo |
| `\testheader[chiavi]` | Intestazione; comincia una verifica. Stesse chiavi di `\testsetup`, solo per questa verifica |
| `\exercise[diff=1..3, title=..., motivation=n] testo` | Nuovo esercizio numerato |
| `\begin{parts}[cols=n, shuffle, ragged, stretch=x]` | Elenco di quesiti a, b, c… |
| `\itemx[chiavi] testo` | Un quesito, dentro `parts` |
| `\begin{choices}[cols=n, shuffle=false]` | Risposta multipla, dentro un `\itemx` |
| `\correct testo`, `\choice testo`, `\choice[fixed] testo` | Opzione corretta, sbagliata, che resta al suo posto |
| `\begin{solution} … \end{solution}` | Stampata solo nella copia del docente |
| `\exercisescore[n]` | Impone i punti di un esercizio senza `parts` |
| `\bonusexercise testo`, poi `\bonusexercisescore[n]` e `\bonusexercisenote` | Esercizio bonus |
| `\finalscore[style=table]` | Totale e formula del voto. Stili: `compact` (predefinito), `table`, `formula`, `minimal` |
| `\copies[seed=101]{n}{\verifica}` | n copie; `only=2` stampa solo la copia 2 |

Gli esercizi si numerano e si chiudono da soli, e i punti si sommano da soli: non serve
scrivere a mano numeri, lettere o totali.

**Chiavi di `\itemx`:** `pts=1.5` (con il punto, non la virgola), `diff=1..3`,
`noreduced` (omesso nella versione ridotta), `figure={...}`, `figwidth=.35\linewidth`,
`motivation=n` (n righe di spazio per la risposta).

**Chiavi principali di `\testsetup`:** `class`, `subject=math|physics`, `date`, `title`,
`style=full|compact`, `dsa=none|dsa|rid`, `labels=box|letters|boxed`, `grade-min`,
`grade-max`, `decimal={,}`, `showversion`, `footer`, `shuffle`, `shuffleparts`,
`diff-marks=always|teacher`, `solutions=all|first`, `mcq=none|band|margin`. Con
`mcq=band` metti `\answergrid` prima di `\finalscore`.

## Numeri casuali e varianti

```latex
\exercise Rispondi.
\begin{parts}
  \itemx[pts=1] Quanto vale $2^{\randint[a]{5}{8}}$?
    \begin{choices}
      \correct $\fpeval{2^\useval{a}}$
      \choice $\inteval{2*\useval{a}}$
      \choice $\inteval{\useval{a}*\useval{a}}$
      \choice $\fpeval{2^(\useval{a} + 1)}$
    \end{choices}
  \itemx[pts=1] La funzione $f(x) = \pick[s]{2^x \or 2^{-x}}$ è
    \begin{choices}
      \correct[if={s=1}] crescente.
      \correct[if={s=2}] decrescente.
      \choice[fixed] costante.
    \end{choices}
\end{parts}
```

`\randint[nome]{min}{max}` estrae e stampa un intero, `\useval{nome}` lo stampa di
nuovo, `\pick[nome]{uno \or due}` stampa una variante. Per i calcoli: `\inteval`
(interi) e `\fpeval`. Prova tutti i valori: qui `a` non può essere 4, perché $2^4 = 4^2$
darebbe due opzioni uguali.

## Figure

```latex
\exercise Osserva le figure.
\begin{parts}
  \itemx[pts=1, figure={%
      \begin{ftplot}[width=\linewidth, height=4.4cm,
                     xmin=-2.9, xmax=3.9, ymin=-2.4, ymax=4.4,
                     legend pos=south west]
        \fplot[domain=-2.9:3.9]{x^2 - 2*x - 1}[$f(x)$]
      \end{ftplot}}]
    Determina il vertice della parabola in figura.
    \begin{solution} $V(1, -2)$. \end{solution}
  \itemx[pts=2, figure={%
      \begin{tikzpicture}[scale=.8]
        \draw[thick] (0,0) -- (4,0) -- (4,2.31) -- cycle;
        \draw[surface] (0,0) -- (4,0);
        \begin{scope}[rotate=30]
          \draw[body] (2,0) rectangle (2.7,.6);
          \coordinate (G) at (2.35,.3);
        \end{scope}
        \draw[force] (G) -- ++(0,-1) node[right] {$m\vb{g}$};
      \end{tikzpicture}}]
    Il blocco ha massa $\qty{2.0}{kg}$ e il piano è inclinato di $30^\circ$. Calcola
    la componente del peso parallela al piano ($g = \qty{9.81}{m/s^2}$).
    \begin{solution} $mg \sin 30^\circ = \qty{9.8}{N}$. \end{solution}
\end{parts}
```

- `figure` vuole `parts` a una colonna. Per una figura comune a più quesiti usa due
  `minipage`, con `\begin{parts}[ragged]` nella seconda.
- `\fplot[opzioni]{espressione}[legenda]` usa la sintassi di pgfplots: `x^2`, `2*x`,
  `exp(x)`, `ln(x)`, `sqrt(x)`, `sin(deg(x))`, `abs(x)`. Limita `domain` a dove la
  funzione esiste.
- Stili TikZ: `force`, `velocity`, `vector`, `axis arrow`, `dimension` (lunghezze),
  `body` (blocchi), `spring`, `surface` (linea con tratteggio sotto, se disegnata da
  sinistra verso destra), `ground` (riempimento tratteggiato), `dither` (riempimento a
  puntini, per i liquidi).
- Stile di casa, se il docente non vuole altro: nero, grigi e `SubjectColor` (blu in
  matematica, verde in fisica, deciso da `subject`); `solid`, `dashed`, `dotted` per
  distinguere le curve; `dither` o `ground` invece di un grigio uniforme, che si
  fotocopia male.

## Notazione

`\qty{9.81}{m/s^2}`, `\num{3.2e5}`, `\unit{kg}`; `\abs{x}`, `\norm{v}`; `\sen`, `\tg`,
`\arcsen`, `\arctg`; `\spR`, `\spN`, `\spZ`, `\spQ`; `\Dom f`, `\Ima f`; vettori
`\vb{F}`, `\vect{AB}`.

## Errori frequenti

- `pts=0,5` → si scrive `pts=0.5`.
- Un valore con virgole o parentesi quadre va tra graffe: `title={Rette, parabole}`.
- `\item` al posto di `\itemx`; `choices` senza `\correct`.
- La lettera dell'opzione scritta in una soluzione («la risposta è B»): le opzioni si
  mescolano, meglio scrivere il valore.
- Citare un altro quesito con la lettera quando i quesiti sono mescolati.
- `\verb` dentro `parts`.
- `\newpage` dopo `\finalscore` dentro `\copies`: è automatico.
- Compilare una volta sola: piè di pagina, tabella delle risposte e `mcq` ne vogliono
  due.

Dopo la compilazione cerca nel log `Package fancytests Warning`: segnala i quesiti senza
opzione corretta e quelli con due opzioni uguali.

## Copia del docente e versione ridotta

Se la verifica è `verifica.tex`, un secondo file stampa la copia del docente con gli
stessi quesiti e numeri. Per la versione DSA metti `reduced` al posto di `answers`.

```tex
\PassOptionsToPackage{answers}{fancytests}
\input{verifica}
```
