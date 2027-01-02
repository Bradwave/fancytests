use crate::compiler::latex::{build_texinputs, CompileError};
use crate::parser::latex_ast::scan_braced;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FigureSvgResult {
    pub hash: String,
    pub svg: String,
    pub cached: bool,
    pub svg_path: PathBuf,
}

/// Extract custom styling declarations from the file preamble (`\pgfplotsset`, `\tikzset`, `\sisetup`,
/// `\definecolor`, `\usetikzlibrary`, `\usepgfplotslibrary`) so standalone TikZ/ftplot previews match real output.
pub fn extract_preamble_styles(source: &str) -> String {
    let preamble = match source.find("\\begin{document}") {
        Some(idx) => &source[..idx],
        None => source,
    };
    let macros = [
        "\\pgfplotsset",
        "\\tikzset",
        "\\sisetup",
        "\\definecolor",
        "\\usetikzlibrary",
        "\\usepgfplotslibrary",
    ];
    let mut extracted = Vec::new();
    let mut pos = 0usize;
    while pos < preamble.len() {
        let mut next_match: Option<(usize, &str)> = None;
        for m in macros {
            if let Some(rel) = preamble[pos..].find(m) {
                let abs = pos + rel;
                if next_match.map(|(p, _)| abs < p).unwrap_or(true) {
                    next_match = Some((abs, m));
                }
            }
        }
        let Some((start, mac)) = next_match else {
            break;
        };
        let mut cur = start + mac.len();
        // `\definecolor{name}{model}{spec}` takes 3 braced args; the rest take 1 braced arg.
        let arg_count = if mac == "\\definecolor" { 3 } else { 1 };
        let mut ok = true;
        for _ in 0..arg_count {
            while cur < preamble.len() && preamble.as_bytes()[cur].is_ascii_whitespace() {
                cur += 1;
            }
            if let Some(end) = scan_braced(preamble, cur) {
                cur = end;
            } else {
                ok = false;
                break;
            }
        }
        if ok {
            extracted.push(preamble[start..cur].to_string());
            pos = cur;
        } else {
            pos = start + mac.len();
        }
    }
    extracted.join("\n")
}

/// Compute content-addressed figure cache key `sha256(preamble_styles_hash + figure_tex)`.
pub fn figure_cache_key(preamble_styles_hash: &str, subject: &str, figure_tex: &str) -> String {
    let mut h = Sha256::new();
    h.update(preamble_styles_hash.as_bytes());
    h.update(b"\n");
    h.update(subject.as_bytes());
    h.update(b"\n");
    h.update(figure_tex.trim().as_bytes());
    format!("{:x}", h.finalize())[..24].to_string()
}

/// Build the minimal standalone LaTeX document wrapping a single TikZ / `ftplot` snippet.
pub fn build_standalone_figure_tex(subject: &str, preamble_styles: &str, figure_tex: &str) -> String {
    let subj = if subject == "physics" { "physics" } else { "math" };
    format!(
        r#"\documentclass[tikz, border=4pt]{{standalone}}
\usepackage[subject={subj}]{{fancytests}}
\usepackage[T1]{{fontenc}}
\usepackage{{lmodern}}
{preamble_styles}
\begin{{document}}
{figure_tex}
\end{{document}}
"#
    )
}

/// Render or load a cached standalone SVG for a single TikZ / `ftplot` figure.
#[allow(clippy::too_many_arguments)]
pub fn render_figure_svg(
    source_tex: &str,
    preamble_styles_hash: &str,
    subject: &str,
    figure_tex: &str,
    sources_dir: &Path,
    cache_dir: &Path,
    fancytests_repo: Option<&Path>,
) -> Result<FigureSvgResult, CompileError> {
    let fig_dir = cache_dir.join("figures");
    fs::create_dir_all(&fig_dir)?;
    let hash = figure_cache_key(preamble_styles_hash, subject, figure_tex);
    let svg_path = fig_dir.join(format!("{hash}.svg"));

    // Fast path: cache hit (<5 ms)
    if svg_path.is_file() {
        let svg = fs::read_to_string(&svg_path)?;
        return Ok(FigureSvgResult {
            hash,
            svg,
            cached: true,
            svg_path,
        });
    }

    let work_dir = fig_dir.join(format!("tmp-{hash}"));
    fs::create_dir_all(&work_dir)?;
    let styles = extract_preamble_styles(source_tex);
    let standalone = build_standalone_figure_tex(subject, &styles, figure_tex);
    let tex_path = work_dir.join("fig.tex");
    fs::write(&tex_path, standalone)?;

    let texinputs = build_texinputs(sources_dir, fancytests_repo);
    let pdf_out = Command::new("pdflatex")
        .arg("-interaction=nonstopmode")
        .arg(format!("-output-directory={}", work_dir.display()))
        .arg(&tex_path)
        .current_dir(sources_dir)
        .env("TEXINPUTS", &texinputs)
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                CompileError::ToolMissing("pdflatex".to_string())
            } else {
                CompileError::Io(e)
            }
        })?;

    let pdf_path = work_dir.join("fig.pdf");
    if !pdf_out.status.success() || !pdf_path.is_file() {
        let log = fs::read_to_string(work_dir.join("fig.log")).unwrap_or_default();
        let _ = fs::remove_dir_all(&work_dir);
        return Err(CompileError::Failed(
            log.lines().rev().take(15).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n"),
        ));
    }

    // Convert PDF -> SVG via `dvisvgm --pdf --no-fonts` (with `pdf2svg` fallback)
    let tmp_svg = work_dir.join("fig.svg");
    let dvisvgm = Command::new("dvisvgm")
        .args(["--pdf", "--no-fonts", "-o"])
        .arg(&tmp_svg)
        .arg(&pdf_path)
        .output();

    let converted = match dvisvgm {
        Ok(o) if o.status.success() && tmp_svg.is_file() => true,
        _ => Command::new("pdf2svg")
            .arg(&pdf_path)
            .arg(&tmp_svg)
            .output()
            .map(|o| o.status.success() && tmp_svg.is_file())
            .unwrap_or(false),
    };

    if !converted {
        let _ = fs::remove_dir_all(&work_dir);
        return Err(CompileError::ToolMissing("dvisvgm (or pdf2svg)".to_string()));
    }

    let svg = fs::read_to_string(&tmp_svg)?;
    let _ = fs::rename(&tmp_svg, &svg_path).or_else(|_| fs::write(&svg_path, &svg));
    let _ = fs::remove_dir_all(&work_dir);

    Ok(FigureSvgResult {
        hash,
        svg,
        cached: false,
        svg_path,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_preamble_pgfplotsset_and_hits_svg_cache() {
        let src = r#"\documentclass{article}
\usepackage{fancytests}
\pgfplotsset{quiz/.style={width=4cm, height=3cm}}
\tikzset{myforce/.style={->, thick}}
\begin{document}
\exercise Test
\end{document}
"#;
        let styles = extract_preamble_styles(src);
        assert!(styles.contains("\\pgfplotsset{quiz/.style={width=4cm, height=3cm}}"));
        assert!(styles.contains("\\tikzset{myforce/.style={->, thick}}"));

        let tmp = std::env::temp_dir().join(format!("ft-figcache-{}", std::process::id()));
        let key = figure_cache_key("abc123", "math", "\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}");
        let fig_dir = tmp.join("figures");
        fs::create_dir_all(&fig_dir).unwrap();
        fs::write(fig_dir.join(format!("{key}.svg")), "<svg><line/></svg>").unwrap();

        let hit = render_figure_svg(
            src,
            "abc123",
            "math",
            "\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}",
            &tmp,
            &tmp,
            None,
        )
        .unwrap();
        assert!(hit.cached);
        assert!(hit.svg.contains("<svg>"));
        let _ = fs::remove_dir_all(&tmp);
    }
}
