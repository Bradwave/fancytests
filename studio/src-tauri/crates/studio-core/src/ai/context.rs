use crate::parser::{BlockKind, BlockNode, DocumentAst};
use crate::workspace::{StudioConfig, WorkspaceConfig};
use std::path::PathBuf;

/// Collect subject-matched style guide and reference paths for the active file.
pub fn resolve_reference_docs(
    config: &StudioConfig,
    workspace: Option<&WorkspaceConfig>,
    subject: &str,
) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let is_physics = subject.eq_ignore_ascii_case("physics");
    if let Some(repo) = &config.fancytests_repo_path {
        let guide = repo.join("AI-GUIDE.md");
        if guide.is_file() {
            out.push(guide);
        }
        let sg = repo.join("style-guides");
        let candidates = if is_physics {
            ["physics-style-it.md", "physics-examples.md"]
        } else {
            ["math-style-it.md", "math-examples.md"]
        };
        for name in candidates {
            let p = sg.join(name);
            if p.is_file() {
                out.push(p);
            }
        }
    }
    if let Some(ws) = workspace {
        for extra in &ws.extra_style_guides {
            if extra.is_file() && !out.contains(extra) {
                out.push(extra.clone());
            }
        }
    }
    out
}

/// Render a compact AST outline (`BlockId` + line range + summary) so the AI can address blocks precisely.
pub fn format_ast_outline(ast: &DocumentAst) -> String {
    let mut lines = Vec::new();
    lines.push(format!(
        "Subject: {} | Class: {} | Title: {} | Totals: Full {} pt, DSA {} pt, Bonus +{} pt ({} ex, {} items)",
        ast.setup.subject,
        ast.setup.class_name.as_deref().unwrap_or("—"),
        ast.setup.title.as_deref().unwrap_or("—"),
        ast.totals.full_pts,
        ast.totals.reduced_pts,
        ast.totals.bonus_pts,
        ast.totals.exercise_count,
        ast.totals.item_count
    ));
    fn walk(nodes: &[BlockNode], depth: usize, out: &mut Vec<String>) {
        let pad = "  ".repeat(depth);
        for n in nodes {
            let desc = match &n.kind {
                BlockKind::Exercise { index, bonus, title, diff, .. } => format!(
                    "{}{} (L{}-L{}){}{}",
                    if *bonus { "Bonus " } else { "Exercise " },
                    index,
                    n.span.start_line,
                    n.span.end_line,
                    title.as_deref().map(|t| format!(" \"{t}\"")).unwrap_or_default(),
                    diff.map(|d| format!(" [diff={d}]")).unwrap_or_default()
                ),
                BlockKind::Item { letter, pts, diff, noreduced, .. } => format!(
                    "Item {}) (L{}-L{}){}{}{}",
                    letter,
                    n.span.start_line,
                    n.span.end_line,
                    pts.map(|p| format!(" [{p} pt]")).unwrap_or_default(),
                    diff.map(|d| format!(" [diff={d}]")).unwrap_or_default(),
                    if *noreduced { " [noreduced]" } else { "" }
                ),
                BlockKind::Parts { cols, .. } => format!("Parts [cols={cols}] (L{}-L{})", n.span.start_line, n.span.end_line),
                BlockKind::Choices { cols, .. } => format!("Choices [cols={cols}] (L{}-L{})", n.span.start_line, n.span.end_line),
                BlockKind::Solution => format!("Solution (L{}-L{})", n.span.start_line, n.span.end_line),
                BlockKind::Figure { label, line_count, .. } => format!("Figure {label} ({line_count}L, L{}-L{})", n.span.start_line, n.span.end_line),
                _ => continue,
            };
            out.push(format!("{pad}- `{}`: {desc}", n.id));
            walk(&n.children, depth + 1, out);
        }
    }
    walk(&ast.blocks, 0, &mut lines);
    lines.join("\n")
}

/// Build the first-turn system/bootstrap prompt for an ACP session bound to a specific exam file.
pub fn build_first_turn_prompt(
    config: &StudioConfig,
    workspace: Option<&WorkspaceConfig>,
    file_id: &str,
    ast: &DocumentAst,
    task_id: &str,
    block_id: &str,
    user_prompt: &str,
    current_rev: u64,
) -> String {
    let refs = resolve_reference_docs(config, workspace, &ast.setup.subject);
    let refs_text = if refs.is_empty() {
        "  (No local style-guide files configured)".to_string()
    } else {
        refs.iter()
            .map(|p| format!("  - {}", p.display()))
            .collect::<Vec<_>>()
            .join("\n")
    };
    let outline = format_ast_outline(ast);

    format!(
        r#"You are co-editing a `fancytests.sty` 2.0 LaTeX exam inside fancytests Studio.

CRITICAL CO-EDITING RULES:
1. NEVER edit `.tex` files directly on disk. Always interact through the `studio-bridge` MCP server tools:
   - `read_document(file_id, block_id?)` to inspect live editor text (which may have unsaved edits).
   - `get_recent_user_edits(file_id, since_rev)` before editing if you need to check concurrent human changes.
   - `claim_region(task_id, file_id, block_id)` BEFORE proposing edits so Studio highlights and soft-locks the region for the teacher.
   - `propose_edit(task_id, lock_id, replacement_tex, explanation, warnings?)` to present an inline diff review card (never remove `% @ai` comments yourself; Studio strips them on Accept).
   - `reply_in_thread(task_id, message, needs_user_input?)` for questions, math checks, or clarifications that do not modify text.
2. Follow `fancytests.sty` 2.0 conventions and pedagogical style guides (read if needed):
{refs_text}
3. Always use decimal dots inside `pts=...` (e.g. `pts=0.5`), verify `\randint`/`\inteval` ranges for choice collisions, and keep solutions mathematically verified.

ACTIVE DOCUMENT:
- file_id: `{file_id}`
- current_rev: {current_rev}
- Outline:
{outline}

DISPATCHED TASK:
- task_id: `{task_id}`
- target block_id: `{block_id}`
- Teacher request: {user_prompt}

Start by calling `read_document` (if needed) and `claim_region`, then submit your proposal with `propose_edit` (or answer via `reply_in_thread` if this is a question-only request)."#
    )
}

/// Build a lightweight follow-up prompt (subsequent turn on a warm ACP session) with human-edit delta.
pub fn build_followup_turn_prompt(
    file_id: &str,
    task_id: &str,
    block_id: &str,
    user_prompt: &str,
    human_delta: Option<&str>,
    is_same_task_tuning: bool,
) -> String {
    let delta_section = match human_delta {
        Some(d) if !d.trim().is_empty() => format!(
            "\nCONCURRENT HUMAN EDITS SINCE LAST TURN (preserve these, do not overwrite):\n```diff\n{d}\n```\n"
        ),
        _ => String::new(),
    };

    if is_same_task_tuning {
        format!(
            r#"FOLLOW-UP TUNING REQUEST on existing task `{task_id}` (file `{file_id}`, block `{block_id}`):
{delta_section}
Teacher reply: {user_prompt}

Use the existing lock (or re-call `claim_region` if needed) and submit a revised `propose_edit` (or `reply_in_thread` if answering a question)."#
        )
    } else {
        format!(
            r#"NEW DISPATCHED TASK `{task_id}` on file `{file_id}` (target block `{block_id}`):
{delta_section}
Teacher request: {user_prompt}

Call `claim_region` for `{block_id}` and submit `propose_edit` (or `reply_in_thread` for question-only requests)."#
        )
    }
}

/// Generate the one-line prompt snippet for Mode 2 (External `agy` in Terminal, MCP-only).
pub fn build_external_mcp_trigger(task_id: &str, file_id: &str, block_id: &str) -> String {
    format!(
        "Process pending fancytests Studio task `{task_id}` on `{file_id}` (target `{block_id}`) using the `studio-bridge` MCP tools."
    )
}

/// Generate the JSON snippet for `~/.gemini/config/mcp_config.json` in External MCP mode.
pub fn build_external_mcp_config_snippet(url: &str, bearer_token: &str) -> String {
    serde_json::to_string_pretty(&serde_json::json!({
        "mcpServers": {
            "studio-bridge": {
                "httpUrl": url,
                "headers": {
                    "Authorization": format!("Bearer {bearer_token}")
                }
            }
        }
    }))
    .unwrap_or_default()
}
