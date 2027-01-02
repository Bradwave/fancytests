use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum GitError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("`git` executable not found in PATH")]
    GitMissing,
    #[error("Git error: {0}")]
    CommandFailed(String),
}

pub const REQUIRED_GITIGNORE_PATTERNS: &[&str] = &[
    "*.pdf",
    "*.aux",
    "*.log",
    "*.synctex.gz",
    "*.key.csv",
    "*.fls",
    "*.fdb_latexmk",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileStatus {
    pub rel_path: String,
    pub status: String,
    pub staged: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitWorkspaceStatus {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub has_gitignore_hygiene: bool,
    pub missing_gitignore_patterns: Vec<String>,
    pub entries: Vec<GitFileStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitEntry {
    pub hash: String,
    pub short_hash: String,
    pub date: String,
    pub author: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitAiGuardWarning {
    pub rel_path: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitResult {
    pub commit_hash: String,
    pub summary: String,
}

fn run_git(dir: &Path, args: &[&str]) -> Result<String, GitError> {
    let out = Command::new("git")
        .arg("--no-pager")
        .args(["-c", "core.quotepath=false"])
        .args(args)
        .current_dir(dir)
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                GitError::GitMissing
            } else {
                GitError::Io(e)
            }
        })?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(GitError::CommandFailed(if !stderr.is_empty() {
            stderr
        } else {
            stdout
        }));
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

fn is_git_repo(dir: &Path) -> bool {
    dir.is_dir()
        && run_git(dir, &["rev-parse", "--is-inside-work-tree"])
            .map(|s| s.trim() == "true")
            .unwrap_or(false)
}

fn missing_gitignore_patterns(dir: &Path) -> Vec<String> {
    let path = dir.join(".gitignore");
    let content = fs::read_to_string(&path).unwrap_or_default();
    let lines: Vec<&str> = content.lines().map(|l| l.trim()).collect();
    REQUIRED_GITIGNORE_PATTERNS
        .iter()
        .filter(|pat| !lines.iter().any(|l| l == *pat))
        .map(|s| (*s).to_string())
        .collect()
}

/// Inspect Git repository status, branch, and `.gitignore` hygiene strictly inside `sources_dir`.
pub fn git_status(sources_dir: &Path) -> Result<GitWorkspaceStatus, GitError> {
    if !sources_dir.is_dir() {
        return Ok(GitWorkspaceStatus {
            is_repo: false,
            branch: None,
            has_gitignore_hygiene: false,
            missing_gitignore_patterns: REQUIRED_GITIGNORE_PATTERNS
                .iter()
                .map(|s| (*s).to_string())
                .collect(),
            entries: Vec::new(),
        });
    }

    let missing = missing_gitignore_patterns(sources_dir);
    let has_hygiene = missing.is_empty();

    if !is_git_repo(sources_dir) {
        return Ok(GitWorkspaceStatus {
            is_repo: false,
            branch: None,
            has_gitignore_hygiene: has_hygiene,
            missing_gitignore_patterns: missing,
            entries: Vec::new(),
        });
    }

    let branch = run_git(sources_dir, &["symbolic-ref", "--short", "HEAD"])
        .or_else(|_| run_git(sources_dir, &["rev-parse", "--short", "HEAD"]))
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    let raw = run_git(sources_dir, &["status", "--porcelain=v1", "--untracked-files=all", "."])?;
    let mut entries = Vec::new();
    for line in raw.lines() {
        if line.len() < 4 {
            continue;
        }
        let x = line.as_bytes()[0] as char;
        let y = line.as_bytes()[1] as char;
        let path_part = line[3..].trim();
        let rel_path = path_part
            .split(" -> ")
            .last()
            .unwrap_or(path_part)
            .trim_matches('"')
            .to_string();
        let status = match (x, y) {
            ('?', '?') => "untracked",
            ('A', _) | (_, 'A') => "added",
            ('D', _) | (_, 'D') => "deleted",
            ('R', _) => "renamed",
            _ => "modified",
        };
        entries.push(GitFileStatus {
            rel_path,
            status: status.to_string(),
            staged: x != ' ' && x != '?',
        });
    }

    Ok(GitWorkspaceStatus {
        is_repo: true,
        branch,
        has_gitignore_hygiene: has_hygiene,
        missing_gitignore_patterns: missing,
        entries,
    })
}

/// Initialize Git in `sources_dir` (if not already a repo) and append missing LaTeX build ignores to `.gitignore`.
pub fn git_ensure_hygiene(sources_dir: &Path, init_if_needed: bool) -> Result<GitWorkspaceStatus, GitError> {
    fs::create_dir_all(sources_dir)?;
    if init_if_needed && !is_git_repo(sources_dir) {
        run_git(sources_dir, &["init"])?;
    }
    let missing = missing_gitignore_patterns(sources_dir);
    if !missing.is_empty() {
        let gi_path = sources_dir.join(".gitignore");
        let mut content = fs::read_to_string(&gi_path).unwrap_or_default();
        if !content.is_empty() && !content.ends_with('\n') {
            content.push('\n');
        }
        content.push_str("\n# fancytests Studio LaTeX build & export artifacts\n");
        for pat in &missing {
            content.push_str(pat);
            content.push('\n');
        }
        fs::write(&gi_path, content)?;
    }
    git_status(sources_dir)
}

/// Return the file's contents at `HEAD` (empty string if untracked / no commits yet).
pub fn git_head_content(sources_dir: &Path, rel_path: &str) -> Result<String, GitError> {
    if !is_git_repo(sources_dir) {
        return Ok(String::new());
    }
    let rel_norm = rel_path.replace('\\', "/");
    let spec = format!("HEAD:./{rel_norm}");
    match run_git(sources_dir, &["show", &spec]) {
        Ok(text) => Ok(text.replace("\r\n", "\n")),
        Err(_) => Ok(String::new()),
    }
}

/// Scan files in `sources_dir` for unresolved `% @ai` comments prior to committing.
pub fn scan_unresolved_ai_comments(
    sources_dir: &Path,
    rel_paths: &[String],
) -> Vec<GitAiGuardWarning> {
    let mut warnings = Vec::new();
    for rel in rel_paths {
        let full = sources_dir.join(rel);
        if let Ok(content) = fs::read_to_string(&full) {
            let count = content
                .lines()
                .filter(|line| {
                    let t = line.trim_start();
                    t.starts_with('%') && t[1..].trim_start().starts_with("@ai")
                })
                .count();
            if count > 0 {
                warnings.push(GitAiGuardWarning {
                    rel_path: rel.clone(),
                    count,
                });
            }
        }
    }
    warnings
}

/// Stage files inside `sources_dir` and create a Git snapshot commit.
pub fn git_commit_snapshot(
    sources_dir: &Path,
    message: &str,
    rel_paths: Option<&[String]>,
) -> Result<GitCommitResult, GitError> {
    if message.trim().is_empty() {
        return Err(GitError::CommandFailed("Commit message cannot be empty".to_string()));
    }
    if !is_git_repo(sources_dir) {
        return Err(GitError::CommandFailed(
            "Workspace sources folder is not a Git repository".to_string(),
        ));
    }

    if let Some(paths) = rel_paths {
        if !paths.is_empty() {
            let mut args = vec!["add", "--"];
            for p in paths {
                args.push(p.as_str());
            }
            run_git(sources_dir, &args)?;
        } else {
            run_git(sources_dir, &["add", "--", "."])?;
        }
    } else {
        run_git(sources_dir, &["add", "--", "."])?;
    }

    let summary = run_git(sources_dir, &["commit", "-m", message.trim()])?;
    let hash = run_git(sources_dir, &["rev-parse", "--short", "HEAD"])
        .unwrap_or_default()
        .trim()
        .to_string();

    Ok(GitCommitResult {
        commit_hash: hash,
        summary: summary.lines().next().unwrap_or("Committed").to_string(),
    })
}

/// List recent commits affecting `rel_path` inside `sources_dir`.
pub fn git_file_history(
    sources_dir: &Path,
    rel_path: &str,
    limit: usize,
) -> Result<Vec<GitCommitEntry>, GitError> {
    if !is_git_repo(sources_dir) {
        return Ok(Vec::new());
    }
    let lim = format!("-n{}", limit.clamp(1, 100));
    let rel_norm = rel_path.replace('\\', "/");
    let raw = match run_git(
        sources_dir,
        &[
            "log",
            &lim,
            "--format=%H\x1f%h\x1f%ad\x1f%an\x1f%s",
            "--date=short",
            "--",
            &rel_norm,
        ],
    ) {
        Ok(s) => s,
        Err(_) => return Ok(Vec::new()),
    };

    let mut out = Vec::new();
    for line in raw.lines() {
        let cols: Vec<&str> = line.split('\x1f').collect();
        if cols.len() >= 5 {
            out.push(GitCommitEntry {
                hash: cols[0].to_string(),
                short_hash: cols[1].to_string(),
                date: cols[2].to_string(),
                author: cols[3].to_string(),
                subject: cols[4].to_string(),
            });
        }
    }
    Ok(out)
}

/// Retrieve the full `.tex` content of `rel_path` at a given `commit_hash`.
pub fn git_show_file_at_commit(
    sources_dir: &Path,
    rel_path: &str,
    commit_hash: &str,
) -> Result<String, GitError> {
    if !commit_hash
        .chars()
        .all(|c| c.is_ascii_hexdigit() || c == '~' || c == '^')
        || commit_hash.is_empty()
    {
        return Err(GitError::CommandFailed("Invalid commit reference".to_string()));
    }
    let rel_norm = rel_path.replace('\\', "/");
    let spec = format!("{commit_hash}:./{rel_norm}");
    let out = run_git(sources_dir, &["show", &spec])?;
    Ok(out.replace("\r\n", "\n"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn git_service_lifecycle_hygiene_commit_diff_history_and_ai_guard() {
        let tmp = std::env::temp_dir().join(format!("ft-git-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(&tmp).unwrap();

        // 1. Not a repo initially
        let st0 = git_status(&tmp).unwrap();
        assert!(!st0.is_repo);
        assert!(!st0.has_gitignore_hygiene);

        // 2. Init + hygiene
        let st1 = git_ensure_hygiene(&tmp, true).unwrap();
        assert!(st1.is_repo);
        assert!(st1.has_gitignore_hygiene);

        // Configure local user for test commit
        run_git(&tmp, &["config", "user.email", "teacher@example.com"]).unwrap();
        run_git(&tmp, &["config", "user.name", "Prof Test"]).unwrap();

        // 3. Create exam with unresolved % @ai comment -> guard flags it
        let exam_v1 = "\\documentclass{article}\n% @ai draft note\n\\exercise Primo.\n";
        fs::write(tmp.join("fisica.tex"), exam_v1).unwrap();
        let warns = scan_unresolved_ai_comments(&tmp, &["fisica.tex".to_string()]);
        assert_eq!(warns.len(), 1);
        assert_eq!(warns[0].count, 1);

        // 4. Commit v1
        let c1 = git_commit_snapshot(&tmp, "Initial exam draft", None).unwrap();
        assert!(!c1.commit_hash.is_empty());

        // 5. Modify exam -> HEAD still returns v1, status shows modified
        let exam_v2 = "\\documentclass{article}\n\\exercise Primo modificato.\n";
        fs::write(tmp.join("fisica.tex"), exam_v2).unwrap();
        let head = git_head_content(&tmp, "fisica.tex").unwrap();
        assert_eq!(head, exam_v1);
        let st2 = git_status(&tmp).unwrap();
        assert!(st2.entries.iter().any(|e| e.rel_path == "fisica.tex" && e.status == "modified"));

        // 6. Commit v2 and check timeline + show past commit
        let _c2 = git_commit_snapshot(&tmp, "Cleaned up draft", None).unwrap();
        let hist = git_file_history(&tmp, "fisica.tex", 10).unwrap();
        assert_eq!(hist.len(), 2);
        let old_text = git_show_file_at_commit(&tmp, "fisica.tex", &hist[1].hash).unwrap();
        assert_eq!(old_text, exam_v1);

        let _ = fs::remove_dir_all(&tmp);
    }
}
