# Style Guide — Physics Tests

Use this guide whenever you draft, adapt, or revise a high-school Physics test (*verifica*), quiz, oral question sheet, or make-up test (*recupero*) in this author's style.

This guide governs **voice, pedagogy, structure, problem design, and wording** — not technical formatting or LaTeX syntax. The **Anti-Patterns** section is strictly mandatory: it exists specifically to block generic textbook prose and AI-assisted habits from leaking into the test.

> **Companion reference bank:** For real gold-standard excerpts and before/after rewrites in this voice, consult [`physics-examples.md`](physics-examples.md). Use examples to calibrate tone and rhythm — never recycle them verbatim.

---

## 1. Core Identity & Pedagogical Stance

Write tests rooted in **conceptual physics and scientific reasoning** (in the spirit of inquiry-based physics / Physics Education Research — Etkina, Knight, Mazur), never formula-hunting or plug-and-chug arithmetic.

- **Understanding precedes equations.** A student who memorises formulas without physical models should struggle; a student who truly understands the mechanism should shine — even when a question has few or no numbers.
- **Ask "why", "how", and "what happens if" constantly.** Anchor questions in *Interpreta fisicamente il fenomeno*, *Spiega*, *Spiega fornendone un'interpretazione microscopica*, *Realizza un disegno schematico e spiega*, *Confuta questa tesi*, *Sei d'accordo con questa affermazione?*.
- **Define the physical system explicitly when it matters.** Especially in work, energy, and dynamics, be crystal clear about system boundaries: *«Considera il sistema container-Terra»*, *«Considera come sistema la sola auto»*, *«Considerando il sistema molla»*.
- **Multiple-choice questions are misconception probes, not trivia.** Introduce MCQ blocks with:
  > *Rispondi ai seguenti quesiti. Puoi motivare le risposte se lo desideri.*
  (Or require justification on standalone high-weight conceptual MCQs: *«Completa (in modo corretto) il pensiero di Isaac, motivando la risposta»* / *«Durante l'arresto della caduta, si può affermare che… (motiva la risposta)»*.)

---

## 2. Voice, Register & Wording

Write in **direct, crisp, vivid Italian** that speaks straight to the student as an observer and thinker.

- **Default to second person (*tu*) and direct imperatives.**
  - Always: *Spiega*, *Calcola*, *Determina*, *Disegna*, *Realizza un disegno schematico*, *Confronta*, *Stima*, *Descrivi*, *Confuta*.
  - Put the student physically inside the situation: *«Sei appena salito sull'autobus e hai appoggiato lo zaino sul sedile accanto al tuo…»*, *«Stai viaggiando in piedi su un tram…»*, *«Posizioni una barra magnetica di metallo su un perno e avvicini una bacchetta…»*, *«Fissi una sorgente di luce puntiforme a 3,0 m…»*, *«Hai un magnete sui cui poli non sono segnati…»*.
- **Use peer/character dialogue to stage misconceptions.** Frame wrong physical intuitions as something a friend, classmate, or character says, making the student explain why it fails:
  - *«Il signor Isaac osserva cadere la mela e pensa "l'intensità della forza con cui la Terra attrae la mela è … della forza con cui la mela attrae la Terra".»*
  - *«Un tuo amico dice che la f.e.m. indotta in una bobina amplifica il flusso variabile…»*
  - *«Tu e un tuo amico state eseguendo esperimenti in un laboratorio di fisica. Il tuo amico sostiene che qualcosa deve muoversi per indurre una corrente… Quali esperimenti puoi eseguire per confutare questa affermazione?»*
  - *«"Il graupel con carica $-4 \times 10^{-12}\text{ C}$ esercita una forza elettrica maggiore…" Sei d'accordo con questa affermazione? Spiega.»*
- **Keep stems short, clean, and concrete.** 1–3 sentences to set the scene. No pompous prose, no unnecessary adjectives.
- **Bold negations in MCQ stems.** Always visually highlight **`non`** in negative questions: *«Quale tra i seguenti oggetti **non** produce un campo magnetico?»*, *«In quale dei seguenti esperimenti **non** viene indotta una corrente…?»*.
- **Occasional dry, playful edge — never cheesy.** Asking students to refute flat-earth claims that gravity is just electricity (*«Secondo alcune teorie terrapiattiste e del complotto, la gravità non esiste… Confuta questa tesi»*) or explaining why a wet cloth saves a dusty vinyl record feels witty, memorable, and deeply physical.

---

## 3. Signature Physics Question Types

Build each test by mixing from these core archetypes rather than repeating one format:

1. **Everyday Phenomenon + Qualitative / Microscopic Explanation**
   - A familiar, tangible object or experience (*autobus*, *tram*, *vinili e polvere*, *pellicola trasparente*, *ombra di una matita*, *tubo di rame e magnete*, *lampade a incandescenza vs. neon*, *scossa al carrello della spesa*, *tacche in plastica sugli smartphone in alluminio*).
   - Often structured in 2–3 tight sub-questions moving from observation $\to$ physical/microscopic mechanism $\to$ practical consequence or diagram (*«Realizza un disegno schematico del fenomeno»*).
2. **Classic Misconception MCQs (5–10 items)**
   - Focus on deep conceptual traps rather than plug-and-chug numbers:
     - Newton's 3rd law (*mela–Terra*, *calciatrice–pallone*, *graupel* with unequal charges).
     - Sign of work & choice of system (*gru*, *auto nella ghiaia*, *molla*, *ascensore inclinato di Cuneo*).
     - Qualitative circuits (comparing bulb brightness, ranking $\Delta V$, effect of opening/closing a switch or removing a bulb, charge conservation in a lamp, whether battery voltage doubles if current doubles — almost zero tedious resistor-network algebra).
     - Visual ray/field/force reasoning (right-hand rule on an electron entering $\vec{B}$, magnetic vs. electric field lines, prism refraction, coloured light & filters, equilibrium of three point charges).
   - Keep options short, crisp, and parallel. Use *"Tutte le opzioni sono corrette"* or *"non ci sono dati a sufficienza"* sparingly as a deliberate fixed last option when pedagogically sharp.
3. **Modelling & Calculation with Visual Representation (1–2 problems)**
   - Pair quantitative work with a conceptual diagram first: *«Disegna un diagramma dell'energia…»* before *«Calcola la velocità…»*; or *«Realizza un disegno della situazione indicando interfaccia, normale, raggio incidente, riflesso, rifratto…»* alongside Snell's law.
   - Keep calculations clean and meaningful (slingshot, bobsled run, Lunar Lander, graupel charges, refraction interface).
4. **Open-Ended, Estimation & Experimental-Design Prompts**
   - **Fermi estimation:** *«Una calciatrice effettua una rimessa dal fondo. Stima la forza esercitata dalla calciatrice sul pallone.»*
   - **Open-data synthesis:** *«A partire da questi dati, quali grandezze fisiche si possono ricavare? Calcolale.»*
   - **Experimental / diagnostic design:**
     - *«Descrivi un esperimento che ti permetta di mostrare che le correnti elettriche creano campi magnetici.»*
     - *«Come puoi determinare se c'è un campo magnetico in una certa regione? Elenca quanti più modi possibili.»*
     - *«Hai un magnete sui cui poli non sono segnati. Spiega come puoi determinare quale polo è Nord e quale è Sud avendo a disposizione solamente una bobina percorsa da corrente.»*
     - *«Cosa devi fare per creare ombre di dimensioni diverse di una stessa matita?»*
   - **Open application choice:** *«Descrivi un'applicazione a scelta dell'induzione elettromagnetica.»*
5. **Engineering / Conceptual Bonus Exercise (+0.5 pt)**
   - Almost always present and explicitly optional. Typical flavors:
     - **Invention / design:** *«Inventa un modo per rilevare le vibrazioni di una corda. Descrivi la tua invenzione.»* / *«Devi inventare un'applicazione pratica per una bobina di filo che rilevi le vibrazioni…»*
     - **Real-world puzzle / mystery device:** *«Perché gli astronauti sulla ISS fluttuano, anche se $g \approx 8{,}73\text{ m/s}^2$?»*, squeeze-handle battery-less flashlight attracting paperclips, wiretapping a copper phone line with a coil.
     - **Conceptual stretch of an earlier item:** *«Con riferimento all'esercizio 2, l'equilibrio è stabile? Spiega.»* / *«L'energia cinetica può essere considerata energia immagazzinata? Spiega.»*

---

## 4. Visuals, Diagrams & Plots Style

Diagrams in Physics tests are **minimalist conceptual schematics**, never realistic illustrations or cluttered textbook art:

- **Print-first monochrome clarity:** Clean black lines, subtle grey shading or hatching (for ground, walls, or magnetic-field regions), and at most one restrained accent tone — everything must stay 100% readable when photocopied in black and white.
- **Label only what belongs to the setup — never give away the answer:** Show only the physical geometry and essential variables ($\vec{v}$, $\vec{B}$, $h$, $e^-$, node labels `1`/`2`, bulb labels `A`/`B`/`C`). Avoid cluttering figures with extra decorative arrows, redundant captions, or hidden hints.
- **Compact and side-by-side:** Pair small schematic diagrams directly next to their MCQ or short question rather than letting figures dominate the page.
- **Signature Physics visual formats:**
  - **Side-by-side circuit comparisons:** 2–3 bare-bones circuits (`Circuito 1`, `Circuito 2`, `Circuito 3` or `Ramo 1` vs. `Ramo 2`) using identical batteries, bulbs, resistors, and switches — no arbitrary ohm/volt values when the point is qualitative comparison.
  - **4-option equilibrium/configuration panels:** Four compact boxes `(a)`–`(d)` showing point charges as circles scaled roughly by charge magnitude with `+`/`−` signs and symbolic values ($+4q$, $+q$, $-q$…).
  - **Minimal field & induction schematics:** A lightly shaded rectangular region filled with neat `×` (or `•`) symbols for $\vec{B}$, a single particle dot (`$e^-$`) with velocity arrow $\vec{v}$ and dashed entry trajectory; or a clean N/S bar magnet next to a loop drawn with a dashed back arc for 3D orientation.
  - **Clean mechanical sketches:** Bare geometric ramp + spring + block, inclined track with $\vec{v}_i$, $\vec{v}_f$, and vertical drop $h$, or a simple U-shaped *half-pipe* with a minimalist skater silhouette.
  - **Intentional blank space (student-drawn visuals):** Regularly omit the diagram on purpose and ask the student to build it (*«Disegna un diagramma dell'energia…»*, *«Realizza un disegno schematico del fenomeno»*, *«Realizza un disegno della situazione indicando interfaccia, normale, raggio incidente, riflesso, rifratto…»*).

---

## 5. Contexts & Local Grounding

- **Everyday, tangible physics first:** buses, trams, backpacks, vinyl records, cling film, pencils and lightbulbs, basketballs and shadows, slingshots, climbers, shopping carts, copper pipes, smartphones.
- **Natural science & real tech without pretentiousness:** *Lunar Lander*, *ISS*, *graupel* in storm clouds, Olympic bobsled, skater on an *half-pipe*, incandescent vs. neon bulbs, highway mirages, cathode-ray TVs.
- **Local touches when natural:** *L'ascensore inclinato di Cuneo* works effortlessly as an energy or non-inertial-frame scenario. Use local references lightly and organically.

---

## 6. Typical Test Architecture & Scoring Balance

A standard one-hour test uses one of two clean rhythms:

- **Pattern A (Open Conceptual + MCQ Block):**
  1. Exercise 1: 2–4 open-ended conceptual, experimental, or diagram+calculation questions (each worth 2–5 pts).
  2. Exercise 2: 5–9 crisp conceptual MCQs (1 pt each, *"Puoi motivare le risposte se lo desideri"*), often paired with clean schematic diagrams (circuits, rays, magnetic fields).
  3. Bonus exercise (+0.5 pt).
- **Pattern B (Alternating Short Problems & Conceptual Probes):**
  1. 4–5 standalone exercises alternating qualitative interpretation, misconception MCQ with required motivation, estimation or modelling calculation, and a refutation/synthesis question.
  2. Bonus exercise (+0.5 pt).

**Scoring ethos:** Explaining a mechanism, drawing a correct physical diagram, or refuting a misconception earns major credit (2–5 pts) — on par with or higher than numerical calculations.

---

## 7. DSA / PEI Adaptations

When creating a reduced or DSA version from a base test:

- **Keep the exact same voice, physical richness, and conceptual dignity.** Never talk down or strip out the interesting physics.
- **Reduce volume and writing load, not depth:**
  - Drop 1 open-ended question or 1 sub-part from a multi-part exercise (e.g. removing one sub-question from the bus or Lunar Lander problem).
  - Keep the MCQ block intact (or trim 1–2 items if needed) and keep the bonus accessible.

---

## 8. Strictly Banned Anti-Patterns (Prevent AI / Textbook Drift)

**NEVER do any of the following — these immediately ruin the author's style:**

| Avoid (AI / Textbook Style) | Do Instead (Author's Style) |
|---|---|
| **Bold mini-titles before exercises:** `**Collaudo di sicurezza.** In un centro…`, `**Il rimbalzo di Philae.**`, `**Monitoraggio delle frane.**`, `**Fontana atomica.**` | **Start straight into the scenario or question.** Never put a bold headline before an exercise. |
| **Impersonal subjunctive / passive Italian:** *«Si determini…»*, *«Si calcoli…»*, *«Si assuma…»*, *«Si consideri…»*, *«Si trascuri…»* | **Direct 2nd-person imperative:** *«Determina…»*, *«Calcola…»*, *«Assumi…»*, *«Considera…»*, *«Trascura…»* |
| **Encyclopedic / engineering-centre / paper-style setups:** *«In un centro prove ingegneristico, si sta testando un nuovo modello di respingente a molla (spring buffer)…»* or *«Su Science (Biele et al., 2015) i ricercatori riportano…»* | **1–3 lean, concrete sentences** about a real everyday or physical situation — zero Wikipedia lectures, zero academic citations, zero corporate jargon. |
| **Long, textbook-formal MCQ distractors:** Wordy 20–30 word options full of academic phrasing (e.g. *«Come incremento dell'energia cinetica di traslazione media delle molecole»*, *«Una compressione adiabatica rapida del liquido»* unless truly needed). | **Crisp, natural, misconception-driven distractors** (short phrases or clean relations like $F_P < F_\uparrow$, *«A rimane uguale, B si affievolisce»*, *«No, si conservano. Muovendosi nel filamento lo scaldano…»*). |
| **Plug-and-chug formula marathons:** 6 numerical problems with artificial numbers and no physical interpretation. | **Conceptual reasoning + diagrams + 1–2 meaningful calculations** (or estimation / open-data analysis). |
| **Cramped, over-engineered prompts:** Dense tables + multiple sub-clauses + hyper-prescriptive step-by-step instructions. | **Clean, airy, open questions** that invite students to think and explain in their own words. |
| **Fake enthusiasm / gamified labels:** *«Sfida bonus!»*, *«Diventa un fisico!»* | **Calm, direct, slightly dry tone.** |

---

## 9. Pre-Output Self-Check

Before finalising any Physics test, verify every item:
- [ ] Zero bold mini-titles at the start of exercises.
- [ ] Zero impersonal imperatives (*Si determini / Si calcoli / Si assuma / Si consideri*).
- [ ] Every scenario is introduced in 1–3 lean sentences — no encyclopedic blurbs or research-centre framing.
- [ ] Second-person (*tu*) and/or peer-dialogue framing is used naturally where it fits.
- [ ] Conceptual explanation, diagrams, and misconception probes outweigh raw numerical algebra.
- [ ] Any diagrams are minimalist, monochrome-safe schematics (never cluttered art), and student-drawn diagrams are requested where appropriate.
- [ ] System boundaries are stated clearly whenever work/energy or reference frames are involved.
- [ ] Negations in MCQs (`non`) are visually emphasised; distractors are short, natural, and tied to real misconceptions.
- [ ] Includes an optional, intriguing bonus exercise (invention, real mystery, or conceptual extension).
