# fancytests Studio — Architectural Specification

> **Status:** Implemented v1.0 (Phases 1–4) · **Scope:** Local-first native desktop co-editor for `fancytests.sty` LaTeX exams with conflict-free Antigravity AI collaboration.

---

## 1. Goals, Non-Goals & Resource Budget

### Goals
1. **Calm, TeX-native authoring:** Edit native `.tex` files (`fancytests.sty` 2.0+) with strong cursor-aware conceal and live static validation so LaTeX compilation is only needed at the final layout stage.
2. **Conflict-free human–AI co-editing:** Author inline `% @ai` comments (no closing tags required), work concurrently in other parts of the exam or in other tabs while the AI highlights and soft-locks its active region, see full AI explanations alongside inline diffs, and merge cleanly without overwriting concurrent edits.
3. **Zero API key, zero idle tokens, zero terminal:** Drive Antigravity locally through the user's existing `agy` sign-in using the official **Agent Client Protocol (`agy acp`)** spawned invisibly by the backend (sleeping between turns and idle-reaped to 0 MB RAM), with an optional **"External `agy` (MCP-only)"** toggle in Settings for driving Studio from a plain interactive terminal.
4. **Clean workspace & Git hygiene:** Connect one or more teaching folders with strict separation between Git-tracked raw `.tex`/figure sources, untracked exported PDFs, and hidden build/AI caches.
5. **Extreme resource efficiency:** Primary target is **macOS (Apple Silicon)** with clean **Windows** compatibility.

### Hard Resource Targets (macOS Apple Silicon)

| Metric | Target | Enforcement Mechanism |
|---|---|---|
| App bundle size | **≤ 15 MB** | Tauri v2 (OS `WKWebView` / `WebView2`) + pure Rust backend (zero Node/Python runtime) |
| Cold startup | **< 200 ms** | No JS framework overhead (Vanilla TS), deferred workspace indexing |
| Idle RAM (writing, preview closed) | **55–85 MB total** (Rust + all WebKit helpers) | No React, no Typst WASM, no PDF.js loaded, `agy acp` lazy-spawned & idle-reaped |
| Idle CPU | **~0%** | Purely event-driven Rust (`notify`, IPC, blocked stdio), zero polling loops |
| PDF Preview RAM (pane open, 4 pp.) | **+45–60 MB**, **0 MB** after close | Dynamic `import()` of PDF.js; `worker.terminate()` + canvas zeroing on pane close |
| `agy` RAM when not using AI | **0 MB** | Spawn `agy acp` on first `% @ai` dispatch; reap after 5 min idle; resume via ACP `session/load` |

### Non-Goals
- No Typst compiler or Markdown-to-LaTeX transpiler (native `.tex` only; `typst/fancytests.typ` and the root static web app remain independent in this repo).
- No Electron or bundled Chromium.
- No direct disk writes by the AI to files currently open in the editor.
- No live auto-compile on every keystroke.

---

## 2. Repository & Multi-Folder Workspace Layout

### Monorepo Structure
`studio/` lives inside the `fancytests` repository so `fancytests.sty`, `AI-GUIDE.md`, `style-guides/`, conceal rules, and KaTeX macros evolve in lockstep:

```text
fancytests/
├── fancytests.sty          # LaTeX package (source of truth)
├── AI-GUIDE.md             # AI package reference (auto-loaded by Studio)
├── AGENTS.md               # Workspace AI rules
├── style-guides/           # Subject pedagogical guides & example banks
├── examples/               # Reference exams
├── index.html, app/, typst/# Standalone public web playground (untouched)
└── studio/                 # Desktop Studio application
    ├── DESIGN.md           # This specification
    ├── package.json        # Minimal build deps (Vite, TS, CodeMirror 6, Yjs, KaTeX, PDF.js)
    ├── src/                # Vanilla TypeScript frontend
    └── src-tauri/          # Pure Rust workspace (`studio-core` lib + Tauri v2 shell)
```

*(Root `.gitignore` ignores `studio/node_modules/`, `studio/dist/`, and `studio/src-tauri/target/`.)*

### Multi-Workspace Directory Model
Global app settings live in OS standard config (`~/Library/Application Support/fancytests-studio/workspaces.json` on macOS, `%APPDATA%\fancytests-studio\workspaces.json` on Windows). A user can register multiple workspaces (e.g., `2026-27 Fisica 3G`, `2026-27 Matematica 4M`) and keep tabs open across them simultaneously:

```json
{
  "fancytestsRepoPath": "/path/to/fancytests",
  "aiMode": "acp",
  "workspaces": [
    {
      "id": "ws-fisica-3g",
      "name": "3G Fisica 2026/27",
      "sourcesDir": "/Users/.../Scuola/3G-Fisica/verifiche-src",
      "exportsDir": "/Users/.../Scuola/3G-Fisica/PDF-stampabili",
      "defaultSubject": "physics",
      "extraStyleGuides": []
    }
  ]
}
```

Strict separation of concerns on disk:
1. **`sourcesDir`** *(Git-tracked)*: Clean `.tex` files and optional `figures/*.tikz` / `figures/*.svg`. Zero PDFs, zero `.aux`/`.log`, zero AI chat logs.
2. **`exportsDir`** *(untracked)*: Print-ready PDFs (`<stem>-studenti.pdf`, `<stem>-docente.pdf`, `<stem>-DSA.pdf`) and optional `<stem>.key.csv` correction sheets.
3. **`cacheDir`** (`<app-cache>/workspaces/<ws-id>/`, outside `sourcesDir`):
   - `fmt/`: precompiled `.fmt` TeX preamble binaries keyed by preamble SHA-256.
   - `build/<file-hash>/`: `latexmk` working directory (`.aux`, `.log`, `.fls`, `.synctex.gz`, generated 2-line variant wrappers, preview PDFs).
   - `figures/<sha256>.svg`: cached standalone TikZ/`ftplot` renders for inline conceal preview.
   - `threads/<file-hash>.jsonl`: archived AI comment conversations, rationales, and ACP `session_id` mappings.

---

## 3. System Architecture & Process Topology

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  FRONTEND — Vanilla TypeScript inside Tauri v2 OS WebView                    │
│                                                                              │
│  ┌──────────────┐ ┌──────────────────────────────────┐ ┌──────────────────┐  │
│  │ Sidebar      │ │ Multi-Tab Editor (CodeMirror 6)  │ │ Right Pane       │  │
│  │ • Workspaces │ │ • Folded Preamble Bar            │ │ (Collapsible)    │  │
│  │ • File tree  │ │ • Cursor-aware Smart Conceal     │ │                  │  │
│  │   (.tex)     │ │ • KaTeX viewport math + macros   │ │ [AI Drawer]      │  │
│  │ • Git status │ │ • Live gutter scope brackets     │ │ • Thread replies │  │
│  │   & history  │ │ • Soft-locked AI highlights      │ │ • Workspace chat │  │
│  │ • Exports    │ │ • Inline AI reply & diff cards   │ │ • Model/effort   │  │
│  │   shortcut   │ │ • Live lints & point totals      │ │ [Layout Preview] │  │
│  │              │ │                                  │ │ (Lazy PDF.js +   │  │
│  │              │ │   Bound via Yjs (Y.Text)         │ │  SyncTeX +       │  │
│  └──────────────┘ └───────────────┬──────────────────┘ │  Stu/Tchr/DSA)   │  │
└───────────────────────────────────┼────────────────────┴──────────────────┘  │
                                    │ Tauri v2 IPC (binary Yjs updates + JSON commands/events)
┌───────────────────────────────────▼──────────────────────────────────────────┐
│  BACKEND — Pure Rust Binary (`studio-core` crate + Tauri v2 shell)           │
│                                                                              │
│  1. Document & Concurrency Core (`yrs`)                                      │
│     • Authoritative Y.Doc per open file; flushes clean UTF-8 to sourcesDir   │
│     • RelativePosition anchor registry, LockTable, human-edit delta tracker  │
│  2. Incremental `fancytests` LaTeX Parser                                    │
│     • Parses preamble, header, exercises, items, choices, solutions, figures │
│     • Computes live totals (Full/DSA/Bonus) + static lints + % @ai scopes    │
│  3. On-Demand LaTeX & Figure Compiler                                        │
│     • Variant wrappers (\PassOptionsToPackage), TEXINPUTS, .fmt cache        │
│     • Single-figure TikZ/ftplot → dvisvgm SVG cache + SyncTeX parser         │
│     • Batch PDF exporter → exportsDir                                        │
│  4. Git Service (`git2`)                                                     │
│     • Scoped strictly to sourcesDir: status, diffs, commits, history, revert │
│  5. AI Orchestrator + Embedded Editor-Bridge MCP Server                      │
│     • Primary: Official ACP v1 client (`agy acp --process-per-session`),     │
│       lazy-spawned & 5-min idle-reaped, native cancel/steer/model pickers    │
│     • Optional Toggle: External terminal `agy` (MCP-only mode, zero wrapping)│
│     • Localhost Streamable HTTP MCP server (127.0.0.1:<ephemeral>, bearer    │
│       token) exposing scoped editor tools so `agy` never edits open files    │
│       directly on disk                                                       │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Why Pure Rust Backend + Vanilla TS Frontend?
- **Single binary, zero secondary runtimes:** No Node.js or Python child processes sitting in memory alongside the app.
- **`yrs` ↔ `y-codemirror` native binary sync:** `yrs` is the official Rust implementation of Yjs — binary update vectors (`Uint8Array`) cross Tauri IPC directly with zero JSON serialization overhead on keystrokes.
- **No React reconciliation tax:** Editor state lives inside CodeMirror 6's immutable `EditorState` and lightweight custom DOM components for sidebar/tabs/drawers.

---

## 4. `fancytests.sty` Incremental Parser & Document AST

The parser runs in Rust (or shared TS/Rust; Rust preferred so both the editor and the MCP server see identical block IDs) and parses any `fancytests.sty` document in <2 ms.

### Supported Document Patterns
Must handle **both** real authoring patterns found in [`examples/`](../examples):
1. **Single-copy:** `\begin{document}` → `\testheader[...]` → exercises → `\finalscore` → `\end{document}` (e.g., [`02-verifica-fisica.tex`](../examples/02-verifica-fisica.tex)).
2. **Multi-copy macro wrapper:** `\newcommand{\verifica}{% \testheader[...] ... \finalscore }` + `\copies[seed=...]{N}{\verifica}` (e.g., [`01-verifica-matematica.tex`](../examples/01-verifica-matematica.tex)).

### AST Node Model & Stable Block IDs

```rust
pub struct DocumentAst {
    pub preamble: PreambleSpan,         // \documentclass .. \begin{document} (plus \newcommand{\verifica} wrapper)
    pub setup: TestSetupMeta,           // Parsed keys from \usepackage[...]{fancytests}, \testsetup{...}, \testheader[...], \copies[...]{n}
    pub preamble_styles_hash: String,   // SHA-256 of preamble + \pgfplotsset/\tikzset/\sisetup for .fmt & figure cache
    pub blocks: Vec<BlockNode>,         // Top-level ordered exercises / bonus / standalone figures / footer
    pub ai_comments: Vec<AiComment>,    // Parsed `% @ai` lines with inferred target BlockId
    pub totals: ScoreSummary,           // { full_pts, reduced_pts, bonus_pts, item_count }
    pub diagnostics: Vec<Diagnostic>,   // Live static lints
}

pub enum BlockKind {
    Preamble,
    Header,                             // \testheader[...]
    Exercise { index: usize, bonus: bool, diff: Option<u8>, title: Option<String>, motivation: Option<u8>, explicit_pts: Option<f64> },
    Parts { cols: u8, stretch: Option<f64>, shuffle: bool },
    Item { letter: char, pts: Option<f64>, diff: Option<u8>, noreduced: bool, motivation: Option<u8> },
    Choices { cols: u8, shuffle: bool },
    Choice { correct: bool, fixed: bool, condition: Option<String> }, // \correct[if=...] / \choice[fixed]
    Solution,                           // \begin{solution}...\end{solution}
    Figure { kind: FigureKind },        // figure={...} option, \begin{ftplot}, \begin{tikzpicture}, or minipage figure
    Footer,                             // \answergrid, \finalscore
}
```

Each node carries `{ id: BlockId, byte_range: Range<usize>, children: Vec<BlockNode> }`, where `BlockId` is a human- and AI-readable structural path (e.g., `ex-2`, `ex-2.item-3`, `ex-2.item-3.figure`, `ex-2.item-3.solution`, `bonus-1`). Internally, active locks and comments convert `byte_range` into **`yrs` `StickyIndex` / `Y.RelativePosition`** so IDs never drift during edits.

### Live Static Diagnostics (Zero TeX Compilation Needed)
Computed on every debounced AST update (~50 ms):
- **Score integrity:** Sums `\itemx[pts=...]`, `\exercisescore[n]`, and `\bonusexercisescore[n]` separately for **Full**, **DSA (`noreduced` excluded)**, and **Bonus**; flags `pts=0,5` (Italian decimal comma inside key-value).
- **MCQ validation:** Flags `choices` with 0 `\correct`, >1 unconditional `\correct`, or duplicate choice strings.
- **Randomization safety:** Evaluates `\randint[v]{min}{max}` + `\inteval{...}` / `\fpeval{...}` across the full integer domain of `v` and warns if any drawn value produces colliding choice answers (the exact failure mode documented in [`AI-GUIDE.md`](../AI-GUIDE.md)).
- **Syntax gotchas:** Flags `\item` used instead of `\itemx` inside `parts`, unclosed `\begin{...}`, `\verb` inside `parts`, or `\newpage` inside `\copies`.

---

## 5. Editor & Smart Conceal Specification (CodeMirror 6)

The editor operates in **Live Conceal Mode** by default, with a single-keystroke **`Cmd+E`** toggle to **Raw TeX Mode** and **`Cmd+Shift+S`** to fold/unfold all `\begin{solution}` blocks (instant Student vs. Teacher reading view).

### Core Rule: Cursor-Aware Reveal
Any conceal decoration covering a line or inline expression **immediately disables itself** when the user's cursor or selection intersects that span, revealing exact raw `.tex`. Leaving the span restores the concealed view with zero layout jump on adjacent lines.

### Folded Preamble Bar
Lines from `\documentclass` through `\begin{document}` (and `\newcommand{\verifica}{%` if present) collapse into a single interactive header strip above line 1:
- Displays editable chips: **Class** (`3G`), **Subject** (`Fisica` / `Matematica`), **Date**, **Title**, **Copies** (`1..30`), **Labels** (`letters` / `boxed` / `box`), **DSA**, **MCQ Grid**, plus read-only live counters: **`18 pt · DSA 14 pt · Bonus +1`**.
- Editing a chip applies a surgical Yjs edit to the corresponding key in `\testsetup{...}`, `\testheader[...]`, or `\copies{...}` without disturbing comments or custom `\pgfplotsset` rules.
- Clicking **`Preamble ▸`** unfolds the raw preamble in place.

### Conceal Mapping Table

| Raw `.tex` construct | Concealed rendering (cursor away) |
|---|---|
| `\exercise[diff=2, title={...}] Text` | Bold numbered heading **`2.`** (+ title & `★★` chip if set) + clean prose |
| `\bonusexercise Text` | Distinct **`Bonus`** heading pill + clean prose |
| `\begin{parts}[cols=2]` / `\end{parts}` | Subtle left accent rail + muted `2 cols` badge; hides `\begin`/`\end` lines |
| `\itemx[pts=1.5, diff=2, noreduced, motivation=2]` | Auto-lettered **`b)`** + muted inline pills: `1.5 pt` · `★★` · `no DSA` · `2 lines` |
| `\begin{choices}` + `\correct` / `\choice` / `\choice[fixed]` | Clean aligned option list (`●` green, `○` neutral, `○🔒` fixed); hides `\begin`/`\end` |
| `\begin{solution} ... \end{solution}` | Soft tinted indented callout card (`Soluzione`); globally collapsible via `Cmd+Shift+S` |
| `\tbf{...}`, `\tit{...}`, `\red{...}`, `\highlight{...}` | Native bold, italic, subject accent color (blue for math, green for physics), soft highlight |
| `$...$` and `\[...\]` | Inline / display **KaTeX** rendered only for visible viewport ranges (`ViewPlugin` viewport iteration) |
| `\randint[n]{4}{7}`, `\useval{n}`, `\inteval{...}`, `\fpeval{...}` | Subtle dotted underline showing sample value (e.g., `n=5`, `→ 13`) with hover tooltip showing full range |
| `figure={...}`, `\begin{ftplot}`, `\begin{tikzpicture}` | Compact collapsible card (`[ftplot: f(x)=2^x-2]` or `[TikZ · 14 lines]`) + **`Preview`** button |
| `\answergrid`, `\finalscore[style=table]` | Subtle horizontal divider pill (`Answer Grid`, `Final Score · Table`) |

### Custom KaTeX Macro Registry (Aligned with `fancytests.sty`)
Registered once at KaTeX init so math renders identically to `fancytests.sty`:
- Sets & operators: `\spN` → `\mathbb{N}`, `\spZ` → `\mathbb{Z}`, `\spQ` → `\mathbb{Q}`, `\spR` → `\mathbb{R}`, `\spC` → `\mathbb{C}`, `\sen` → `\operatorname{sen}`, `\tg` → `\operatorname{tg}`, `\cotg` → `\operatorname{cotg}`, `\arcsen` → `\operatorname{arcsen}`, `\arctg` → `\operatorname{arctg}`, `\Dom` → `\operatorname{Dom}`, `\Ima` → `\operatorname{Ima}`.
- Vectors & delimiters: `\vb{#1}` → `\vec{\boldsymbol{#1}}`, `\vect{#1}` → `\overrightarrow{#1}`, `\abs{#1}` → `\left|#1\right|`, `\norm{#1}` → `\left\|#1\right\|`, `\eqdef`, `\eqq`, `\lesq` → `\leqslant`, `\gesq` → `\geqslant`.
- Units (`siunitx` & `fancytests` helpers): Lightweight pre-processor before KaTeX translating `\qty{val}{unit}`, `\num{val}`, `\unit{unit}`, `\unm{u}`, `\sunm{a}{b}` into proper KaTeX upright `\mathrm` units, scientific notation (`3.2 \cdot 10^{5}`), and `\degreeCelsius` → `^\circ\mathrm{C}`.

### On-Demand Single-Figure Inline Preview
Because real exams define custom styles in the preamble (e.g., `\pgfplotsset{quiz/.style={...}}` in [`01-verifica-matematica.tex`](../examples/01-verifica-matematica.tex)):
1. Clicking **Preview** on any `ftplot` / `tikzpicture` card hashes `sha256(preamble_styles_hash + figure_tex)`.
2. On cache hit → loads `<cacheDir>/figures/<hash>.svg` instantaneously (<5 ms) and renders it inline inside the card.
3. On cache miss → Rust writes a minimal `standalone` wrapper importing `fancytests.sty` + the file's preamble style declarations (`\pgfplotsset`, `\tikzset`, `\sisetup`, `\definecolor`), runs `pdflatex` (using the cached `.fmt` if available) → `dvisvgm --no-fonts` (or PDF-to-SVG), saves to cache, and streams the SVG to the card (~0.4–0.8 s once).

---

## 6. Conflict-Free Human–AI Co-Editing Protocol

### Theoretical & Systems Foundation
This protocol combines four established principles from CSCW/HCI and distributed text editing:
1. **Workspace Awareness & Writing Territory** *(Gutwin & Greenberg 2002; Larsen-Ledet & Korsgaard 2019)*: Visible territory highlights let the author immediately know what the AI owns and edit elsewhere freely.
2. **Anchored Comment Delegation + Staged Review** *(Lehmann, Shauchenka & Buschek 2025, `arXiv:2509.11826`; Ink & Switch — Peritext / Upwelling / Patchwork)*: AI proposals attach to the anchored passage with full rationale and inline diffs rather than silently mutating prose.
3. **Concurrent Intervention & Attribution Awareness** *(Son, Lee, Kim et al. 2026, `arXiv:2603.02050` — Cleo)*: Users intervene or work concurrently in ~32% of turns; the system MUST separate human edits from AI edits, feed human deltas to the agent so it never reverts concurrent human work, and allow instant mid-flight takeover.
4. **CRDT Relative Anchoring (`Y.RelativePosition`) + Origin-Isolated Undo** *(Yjs / `yrs`)*: Locks and patches anchor to character IDs, never line numbers, and `Cmd+Z` only undoes human transactions (`origin = 'human'`).

### A. Automated Inline `% @ai` Comment Syntax & Scoping
You write normal LaTeX comments prefixed with `@ai` — **closing comments are optional** (automatic AST scoping handles the 95% case, while an explicit closing comment is supported whenever you want a persistent, arbitrary multi-block boundary):

```latex
% Default (no closing comment needed — auto-scoped by AST):
% @ai change the setting from an inclined plane to a ski lift and recheck the forces
\itemx[pts=1, diff=1, figure={...}]

% Optional explicit span (useful for arbitrary multi-item ranges or portable drafts):
% @ai { rewrite both items using energy conservation instead of kinematics
\itemx[pts=1.5] ...
\itemx[pts=1.5] ...
% @ai }
```

- **Plain `%` comments** (without `@ai`) are ignored by the AI and never removed.
- **Deterministic AST Auto-Scoping (default, no closing tag):** As soon as you type `% @ai`, the editor highlights the inferred target span with a **dashed vertical bracket in the gutter**:
  1. Inside `\begin{solution}` → scopes to that `solution` (parent `itemx` if prompt implies changing data/question).
  2. Inside `figure={...}`, `tikzpicture`, or `ftplot` → scopes to that `figure`.
  3. Inside an `\itemx` (or directly on the line immediately before an `\itemx` inside `parts`) → scopes to that **`\itemx`** (statement + figure + choices + solution).
  4. Immediately above `\exercise` / `\bonusexercise` (or inside its intro before `parts`) → scopes to the **entire `\exercise`**.
  5. Above the first `\exercise` → scopes to the **whole document**.
- **Three ways to set a custom multi-block scope (use whichever fits the moment):**
  - **`Alt+↑` / `Alt+↓`** while cursor is on the `% @ai` line widens/narrows the gutter bracket across AST levels or sibling items (e.g., `item 2b` → `Exercise 2` → `Exercises 2–3`), tracked via `Y.RelativePosition` without modifying the `.tex` file.
  - **Selection shortcut (`Cmd+K`):** Highlight any arbitrary lines → press `Cmd+K` → inserts `% @ai ` above the selection, pre-anchored to that exact `Y.RelativePosition` span.
  - **Optional closing comment (`% @ai { ...` / `% @ai }`):** Explicitly wraps any arbitrary span directly in the `.tex` file. Because both markers are valid LaTeX comments, the span survives closing/reopening the file, Git sync across machines, or editing in another tool. Guardrails: flat/non-nested only; an unclosed `% @ai {` shows a soft gutter warning and falls back to the enclosing AST block rather than locking the rest of the file. On **Accept**, Studio automatically removes *both* the opening and closing `% @ai` lines.
- **Explicit Dispatch (Never Fires on Typing Pause):**
  - `% @ai ...` stays in `DRAFT` state (muted cyan) while you write.
  - **`Cmd+Enter`** dispatches the comment under cursor; **`Cmd+Shift+Enter`** dispatches all `DRAFT` comments across the file.

### B. 4-State Territory State Machine & Multi-Turn Follow-Up Loop

```text
  [DRAFT] ──(Cmd+Enter)──▶ [QUEUED / CLAIMING] ──(claim_region)──▶ [AI_WORKING]
                                                                         │
      ┌───────────────────(User clicks "Take Over" / Esc)────────────────┤
      ▼                                                                  ▼ (propose_edit / reply)
  [ABORTED] (lock cleared, user keeps typing)                      [REVIEW_READY]
                                                                    │     │     │
                                       (Accept)─────────────────────┘     │     └─(Reject)──▶ [DISCARDED]
                                          ▼                               ▼ (Follow up / tune)
                                     [RESOLVED]                     [AI_WORKING]
                       (Yjs patch applied, % @ai line(s) removed,   (same thread & lock;
                        thread archived to .studio-cache)            revises diff v1 → v2)
```

1. **`AI_WORKING` (Soft-Lock Protection):**
   - CodeMirror renders an **amber translucent highlight** over the locked `Y.RelativePosition` span plus a compact status chip (`AI editing 2b · Thinking... · Take Over`).
   - An `EditorState.transactionFilter` intercepts human edits overlapping a locked span: instead of corrupting the edit or hard-freezing the editor, it prevents accidental keystrokes and shows an inline toast: *"AI is working on Exercise 2b — press `Esc` or click Take Over to cancel AI and edit here."*
   - Every other region of the file (and every other open tab) remains **100% fluid and editable**.
2. **`REVIEW_READY` (Non-Polluting Inline Card, Multi-Turn Tuning & Diff):**
   - Directly beneath the `% @ai` line, CodeMirror mounts a **UI-only `Decoration.widget`** (never serialized to the `.tex` file):
     - Displays the **AI's full text response** (math verification, difficulty check, warnings, questions).
     - Displays an **inline red/green hunk diff** anchored to the live `Y.RelativePosition` span (if the user edited above it while waiting, the diff still aligns cleanly!).
     - Actions: **`[Accept]`** (`Cmd+Y`), **`[Follow up]`** (`R`), **`[Edit & Accept]`**, **`[Reject]`** (`Cmd+Backspace`).
   - **Multi-turn refinement (`[Follow up]`):** Clicking **`[Follow up]`** opens a compact reply input right inside that inline card so you can send additional tuning requests (*"Keep the ski lift, but lower the angle to 25° and make distractor C target the $\sin/\cos$ swap"*). The card transitions back to `AI_WORKING` on the **same locked range and warm `agy` thread**, produces an updated proposal (`v1` / `v2` stepper so you can compare revisions), and repeats as many turns as you like — keeping your `.tex` file completely uncluttered during back-and-forth tuning. Question-only `% @ai` comments also work seamlessly: the AI replies via `reply_in_thread` without locking, and a follow-up like *"Go ahead and simplify item c"* promotes the thread to an edit proposal.
   - On **`Accept`**: Rust applies the replacement as a single Yjs transaction tagged `origin = "ai:<task_id>"` and strips the resolved `% @ai` line (and closing `% @ai }` if used). A single "Revert AI edit" action can undo it atomically later, while `Cmd+Z` stays strictly isolated to `'human'` edits.

### C. Conflict & Edge-Case Matrix

| Edge Case | Deterministic Handling |
|---|---|
| User edits Exercise 1 while AI edits Exercise 3 | `Y.RelativePosition` automatically maps Exercise 3's lock & patch bounds; zero drift, clean apply. |
| User edits Exercise 3 *after* AI proposed a diff, before clicking Accept | Proposed diff marks itself **"Stale (region modified)"**; offers 1-click **"Rebase via AI"** or side-by-side manual merge — never blindly overwrites user edits. |
| Two `% @ai` comments dispatched whose scopes overlap | LockTable queues the second task until the first resolves or is rejected (never two concurrent locks on overlapping ranges). |
| AI wants to touch an additional block (e.g., updating a cross-reference or `\finalscore`) | AI calls `claim_region` for the additional block; if unlocked, it acquires a secondary amber lock; if user is actively typing there (edited in last 3 s), `claim_region` returns `BUSY_USER_ACTIVE` so the AI asks/waits instead of stealing cursor focus. |
| User clicks **Take Over** mid-flight | Backend marks task `ABORTED`, immediately unlocks range, drops late `propose_edit` calls for that `task_id`, and notifies the agent on its next turn that the user took over manually. |
| `agy` process crashes or exits unexpectedly | All active locks immediately release with an error banner in the inline card + **`[Retry]`** button; user work is completely untouched. |

### D. `agy acp` Client, External Terminal Mode & Editor-Bridge MCP Server

#### Two Clean Modes (Both 100% ToS-Compliant, Zero API Key, Zero Idle RAM)
- **Authentication & Billing:** Reuses your existing Antigravity CLI login (one-time interactive `agy` sign-in with your paid personal Google AI Pro account — **no Gemini API key and no extra cost** within your 5-hour and weekly quotas, with AI credit overages off). Per Antigravity's official FAQ, running the unmodified `agy` harness via its supported interfaces — explicitly including **Agent Client Protocol (`agy acp`)** and **MCP servers/rules** — is permitted for your own account.
- **Mode 1 — Official `agy acp` (Default, Zero Terminal):**
  - Studio acts as a standard **ACP v1 JSON-RPC client** (the same first-party protocol used by Zed, JetBrains IDEs, Android Studio, and Xcode), launching unmodified `agy acp --process-per-session --add-dir <fancytestsRepoPath>` with `cwd = <cacheDir>/agy-session/` (keeping `sourcesDir` untouched).
  - **Session-Scoped MCP:** Registers Studio's embedded local Streamable HTTP MCP server (`http://127.0.0.1:<ephemeral_port>/mcp`, `Authorization: Bearer <session_token>`) directly via ACP's editor-configured MCP capability — no temporary edits to `~/.gemini/config/mcp_config.json` or `sourcesDir`.
  - **Native ACP Capabilities:** Model & thinking-level pickers (`model`, `thought_level`), native `/usage` quota queries (0 model tokens), native mid-turn **steering**, native **`session/cancel`** for instant **Take Over**, and **`session/load`** to resume after idle reaping.
  - **Lazy Spawn & Idle Reap:** Starts on the first dispatched `% @ai` comment (0 MB RAM until then). After **5 minutes** idle, Studio closes the ACP process (**0 MB RAM**) and saves `session_id` in `<cacheDir>/threads/<file-hash>.jsonl` for instant resume via `session/load`.
- **Mode 2 — External `agy` in Terminal (Optional "MCP-Only" Toggle in Settings):**
  - Studio never spawns `agy` at all; it only runs the local `studio-bridge` MCP server (which you register once in `~/.gemini/config/mcp_config.json`).
  - You run normal interactive `agy` in Terminal.app (or the Antigravity App). Pressing `Cmd+Enter` on a `% @ai` comment marks it `QUEUED` and copies a one-line trigger; telling `agy` *"process pending comments"* still triggers `claim_region` (amber soft-lock) and `propose_edit` (inline diff card) inside Studio identically!

#### Turn Bootstrap & Attribution Hygiene
- **First turn of a file:** Concise context referencing `AI-GUIDE.md`, the subject-matched style guide (`style-guides/physics-style-it.md` + `physics-examples.md` or math equivalents, auto-detected from `subject=physics|math`), and the file's AST outline.
- **Follow-up turns:** Send only the **human-edit delta** since the last turn (Cleo attribution awareness), the dispatched `% @ai` comment, and its inferred `BlockId`.

#### Editor-Bridge MCP Tools (5 Scoped Tools)
Permissions are scoped to `mcp(studio-bridge/*)` plus read-only access to `fancytests` style guides/docs — with **no** write permission to `sourcesDir`, guaranteeing at the policy layer that `agy` cannot clobber an open `.tex` file directly on disk:

| Tool | Input | Output / Effect |
|---|---|---|
| `read_document` | `{ file_id, block_id? }` | Returns live Yjs text (whole doc with `BlockId` markers, or a specific block) + AST metadata, queued comments & score totals. |
| `get_recent_user_edits` | `{ file_id, since_rev }` | Returns compact unified diff of human edits since the agent's last observation (*Cleo attribution awareness*). |
| `claim_region` | `{ task_id, file_id, block_id, start_quote?, end_quote? }` | Resolves anchor to `Y.RelativePosition`, acquires soft-lock in `LockTable`, emits `lock_acquired` to UI. Returns `{ lock_id, current_text }` or `{ status: "BUSY_USER_ACTIVE" }`. |
| `propose_edit` | `{ task_id, lock_id, replacement_tex, explanation, warnings? }` | Validates `lock_id` & `task_id` are still active, computes diff against locked range, transitions UI to `REVIEW_READY` with inline card + diff. |
| `reply_in_thread` | `{ task_id, message, needs_user_input? }` | Streams/posts conversational reply in the inline comment widget and AI Drawer without proposing a text diff (used for math checks, questions, or clarifications). |

---

## 7. On-Demand LaTeX Compilation, Lazy PDF Preview & Batch Export

### Non-Destructive Variant Compilation
Studio **never mutates your `.tex` file** to switch between Student, Teacher, and DSA versions. Instead, Rust writes a 2-line wrapper in `<cacheDir>/build/<file-hash>/<variant>.tex`:

```latex
% Teacher variant wrapper (example)
\PassOptionsToPackage{answers}{fancytests}
\input{/absolute/path/to/sourcesDir/verifica}
```

*(Student = empty options; Teacher = `answers`; DSA = `reduced`; Teacher-DSA = `answers,reduced`.)*

Rust invokes `latexmk -pdf -synctex=1 -interaction=nonstopmode -outdir=<buildDir>` with:
- `TEXINPUTS="<sourcesDir>:<fancytestsRepoPath>:"` so `fancytests.sty` and relative `figures/` resolve automatically without copying `.sty` into every folder.
- Log scanner parsing `Package fancytests Warning` and TeX errors directly into clickable diagnostics in the editor.

### Precompiled Preamble Format (`.fmt`) Cache
To make final layout tweaks snappy (~0.3–0.6 s instead of 3–4 s):
- When a file uses a standard `fancytests` preamble, Rust hashes the preamble (`preamble_styles_hash`) + variant option and runs `pdflatex -ini` once to dump `<cacheDir>/fmt/<hash>-<variant>.fmt`.
- Subsequent preview builds compile against the cached `.fmt` format. If any custom package is incompatible with `.fmt` dumping (e.g., certain `lualatex` or dynamic preamble macros), Studio records that hash as `no_fmt` and silently falls back to standard `latexmk`.

### Lazy In-App PDF Preview (`Cmd+B`)
- **Closed (default while writing):** PDF.js is not imported; **0 MB RAM, 0% CPU**.
- **Opened:** Dynamically imports PDF.js, spawns one Web Worker, renders the compiled preview PDF from `<buildDir>`, preserves exact scroll offset across recompiles, and provides:
  - Version switcher: **`Student`** | **`Teacher`** | **`DSA`**
  - **Bidirectional SyncTeX:** Rust parses `.synctex.gz` (using `synctex` CLI or lightweight Rust SyncTeX parser) so clicking any question in the PDF jumps to that exact line in CodeMirror, and `Cmd+Click` in the editor highlights the corresponding box on the PDF page.
  - **"Open in Preview / Skim"** button for multi-monitor workflows.
- **Closed again:** Explicitly calls `pdfDoc.destroy()`, `worker.terminate()`, and clears canvas dimensions (`width = height = 0`) so WebKit releases bitmap RAM immediately.

### One-Click Batch Export → `exportsDir`
A single **Export** action compiles the selected variants (default: Student, Teacher, DSA; configurable per workspace) with full 2-pass `latexmk` into `<buildDir>`, then atomically copies only the finished outputs to `exportsDir`:
- `<stem>-studenti.pdf`
- `<stem>-docente.pdf`
- `<stem>-DSA.pdf`
- `<stem>.key.csv` *(if generated by `fancytests`)*

`sourcesDir` stays 100% untouched.

---

## 8. Git Integration (Scoped to `sourcesDir`)

Powered natively in Rust via the `git2` crate, operating exclusively on `sourcesDir`:
- **Automatic hygiene check:** When registering a workspace, offers to initialize Git and ensure `*.pdf`, `*.aux`, `*.log`, `*.synctex.gz`, `*.key.csv` are in `sourcesDir/.gitignore`.
- **Minimalist Git Drawer:**
  - Modified/untracked indicators in the file tree.
  - Clean inline/split diff against `HEAD` (using CodeMirror's `@codemirror/merge`).
  - **1-click Snapshot / Commit** with pre-commit soft warning if any unresolved `% @ai` comments remain in staged files.
  - **File Timeline:** Browse past commits of the active `.tex` file and inspect/restore any exercise or full revision safely.

---

## 9. Planned `studio/` Directory Layout

```text
studio/
├── DESIGN.md
├── package.json
├── vite.config.ts
├── tsconfig.json
├── index.html
├── src/
│   ├── main.ts                     # App bootstrap, layout, keyboard shortcuts
│   ├── ipc.ts                      # Typed Tauri IPC + event bus
│   ├── editor/
│   │   ├── cm-setup.ts             # CodeMirror 6 assembly + Yjs binding + origin-isolated undo
│   │   ├── conceal-plugin.ts       # Cursor-aware fancytests conceal decorations
│   │   ├── katex-macros.ts         # fancytests.sty + siunitx KaTeX macro layer
│   │   ├── preamble-bar.ts         # Folded interactive header/metadata bar
│   │   ├── ai-comments.ts          # % @ai draft detection, gutter scope brackets, Alt+Up/Down
│   │   ├── territory-lock.ts       # Soft-lock transactionFilter + amber territory decorations
│   │   └── inline-review.ts        # UI-only AI reply & inline hunk diff widget
│   ├── panels/
│   │   ├── sidebar.ts              # Multi-workspace tree + Git status
│   │   ├── git-drawer.ts           # Diff view, commit box, history timeline
│   │   ├── ai-drawer.ts            # Streaming threads + workspace chat
│   │   └── pdf-preview.ts          # Dynamically imported lazy PDF.js + SyncTeX + Export
│   └── styles/                     # Minimal CSS tokens (light/dark, zero CSS framework)
└── src-tauri/
    ├── Cargo.toml                  # Cargo workspace (`studio-core` + `fancytests-studio` Tauri shell)
    ├── tauri.conf.json
    ├── crates/
    │   └── studio-core/            # Pure Rust domain library (zero GUI/WebKit deps, fast unit tests)
    │       ├── Cargo.toml
    │       └── src/
    │           ├── lib.rs
    │           ├── workspace.rs    # Multi-workspace config & file listing/CRUD
    │           ├── doc_store.rs    # `yrs` document authority, binary sync, disk flush, delta tracker
    │           └── parser/
    │               ├── mod.rs
    │               ├── latex_ast.rs# Incremental fancytests.sty structural parser
    │               ├── scores.rs   # Live Full/DSA/Bonus score & \randint collision linter
    │               └── scope.rs    # Deterministic `% @ai` AST & `% @ai { ... }` scope resolver
    └── src/
        ├── main.rs                 # Tauri v2 entry point
        ├── lib.rs                  # IPC commands, file watcher (`notify`), menu wiring
        ├── locks.rs                # LockTable, Y.RelativePosition anchor mapping, task FSM (Phase 2)
        ├── ai/                     # Phase 2
        │   ├── acp_client.rs       # Lazy-spawn / 5-min idle-reap `agy acp` JSON-RPC client
        │   ├── context.rs          # Subject detection & style-guide prompt bootstrap
        │   └── mcp_server.rs       # Localhost Streamable HTTP Editor-Bridge MCP server
        ├── compiler/               # Phase 3
        │   ├── latex.rs            # Variant wrappers, .fmt preamble cache, latexmk, batch export
        │   ├── figure_cache.rs     # Standalone TikZ/ftplot → content-hashed SVG cache
        │   └── synctex.rs          # Bidirectional source ↔ PDF coordinate lookup
        └── git.rs                  # `git2` status, diff, commit, history (Phase 4)
```

---

## 10. Phased Implementation Roadmap & Verification Gates

Every phase ships a usable vertical slice and must pass a **macOS Activity Monitor / memory gate** before moving on:

### Phase 1 — Core Native Editor & Smart Conceal *(No AI, No PDF yet)*
- **Deliverables:** Tauri v2 shell, multi-workspace config (`sourcesDir`/`exportsDir`), multi-tab CodeMirror 6 + `yrs` doc store, Rust `studio-core` `fancytests` AST parser, Folded Preamble Bar, cursor-aware Smart Conceal + KaTeX macros + live point totals + static quiz/`\randint` diagnostics + `% @ai` draft scope preview.
- **Gate:** Open [`examples/01-verifica-matematica.tex`](../examples/01-verifica-matematica.tex) and [`examples/02-verifica-fisica.tex`](../examples/02-verifica-fisica.tex) simultaneously; verify **total RAM ≤ 85 MB**, **idle CPU < 0.5%**, zero conceal cursor bugs.

### Phase 2 — Conflict-Free AI Co-Editing (`% @ai` + `agy acp` + MCP)
- **Deliverables:** Automated `% @ai` AST scoping + optional `% @ai { ... % @ai }` + live gutter scope brackets + `Alt+↑`/`Alt+↓` + `Cmd+K`, `LockTable` + CM6 soft-lock `transactionFilter` + Take Over, embedded Editor-Bridge MCP server, lazy-spawn/idle-reap `agy acp` client + external terminal MCP-only toggle, inline AI reply + diff review cards (`Accept`/`Follow up`/`Reject`), collapsible AI Drawer, origin-isolated undo (`Cmd+Z`).
- **Gate:** Dispatch `% @ai` on Exercise 2 while continuously typing in Exercise 1 and Exercise 4; verify zero offset drift, zero clobbered edits, `Cmd+Z` isolates human edits, `agy acp` reaps cleanly to **0 MB** after idle timeout and resumes via `session/load`.

### Phase 3 — On-Demand Compilation, Inline Figure Preview & Lazy PDF
- **Deliverables:** Non-destructive variant wrappers (`Student`/`Teacher`/`DSA`), `.fmt` preamble cache, single-figure TikZ/`ftplot` → cached SVG inline preview, lazy PDF.js split pane with SyncTeX + "Open externally", 1-click batch export to `exportsDir`.
- **Gate:** Confirm **0 MB PDF RAM** before opening preview and full memory drop after closing preview; verify `.fmt` incremental compile < 0.8 s on both example exams; verify `sourcesDir` has zero stray build files.

### Phase 4 — Git Integration & Polish
- **Deliverables:** `git2` sidebar status, visual diff against `HEAD`, 1-click snapshot commit with unresolved `% @ai` guard, per-file commit history/restore, Windows verification pass, macOS `.dmg` & Windows `.msi` bundle configuration.
- **Gate:** End-to-end authoring of a real 1-hour exam from blank file to Git commit + exported Student/Teacher/DSA PDFs with zero terminal usage.
