# Passare alla versione 2.0.0

La 2.0.0 non ha più l'opzione `legacy`, che caricava i comandi di `fancylessons` (il
pacchetto precedente). Se le tue verifiche non usano `\usepackage[legacy]{fancytests}`,
funzionano ancora e, con lo stesso seme, hanno gli stessi quesiti, opzioni e risposte.
Controlla solo questi punti:

- **Cambi di pagina.** Se restano meno di quattro righe, l'esercizio comincia nella
  pagina successiva. Con `\vfill\finalscore` il punteggio dell'ultimo esercizio sta
  accanto all'esercizio e non in fondo alla pagina.
- **Chiavi date a `\testheader`** (`answers`, `labels`, `reduced`, `decimal`, `mcq`…):
  ora valgono per tutta la verifica e solo per quella. Se una deve valere anche per le
  successive, spostala in `\testsetup`.
- **Colori.** `force`, `velocity`, `\red` e `\blue` non sono più rossi e blu: una
  verifica usa solo il colore della materia, il nero e i grigi.
- **Disegni.** `ground` è tratteggiato invece che grigio e `body` è bianco. Per l'aspetto
  di prima: `\tikzset{ground/.style={fill=black!12}, body/.append style={fill=black!6}}`.
- **`seed=0`** in `\testsetup` ora dà davvero un seme diverso ogni volta.
- **`\itemx[motivation=n]`** in un quesito senza `choices`, prima ignorato, ora lascia lo
  spazio.

Per le verifiche già svolte è più sicuro tenere la versione con cui sono state stampate.

## Tenere una verifica che usa `legacy`

Usa la versione 1.3.0, l'ultima con questa opzione:

```
https://raw.githubusercontent.com/Bradwave/fancytests/v1.3.0/fancytests.sty
```

## Convertire una verifica

Puoi chiederlo a un assistente AI, dandogli questa pagina e
[`AI-GUIDE.md`](AI-GUIDE.md). Le corrispondenze sono:

| Vecchio comando | Nuovo comando |
|---|---|
| `\mathtestheader[rec]{4M}{data}{titolo}(dsa)` | `\testheader[class=4M, date=..., title=..., dsa=dsa, recovery=rec]` |
| `\phystestheader`, `\physinttestheader` | `subject=physics`, `type=Interrogazione`, `timing=false` |
| `\begin{scoredlist}(1.5)<L>` … `& \score{1}\\` | `\begin{parts}[ragged]` … `\itemx[pts=1]` |
| `splitlist`, `threesplitlist`, `foursplitlist` | `parts[cols=2]`, `[cols=3]`, `[cols=4]` |
| `tflist`, `\truefalse` | `\begin{choices}[shuffle=false] \correct Vero \choice Falso \end{choices}` |
| `\randomfouroptions{a}{b}{c}{d}` | `\begin{choices} \correct a \choice b \choice c \choice d \end{choices}` |
| `\random…optionsline`, `\random…optionslist` | `choices[cols=4]`, `choices[cols=1]` |
| `\randomthreeplusoneoptions` | `choices` con `\choice[fixed]` per l'ultima opzione |
| `\randOp{a}{b}`, `\randOpThree`, `\randSign` | `\pick{a \or b}`, `\pick{+ \or -}` |
| `\randIntR{1}{9}`, `\randInt` | `\randint{1}{9}` |
| `\pgfmathdeclarerandomlist`, `\prunelist` | ambiente `shuffle` e `\shuffled` |
| `\minimalfinalscore` + `\finalscorenotable` | `\finalscore[style=compact]` |
| `\finalscorenotable` | `\finalscore[style=formula]` |
| `\overrideAllColors{c}` | `\colorlet{SubjectColor}{c}` |

I vecchi comandi per le opzioni non sapevano quale fosse quella corretta, quindi quei
quesiti mancavano dalla chiave di correzione. Convertiti in `choices` con `\correct`, ci
sono anche loro.
