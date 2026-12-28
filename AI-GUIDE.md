# fancytests: guide for AI assistants

This file is written for AI assistants (Claude, ChatGPT, Gemini, …) that help a
teacher write a maths or physics test with the LaTeX package `fancytests`
2.0.0. It covers what is normally needed; the full manual is
`docs/fancytests-doc.tex` (or `.pdf`).

This is a starting point, not a fence. All of LaTeX, TikZ, pgfplots and other
packages can be used together with `fancytests`, and what the teacher asks always
comes first, before any default or suggestion below. Just do not guess names: if
a `fancytests` command or key is not here, look it up in the manual or in
`fancytests.sty`.

## How to work

1. If class, topic, duration or points are missing, choose something sensible, say
   what you chose and go on; ask only what you cannot guess.
2. Write the test in Italian, unless told otherwise, starting from the template.
3. Solve every question yourself and put the result in a `solution` inside its
   `\itemx`. Check that exactly one option of each multiple-choice question is
   correct, for every value that a random number can take.
4. If something is uncertain (a solution, the difficulty, the time needed), tell the
   teacher.

## Template

```latex
\documentclass[10pt]{article}
\usepackage{fancytests}   % options: answers (teacher copy), reduced (DSA version)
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
\copies[seed=101]{2}{\verifica}   % 2 copies with different order and numbers
\end{document}
```

Already loaded: babel (Italian), geometry, amsmath, amssymb,
mathtools, tabularx, booktabs, enumitem, xcolor, bm, cancel, tikz, pgfplots,
siunitx.

## Structure

| Command | Use |
|---|---|
| `\testsetup{keys}` | Settings for the document, in the preamble |
| `\testheader[keys]` | Header; starts a test. Same keys as `\testsetup`, for this test only |
| `\exercise[diff=1..3, title=..., motivation=n] text` | New numbered exercise |
| `\begin{parts}[cols=n, shuffle, ragged, stretch=x]` | List of questions a, b, c… |
| `\itemx[keys] text` | A question, only inside `parts` |
| `\begin{choices}[cols=n, shuffle=false]` | Multiple choice, inside an `\itemx` |
| `\correct text`, `\choice text`, `\choice[fixed] text` | Correct option, wrong option, option that keeps its place |
| `\begin{solution} … \end{solution}` | Printed only in the teacher copy |
| `\exercisescore[n]` | Imposes the points of an exercise without `parts` |
| `\bonusexercise text`, then `\bonusexercisescore[n]` and `\bonusexercisenote` | Bonus exercise |
| `\finalscore[style=table]` | Total and grade formula. Styles: `compact` (default), `table`, `formula`, `minimal` |
| `\copies[seed=101]{n}{\verifica}` | n copies; `only=2` prints copy 2 alone |

Exercises are numbered and closed, and points are added up, automatically: there
is no need to write exercise numbers, question letters or totals by hand.

**Keys of `\itemx`:** `pts=1.5` (decimal point, never a comma), `diff=1..3`,
`noreduced` (left out of the reduced version), `figure={...}`,
`figwidth=.35\linewidth`, `motivation=n` (n lines of space for the answer).

**Main keys of `\testsetup`:** `class`, `subject=math|physics`, `date`, `title`,
`style=full|compact`, `dsa=none|dsa|rid`, `labels=box|letters|boxed`,
`grade-min`, `grade-max`, `decimal={,}`, `showversion`, `footer`, `shuffle`,
`shuffleparts`, `diff-marks=always|teacher`, `solutions=all|first`,
`mcq=none|band|margin`. With `mcq=band` put `\answergrid` before `\finalscore`.

## Random numbers and variants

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

`\randint[name]{min}{max}` draws and prints an integer, `\useval{name}` prints it
again, `\pick[name]{one \or two}` prints one variant. Calculate with `\inteval`
(integers) and `\fpeval`. Try every value: here `a` cannot be 4, because
$2^4 = 4^2$ would give two equal options.

## Figures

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

- `figure` needs `parts` with one column. For a figure shared by several
  questions use two `minipage`s, with `\begin{parts}[ragged]` in the second.
- `\fplot[options]{expression}[legend]` uses pgfplots syntax: `x^2`, `2*x`,
  `exp(x)`, `ln(x)`, `sqrt(x)`, `sin(deg(x))`, `abs(x)`. Restrict `domain` to where
  the function exists.
- TikZ styles: `force`, `velocity`, `vector`, `axis arrow`, `dimension` (lengths),
  `body` (blocks), `spring`, `surface` (line with hatching below it when drawn from
  left to right), `ground` (hatched fill), `dither` (dotted fill, for liquids).
- House style, unless the teacher wants something else: black, greys and
  `SubjectColor` (blue in maths, green in physics, set by `subject`); `solid`,
  `dashed`, `dotted` to tell curves apart; `dither` or `ground` rather than solid
  grey, which photocopies badly.

## Notation

`\qty{9.81}{m/s^2}`, `\num{3.2e5}`, `\unit{kg}`; `\abs{x}`, `\norm{v}`;
`\sen`, `\tg`, `\arcsen`, `\arctg`; `\spR`, `\spN`, `\spZ`, `\spQ`; `\Dom f`,
`\Ima f`; vectors `\vb{F}`, `\vect{AB}`.

## Common mistakes

- `pts=0,5` → write `pts=0.5`.
- A value with commas or square brackets needs braces: `title={Rette, parabole}`.
- `\item` instead of `\itemx`; `choices` without `\correct`.
- Letters of the options written in a solution ("la risposta è B"): options are
  shuffled, so write the value instead.
- Referring to another question by its letter when questions are shuffled.
- `\verb` inside `parts`.
- `\newpage` after `\finalscore` inside `\copies`: it is automatic.
- Compiling once: footer, answer table and `mcq` need two runs.

After compiling, look in the log for `Package fancytests Warning`: it reports
questions without a correct option and questions with two equal options.

## Teacher copy and reduced version

If the test is `verifica.tex`, a second file prints the teacher copy with the same
questions and numbers. Use `reduced` instead of `answers` for the DSA version.

```tex
\PassOptionsToPackage{answers}{fancytests}
\input{verifica}
```
