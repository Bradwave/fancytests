# Migrating to 2.0.0

Version 2.0.0 removes the `legacy` option, which loaded the commands of
`fancylessons` (the author's earlier package). If your tests do not use
`\usepackage[legacy]{fancytests}`, they still compile, with the same questions,
options and answers for the same seed. Check only these points:

- **Page breaks.** An exercise starts on a new page when fewer than four lines
  are left, and with `\vfill\finalscore` the score box of the last exercise is
  next to the exercise instead of at the bottom of the page.
- **Keys given to `\testheader`** (`answers`, `labels`, `reduced`, `decimal`,
  `mcq`, …) now hold for the whole test and only for it. If you relied on a key
  also affecting the following tests, move it to `\testsetup`.
- **Colours.** `force`, `velocity`, `\red` and `\blue` no longer print in red and
  blue: a test uses only the subject colour, black and greys.
- **Diagrams.** `ground` is hatched instead of solid grey and `body` is white. For
  the old look: `\tikzset{ground/.style={fill=black!12}, body/.append style={fill=black!6}}`.
- **`seed=0`** in `\testsetup` now really means a different seed every time.
- **`\itemx[motivation=n]`** on a question without `choices`, ignored before, now
  leaves the space.

For tests already given, it is safer to keep the version they were printed with.

## Keeping a test that uses `legacy`

Use version 1.3.0, the last one with the `legacy` option:

```
https://raw.githubusercontent.com/Bradwave/fancytests/v1.3.0/fancytests.sty
```

## Converting a test to the new syntax

| Old command | New command |
|---|---|
| `\mathtestheader[rec]{4M}{date}{title}(dsa)` | `\testheader[class=4M, date=..., title=..., dsa=dsa, recovery=rec]` |
| `\phystestheader`, `\physinttestheader` | `subject=physics`, `type=Interrogazione`, `timing=false` |
| `\begin{scoredlist}(1.5)<L>` … `& \score{1}\\` | `\begin{parts}[ragged]` … `\itemx[pts=1]` |
| `splitlist`, `threesplitlist`, `foursplitlist` | `parts[cols=2]`, `[cols=3]`, `[cols=4]` |
| `tflist`, `\truefalse` | `\begin{choices}[shuffle=false] \correct Vero \choice Falso \end{choices}` |
| `\randomfouroptions{a}{b}{c}{d}` | `\begin{choices} \correct a \choice b \choice c \choice d \end{choices}` |
| `\random…optionsline`, `\random…optionslist` | `choices[cols=4]`, `choices[cols=1]` |
| `\randomthreeplusoneoptions` | `choices` with `\choice[fixed]` for the last option |
| `\randOp{a}{b}`, `\randOpThree`, `\randSign` | `\pick{a \or b}`, `\pick{+ \or -}` |
| `\randIntR{1}{9}`, `\randInt` | `\randint{1}{9}` |
| `\pgfmathdeclarerandomlist`, `\prunelist` | `shuffle` environment and `\shuffled` |
| `\minimalfinalscore` + `\finalscorenotable` | `\finalscore[style=compact]` |
| `\finalscorenotable` | `\finalscore[style=formula]` |
| `\overrideAllColors{c}` | `\colorlet{SubjectColor}{c}` |

The old option macros did not know which option was correct, so their questions
were missing from the answer key. After converting them to `choices` with
`\correct` they are included.
