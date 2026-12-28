# fancytests

Insegno matematica e fisica alle superiori e questo è il pacchetto LaTeX con cui
preparo le mie verifiche. Lo uso tutti i giorni e lo modifico quando mi serve qualcosa.

![Una verifica di fisica e la copia del docente](docs/anteprima.png)

Dallo stesso file escono la verifica, le copie con risposte mescolate e numeri diversi,
la versione ridotta per studenti con DSA e la copia con le soluzioni. I punteggi si
sommano da soli.

Qualche esempio: [matematica](examples/01-verifica-matematica.pdf),
[fisica](examples/02-verifica-fisica.pdf), [fisica con le
soluzioni](examples/02-verifica-fisica-docente.pdf).

## Usarlo con un'AI

Di solito non scrivo il LaTeX a mano: chiedo la verifica a un assistente AI, guardo il
PDF e gli dico cosa cambiare. Per esempio:

> Prepara una verifica di fisica di un'ora per la 3G sui principi della dinamica: 4 quiz,
> uno con una figura, e 2 problemi, 18 punti in tutto. Fai anche la versione DSA.

Quindi non serve conoscere LaTeX. Serve però rileggere tutto prima di stampare, perché
ogni tanto sbaglia, anche nelle soluzioni. E niente dati degli studenti in chat.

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

Con Claude, ChatGPT, Gemini o altri: allega
[`AI-GUIDE.md`](https://github.com/Bradwave/fancytests/raw/main/AI-GUIDE.md), che
spiega come funziona fancytests, e chiedi la verifica. Poi copia la risposta su Overleaf
o TeXlyre.

## Online, senza installare niente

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
esportane una copia. Con fancytests non l'ho ancora provato.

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
gran parte del nuovo codice seguendo le mie indicazioni.

Si può usare, modificare e condividere: la licenza è la [LPPL 1.3c](LICENSE).

Matteo Bramardi
