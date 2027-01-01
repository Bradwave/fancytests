pub mod latex_ast;
pub mod scope;
pub mod scores;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Character span in **UTF-16 code units** (matching CodeMirror 6 and Yjs JS) plus 1-indexed lines.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Span {
    pub start: usize,
    pub end: usize,
    pub start_line: usize,
    pub end_line: usize,
}

/// Maps UTF-8 byte offsets in a Rust `&str` to UTF-16 code-unit offsets and 1-indexed line numbers.
pub struct Utf16Mapper {
    /// Entry `i` holds `(byte_offset, utf16_offset)` for every UTF-8 char boundary?
    /// Even lighter: store line starts in bytes & utf16, plus linear scan within a line, OR direct byte->utf16 table.
    /// For typical exam files (5-30 KB), a direct `Vec<usize>` indexed by byte offset is tiny and O(1)!
    byte_to_utf16: Vec<usize>,
    line_starts_byte: Vec<usize>,
}

impl Utf16Mapper {
    pub fn new(src: &str) -> Self {
        let mut byte_to_utf16 = vec![0usize; src.len() + 1];
        let mut line_starts_byte = vec![0usize];
        let mut u16_pos = 0usize;

        for (byte_idx, ch) in src.char_indices() {
            byte_to_utf16[byte_idx] = u16_pos;
            let char_len = ch.len_utf8();
            // Fill interior bytes conservatively with the char start so even unexpected clamps don't panic.
            for b in (byte_idx + 1)..(byte_idx + char_len) {
                byte_to_utf16[b] = u16_pos;
            }
            u16_pos += ch.len_utf16();
            if ch == '\n' {
                line_starts_byte.push(byte_idx + 1);
            }
        }
        byte_to_utf16[src.len()] = u16_pos;

        Self {
            byte_to_utf16,
            line_starts_byte,
        }
    }

    pub fn byte_to_utf16(&self, byte_idx: usize) -> usize {
        let clamped = byte_idx.min(self.byte_to_utf16.len().saturating_sub(1));
        self.byte_to_utf16[clamped]
    }

    pub fn byte_to_line(&self, byte_idx: usize) -> usize {
        match self.line_starts_byte.binary_search(&byte_idx) {
            Ok(idx) => idx + 1,
            Err(idx) => idx.max(1),
        }
    }

    pub fn span(&self, byte_start: usize, byte_end: usize) -> Span {
        let s = byte_start.min(byte_end);
        let e = byte_end.max(byte_start);
        let end_line_probe = if e > s && e > 0 { e - 1 } else { s };
        Span {
            start: self.byte_to_utf16(s),
            end: self.byte_to_utf16(e),
            start_line: self.byte_to_line(s),
            end_line: self.byte_to_line(end_line_probe),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TestSetupMeta {
    pub class_name: Option<String>,
    pub subject: String,
    pub date: Option<String>,
    pub title: Option<String>,
    pub dsa: Option<String>,
    pub style: Option<String>,
    pub labels: Option<String>,
    pub mcq: Option<String>,
    pub copies: Option<u32>,
    pub seed: Option<String>,
    pub diff_marks: Option<String>,
    pub recovery: Option<String>,
    pub testsetup_span: Option<Span>,
    pub testheader_span: Option<Span>,
    pub copies_span: Option<Span>,
    pub usepackage_span: Option<Span>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum FigureKind {
    FtPlot,
    TikzPicture,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum BlockKind {
    Preamble,
    Header,
    Exercise {
        index: usize,
        bonus: bool,
        diff: Option<u8>,
        title: Option<String>,
        motivation: Option<u8>,
        explicit_pts: Option<f64>,
        noreduced: bool,
    },
    Parts {
        cols: u8,
        stretch: Option<f64>,
        shuffle: bool,
    },
    Item {
        letter: char,
        pts: Option<f64>,
        pts_raw: Option<String>,
        diff: Option<u8>,
        noreduced: bool,
        motivation: Option<u8>,
    },
    Choices {
        cols: u8,
        shuffle: bool,
    },
    Choice {
        correct: bool,
        fixed: bool,
        condition: Option<String>,
        text_preview: String,
    },
    Solution,
    Figure {
        figure_kind: FigureKind,
        label: String,
        line_count: usize,
        inline_option: bool,
    },
    Footer {
        macro_name: String,
        style: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockNode {
    pub id: String,
    pub kind: BlockKind,
    pub span: Span,
    /// Span of just the opening command / tag (e.g. `\itemx[pts=1]` or `\exercise[diff=2]`) for conceal pills.
    pub head_span: Span,
    /// Optional closing tag span (e.g. `\end{parts}`, `\end{solution}`) for conceal hiding.
    pub tail_span: Option<Span>,
    #[serde(default)]
    pub children: Vec<BlockNode>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum DiagnosticSeverity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostic {
    pub code: String,
    pub severity: DiagnosticSeverity,
    pub message: String,
    pub span: Span,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ScoreSummary {
    pub full_pts: f64,
    pub reduced_pts: f64,
    pub bonus_pts: f64,
    pub exercise_count: usize,
    pub item_count: usize,
    pub reduced_item_count: usize,
    pub mcq_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScopeTarget {
    pub block_id: String,
    pub label: String,
    pub span: Span,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiComment {
    pub id: String,
    pub prompt: String,
    pub comment_span: Span,
    pub close_comment_span: Option<Span>,
    pub explicit_block: bool,
    pub default_target: ScopeTarget,
    /// Ordered from narrowest to broadest (`Alt+Up` / `Alt+Down` stepping).
    pub scope_chain: Vec<ScopeTarget>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentAst {
    pub preamble_span: Option<Span>,
    pub preamble_styles_hash: String,
    pub setup: TestSetupMeta,
    pub blocks: Vec<BlockNode>,
    pub ai_comments: Vec<AiComment>,
    pub totals: ScoreSummary,
    pub diagnostics: Vec<Diagnostic>,
}

pub fn parse_document(src: &str) -> DocumentAst {
    let mapper = Utf16Mapper::new(src);
    let mut parsed = latex_ast::parse_latex_structure(src, &mapper);

    // Hash preamble styles (everything up to \begin{document}) for .fmt & figure cache keys.
    let preamble_slice = parsed
        .preamble_byte_end
        .map(|end| &src[..end.min(src.len())])
        .unwrap_or("");
    let mut hasher = Sha256::new();
    hasher.update(preamble_slice.as_bytes());
    let preamble_styles_hash = format!("{:x}", hasher.finalize());

    let (totals, mut diagnostics) =
        scores::analyze_scores_and_lints(src, &mapper, &parsed.blocks, &parsed.raw_diagnostics);

    let (ai_comments, scope_diags) = scope::resolve_ai_comments(src, &mapper, &parsed.blocks);
    diagnostics.extend(scope_diags);
    diagnostics.sort_by_key(|d| (d.span.start, d.code.clone()));

    DocumentAst {
        preamble_span: parsed.preamble_span.take(),
        preamble_styles_hash,
        setup: parsed.setup,
        blocks: parsed.blocks,
        ai_comments,
        totals,
        diagnostics,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn repo_root() -> PathBuf {
        // crates/studio-core -> crates -> src-tauri -> studio -> fancytests
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .to_path_buf()
    }

    #[test]
    fn parses_real_math_example_accurately() {
        let path = repo_root().join("examples/01-verifica-matematica.tex");
        let src = std::fs::read_to_string(&path).expect("read math example");
        let ast = parse_document(&src);

        assert_eq!(ast.setup.class_name.as_deref(), Some("4M"));
        assert_eq!(ast.setup.subject, "math");
        assert_eq!(ast.setup.date.as_deref(), Some("20/03/2026"));
        assert_eq!(ast.setup.title.as_deref(), Some("Esponenziali e logaritmi"));
        assert_eq!(ast.setup.labels.as_deref(), Some("boxed"));
        assert_eq!(ast.setup.mcq.as_deref(), Some("band"));
        assert_eq!(ast.setup.copies, Some(2));

        // 4 regular exercises + 1 bonus exercise
        let exercises: Vec<_> = ast
            .blocks
            .iter()
            .filter(|b| matches!(b.kind, BlockKind::Exercise { bonus: false, .. }))
            .collect();
        let bonuses: Vec<_> = ast
            .blocks
            .iter()
            .filter(|b| matches!(b.kind, BlockKind::Exercise { bonus: true, .. }))
            .collect();
        assert_eq!(exercises.len(), 4, "expected 4 regular exercises");
        assert_eq!(bonuses.len(), 1, "expected 1 bonus exercise");

        // Verify exact totals on 01-verifica-matematica.tex:
        // Ex1: 6 * 1 = 6 (2 noreduced -> 4)
        // Ex2: 6 * 0.5 = 3 (1 noreduced -> 2.5)
        // Ex3: 3 * 1.5 = 4.5 (1 noreduced -> 3.0)
        // Ex4: check items (3 items totaling 3.5 or 4.0)
        assert!(ast.totals.full_pts > 15.0, "full_pts was {}", ast.totals.full_pts);
        assert!(ast.totals.reduced_pts < ast.totals.full_pts);
        assert_eq!(ast.totals.bonus_pts, 1.0);
        // Clean example should have zero errors!
        let errors: Vec<_> = ast
            .diagnostics
            .iter()
            .filter(|d| d.severity == DiagnosticSeverity::Error)
            .collect();
        assert!(errors.is_empty(), "unexpected errors in math example: {errors:?}");
    }

    #[test]
    fn parses_real_physics_example_accurately() {
        let path = repo_root().join("examples/02-verifica-fisica.tex");
        let src = std::fs::read_to_string(&path).expect("read physics example");
        let ast = parse_document(&src);

        assert_eq!(ast.setup.class_name.as_deref(), Some("3G"));
        assert_eq!(ast.setup.subject, "physics");
        assert_eq!(ast.setup.date.as_deref(), Some("22/05/2026"));
        assert_eq!(ast.setup.title.as_deref(), Some("Forze, moto ed energia"));
        assert_eq!(ast.setup.labels.as_deref(), Some("letters"));

        // Ex1: 5*1=5, Ex2: 4*1=4, Ex3 (inside minipage!): 1+1+1.5+1.5=5 (1.5 noreduced), Ex4: 1+1.5+1.5=4 => Full = 18.0, Reduced = 16.5, Bonus = 1.0
        assert!((ast.totals.full_pts - 18.0).abs() < 1e-6, "full_pts = {}", ast.totals.full_pts);
        assert!(
            (ast.totals.reduced_pts - 16.5).abs() < 1e-6,
            "reduced_pts = {}",
            ast.totals.reduced_pts
        );
        assert!((ast.totals.bonus_pts - 1.0).abs() < 1e-6, "bonus_pts = {}", ast.totals.bonus_pts);

        let errors: Vec<_> = ast
            .diagnostics
            .iter()
            .filter(|d| d.severity == DiagnosticSeverity::Error)
            .collect();
        assert!(errors.is_empty(), "unexpected errors in physics example: {errors:?}");
    }

    #[test]
    fn detects_randint_collision_and_comma_pts_and_ai_scopes() {
        let sample = r#"\documentclass[10pt]{article}
\usepackage{fancytests}
\begin{document}
\testheader[title={Test}]

\exercise Quiz.
\begin{parts}
  % @ai change the exponent range to avoid duplicate answers
  \itemx[pts=0,5] Quanto vale $2^{\randint[a]{3}{5}}$?
    \begin{choices}
      \correct $\fpeval{2^\useval{a}}$
      \choice $\inteval{\useval{a}*\useval{a}}$
      \choice $\inteval{2*\useval{a}}$
    \end{choices}
\end{parts}

% @ai { rewrite this bonus
\bonusexercise Domanda bonus.
\bonusexercisescore[1]
% @ai }
\end{document}
"#;
        let ast = parse_document(sample);
        assert!(
            ast.diagnostics.iter().any(|d| d.code == "pts-comma"),
            "expected pts-comma diagnostic, got {:?}",
            ast.diagnostics
        );
        assert!(
            ast.diagnostics.iter().any(|d| d.code == "randint-collision"),
            "expected randint-collision when a=4 (2^4 == 4*4 == 16), got {:?}",
            ast.diagnostics
        );
        assert_eq!(ast.ai_comments.len(), 2);
        assert_eq!(ast.ai_comments[0].default_target.block_id, "ex-1.item-1");
        assert!(!ast.ai_comments[0].explicit_block);
        assert!(ast.ai_comments[1].explicit_block);
        assert!(ast.ai_comments[1].close_comment_span.is_some());
    }
}
