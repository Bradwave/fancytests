# fancytests

Insegno matematica e fisica alle superiori e questo è il pacchetto LaTeX che uso
ogni settimana per impaginare le mie verifiche.

![Una verifica di fisica e la copia del docente](docs/anteprima.webp)

Da un unico file ottieni la verifica, le copie con risposte mescolate e numeri diversi,
la versione ridotta per studenti con DSA e la copia con le soluzioni. I punteggi si
sommano da soli.

Qualche esempio: [matematica](examples/01-verifica-matematica.pdf),
[fisica](examples/02-verifica-fisica.pdf), [fisica con le
soluzioni](examples/02-verifica-fisica-docente.pdf).

*Sei uno studente e vuoi allenarti con simulazioni di verifica? Vai a
[Per gli studenti](#per-gli-studenti-allenarsi-con-lai).*

## Come usarlo con un'AI

Ultimamente non scrivo più il LaTeX a mano: descrivo la verifica a un assistente AI,
controllo il PDF e spiego cosa cambiare.

> Prepara una verifica di fisica di un'ora per la 3G sui principi della dinamica: 18 punti in tutto.
> Fai anche la versione DSA. Includi i seguenti esercizi: ...

Quindi non serve conoscere LaTeX nel dettaglio.

**Nota:** il pacchetto LaTeX agevola l'impaginazione, non la scrittura degli esercizi.
La qualità e l'affidabilità di ciò che ottieni dipendono molto dal modello scelto (i
modelli più avanzati, pensati per il ragionamento, sono molto affidabili e sbagliano
raramente, mentre quelli più veloci e leggeri richiedono più attenzione), dal prompt e
dagli esempi forniti. Vale comunque sempre la pena dare una riletta prima di stampare.

Per questo nella cartella [`style-guides/`](style-guides/) ho raccolto le guide
stilistiche e gli esempi reali che descrivono come scrivo le mie verifiche: prove
centrate sulla **comprensione concettuale più che sul calcolo meccanico**, sul passaggio
tra **più rappresentazioni** (grafici, tabelle, schemi, testo e formule), su quiz mirati
alle misconcezioni tipiche e su consegne brevi e dirette, senza tono rigido da manuale.
Se sei un collega, puoi usare questi file `.md` per far replicare all'AI lo stesso stile
oppure modificarli come base per costruire il tuo:

| Materia | Guida (IT) | Guida (EN) | Banca esempi |
|---|---|---|---|
| Matematica | [`math-style-it.md`](style-guides/math-style-it.md) ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/math-style-it.md)) | [`math-style-en.md`](style-guides/math-style-en.md) ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/math-style-en.md)) | [`math-examples.md`](style-guides/math-examples.md) ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/math-examples.md)) |
| Fisica | [`physics-style-it.md`](style-guides/physics-style-it.md) ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/physics-style-it.md)) | [`physics-style-en.md`](style-guides/physics-style-en.md) ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/physics-style-en.md)) | [`physics-examples.md`](style-guides/physics-examples.md) ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/physics-examples.md)) |

*Suggerimento:* se usi un assistente AI capace di aprire link dal web, non serve nemmeno
scaricare i file `.md` — puoi copiare e incollare direttamente il link **raw** in chat
(oppure scaricarli e allegarli).

### Sul tuo computer, con Claude o Antigravity

È il modo più comodo: l'assistente scrive i file, crea il PDF e lo controlla.

1. **Installa l'app**: [Claude](https://claude.com/download) (per lavorare sulle
   cartelle serve un abbonamento) oppure
   [Google Antigravity](https://antigravity.google/download).
2. **Scarica fancytests.** Con git:

   ```bash
   git clone https://github.com/Bradwave/fancytests.git
   ```

   Senza git: pulsante verde *Code → Download ZIP* in cima a questa pagina, poi
   estrai la cartella.
3. **Apri la cartella `fancytests` nell'app.**
   - *Claude*: scheda *Code*, ambiente *Local*, poi *Open folder*. Se su Windows chiede
     Git, si scarica da [git-scm.com](https://git-scm.com/downloads/win).
   - *Antigravity*: *New Project → Add Folder*, scegli la cartella e poi *Create*.
4. **Scrivi cosa ti serve.** La prima volta, per esempio:

   > Controlla se sul computer c'è LaTeX e, se manca, aiutami a installarlo. Poi
   > prepariamo una verifica.

Le verifiche finiscono nella cartella `verifiche/`, che resta solo sul tuo computer:
git la ignora. Per aggiornare fancytests, chiedilo all'assistente.

### In una chat

Con Claude, ChatGPT, Gemini o altri: allega [`AI-GUIDE.md`](AI-GUIDE.md) (oppure incolla
direttamente il suo link [raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/AI-GUIDE.md)),
che spiega come funziona fancytests. Se vuoi anche riprodurre il mio stile di scrittura
dei quesiti, aggiungi — come allegato o tramite link **raw** dalla tabella sopra — la
guida della materia e la relativa banca esempi, poi chiedi la verifica. Infine copia la
risposta su Overleaf o TeXlyre.

## Per gli studenti: allenarsi con l'AI

Puoi usare questo repository con qualsiasi assistente AI (Gemini, ChatGPT, Claude…)
per generare simulazioni di verifica nello stile delle mie prove e allenarti sugli
argomenti che ti servono.

### Direttamente in chat (senza LaTeX)

È il modo più veloce per fare esercizio subito:

1. Scegli la guida della materia — [`math-style-it.md`](style-guides/math-style-it.md)
   ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/math-style-it.md))
   oppure [`physics-style-it.md`](style-guides/physics-style-it.md)
   ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/physics-style-it.md))
   — e, se vuoi un risultato ancora più fedele, anche la banca esempi
   ([`math-examples.md`](style-guides/math-examples.md) ·
   [raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/math-examples.md)
   oppure [`physics-examples.md`](style-guides/physics-examples.md) ·
   [raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/style-guides/physics-examples.md)).
2. Passa i file all'AI **incollando direttamente i loro link raw nel messaggio** (se l'AI
   legge i link dal web) oppure scaricandoli/copiandoli in chat, e scrivi un prompt
   indicando classe e argomenti, per esempio:

   > Leggi la guida stilistica e gli esempi a questi link (o allegati) e seguili
   > rigorosamente. Genera una simulazione di verifica da un'ora di Matematica per la 4ª
   > superiore su logaritmi ed equazioni esponenziali e logaritmiche. Non darmi subito le
   > soluzioni: le chiederò dopo aver provato a svolgerla, oppure correggimi un esercizio
   > alla volta.

### In PDF da stampare (con LaTeX)

Se preferisci una simulazione impaginata come una vera verifica:

1. Passa in chat la guida stilistica della materia insieme ad [`AI-GUIDE.md`](AI-GUIDE.md)
   ([raw](https://raw.githubusercontent.com/Bradwave/fancytests/main/AI-GUIDE.md)) — come
   allegati oppure incollando direttamente i link **raw**.
2. Chiedi all'AI di generare il file `.tex` della verifica con le soluzioni dentro gli ambienti
   `solution`.
3. Compila il file su Overleaf o TeXlyre (vedi [Compilare il PDF online](#compilare-il-pdf-online-senza-installare-latex)). Per ottenere la copia con le soluzioni
   e correggerti da solo, aggiungi l'opzione `answers` a `\usepackage[answers]{fancytests}`.

**Due consigli utili sulle soluzioni:**
- **Affidabilità e modello:** quanto sono affidabili le soluzioni dipende molto dal modello
  che stai usando. I modelli più avanzati (in particolare quelli pensati per il
  ragionamento, spesso disponibili con limiti giornalieri o nei piani a pagamento) sono
  molto affidabili e sbagliano di rado, mentre i modelli più veloci e leggeri possono
  commettere errori di calcolo o di ragionamento. Leggi comunque sempre i passaggi con
  spirito critico e chiedi in classe se qualcosa non ti torna.
- **Metodi diversi da quelli visti in classe:** l'AI potrebbe risolvere un esercizio con
  tecniche o passaggi diversi da quelli che usiamo a lezione. Vedere strade alternative va
  benissimo ed è spesso utile per capire meglio, ma puoi sempre chiederle di adattare la
  soluzione alle tue esigenze (per esempio usando il metodo visto in classe o spiegando un
  passaggio più lentamente).

## Nel browser, scrivendo testo semplice

Apri [bradwave.github.io/fancytests](https://bradwave.github.io/fancytests/): scrivi la verifica a sinistra come testo
semplice e a destra vedi subito il foglio, da scaricare in PDF. Non serve installare niente e il testo resta sul tuo
dispositivo.

```
# Logaritmi
classe: 4M
materia: matematica
copie: 2

## in 2 colonne: Risolvi le seguenti equazioni.

- $3^x = 9$ (1 pt)
  > $x = 2$.
- $\log_2 x = {n = 3..6}$ (1 pt, **, no dsa)
  > $x = {= 2^n}$.
```

Il pulsante *per l'AI* copia le istruzioni da dare a un assistente, che scriverà la verifica in questo formato.

Il PDF del browser è composto con [Typst](https://typst.app), usando [`typst/fancytests.typ`](typst/fancytests.typ): è la
versione Typst di questo pacchetto, più piccola, e puoi usarla anche da sola. Se vuoi continuare con LaTeX, scarica il
`.tex`: funziona con `fancytests.sty`.

## Compilare il PDF online (senza installare LaTeX)

Serve un solo file: [`fancytests.sty`](https://github.com/Bradwave/fancytests/raw/main/fancytests.sty).

### Overleaf

1. Crea un progetto vuoto.
2. Clicca sull'icona di caricamento, scegli *From external URL* e incolla:

   ```
   https://raw.githubusercontent.com/Bradwave/fancytests/main/fancytests.sty
   ```

3. Nelle impostazioni scegli TeX Live 2023 o successivo.
4. Incolla la verifica, o uno degli [esempi](examples), e compila.

Per avere l'ultima versione, apri `fancytests.sty` e clicca su *Refresh*.

### TeXlyre

[TeXlyre](https://texlyre.github.io/texlyre/) è gratuito e compila dentro il browser:
la verifica resta sul tuo computer.

1. Crea un progetto LaTeX e trascinaci `fancytests.sty` e la verifica.
2. Scegli un motore **BusyTeX**. Quelli SwiftLaTeX sono troppo vecchi.

Funziona meglio con Chrome o Edge. I progetti stanno nel browser: ogni tanto
esportane una copia. La prima volta scarica circa 175 MB.

## Com'è fatta una verifica

Per scriverla o correggerla a mano:

```latex
\documentclass[10pt]{article}
\usepackage{fancytests}
\testsetup{class=4M, subject=math}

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

\finalscore
\end{document}
```

Il resto è nel manuale: [PDF](docs/fancytests-doc.pdf) ·
[scarica](https://github.com/Bradwave/fancytests/raw/main/docs/fancytests-doc.pdf) ·
[English manual](docs/fancytests-doc-en.pdf).

## Esempi

| Esempio | PDF |
|---|---|
| [Verifica di matematica](examples/01-verifica-matematica.tex): esponenziali e logaritmi, due copie | [studenti](examples/01-verifica-matematica.pdf) · [docente](examples/01-verifica-matematica-docente.pdf) · [DSA](examples/01-verifica-matematica-DSA.pdf) |
| [Verifica di fisica](examples/02-verifica-fisica.tex): forze, moto ed energia | [studenti](examples/02-verifica-fisica.pdf) · [docente](examples/02-verifica-fisica-docente.pdf) |
| [Copie e correzione](examples/03-copie-e-correzione.tex): tutto mescolato, con la chiave delle risposte | [PDF](examples/03-copie-e-correzione.pdf) |
| [Tabella delle risposte](examples/05-tabella-risposte.tex): quiz da correggere in una riga | [PDF](examples/05-tabella-risposte.pdf) |

Se l'anteprima di un PDF resta bianca (può succedere con Safari), usa il pulsante di
download in alto a destra.

## Novità e versioni

Le novità sono nel [`CHANGELOG`](CHANGELOG.md). Se hai verifiche scritte con una
versione 1.x, leggi [come passare alla 2.0.0](MIGRATION.md).

## Crediti

Ho scritto a mano la prima versione, che si chiamava `fancylessons`. Poi l'ho riscritta
insieme a [Claude](https://www.anthropic.com/claude) (Anthropic), che ha scritto e provato
gran parte del nuovo codice seguendo le mie indicazioni. Le guide stilistiche, le banche
esempi e gli aggiornamenti a questo README sono stati realizzati insieme a Google
Antigravity (Gemini Neon).

Si può usare, modificare e condividere: la licenza è la [LPPL 1.3c](LICENSE).

Matteo Bramardi
