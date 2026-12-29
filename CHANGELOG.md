# Novità

Tutte le modifiche importanti a `fancytests`. Le versioni seguono il
[versionamento semantico](https://semver.org/lang/it/): una nuova versione principale
può cambiare i comandi esistenti, le altre aggiungono soltanto.

## [2.0.0] — 2026-12-28

### Aggiunto
- `\copies[seed=101]{7}{\verifica}`: più copie, ognuna con il suo seme. `only=3` ristampa
  una sola copia; si possono dare tutte le chiavi di `\testsetup`, valide solo per queste
  copie. A differenza di `\setseed` consecutivi, le copie vicine sono indipendenti.
- `\itemx[figure={...}, figwidth=...]`: un grafico o un disegno accanto al quesito. Si
  mescolano, o si omettono nella versione ridotta, insieme.
- `\testsetup{footer}`: piè di pagina facoltativo con nome, classe, numero della copia e
  pagina x/y.
- `\testsetup{diff-marks=teacher}`: quadratini della difficoltà solo nella copia del
  docente.
- `\testsetup{solutions=first}`: soluzioni solo nella prima copia.
- `reduced` come opzione del pacchetto.
- Avvisi per i quesiti a risposta multipla senza risposta corretta o con due opzioni
  identiche, anche quando sono calcolate da numeri casuali.
- I grafici identici (`ftplot`) si disegnano una volta sola: una verifica con sette copie
  e sei grafici compila in meno di metà tempo. `\testsetup{reuse=false}` lo disattiva.
- `\itemx[motivation=n]` in una domanda aperta lascia lo spazio per la risposta.
- `AI-GUIDE.md` e `AGENTS.md`, che insegnano `fancytests` agli assistenti AI, e la
  cartella `verifiche/`, ignorata da git, per le proprie verifiche.
- `style-guides/`: guide stilistiche (in italiano e in inglese) e banche esempi di
  riferimento per matematica e fisica, utili sia per scrivere verifiche con un'AI sia
  per gli studenti che vogliono generare simulazioni per allenarsi.
- Verifiche complete di matematica e fisica in `examples/`, con la copia del docente.

### Cambiato
- README, manuale e guide sono in italiano. Il manuale c'è anche in inglese,
  `docs/fancytests-doc-en.pdf`.
- `LICENSE` contiene la LaTeX Project Public License 1.3c, come già scritto nel pacchetto
  e nel README, al posto della licenza MIT.
- Disegni senza grigio uniforme: `ground` è un riempimento tratteggiato e `body` è bianco.
  Il nuovo stile `surface` disegna una linea con il tratteggio, anche curva e un poco
  oltre gli estremi; `dither` è un riempimento a puntini per liquidi e altro.
- Un solo colore per verifica: blu in matematica, verde in fisica, oltre a nero e grigi.
  `force` prende il colore della materia, `velocity` è nera con la punta vuota, e `\red`,
  `\blue`, `\bred`, `\bblue` stampano nel colore della materia.

### Corretto
- Le chiavi di `\testheader` valgono per tutta la verifica e solo per quella. Prima
  `answers`, `labels` e `reduced` non avevano effetto sui quesiti, mentre `decimal`, `mcq`,
  `shuffle` e altre passavano alle verifiche successive.
- Ciclo infinito con una materia diversa da matematica e fisica in `\testsetup`.
- `\testsetup{seed=0}` e `\setseed{0}` danno un seme casuale, come documentato.
- Il titolo di un esercizio non resta più solo in fondo alla pagina.
- Con `\vfill\finalscore` il punteggio dell'ultimo esercizio resta accanto all'esercizio.
- `nofigures` con `labels=boxed` non dà più errori; i riquadri dei grafici hanno circa le
  dimensioni del grafico.
- Niente spazio dopo la virgola decimale nella formula del voto (`decimal={,}`).
- `\useval` con un nome sconosciuto dà un errore chiaro.
- Esempio 03: un quesito aveva due risposte corrette per uno dei numeri casuali.

### Rimosso
- L'opzione `legacy` e tutti i vecchi comandi di `fancylessons`. L'opzione ora si ferma con
  un errore che spiega cosa fare. Le verifiche che ne hanno bisogno possono restare alla
  1.3.0 (tag `v1.3.0`); la nuova sintassi è in `MIGRATION.md`.
- `\SaveCurrentScore`, `\SetScoreToSaved` e `\questionindent`, comandi non documentati usati
  solo da quelli vecchi.
- Esempio 04 (vecchia sintassi).

### Compatibilità
La sequenza casuale non cambia: con lo stesso seme, le verifiche scritte per la 1.x hanno
gli stessi quesiti, opzioni e risposte. Le correzioni possono spostare i cambi di pagina e
l'ultimo punteggio: vedi `MIGRATION.md`.

## [1.3.0] — 2026-10-25

### Aggiunto
- `\testsetup{scores=false}`: niente riquadri dei punti accanto ai quesiti, e il testo di
  `parts` arriva al margine destro. Per le schede di esercizi senza punti, insieme a
  `autoclose=false`.

## [1.2.0] — 2026-10-16

### Aggiunto
- `\testsetup{margin-mark=side|below}`: con `mcq=margin`, il segno di motivazione può stare
  sotto il riquadro dei punti (`below`) invece che a sinistra (`side`, predefinito).

## [1.1.0] — 2026-10-16

### Aggiunto
- Tabella delle risposte, `\answergrid`: una fascia di tre righe (lettere dei quesiti,
  casella per la risposta con un piccolo segno di motivazione, punti) con il totale in
  fondo. Elenca i quesiti a risposta multipla nell'ordine di stampa, anche se mescolati o
  ridotti, e va a capo se non ci stanno.
- Segno di motivazione compilato dallo studente: spunta = motivata sulla verifica,
  F = motivata su foglio a parte. Tre aspetti,
  `\testsetup{motivation-mark=line|below|label}` (predefinito `below`: una lineetta grigia
  con una piccola M sotto).
- Tre cornici per la tabella, `\testsetup{grid-frame=cells|rules|lines}` o
  `\answergrid[frame=...]` (predefinita `rules`: solo linee orizzontali).
- `\testsetup{mcq=band}`: punti dei quiz solo nella tabella. `\testsetup{mcq=margin}`:
  segno di motivazione accanto ai punti di ogni quiz, con la legenda una volta per copia.
- Spazio facoltativo per la motivazione dopo le opzioni: `motivation=<righe>`,
  `motivation-style=blank|grid`, per verifica, esercizio, quesito o `choices`.
- Strisce di correzione nella copia del docente (`answers`): una per copia, con le lettere
  corrette allineate alla tabella degli studenti.
- `\answergrid[style=boxes]`: una riga per quesito con caselle e lettere (chiavi `exercise`,
  `cols`, `title`, `before`, `after`).
- `labels=boxed`: lettere delle opzioni in un quadratino.

### Corretto
- Opzioni dei quesiti (`pts`, `diff`, `mark`, `upper`) perse dopo il primo nei `parts` a più
  colonne.
- Versione ridotta: i quesiti omessi non compaiono più nella chiave; niente errore «missing
  \item» quando si omettono il primo o tutti i quesiti di un `parts`.
- Riquadri dei punti allineati al margine destro nei `parts` a più colonne.

## [1.0] — 2026-10-09

Prima versione di `fancytests`, che riprende e snellisce la parte di `fancylessons` dedicata
alle verifiche.

### Aggiunto
- Sintassi `chiave=valore` per ogni comando e ambiente (basta delimitatori `( ) < > | |`).
- `\testsetup` per le impostazioni del documento; `\testheader` con chiavi anche in italiano
  (`materia`, `classe`, `data`, `titolo`…).
- Intestazione compatta (`style=compact`): separatori grigi, linea di chiusura, posizione
  automatica del titolo (`titlebreak=auto|always|never`).
- Ambiente `parts` con `cols`, `stretch`, `start`, `ragged`; quesiti con `pts`, `diff`,
  `mark`, `upper`, `noreduced`.
- Versioni ridotte (DSA) dallo stesso file (`\testsetup{reduced}`).
- Ambiente `choices` al posto dei comandi `\random…options`: colonne automatiche, `\correct`,
  `\choice[fixed]`, `\correct[if={v=2}]`, lettere, spazi `before`, `rowsep`, `after`.
- Chiave di correzione in `<documento>.key.csv`; copia del docente con l'opzione `answers` o
  `\testsetup{answers}`; ambiente `solution`.
- Scelte casuali riproducibili con un solo seme (`seed=`, `\setseed`): `\pick`, `\randint`,
  `\useval`, `shuffle` / `\shuffled`, quesiti (`parts[shuffle]`, `fixed`, `follow`) ed
  esercizi (`exercises`) mescolati.
- Chiusura automatica degli esercizi, esercizi bonus, `\finalscore` negli stili `table`,
  `compact`, `formula`, `minimal`; formula del voto configurabile.
- `ftplot` / `\fplot` con uno stile adatto alle fotocopie; stili TikZ per i disegni di fisica
  (`force`, `velocity`, `spring`, `ground`, `continue`…).
- Opzioni per la velocità: `nofigures` (bozza), `cache` (memoize), `plots=false`,
  `units=false`.
- Opzione `legacy`: le verifiche scritte con `fancylessons` funzionano senza modifiche.

### Cambiato
- Il pacchetto si carica in circa 0,8 s invece di 1,9 s (`fancylessons`).
- I punteggi usano di norma il punto decimale (`decimal=` per cambiarlo).
