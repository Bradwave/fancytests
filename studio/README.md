# fancytests Studio

Local-first, ultra-lightweight native desktop LaTeX co-editor for `fancytests.sty` 2.0 exams with conflict-free Antigravity AI collaboration, lazy PDF preview, and Git versioning.

## Requirements

- **Node.js 20+** and **Rust (`rustup`)**
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)
- **Windows:** Visual Studio C++ Build Tools (Edge WebView2 is built into Windows 10/11)
- **LaTeX (optional, for Phase 3 PDF preview & export):** TeX Live 2023+ (`MacTeX` on macOS, `TeX Live` on Windows/Linux) with `latexmk`, `pdflatex`, and `dvisvgm`
- **Antigravity CLI (`agy`, optional, for Phase 2 AI co-editing):** signed in with your personal Google account (no Gemini API key needed)

## Run Locally

```bash
cd studio
npm install
npm run tauri dev
```

To build a standalone macOS `.app`/`.dmg` or Windows `.msi`/`.exe`:

```bash
npm run tauri build
```

To preview the frontend UI in a browser without building Rust/Tauri:

```bash
npm run dev
```

## Key Shortcuts

| Shortcut (macOS / Win) | Action |
|---|---|
| `⌘E` / `Ctrl+E` | Toggle **Smart Conceal** ↔ **Raw TeX** |
| `⌘⇧S` / `Ctrl+Shift+S` | Show / hide all `\begin{solution}` blocks |
| `⌘B` / `Ctrl+B` | Toggle workspace sidebar |
| `⌘P` / `Ctrl+P` | Open / close **Lazy PDF Preview** (destroys worker & frees RAM on close) |
| `⌘K` / `Ctrl+K` | Insert `% @ai ` above current selection anchored to that exact span |
| `⌥↑` / `⌥↓` | Widen / narrow `% @ai` AST scope bracket |
| `⌘↵` / `Ctrl+Enter` | Dispatch `% @ai` comment under cursor |
| `⌘⇧↵` / `Ctrl+Shift+Enter` | Dispatch all `% @ai` draft comments in the active exam |
| `⌘Y` / `Ctrl+Y` | Accept active AI review proposal (strips `% @ai` lines atomically) |
| `Esc` | **Take Over** — immediately cancel AI and unlock active territory |
| `⌘S` / `Ctrl+S` | Save `.tex` file atomically to `sourcesDir` |

## Architecture

See [DESIGN.md](./DESIGN.md) for the full architectural specification.
