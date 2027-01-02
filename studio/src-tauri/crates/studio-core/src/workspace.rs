use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum WorkspaceError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("Workspace not found: {0}")]
    NotFound(String),
    #[error("Path escapes workspace root: {0}")]
    PathEscape(String),
    #[error("Invalid file name: {0}")]
    InvalidName(String),
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum AiMode {
    Acp,
    ExternalMcp,
}

impl Default for AiMode {
    fn default() -> Self {
        Self::Acp
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceConfig {
    pub id: String,
    pub name: String,
    pub sources_dir: PathBuf,
    pub exports_dir: PathBuf,
    #[serde(default = "default_subject")]
    pub default_subject: String,
    #[serde(default)]
    pub extra_style_guides: Vec<PathBuf>,
}

fn default_subject() -> String {
    "math".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StudioConfig {
    pub fancytests_repo_path: Option<PathBuf>,
    #[serde(default)]
    pub ai_mode: AiMode,
    #[serde(default)]
    pub preferred_model: Option<String>,
    #[serde(default)]
    pub preferred_thought_level: Option<String>,
    #[serde(default)]
    pub workspaces: Vec<WorkspaceConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceFileEntry {
    pub workspace_id: String,
    pub rel_path: String,
    pub abs_path: PathBuf,
    pub name: String,
    pub is_dir: bool,
    #[serde(default)]
    pub children: Vec<WorkspaceFileEntry>,
}

impl StudioConfig {
    pub fn default_config_path() -> PathBuf {
        dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("fancytests-studio")
            .join("workspaces.json")
    }

    pub fn default_cache_dir() -> PathBuf {
        dirs::cache_dir()
            .unwrap_or_else(std::env::temp_dir)
            .join("fancytests-studio")
    }

    pub fn workspace_cache_dir(workspace_id: &str) -> PathBuf {
        let safe_id: String = workspace_id
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
            .collect();
        Self::default_cache_dir().join("workspaces").join(safe_id)
    }

    pub fn load_or_default(path: &Path) -> Result<Self, WorkspaceError> {
        if !path.exists() {
            return Ok(Self::default());
        }
        let raw = fs::read_to_string(path)?;
        let cfg: Self = serde_json::from_str(&raw)?;
        Ok(cfg)
    }

    pub fn save(&self, path: &Path) -> Result<(), WorkspaceError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(self)?;
        let tmp = path.with_extension("json.tmp");
        fs::write(&tmp, json)?;
        fs::rename(tmp, path)?;
        Ok(())
    }

    pub fn find_workspace(&self, id: &str) -> Result<&WorkspaceConfig, WorkspaceError> {
        self.workspaces
            .iter()
            .find(|w| w.id == id)
            .ok_or_else(|| WorkspaceError::NotFound(id.to_string()))
    }

    /// Detect the fancytests repository root by walking upward from a starting directory.
    pub fn detect_fancytests_repo(start: &Path) -> Option<PathBuf> {
        let mut cur = Some(start);
        while let Some(dir) = cur {
            if dir.join("fancytests.sty").is_file() {
                return Some(dir.to_path_buf());
            }
            cur = dir.parent();
        }
        None
    }
}

/// Ensure `target` stays inside `root` (prevents directory traversal).
pub fn resolve_within_root(root: &Path, rel_path: &str) -> Result<PathBuf, WorkspaceError> {
    let canonical_root = fs::canonicalize(root)?;
    let candidate = canonical_root.join(rel_path);
    // For files that don't exist yet, canonicalize parent.
    let resolved = if candidate.exists() {
        fs::canonicalize(&candidate)?
    } else {
        let parent = candidate
            .parent()
            .ok_or_else(|| WorkspaceError::PathEscape(rel_path.to_string()))?;
        let canonical_parent = fs::canonicalize(parent)?;
        let fname = candidate
            .file_name()
            .ok_or_else(|| WorkspaceError::InvalidName(rel_path.to_string()))?;
        canonical_parent.join(fname)
    };

    if !resolved.starts_with(&canonical_root) {
        return Err(WorkspaceError::PathEscape(rel_path.to_string()));
    }
    Ok(resolved)
}

/// Recursively list `.tex` and `.tikz` files under `sources_dir`, skipping hidden and build directories.
pub fn list_workspace_files(ws: &WorkspaceConfig) -> Result<Vec<WorkspaceFileEntry>, WorkspaceError> {
    if !ws.sources_dir.exists() {
        return Ok(Vec::new());
    }
    let root = fs::canonicalize(&ws.sources_dir)?;
    list_dir_recursive(&ws.id, &root, &root)
}

fn list_dir_recursive(
    workspace_id: &str,
    root: &Path,
    dir: &Path,
) -> Result<Vec<WorkspaceFileEntry>, WorkspaceError> {
    let mut dirs_out = Vec::new();
    let mut files_out = Vec::new();

    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();

        if name.starts_with('.') || name == "node_modules" || name == "target" || name == "figures-cache" {
            continue;
        }

        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");

        if path.is_dir() {
            let children = list_dir_recursive(workspace_id, root, &path)?;
            if !children.is_empty() {
                dirs_out.push(WorkspaceFileEntry {
                    workspace_id: workspace_id.to_string(),
                    rel_path: rel,
                    abs_path: path,
                    name,
                    is_dir: true,
                    children,
                });
            }
        } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            if matches!(ext.to_ascii_lowercase().as_str(), "tex" | "tikz") {
                files_out.push(WorkspaceFileEntry {
                    workspace_id: workspace_id.to_string(),
                    rel_path: rel,
                    abs_path: path,
                    name,
                    is_dir: false,
                    children: Vec::new(),
                });
            }
        }
    }

    dirs_out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files_out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    dirs_out.extend(files_out);
    Ok(dirs_out)
}

/// Create a starter `.tex` exam file using the clean fancytests 2.0 template.
pub fn create_exam_file(
    ws: &WorkspaceConfig,
    rel_path: &str,
    title: &str,
    class_name: &str,
    subject: &str,
) -> Result<PathBuf, WorkspaceError> {
    if rel_path.trim().is_empty() || !rel_path.ends_with(".tex") {
        return Err(WorkspaceError::InvalidName(rel_path.to_string()));
    }
    let abs = resolve_within_root(&ws.sources_dir, rel_path)?;
    if let Some(parent) = abs.parent() {
        fs::create_dir_all(parent)?;
    }

    let safe_subject = if subject == "physics" { "physics" } else { "math" };
    let starter = format!(
        r#"\documentclass[10pt]{{article}}
\usepackage[subject={safe_subject}]{{fancytests}}
\usepackage[T1]{{fontenc}}
\usepackage{{lmodern}}
\renewcommand*\familydefault{{\sfdefault}}
\geometry{{a4paper, top=15mm, bottom=17mm, left=17.5mm, right=17.5mm}}
\linespread{{1.25}}

\testsetup{{class={class_name}, dsa=none, style=compact, labels=letters,
  showversion, diff-marks=teacher}}

\newcommand{{\verifica}}{{%
\testheader[title={{{title}}}]

\exercise Rispondi ai seguenti quesiti.
\begin{{parts}}
  \itemx[pts=1] Primo quesito.
    \begin{{solution}} Soluzione del primo quesito. \end{{solution}}
\end{{parts}}

\vfill
\finalscore}}

\begin{{document}}
\copies[seed=101]{{2}}{{\verifica}}
\end{{document}}
"#
    );

    fs::write(&abs, starter)?;
    Ok(abs)
}
