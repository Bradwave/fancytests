# fancytests

A LaTeX package for writing maths and physics tests for Italian secondary
schools (*verifiche*): headers with DSA options, exercises and questions with
automatic score totals, shuffled multiple-choice questions with an exported
answer key, reproducible variants, reduced versions and teacher copies — from
a single source file.

Every command uses the same `key=value` syntax.

**Manual:** [`docs/fancytests-doc.pdf`](docs/fancytests-doc.pdf) · **Repository:** <https://github.com/Bradwave/fancytests>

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

**Overleaf.** In your project choose *Upload → From external URL* and paste

```
https://raw.githubusercontent.com/Bradwave/fancytests/main/fancytests.sty
```

Overleaf keeps a linked copy: the *Refresh* button downloads the latest
version. To freeze a project on a specific release (recommended for tests
already given), use a tag instead of `main`, e.g. `…/fancytests/v1.0/fancytests.sty`.

**Upgrading from 1.x.** Version 2.0.0 removes the `legacy` option and changes a
few layout details. See [`MIGRATION.md`](MIGRATION.md).

Requires TeX Live 2023 or later (on Overleaf: *Menu → Settings → TeX Live
version*).

## Examples

| File | Shows |
|---|---|
| [`01-verifica-matematica`](examples/01-verifica-matematica.tex) ([PDF](examples/01-verifica-matematica.pdf) · [teacher copy](examples/01-verifica-matematica-docente.pdf) · [reduced](examples/01-verifica-matematica-DSA.pdf)) | **Complete maths test**, two copies: questions in columns, quizzes with a graph beside them, answer table, numbers that change in every copy, a problem with a drawing, bonus exercise, footer |
| [`02-verifica-fisica`](examples/02-verifica-fisica.tex) ([PDF](examples/02-verifica-fisica.pdf) · [teacher copy](examples/02-verifica-fisica-docente.pdf)) | **Complete physics test**: full header, quizzes with space for motivations, experimental graph, units, force diagrams, score table |
| [`03-copie-e-correzione`](examples/03-copie-e-correzione.tex) ([PDF](examples/03-copie-e-correzione.pdf)) | Several copies with shuffled exercises, questions and options; answer key |
| [`05-tabella-risposte`](examples/05-tabella-risposte.tex) ([PDF](examples/05-tabella-risposte.pdf)) | Answer table with motivation marks, grid space for motivations |

The teacher copy and the reduced version are separate files of two or three
lines that read the test and add an option.

To compile an example locally, run `latexmk -pdf` inside `examples/` (the
included `.latexmkrc` finds `fancytests.sty` in the parent folder) or copy
`fancytests.sty` next to it.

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

Written by Matteo Bramardi, co-authored with
[Claude](https://www.anthropic.com/claude) (Anthropic), which wrote and tested
most of the code under the author's direction.

## Licence

Copyright © Matteo Bramardi. Distributed under the
[LaTeX Project Public License 1.3c](https://www.latex-project.org/lppl/lppl-1-3c/)
or later; the full text is in [`LICENSE`](LICENSE).
