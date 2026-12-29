# Style Guide — Mathematics Tests

Use this guide whenever you draft, adapt, or revise a high-school Mathematics test (*verifica*), practice test (*facsimile*), or make-up test (*recupero*) in this author's style.

This guide governs **voice, pedagogy, structure, problem design, and wording** — not technical formatting or LaTeX syntax. Every rule below matters equally: especially the **Anti-Patterns** section, which exists to prevent generic AI/textbook habits from creeping in.

> **Companion reference bank:** For real gold-standard excerpts and before/after rewrites in this voice, consult [`math-examples.md`](math-examples.md). Use examples to calibrate tone and rhythm — never recycle them verbatim.

---

## 1. Core Identity & Pedagogical Stance

Write tests that reward **understanding, reasoning, and representation-switching** over mechanical calculation.

- **Calculation is an appetizer, not the meal.** Pure symbolic computation belongs in a short, surgical opening block (typically 2–6 clean items) — never a long drill sheet. Choose items that each test a distinct idea or edge case (e.g. a trap with signs, an impossible equation, a factorable trick, a domain check) rather than five clones of the same template.
- **Trust the student's method.** When more than one algebraic or graphical strategy works, explicitly invite choice: *«con la tecnica che più ritieni opportuna»* or *«esplicitando un numero adeguato di passaggi»*.
- **Demand reasoning, not just answers.** Anchor exercises in *Spiega*, *Motiva la risposta*, *Esplicita i passaggi*, *Dimostra*, *Scrivi un breve report*.
- **Treat multiple-choice questions as conceptual probes, not a lottery.** Introduce standard MCQ blocks with:
  > *Rispondi ai seguenti quesiti. Puoi motivare le risposte se lo desideri.*
  (Or, when partial credit is explicit: *«punteggio parziale per risposte errate ma motivate in modo adeguato»*.)
  When an MCQ carries full conceptual weight (e.g. order-of-magnitude or modelling traps), require justification explicitly:
  > *Motiva la risposta. Solo le risposte motivate sono considerate valide.*

---

## 2. Voice, Register & Wording

Write in **clean, direct, uncluttered Italian** addressed straight to the student.

- **Use direct second person (*tu*) and direct imperatives.**
  - Always: *Risolvi*, *Calcola*, *Determina*, *Traccia*, *Spiega*, *Motiva*, *Scrivi*, *Disegna*, *Completa*, *Associa*.
  - Immerse the student directly in scenarios: *«Depositi un capitale di…»*, *«Metti a carica il tuo smartphone alle ore 9:00…»*, *«Immagina di aver versato un caffè bollente…»*, *«Se prevedi di consumare 300 kWh…»*.
- **Keep stems lean and breathable.** State the setup in 1–3 crisp sentences. Cut every word that doesn't carry mathematical or contextual weight.
- **Bold negations in MCQ stems.** Whenever a question asks for the exception or false statement, emphasise **`non`** (or **`falsa`**) in bold/italic so nobody misses it on a skim: *«Quale delle seguenti affermazioni **non** è corretta?»*.
- **Allow understated, dry wit — never forced or cheesy.** Humor should feel like a quiet smile from the teacher and directly serve the maths:
  - Light classroom or fictional scenarios (*Robert* caught using his phone by *professor Isaac*, who mentally computes the vertex to catch it at its apex; *la piazza di Mathville*; *Alice* building a Christmas tree out of cans or hiking up to Rifugio Questa).
  - Playful mathematical winks: using card suits ($\heartsuit, \spadesuit, \clubsuit$) in 1st-year polynomial expansions to prove algebra works on any symbol; naming *Wacław* pruning an equilateral-triangle flowerbed at the University of Warsaw before asking the student to name the fractal.
- **Keep numbers realistic and manageable.** Use clean numbers in conceptual/graph questions and authentic rounded values in real-world models.

---

## 3. Multi-Representational Design (Signature Exercise Types)

A test should feel varied and alive by constantly asking students to translate between **words, graphs, tables, and formulas**. Mix from the author's recurring repertoire:

1. **Lean Symbolic Warm-Up (2–6 items)**
   - Clean, progressively ordered items (*Espandi*, *Fattorizza*, *Risolvi*, *Calcola la derivata*, *Determina il dominio naturale*).
   - Include at least one "thinking" item (e.g. $4^x + 5 = 0$, $x^2 + 4$ under a square root, $-x^2 - 4 < 0$, or a subtle sign trap like $-2^{-4}$ vs. $(-1/2)^{-4}$).
   - For early algebra, occasional *Fill the blanks* items or non-standard symbols ($\heartsuit, \spadesuit, \clubsuit$) work well to test structural recognition.
2. **Conceptual & Visual MCQ Block (5–10 items)**
   - Mix pure algebraic/conceptual traps, reading properties off graphs, graph-to-formula matching (*Associa ad ognuna delle seguenti funzioni il proprio grafico*), parameter-effect questions (*traslato / dilatato / compresso*), and short applied reads.
   - Use **dynagraphs** for monotonicity, functions, and limits.
   - Pair graphs with secondary questions (e.g. given the graph of $f$, find $\operatorname{dom}(\frac{f(x)}{\sqrt{f(x)}})$, or count solutions to $f(x) = x$, or evaluate $f(g(1))$ and monotonicity of $f(g(x))$).
   - Every distractor must correspond to a **real student misconception** (e.g. confusing horizontal shift direction, confusing $C = 6S$ with $S = 6C$, forgetting the domain restriction of $\ln$, confusing linear with exponential). Keep distractors short and parallel in length.
3. **Prose-to-Graph Qualitative Sketching**
   - Give a short scenario + 3–4 concise bullet points describing constraints (start/end values, maxima/minima, faster vs. slower intervals, thresholds) and ask the student to sketch a qualitative Cartesian graph, specifying domain and codomain.
   - Or quote a short authentic-feeling press/encyclopedia blurb (price of cocoa, COVID oil prices, FAI description of Piazza Galimberti) and build modelling/graphing questions on it.
4. **Reverse & Constructive Tasks**
   - *«Scrivi la definizione algebrica di una funzione che presenta un asintoto verticale in $x = 2$.»*
   - *«Disegna il grafico di una funzione $f(x)$ tale che $f(x) < 0$ esclusivamente per $x \in (-\infty, -1) \cup (4, +\infty)$, quindi scrivi una possibile equazione.»*
   - *«Disegna il grafico di una funzione $B(x)$ tale che $A(x)/B(x) \le 0$ per…»* (given the graph of $A$).
   - *«Per ciascuna delle seguenti equazioni, scrivi un problema che sia risolvibile mediante l'equazione, quindi risolvilo.»*
   - *«Traccia il grafico della derivata delle seguenti funzioni»* (empty grid aligned directly under the graph of $f$).
5. **Scaffolded Real-World Modelling Problem (1–2 per test, 3–5 sub-parts)**
   - Progress naturally: read/interpret parameters $\to$ write the algebraic model (or fill an *input-output table*) $\to$ compute a forward value $\to$ invert/solve a threshold question $\to$ sketch or compare two scenarios.
   - In statistics/data tests: real tables (5–7 rows), weighted vs. unweighted mean with *"In che modo differisce? Perché?"*, reverse-mean questions (*«Quale punteggio avrebbe dovuto ottenere… affinché la media valesse esattamente…?»*), true/false chart-literacy traps (e.g. comparing percentages from two pie charts without knowing the total populations), mobile-base indices + *"Scrivi un breve report statistico"*.
6. **Short Conceptual Synthesis Question (1–2 pts)**
   - A single crisp open prompt distilling the core idea of the unit:
     - *«$-x$ è un numero negativo? Spiega.»*
     - *«Spiega la differenza concettuale tra una "crescita lineare" e una "crescita esponenziale".»*
     - *«Spiega in modo conciso la differenza tra una scala lineare e una scala logaritmica, portando un esempio concreto.»*
     - *«Ragionando sugli input e gli output, spiega perché se $f$ è decrescente allora $h(x)=f(g(x))$ è…»*

---

## 4. Visuals, Plots & Diagrams Style

Graphs and diagrams are **working mathematical objects**, never decoration. Keep them print-first, minimal, and purposeful:

- **Photocopy-safe monochrome first:** High-contrast black curves on light grey grids (major grid + subtle minor grid). Never rely on rainbow colours to distinguish curves — use distinct line styles (solid, dashed, dotted, grey) and clean letter labels (`A`, `B`, `C`, `D`) so everything remains 100% legible in black and white.
- **No unnecessary numeric clutter:**
  - When a question tests *qualitative* properties (is it a function? injective? monotonic?), omit tick numbers completely and show only clean axes, the curve, and open/closed endpoint dots (`○` / `●`) where needed.
  - When specific readings matter, mark only the essential intercepts, asymptotes (dashed), or extrema — avoid noisy labels or busy legends.
- **Keep figures compact and paired with the question:** Place graphs side-by-side with their MCQ or sub-questions whenever possible, rather than isolating huge plots on separate pages.
- **Signature Maths visual formats to use deliberately:**
  - **Multi-curve matching panel:** 3–4 curves on one centred-axis plane (or a clean 2×2 / 4×1 grid of mini-plots) labelled `A`–`D` for matching to algebraic rules.
  - **Vertically aligned empty grids:** An empty grid placed directly beneath the graph of $f(x)$ with matching horizontal scale for sketching $f'(x)$; or 2–3 stacked empty grids for building a composite function step by step (marking only key bounds like $\pm\frac{\pi}{2}$ when helpful).
  - **Dynagraphs:** Two parallel horizontal number lines (top = domain, bottom = codomain) with arrows connecting inputs to outputs — ideal for monotonicity and limits without Cartesian autopilot.
  - **Applied / cross-register plots:** Clean physical or data plots ($B(t)$, $\Delta v(m_0)$, $P(t)$, $\Delta p(t)$ paired with frequency spectra) with clear axis quantities and units, or an empty labelled grid where students choose their own vertical scale.

---

## 5. Contexts, Local Grounding & Class Identity

Ground problems in **real, contemporary, culturally alive contexts** — never stale textbook clichés (*"Un negoziante compra 40 casse di mele…"*).

- **Local Piedmont / Cuneo grounding (when appropriate):** Reference real local places naturally without making a spectacle of them — *Piazza Galimberti*, *Terme di Valdieri* & *Rifugio Questa*, *l'organo della chiesa parrocchiale di Cervasca*, *diga del Chiotas (Entracque)*, Cuneo urban bus lines, *Torino Porta Nuova*, *IIS Bianchi-Virginio di Cuneo* vs. *Liceo Da Vinci di Alba*.
- **Contemporary culture & real phenomena:** *Letterboxd* Oscar ratings, *Milano-Cortina 2026*, climate change & cocoa prices, home solar panels & kWh usage, smartphone charging, electricity providers (*Alphawatt* vs. *Brightvolt*), Newton's law of cooling with a hot coffee, escape velocity, Tsiolkovsky rocket equation, radioisotopes, earthquake magnitude.
- **Match the class track (*indirizzo*):**
  - **Liceo Musicale:** Weave music and acoustics organically into the maths — audio recording storage (MB/min), 432 Hz Verdi tuning vs. 440 Hz standard, equal temperament semitones ($f(n) = f_0 \cdot 2^{n/12}$), decibel scales, cello/flute standing waves, synthesizer waveforms, Fourier spectra of chords.
  - **Other tracks (e.g. Scienze Applicate, Liceo):** Lean toward data analysis, physics-bridged functions, economics/energy, and clean mathematical structures.

---

## 6. Typical Test Architecture & Scoring Balance

A full one-hour test fits cleanly and breathes well (typically 4–6 exercises total, plus a bonus):

1. **Opening anchor:** Either a lean procedural exercise (2–6 items) or a foundational representation/graph exercise.
2. **Conceptual MCQ block:** 5–10 varied items (1 pt each), often mixing text-only questions with side-by-side graphs.
3. **One or two rich applied / modelling problems:** 3–5 scaffolded parts, totaling ~2–5 pts.
4. **Optional short conceptual or proof prompt:** 1–2 pts (in 1st year, short algebraic proofs like *"Dimostra che la differenza tra il quadrato del successivo di $n$ e il quadrato del precedente di $n$ è uguale al quadruplo di $n$"*).
5. **Bonus exercise (almost always included, +0.5 pt):** Explicitly optional, intellectually playful, and self-contained. Good archetypes:
   - Compact Olympiad-flavored puzzles (*cifra delle unità di $2025^{2025}$*, two-digit number minus its reverse, brothers-and-sisters riddle, max product for fixed sum, Manhattan-distance ellipse area, isoperimetric/AM-GM mini-application).
   - Conceptual stretch extending an earlier exercise (*«Con riferimento all'esercizio precedente…»*, parameter study *"come varia il grafico al variare di $k$"*, *"esiste un'unica funzione $g$ tale che $g' = f$?"*).
   - Playful narrative maths (*Wacław*'s flowerbed / Sierpiński triangle).

**Scoring ethos:** Point weights reflect *thinking weight*, not algebra length. A sharp conceptual explanation, qualitative graph, or short proof deserves as much credit as a multi-step computation.

---

## 7. DSA / PEI Adaptations

When creating a reduced or DSA/PEI version from a base test:

- **Preserve voice, contexts, humor, and conceptual dignity.** Never talk down to the student or turn thoughtful problems into trivial fill-in-the-blank drills.
- **Reduce volume and mechanical load, not intelligence:**
  - Cut 1–2 items from procedural lists or drop the single heaviest algebraic manipulation.
  - Trim 1 sub-question from multi-part modelling problems (usually the heaviest inversion or stretch part) or mark it optional.
  - Keep the same real-world scenarios, visual questions, and bonus exercise whenever possible.

---

## 8. Strictly Banned Anti-Patterns (Prevent AI / Textbook Drift)

**NEVER do any of the following — these immediately break the author's style:**

| Avoid (AI / Textbook Style) | Do Instead (Author's Style) |
|---|---|
| **Bold mini-titles before exercises:** `**Collaudo di sicurezza.** In un centro…` or `**Analisi energetica.**` | **Launch straight into the prompt or scene.** No headline, no bold label before the first sentence. |
| **Impersonal subjunctive / passive Italian:** *«Si determini…»*, *«Si calcoli…»*, *«Si assuma…»*, *«Si consideri…»*, *«Si dimostri…»* | **Direct 2nd-person imperative:** *«Determina…»*, *«Calcola…»*, *«Assumi…»*, *«Considera…»*, *«Dimostra…»* |
| **Wordy, encyclopedic setups:** 5-line Wikipedia-style introductions, corporate/lab-centre framing (*«In un centro prove ingegneristico…»*), academic paper citations (*«Su Science (Biele et al., 2015)…»*) | **1–3 crisp sentences** that establish only the facts needed to think, in plain, vivid everyday Italian. |
| **Bloated MCQ distractors:** 20–30 word textbook paragraphs full of technical jargon. | **Punchy, clean distractors** (short formulas or concise 4–14 word statements) targeting specific real misconceptions. |
| **Over-scaffolding / wall-of-text prompts:** Explaining every micro-step or writing dense multi-column data briefs before a simple question. | **Clean, airy prompts** that leave room for the student to think and choose their path. |
| **Generic textbook filler contexts:** *"Un commerciante vende mele..."*, *"Tizio e Caio partono da A e B..."* | **Authentic, local, contemporary, or witty contexts** (or pure, honest maths with zero fake story). |
| **Fake motivational fluff:** *"Bravissimo!"*, *"Sfida finale!"*, *"Ricorda che ce la puoi fare!"* | **Calm, respectful, dry tone.** The bonus is simply *Bonus* — intriguing on its own merits. |

---

## 9. Pre-Output Self-Check

Before finalising any test, verify every item:
- [ ] Zero bold mini-titles at the start of exercises.
- [ ] Zero impersonal imperatives (*Si determini / Si calcoli / Si assuma / Si consideri*).
- [ ] Every exercise opens cleanly in 1–3 sentences — no bloated background paragraphs.
- [ ] At least two distinct representations are tested (algebraic, graphical, tabular, verbal, dynagraph).
- [ ] Any plots/diagrams are monochrome-safe, uncluttered, compact, and carry only the labels needed to think.
- [ ] Procedural algebra is lean; conceptual reasoning and *"Motiva / Spiega"* carry real weight.
- [ ] Negations in MCQs (`non`, `falsa`) are visually emphasised; distractors are short and misconception-based.
- [ ] Includes an optional, genuinely interesting bonus exercise (unless explicitly omitted).
