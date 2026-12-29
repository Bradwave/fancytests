# Istruzioni per gli assistenti AI

Chi usa questa cartella di solito insegna matematica o fisica e può non conoscere
LaTeX, git o il terminale: occupati tu della parte tecnica e spiega in parole semplici.

- **Scrivere una verifica:** `AI-GUIDE.md` spiega come; il manuale completo è
  `docs/fancytests-doc.tex`. Ciò che chiede il docente viene prima di ogni impostazione
  suggerita lì. Per lo stile didattico ed editoriale dei quesiti (se richiesto o come
  riferimento), vedi le guide e le banche esempi in `style-guides/`.
- **Dove:** nella cartella `verifiche/`, che git ignora. Il repository è pubblico: prima
  di mettere altrove una verifica vera o le sue soluzioni, chiedi al docente.
- **Compilare:** `latexmk nome.tex` dentro `verifiche/` (trova da solo `fancytests.sty`).
  Quando puoi, guarda le pagine del PDF prima di mostrarle.
- **Se manca LaTeX:** serve TeX Live 2023 o successivo (MacTeX su Mac, TeX Live su
  Windows e Linux). Proponi l'installazione e falla dopo il consenso.
- **Aggiornare fancytests:** `git pull`. Se la cartella viene da uno ZIP, scarica il
  nuovo e conserva `verifiche/`.
