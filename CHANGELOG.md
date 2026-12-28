# Changelog

All notable changes to `fancytests` are listed here.
Versions follow [semantic versioning](https://semver.org): a new major
version may change existing commands; minor versions only add features.

## [2.0.0] — 2026-12-28

### Added
- `\copies[seed=101]{7}{\verifica}`: several copies, one seed each. `only=3`
  reprints a single copy; every `\testsetup` key can be given for these copies
  only. Unlike consecutive `\setseed`, neighbouring copies are independent.
- `\itemx[figure={...}, figwidth=...]`: a graph or drawing beside its question.
  Figure and question are shuffled, or left out of the reduced version, together.
- `\testsetup{footer}`: optional footer with name, class, copy number and page
  x/y of the copy. Off by default.
- `\testsetup{diff-marks=teacher}`: difficulty squares only in the teacher copy.
- `\testsetup{solutions=first}`: solutions only in the first copy.
- `reduced` as a package option.
- Warnings for multiple-choice questions without a correct answer or with two
  identical options, also when the options are computed from random numbers.
- Identical graphs (`ftplot`) are drawn once and copied: a test with seven copies
  and six graphs compiles in less than half the time. `\testsetup{reuse=false}`
  switches this off.
- `\itemx[motivation=n]` on an open question leaves space for the answer.
- `AI-GUIDE.md`, a guide that lets AI assistants write tests with the package.
- Complete maths and physics tests in `examples/`, with teacher copies.

### Changed
- `LICENSE` now contains the LaTeX Project Public License 1.3c, as already stated
  in the package and the README, instead of the MIT licence.
- Diagrams: no more solid grey. `ground` is a hatched fill and `body` is white;
  the new style `surface` draws a line with hatching along it, also on curves
  and slightly beyond both ends,
  and `dither` is a dotted fill for liquids and other fillings.
- One colour per test: blue in maths, green in physics, plus black and greys.
  `force` takes the subject colour, `velocity` is black with an open head, and
  `\red`, `\blue`, `\bred`, `\bblue` print in the subject colour.

### Fixed
- `\testheader` keys now hold for the whole test and only for that test. Before,
  `answers`, `labels` and `reduced` had no effect on the questions, while
  `decimal`, `mcq`, `shuffle` and others leaked into the following tests.
- Endless loop with a subject other than maths and physics set in `\testsetup`.
- `\testsetup{seed=0}` and `\setseed{0}` give a random seed, as documented.
- An exercise heading is no longer left alone at the bottom of a page.
- With `\vfill\finalscore` the score box of the last exercise stays next to it.
- `nofigures` with `labels=boxed` no longer gives errors; graph frames have about
  the size of the graph.
- No space after the decimal comma in the grade formula (`decimal={,}`).
- `\useval` with an unknown name gives a clear error.
- Example 03: a question had two correct answers for one of its random numbers.

### Removed
- `legacy` option and all the old `fancylessons` commands. The option now stops
  with an error that explains what to do. Tests that need it should stay on
  version 1.3.0 (tag `v1.3.0`); see `MIGRATION.md` for the new syntax.
- `\SaveCurrentScore`, `\SetScoreToSaved` and `\questionindent`, undocumented
  helpers used only by the old commands.
- Example 04 (old syntax).

### Compatibility
The random sequence is unchanged: tests written for 1.x keep the same questions,
options and answers with the same seed. The fixes above can move page breaks and
the last score box; see `MIGRATION.md`.

## [1.3.0] — 2026-10-25

### Added
- `\testsetup{scores=false}`: no score boxes next to the questions and no
  column reserved for them, so the text of `parts` reaches the right margin.
  Meant for exercise sheets without points, together with `autoclose=false`.

## [1.2.0] — 2026-10-16

### Added
- `\testsetup{margin-mark=side|below}`: with `mcq=margin`, the motivation mark
  can go centred below the score box (`below`) instead of on its left
  (`side`, default).

## [1.1.0] — 2026-10-16

### Added
- Answer table for multiple-choice questions, `\answergrid`: a compact band of
  three rows (question labels, answer cell with a small motivation mark in its
  corner, score box) with the total at the end. Lists every multiple-choice
  question of the copy in printed order, following shuffling and reduced
  versions; continues on a second line when the questions do not fit.
- Motivation mark filled in by students: tick = motivated on the test,
  F = motivated on a separate sheet. Three looks,
  `\testsetup{motivation-mark=line|below|label}` (default `below`: a short
  grey line with a tiny M underneath).
- Three frames for the answer table, `\testsetup{grid-frame=cells|rules|lines}`
  or `\answergrid[frame=...]` (default `rules`: horizontal rules only).
- `\testsetup{mcq=band}`: multiple-choice points only in the answer table.
  `\testsetup{mcq=margin}`: motivation mark next to each multiple-choice score
  box, with a one-line legend printed once per copy.
- Optional motivation space after the options: `motivation=<lines>`,
  `motivation-style=blank|grid`, settable per test, exercise, question or
  `choices`.
- Correction strips in the teacher copy (`answers`): one strip per copy with
  the correct letters, aligned with the student answer table.
- `\answergrid[style=boxes]`: one row per question with lettered boxes
  (`exercise`, `cols`, `title`, `before`, `after` keys).
- `labels=boxed`: option letters inside small boxes.

### Fixed
- Question options (`pts`, `diff`, `mark`, `upper`) lost in multi-column
  `parts` after the first question.
- Reduced version: omitted questions no longer appear in the answer key;
  no "missing \item" error when the first or all questions of a `parts` are
  omitted.
- Score boxes in multi-column `parts` aligned with the right margin.

## [1.0] — 2026-10-09

First release of `fancytests`, the streamlined successor of the test part of
`fancylessons`.

### Added
- Key–value syntax for every command and environment (no more `( ) < > | |`
  delimiters).
- `\testsetup` for document-wide settings; `\testheader` with Italian key
  aliases (`materia`, `classe`, `data`, `titolo`, …).
- Compact header (`style=compact`): grey separators, closing rule, automatic
  title placement (`titlebreak=auto|always|never`).
- `parts` environment with `cols`, `stretch`, `start`, `ragged`; questions with
  `pts`, `diff`, `mark`, `upper`, `noreduced`.
- Reduced (DSA) versions from the same source (`\testsetup{reduced}`).
- `choices` environment replacing all `\random…options` macros: automatic
  columns, `\correct`, `\choice[fixed]`, `\correct[if={v=2}]`, letter labels,
  spacing keys `before`, `rowsep`, `after`.
- Answer key exported to `<document>.key.csv`; teacher copy with the
  `answers` option or `\testsetup{answers}`; `solution` environment.
- Reproducible randomisation with one seed (`seed=`, `\setseed`): `\pick`,
  `\randint`, `\useval`, `shuffle` / `\shuffled`, shuffled questions
  (`parts[shuffle]`, `fixed`, `follow`) and exercises (`exercises`).
- Automatic exercise closing, bonus exercises, `\finalscore` styles `table`,
  `compact`, `formula`, `minimal`; configurable grade formula.
- `ftplot` / `\fplot` with a photocopy-friendly graph style; TikZ styles for
  physics diagrams (`force`, `velocity`, `spring`, `ground`, `continue`, …).
- Speed options: `nofigures` (draft), `cache` (memoize), `plots=false`,
  `units=false`.
- `legacy` option: tests written with `fancylessons` compile unchanged.

### Changed
- Package load time about 0.8 s instead of 1.9 s (`fancylessons`).
- Score boxes use the decimal point by default (`decimal=` to change).
