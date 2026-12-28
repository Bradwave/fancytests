# fancytests

Verifiche di matematica e fisica belle da vedere e comode da correggere, scritte in
LaTeX. Anche senza conoscere LaTeX: si può chiedere tutto a un assistente AI.

**Nasce in classe:** lo crea e lo usa ogni giorno chi insegna matematica e fisica alle
superiori.

![Una verifica di fisica: a sinistra il foglio dello studente, a destra la copia del docente](docs/anteprima.png)

Da un solo file si ottengono:

- la verifica, con intestazione, punteggi e formula del voto già calcolati;
- più copie diverse, con risposte mescolate e numeri che cambiano;
- la versione ridotta per studenti con DSA;
- la copia del docente, con risposte corrette e soluzioni.

Guarda gli esempi: [matematica](examples/01-verifica-matematica.pdf) ·
[fisica](examples/02-verifica-fisica.pdf) ·
[copia del docente](examples/02-verifica-fisica-docente.pdf)

## Con un assistente AI

È il modo più semplice. Descrivi la verifica, guardi il PDF, chiedi le modifiche:

> *Prepara una verifica di fisica di un'ora per la 3G sui principi della dinamica: 4
> quiz, uno con una figura, e 2 problemi, 18 punti in tutto.*
>
> *Il secondo problema è troppo difficile. E fammi anche la versione ridotta per DSA.*
>
> *Bene. Ora sette copie diverse e la copia per me con le soluzioni.*

L'assistente può scrivere i testi, disegnare grafici e figure, risolvere gli esercizi,
fare le copie e sistemare gli errori. Può sbagliare, quindi prima di stampare
controlla quesiti e soluzioni. Meglio non dargli dati personali degli studenti.

### Sul tuo computer, con Claude o Antigravity

Qui l'assistente fa davvero tutto: scrive i file, crea il PDF e lo controlla.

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
4. **Scrivi il primo messaggio**, per esempio:

   > *Controlla se sul computer c'è LaTeX e, se manca, aiutami a
   > installarlo. Poi prepariamo insieme una verifica.*

Le verifiche finiscono nella cartella `verifiche/`, che resta solo sul tuo computer:
git la ignora. Per aggiornare fancytests basta chiedere *«aggiorna fancytests
all'ultima versione»*.

### In una chat

Va bene qualsiasi chat (Claude, ChatGPT, Gemini…). Allega
[`AI-GUIDE.md`](https://github.com/Bradwave/fancytests/raw/main/AI-GUIDE.md), che
insegna fancytests all'assistente, e chiedi la verifica. Poi copia la risposta su
Overleaf o TeXlyre.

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
esportane una copia. Con fancytests non è ancora stato provato.

## Com'è fatta una verifica

Se vuoi scriverla o ritoccarla a mano, è più leggibile di quanto sembri:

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

Numeri degli esercizi, lettere, punteggi e ordine delle risposte si sistemano da soli.

Tutto il resto è nel **manuale**: [PDF](docs/fancytests-doc.pdf) ·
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

`fancytests` nasce da `fancylessons`, il pacchetto originale **scritto a mano da Matteo
Bramardi**. È stato riscritto insieme a [Claude](https://www.anthropic.com/claude)
(Anthropic), che ha realizzato e provato gran parte del nuovo codice sotto la sua guida.

Si può usare, modificare e condividere liberamente, secondo la
[LaTeX Project Public License 1.3c](LICENSE). © Matteo Bramardi
