# Migrating to 2.0.0

Version 2.0.0 removes the `legacy` option, which loaded the commands of
`fancylessons` (the author's earlier package). Nothing else changes: if your
tests do not use `\usepackage[legacy]{fancytests}`, you can update safely.

## Keeping an old test as it is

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
