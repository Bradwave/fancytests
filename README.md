# fancytests

A LaTeX package for writing maths and physics tests for Italian secondary
schools (*verifiche*): headers with DSA options, exercises and questions with
automatic score totals, shuffled multiple-choice questions with an exported
answer key, reproducible variants, reduced versions and teacher copies — from
a single source file.

> **Made by a teacher, used by a teacher, every day.** `fancytests` is written by
> a maths and physics teacher for real classes. Its features come from real
> needs: different copies for neighbouring desks, a reduced version for students
> with DSA, a teacher copy with solutions, less time spent on marking.

Every command uses the same `key=value` syntax, easy to remember for you and easy
to write for an [AI assistant](#write-a-test-with-an-ai-assistant).

**Manual:** [PDF](docs/fancytests-doc.pdf) ([download](https://github.com/Bradwave/fancytests/raw/main/docs/fancytests-doc.pdf)) · **Repository:** <https://github.com/Bradwave/fancytests>

## Quick start

```latex
\documentclass[10pt]{article}
\usepackage[seed=2026]{fancytests}

\testsetup{class=4M, subject=math, style=compact}

\begin{document}
\testheader[date=20/03/2026, title={Logaritmi}]

\exercise Risolvi le seguenti equazioni.
\begin{parts}[cols=2]
  \itemx[pts=1] $3^x = 9$
  \itemx[pts=1] $\log_2 x = 3$
\end{parts}

\exercise Rispondi.
\begin{parts}
  \itemx[pts=1] Quale funzione è sempre crescente?
    \begin{choices}
      \correct $e^x$
      \choice  $e^{-x}$
      \choice[fixed] Nessuna delle precedenti
    \end{choices}
\end{parts}

\vfill
\finalscore
\end{document}
```

## Installation

`fancytests` is a single file, [`fancytests.sty`](fancytests.sty). Put it next
to your `.tex` file.

### Overleaf

1. Open your project, or create one with *New project → Blank project*.
2. Click the upload icon above the file list, choose *From external URL* and paste

   ```
   https://raw.githubusercontent.com/Bradwave/fancytests/main/fancytests.sty
   ```

   Keep the name `fancytests.sty`.
3. In the project settings choose TeX Live 2023 or later.
4. Write the test, or paste one from [`examples/`](examples), and recompile.

Overleaf keeps the file linked: open it and click *Refresh* to get the latest
version. To freeze a project on one release (a good idea for tests already
given), put a tag in place of `main`, e.g. `…/fancytests/v1.2.0/fancytests.sty`.

For the teacher copy, add a second file such as
[`01-verifica-matematica-docente.tex`](examples/01-verifica-matematica-docente.tex)
and choose it as *Main document* in the settings. The answer key `.key.csv` is
among the output files, next to the logs.

### TeXlyre

[TeXlyre](https://texlyre.github.io/texlyre/) is a free, open-source editor that
compiles inside your browser: the test stays on your computer.

1. Download [`fancytests.sty`](https://github.com/Bradwave/fancytests/raw/main/fancytests.sty).
2. Create a LaTeX project and drag `fancytests.sty` and your test into the file list.
3. Choose a **BusyTeX** engine (TeX Live 2026). The SwiftLaTeX ones are based on TeX
   Live 2020, too old for `fancytests`.

There is no link to GitHub for a single file: to update, replace
`fancytests.sty`. The projects live in the browser, so export a copy now and then.
TeXlyre works best in Chrome or Edge; Safari is only partly supported.
`fancytests` has not been tested on TeXlyre yet.

### On your computer

Requires TeX Live 2023 or later. Compile with `latexmk -pdf`, which repeats the
compilation as needed.

### Upgrading from 1.x

Version 2.0.0 removes the `legacy` option and changes a
few layout details. See [`MIGRATION.md`](MIGRATION.md).

## Examples

| File | Shows |
|---|---|
| [`01-verifica-matematica`](examples/01-verifica-matematica.tex) ([PDF](examples/01-verifica-matematica.pdf) · [teacher copy](examples/01-verifica-matematica-docente.pdf) · [reduced](examples/01-verifica-matematica-DSA.pdf)) | **Complete maths test**, two copies: questions in columns, quizzes with a graph beside them, answer table, numbers that change in every copy, a problem with a drawing, bonus exercise, footer |
| [`02-verifica-fisica`](examples/02-verifica-fisica.tex) ([PDF](examples/02-verifica-fisica.pdf) · [teacher copy](examples/02-verifica-fisica-docente.pdf)) | **Complete physics test**: full header, quizzes with space for motivations, experimental graph, units, force diagrams, score table |
| [`03-copie-e-correzione`](examples/03-copie-e-correzione.tex) ([PDF](examples/03-copie-e-correzione.pdf)) | Several copies with shuffled exercises, questions and options; answer key |
| [`05-tabella-risposte`](examples/05-tabella-risposte.tex) ([PDF](examples/05-tabella-risposte.pdf)) | Answer table with motivation marks, grid space for motivations |

If GitHub's preview stays blank (it can happen in Safari), use the download button
at the top right of the file's page.

The teacher copy and the reduced version are separate files of two or three
lines that read the test and add an option.

To compile an example locally, run `latexmk -pdf` inside `examples/` (the
included `.latexmkrc` finds `fancytests.sty` in the parent folder) or copy
`fancytests.sty` next to it.

## Write a test with an AI assistant

This is how the author usually works: a conversation, in plain words. You
describe the test, the assistant writes it, you look at the PDF and ask for
changes, as you would with a colleague.

> *Write a one-hour physics test for 3G on Newton's laws: 4 quizzes, one with a
> figure, and 2 problems, 18 points in total.*
>
> *The second problem is too hard. And make a reduced version for DSA.*
>
> *Good. Now seven copies, and the teacher copy with solutions.*

[`AI-GUIDE.md`](AI-GUIDE.md) teaches the package to the assistant: template,
commands, figures, random numbers and common mistakes.

- **Assistants that work on files** (Claude Code and similar): open them in a copy
  of this repository, or give them its address. They can also compile the test and
  check the pages.
- **Chats** (Claude, ChatGPT, Gemini, …): attach the file or paste its link, and ask
  for your test:
  `https://raw.githubusercontent.com/Bradwave/fancytests/main/AI-GUIDE.md`. Then
  compile the answer yourself, for example on [Overleaf](#overleaf).

The package helps you check the result: the teacher copy shows every answer and
solution, and the log warns about quizzes with no correct option or with two
equal ones. Assistants do make mistakes, so always solve the test yourself before
giving it to students, and never share students' personal data.

## Main features

- **Header** — full or compact, DSA boxes (`dsa=dsa|rid`), times, resit date.
- **Scores** — per question (`pts`), per exercise, bonus, final table and grade
  formula, computed automatically.
- **Multiple choice** — `choices` with automatic columns, shuffled options,
  fixed last option, answers that depend on a variant. Warnings for a missing
  correct answer and for identical options, computed numbers included.
- **Figures** — `\itemx[figure={...}]` puts a graph or drawing beside its
  question; the two are shuffled together.
- **Answer key** — `<document>.key.csv` with the correct letter for every copy.
- **Answer table** — `\answergrid`: a compact band with answers, a small
  motivation mark and the score of every multiple-choice question; correction
  strips in the teacher copy.
- **Randomisation** — one reproducible seed for options, questions, exercises,
  variants (`\pick`) and numbers (`\randint`).
- **Versions** — several copies, each with its own seed (`\copies`), reprint of
  a single copy, reduced DSA version (`reduced`), teacher copy (`answers`) with
  solutions attached to their questions.
- **Footer** (optional) — space for the name, copy number and page x/y.
- **Graphs and diagrams** — `ftplot` and TikZ styles for physics.
- **Speed** — identical graphs are drawn only once; `nofigures` draft mode and
  `cache` for figures.

## Credits

`fancytests` comes from `fancylessons`, the original package, **written by hand by
Matteo Bramardi**. `fancytests` is its rewrite, co-authored with
[Claude](https://www.anthropic.com/claude) (Anthropic), which wrote and tested
most of the new code under the author's direction.

## Licence

Copyright © Matteo Bramardi. Distributed under the
[LaTeX Project Public License 1.3c](https://www.latex-project.org/lppl/lppl-1-3c/)
or later; the full text is in [`LICENSE`](LICENSE).
