use crate::doc_store::{now_ms, utf16_to_byte_offset, DocStore, DocSyncResult};
use crate::parser::{parse_document, BlockNode, Span};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;
use thiserror::Error;
use yrs::{Assoc, StickyIndex};

#[derive(Debug, Error)]
pub enum LockError {
    #[error("Document error: {0}")]
    Doc(#[from] crate::doc_store::DocStoreError),
    #[error("Task not found: {0}")]
    TaskNotFound(String),
    #[error("Lock not found or expired: {0}")]
    LockNotFound(String),
    #[error("Task {0} is not active (state: {1:?})")]
    TaskNotActive(String, TaskState),
    #[error("Block not found in document: {0}")]
    BlockNotFound(String),
    #[error("Region is actively being edited by the user")]
    BusyUserActive,
    #[error("Region overlaps active lock {0}")]
    OverlappingLock(String),
    #[error("Proposed diff is stale because the locked region was modified; rebase or merge manually")]
    StaleProposal,
    #[error("No revision available to accept")]
    NoRevision,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum TaskState {
    Queued,
    AiWorking,
    ReviewReady,
    Resolved,
    Aborted,
    Discarded,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DiffHunk {
    pub kind: DiffLineKind,
    pub text: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum DiffLineKind {
    Context,
    Remove,
    Add,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRevision {
    pub version: u32,
    pub replacement_tex: String,
    pub explanation: String,
    pub warnings: Vec<String>,
    pub hunks: Vec<DiffHunk>,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadMessage {
    pub role: String,
    pub text: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LockView {
    pub lock_id: String,
    pub task_id: String,
    pub file_id: String,
    pub block_id: String,
    pub block_label: String,
    pub from: u32,
    pub to: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiTaskView {
    pub task_id: String,
    pub file_id: String,
    pub comment_id: String,
    pub block_id: String,
    pub block_label: String,
    pub prompt: String,
    pub state: TaskState,
    pub lock_id: Option<String>,
    pub from: u32,
    pub to: u32,
    pub comment_from: u32,
    pub comment_to: u32,
    pub stale: bool,
    pub revisions: Vec<AiRevision>,
    pub active_revision: usize,
    pub messages: Vec<ThreadMessage>,
    pub streaming_text: String,
    pub acp_session_id: Option<String>,
    pub error_message: Option<String>,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RevertAiRecord {
    pub task_id: String,
    pub file_id: String,
    pub block_label: String,
    pub applied_from: u32,
    pub applied_to: u32,
    pub previous_full_slice: String,
}

#[derive(Debug, Clone)]
struct LockEntry {
    lock_id: String,
    task_id: String,
    file_id: String,
    block_id: String,
    block_label: String,
    start_anchor: StickyIndex,
    end_anchor: StickyIndex,
}

#[derive(Debug, Clone)]
struct AiTaskRecord {
    task_id: String,
    file_id: String,
    comment_id: String,
    block_id: String,
    block_label: String,
    prompt: String,
    state: TaskState,
    lock_id: Option<String>,
    start_anchor: StickyIndex,
    end_anchor: StickyIndex,
    comment_start_anchor: StickyIndex,
    comment_end_anchor: StickyIndex,
    close_comment_anchors: Option<(StickyIndex, StickyIndex)>,
    baseline_text: String,
    revisions: Vec<AiRevision>,
    active_revision: usize,
    messages: Vec<ThreadMessage>,
    streaming_text: String,
    acp_session_id: Option<String>,
    error_message: Option<String>,
    created_at_ms: u64,
    updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimResult {
    pub status: String,
    pub lock_id: Option<String>,
    pub block_id: String,
    pub from: u32,
    pub to: u32,
    pub current_text: Option<String>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcceptResult {
    pub task: AiTaskView,
    pub sync: DocSyncResult,
    pub revert: RevertAiRecord,
}

/// Compute a clean line-level LCS diff between `old` and `new`.
pub fn compute_line_diff(old: &str, new: &str) -> Vec<DiffHunk> {
    let a: Vec<&str> = old.lines().collect();
    let b: Vec<&str> = new.lines().collect();
    let n = a.len();
    let m = b.len();

    // Guard against huge tables: fall back to trim-prefix/suffix diff if > 400 lines each.
    if n * m > 160_000 {
        let mut p = 0;
        while p < n && p < m && a[p] == b[p] {
            p += 1;
        }
        let mut s = 0;
        while s < n - p && s < m - p && a[n - 1 - s] == b[m - 1 - s] {
            s += 1;
        }
        let mut out = Vec::new();
        for line in &a[..p] {
            out.push(DiffHunk { kind: DiffLineKind::Context, text: (*line).to_string() });
        }
        for line in &a[p..n - s] {
            out.push(DiffHunk { kind: DiffLineKind::Remove, text: (*line).to_string() });
        }
        for line in &b[p..m - s] {
            out.push(DiffHunk { kind: DiffLineKind::Add, text: (*line).to_string() });
        }
        for line in &a[n - s..] {
            out.push(DiffHunk { kind: DiffLineKind::Context, text: (*line).to_string() });
        }
        return out;
    }

    let mut dp = vec![vec![0u32; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            dp[i][j] = if a[i] == b[j] {
                dp[i + 1][j + 1] + 1
            } else {
                dp[i + 1][j].max(dp[i][j + 1])
            };
        }
    }

    let mut out = Vec::with_capacity(n + m);
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if a[i] == b[j] {
            out.push(DiffHunk {
                kind: DiffLineKind::Context,
                text: a[i].to_string(),
            });
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            out.push(DiffHunk {
                kind: DiffLineKind::Remove,
                text: a[i].to_string(),
            });
            i += 1;
        } else {
            out.push(DiffHunk {
                kind: DiffLineKind::Add,
                text: b[j].to_string(),
            });
            j += 1;
        }
    }
    while i < n {
        out.push(DiffHunk {
            kind: DiffLineKind::Remove,
            text: a[i].to_string(),
        });
        i += 1;
    }
    while j < m {
        out.push(DiffHunk {
            kind: DiffLineKind::Add,
            text: b[j].to_string(),
        });
        j += 1;
    }
    out
}

/// Find a block's UTF-16 span by `block_id` (supports `"document"` as full document).
pub fn find_block_span(text: &str, block_id: &str) -> Option<(Span, String)> {
    let ast = parse_document(text);
    if block_id == "document" {
        let len_u16 = text.encode_utf16().count();
        let line_count = text.lines().count().max(1);
        return Some((
            Span {
                start: 0,
                end: len_u16,
                start_line: 1,
                end_line: line_count,
            },
            "Whole document".to_string(),
        ));
    }
    fn walk(nodes: &[BlockNode], target: &str) -> Option<(Span, String)> {
        for n in nodes {
            if n.id == target {
                return Some((n.span, n.id.clone()));
            }
            if let Some(found) = walk(&n.children, target) {
                return Some(found);
            }
        }
        None
    }
    walk(&ast.blocks, block_id)
}

/// Expand a comment span to include its full line (including leading indentation & trailing newline)
/// so stripping `% @ai` on Accept leaves zero blank stray lines.
fn expand_full_line_utf16(text: &str, start_u16: u32, end_u16: u32) -> (u32, u32) {
    let b_start = utf16_to_byte_offset(text, start_u16);
    let b_end = utf16_to_byte_offset(text, end_u16).max(b_start);
    let line_start = text[..b_start].rfind('\n').map(|p| p + 1).unwrap_or(0);
    let mut line_end = text[b_end..]
        .find('\n')
        .map(|p| b_end + p + 1)
        .unwrap_or(text.len());
    // If removing the very last line without trailing newline, consume preceding newline if present
    let mut adjusted_start = line_start;
    if line_end == text.len() && adjusted_start > 0 && !text[line_start..].ends_with('\n') {
        adjusted_start -= 1;
    }
    if line_end > text.len() {
        line_end = text.len();
    }
    let u16_start = text[..adjusted_start].encode_utf16().count() as u32;
    let u16_end = text[..line_end].encode_utf16().count() as u32;
    (u16_start, u16_end)
}

/// Manages active soft-locks, multi-turn AI task threads, overlap queueing, and stale detection.
#[derive(Default)]
pub struct LockManager {
    next_seq: u64,
    tasks: HashMap<String, AiTaskRecord>,
    locks: HashMap<String, LockEntry>,
    /// Tracks `file_id -> acp_session_id` for session resume after idle reap.
    file_sessions: HashMap<String, String>,
    /// Tracks last document revision observed by the AI per file for Cleo delta hygiene.
    last_ai_rev: HashMap<String, u64>,
}

impl LockManager {
    pub fn new() -> Self {
        Self::default()
    }

    fn alloc_id(&mut self, prefix: &str) -> String {
        self.next_seq += 1;
        format!("{prefix}-{}", self.next_seq)
    }

    pub fn set_file_session(&mut self, file_id: &str, session_id: String) {
        self.file_sessions.insert(file_id.to_string(), session_id);
    }

    pub fn get_file_session(&self, file_id: &str) -> Option<&str> {
        self.file_sessions.get(file_id).map(|s| s.as_str())
    }

    pub fn mark_ai_observed_rev(&mut self, file_id: &str, rev: u64) {
        self.last_ai_rev.insert(file_id.to_string(), rev);
    }

    pub fn last_ai_observed_rev(&self, file_id: &str) -> u64 {
        self.last_ai_rev.get(file_id).copied().unwrap_or(1)
    }

    /// Create & enqueue a dispatched `% @ai` task anchored via `yrs::StickyIndex`.
    #[allow(clippy::too_many_arguments)]
    pub fn create_task(
        &mut self,
        store: &mut DocStore,
        file_id: &str,
        comment_id: &str,
        block_id: &str,
        block_label: &str,
        prompt: &str,
        target_from: u32,
        target_to: u32,
        comment_from: u32,
        comment_to: u32,
        close_comment: Option<(u32, u32)>,
    ) -> Result<AiTaskView, LockError> {
        let start_anchor = store.create_sticky_index(file_id, target_from, Assoc::After)?;
        let end_anchor = store.create_sticky_index(file_id, target_to, Assoc::Before)?;
        let comment_start_anchor =
            store.create_sticky_index(file_id, comment_from, Assoc::After)?;
        let comment_end_anchor = store.create_sticky_index(file_id, comment_to, Assoc::Before)?;
        let close_comment_anchors = if let Some((cf, ct)) = close_comment {
            Some((
                store.create_sticky_index(file_id, cf, Assoc::After)?,
                store.create_sticky_index(file_id, ct, Assoc::Before)?,
            ))
        } else {
            None
        };

        let baseline_text = store.slice_utf16(file_id, target_from, target_to)?;
        let task_id = self.alloc_id("task");
        let ts = now_ms();

        let rec = AiTaskRecord {
            task_id: task_id.clone(),
            file_id: file_id.to_string(),
            comment_id: comment_id.to_string(),
            block_id: block_id.to_string(),
            block_label: block_label.to_string(),
            prompt: prompt.to_string(),
            state: TaskState::Queued,
            lock_id: None,
            start_anchor,
            end_anchor,
            comment_start_anchor,
            comment_end_anchor,
            close_comment_anchors,
            baseline_text,
            revisions: Vec::new(),
            active_revision: 0,
            messages: vec![ThreadMessage {
                role: "user".to_string(),
                text: prompt.to_string(),
                timestamp_ms: ts,
            }],
            streaming_text: String::new(),
            acp_session_id: self.file_sessions.get(file_id).cloned(),
            error_message: None,
            created_at_ms: ts,
            updated_at_ms: ts,
        };
        self.tasks.insert(task_id.clone(), rec);
        self.task_view(store, &task_id)
    }

    /// Acquire a soft-lock on a target region (`claim_region` MCP tool).
    pub fn claim_region(
        &mut self,
        store: &mut DocStore,
        task_id: &str,
        file_id: &str,
        block_id: &str,
        start_quote: Option<&str>,
        end_quote: Option<&str>,
        user_busy_window_ms: u64,
    ) -> Result<ClaimResult, LockError> {
        let existing_task_state = self
            .tasks
            .get(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?
            .state;
        if matches!(
            existing_task_state,
            TaskState::Aborted | TaskState::Resolved | TaskState::Discarded
        ) {
            return Err(LockError::TaskNotActive(
                task_id.to_string(),
                existing_task_state,
            ));
        }

        // Resolve target range (either from task's anchored span if same block_id, or fresh AST block lookup)
        let (from, to, label) = {
            let task = self.tasks.get(task_id).unwrap();
            if task.block_id == block_id && start_quote.is_none() && end_quote.is_none() {
                let f = store.resolve_sticky_index(file_id, &task.start_anchor)?;
                let t = store.resolve_sticky_index(file_id, &task.end_anchor)?;
                (f, t.max(f), task.block_label.clone())
            } else {
                let text = store.get_text(file_id)?;
                let (span, lbl) = find_block_span(&text, block_id)
                    .ok_or_else(|| LockError::BlockNotFound(block_id.to_string()))?;
                let mut f = span.start as u32;
                let mut t = span.end as u32;
                if let Some(sq) = start_quote {
                    let slice = store.slice_utf16(file_id, f, t)?;
                    if let Some(pos) = slice.find(sq) {
                        f += slice[..pos].encode_utf16().count() as u32;
                    }
                }
                if let Some(eq) = end_quote {
                    let slice = store.slice_utf16(file_id, f, t)?;
                    if let Some(pos) = slice.rfind(eq) {
                        t = f + slice[..pos + eq.len()].encode_utf16().count() as u32;
                    }
                }
                (f, t.max(f), lbl)
            }
        };

        // Check if human is actively typing inside this region (last 3 s)
        if user_busy_window_ms > 0
            && store.is_user_active_in_range(file_id, from, to, user_busy_window_ms)
        {
            return Ok(ClaimResult {
                status: "BUSY_USER_ACTIVE".to_string(),
                lock_id: None,
                block_id: block_id.to_string(),
                from,
                to,
                current_text: None,
                message: Some(
                    "The teacher is actively editing this region right now. Wait or ask before claiming."
                        .to_string(),
                ),
            });
        }

        // Check overlap with locks held by OTHER tasks
        for lock in self.locks.values() {
            if lock.file_id != file_id || lock.task_id == task_id {
                continue;
            }
            let lf = store.resolve_sticky_index(file_id, &lock.start_anchor)?;
            let lt = store.resolve_sticky_index(file_id, &lock.end_anchor)?;
            if from < lt && to > lf {
                return Ok(ClaimResult {
                    status: "QUEUED_OVERLAP".to_string(),
                    lock_id: None,
                    block_id: block_id.to_string(),
                    from,
                    to,
                    current_text: None,
                    message: Some(format!(
                        "Overlaps active lock {} held by task {}; wait until it resolves.",
                        lock.lock_id, lock.task_id
                    )),
                });
            }
        }

        // Reuse existing lock for this task on the same block, or create a new one
        let start_anchor = store.create_sticky_index(file_id, from, Assoc::After)?;
        let end_anchor = store.create_sticky_index(file_id, to, Assoc::Before)?;
        let current_text = store.slice_utf16(file_id, from, to)?;

        let lock_id = if let Some(existing_lock_id) = self
            .tasks
            .get(task_id)
            .and_then(|t| t.lock_id.clone())
            .filter(|lid| self.locks.contains_key(lid))
        {
            if let Some(entry) = self.locks.get_mut(&existing_lock_id) {
                entry.start_anchor = start_anchor.clone();
                entry.end_anchor = end_anchor.clone();
                entry.block_id = block_id.to_string();
                entry.block_label = label.clone();
            }
            existing_lock_id
        } else {
            let lid = self.alloc_id("lock");
            self.locks.insert(
                lid.clone(),
                LockEntry {
                    lock_id: lid.clone(),
                    task_id: task_id.to_string(),
                    file_id: file_id.to_string(),
                    block_id: block_id.to_string(),
                    block_label: label.clone(),
                    start_anchor: start_anchor.clone(),
                    end_anchor: end_anchor.clone(),
                },
            );
            lid
        };

        if let Some(task) = self.tasks.get_mut(task_id) {
            task.state = TaskState::AiWorking;
            task.lock_id = Some(lock_id.clone());
            task.start_anchor = start_anchor;
            task.end_anchor = end_anchor;
            task.block_id = block_id.to_string();
            task.block_label = label;
            task.baseline_text = current_text.clone();
            task.error_message = None;
            task.updated_at_ms = now_ms();
        }

        if let Some(rev) = store.get_rev(file_id) {
            self.mark_ai_observed_rev(file_id, rev);
        }

        Ok(ClaimResult {
            status: "LOCKED".to_string(),
            lock_id: Some(lock_id),
            block_id: block_id.to_string(),
            from,
            to,
            current_text: Some(current_text),
            message: None,
        })
    }

    /// Stage an AI edit proposal (`propose_edit` MCP tool) -> transitions to `ReviewReady`.
    pub fn propose_edit(
        &mut self,
        store: &DocStore,
        task_id: &str,
        lock_id: &str,
        replacement_tex: &str,
        explanation: &str,
        warnings: Vec<String>,
    ) -> Result<AiTaskView, LockError> {
        let lock = self
            .locks
            .get(lock_id)
            .ok_or_else(|| LockError::LockNotFound(lock_id.to_string()))?
            .clone();
        if lock.task_id != task_id {
            return Err(LockError::LockNotFound(lock_id.to_string()));
        }

        let file_id = lock.file_id.clone();
        let from = store.resolve_sticky_index(&file_id, &lock.start_anchor)?;
        let to = store.resolve_sticky_index(&file_id, &lock.end_anchor)?.max(from);
        let current_slice = store.slice_utf16(&file_id, from, to)?;
        let hunks = compute_line_diff(&current_slice, replacement_tex);

        let task = self
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        if matches!(
            task.state,
            TaskState::Aborted | TaskState::Resolved | TaskState::Discarded
        ) {
            return Err(LockError::TaskNotActive(task_id.to_string(), task.state));
        }

        let version = (task.revisions.len() as u32) + 1;
        let ts = now_ms();
        task.baseline_text = current_slice;
        task.revisions.push(AiRevision {
            version,
            replacement_tex: replacement_tex.to_string(),
            explanation: explanation.to_string(),
            warnings,
            hunks,
            created_at_ms: ts,
        });
        task.active_revision = task.revisions.len() - 1;
        task.messages.push(ThreadMessage {
            role: "assistant".to_string(),
            text: explanation.to_string(),
            timestamp_ms: ts,
        });
        task.streaming_text.clear();
        task.state = TaskState::ReviewReady;
        task.updated_at_ms = ts;

        self.task_view(store, task_id)
    }

    /// Post a conversational reply without modifying text (`reply_in_thread` MCP tool).
    pub fn reply_in_thread(
        &mut self,
        store: &DocStore,
        task_id: &str,
        message: &str,
    ) -> Result<AiTaskView, LockError> {
        let task = self
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        if matches!(
            task.state,
            TaskState::Aborted | TaskState::Resolved | TaskState::Discarded
        ) {
            return Err(LockError::TaskNotActive(task_id.to_string(), task.state));
        }
        let ts = now_ms();
        task.messages.push(ThreadMessage {
            role: "assistant".to_string(),
            text: message.to_string(),
            timestamp_ms: ts,
        });
        task.streaming_text.clear();
        task.state = TaskState::ReviewReady;
        task.updated_at_ms = ts;
        self.task_view(store, task_id)
    }

    /// Append streaming chunk from ACP `session/update` to active task.
    pub fn append_stream_chunk(
        &mut self,
        store: &DocStore,
        task_id: &str,
        chunk: &str,
    ) -> Result<AiTaskView, LockError> {
        let task = self
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        task.streaming_text.push_str(chunk);
        task.updated_at_ms = now_ms();
        self.task_view(store, task_id)
    }

    /// Mark a task as actively working (e.g. when ACP prompt is sent before `claim_region`).
    pub fn mark_working(&mut self, store: &DocStore, task_id: &str) -> Result<AiTaskView, LockError> {
        let task = self
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        task.state = TaskState::AiWorking;
        task.error_message = None;
        task.updated_at_ms = now_ms();
        self.task_view(store, task_id)
    }

    /// Add a user follow-up message on an existing `ReviewReady` task and transition back to `AiWorking`.
    pub fn queue_followup(
        &mut self,
        store: &DocStore,
        task_id: &str,
        followup_prompt: &str,
    ) -> Result<AiTaskView, LockError> {
        let task = self
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        let ts = now_ms();
        task.messages.push(ThreadMessage {
            role: "user".to_string(),
            text: followup_prompt.to_string(),
            timestamp_ms: ts,
        });
        task.streaming_text.clear();
        task.error_message = None;
        task.state = TaskState::AiWorking;
        task.updated_at_ms = ts;
        self.task_view(store, task_id)
    }

    /// Switch active revision index (`v1`, `v2`, ...) on a `ReviewReady` card.
    pub fn select_revision(
        &mut self,
        store: &DocStore,
        task_id: &str,
        index: usize,
    ) -> Result<AiTaskView, LockError> {
        let task = self
            .tasks
            .get_mut(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        if index < task.revisions.len() {
            task.active_revision = index;
            task.updated_at_ms = now_ms();
        }
        self.task_view(store, task_id)
    }

    /// Accept the active proposal: atomically replace the anchored span AND strip `% @ai` comment lines
    /// in a single Yjs transaction, release the lock, archive thread JSONL, and return a Revert token.
    pub fn accept_task(
        &mut self,
        store: &mut DocStore,
        task_id: &str,
        custom_override_tex: Option<&str>,
        allow_stale: bool,
        archive_dir: Option<&Path>,
    ) -> Result<AcceptResult, LockError> {
        let view = self.task_view(store, task_id)?;
        if view.stale && !allow_stale && custom_override_tex.is_none() {
            return Err(LockError::StaleProposal);
        }

        let task = self
            .tasks
            .get(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?
            .clone();
        let file_id = task.file_id.clone();

        let replacement = if let Some(custom) = custom_override_tex {
            custom.to_string()
        } else if let Some(rev) = task.revisions.get(task.active_revision) {
            rev.replacement_tex.clone()
        } else {
            return Err(LockError::NoRevision);
        };

        let text = store.get_text(&file_id)?;
        let from = store.resolve_sticky_index(&file_id, &task.start_anchor)?;
        let to = store.resolve_sticky_index(&file_id, &task.end_anchor)?.max(from);
        let c_from = store.resolve_sticky_index(&file_id, &task.comment_start_anchor)?;
        let c_to = store
            .resolve_sticky_index(&file_id, &task.comment_end_anchor)?
            .max(c_from);
        let (c_line_from, c_line_to) = expand_full_line_utf16(&text, c_from, c_to);

        let mut edits: Vec<(u32, u32, String)> = vec![(from, to, replacement.clone())];

        // Strip opening `% @ai` line if it lies outside the target replacement span
        if c_line_to <= from || c_line_from >= to {
            edits.push((c_line_from, c_line_to, String::new()));
        }

        // Strip optional closing `% @ai }` line if present and outside target span
        if let Some((ref cs, ref ce)) = task.close_comment_anchors {
            let cf = store.resolve_sticky_index(&file_id, cs)?;
            let ct = store.resolve_sticky_index(&file_id, ce)?.max(cf);
            let (cl_from, cl_to) = expand_full_line_utf16(&text, cf, ct);
            if (cl_to <= from || cl_from >= to) && (cl_to <= c_line_from || cl_from >= c_line_to) {
                edits.push((cl_from, cl_to, String::new()));
            }
        }

        // Compute bounding range for 1-click Revert token before applying edits
        let min_u16 = edits.iter().map(|e| e.0).min().unwrap_or(from);
        let max_u16 = edits.iter().map(|e| e.1).max().unwrap_or(to);
        let previous_full_slice = store.slice_utf16(&file_id, min_u16, max_u16)?;

        let old_total_len = text.encode_utf16().count() as u32;
        let sync = store.apply_multi_range_edits(&file_id, edits)?;
        let new_text = store.get_text(&file_id)?;
        let new_total_len = new_text.encode_utf16().count() as u32;
        let delta_len = new_total_len as i64 - old_total_len as i64;
        let applied_to = ((max_u16 as i64) + delta_len).max(min_u16 as i64) as u32;

        // Release lock & mark task resolved
        if let Some(ref lid) = task.lock_id {
            self.locks.remove(lid);
        }
        if let Some(t) = self.tasks.get_mut(task_id) {
            t.state = TaskState::Resolved;
            t.lock_id = None;
            t.updated_at_ms = now_ms();
        }
        let resolved_view = self.task_view(store, task_id)?;
        if let Some(dir) = archive_dir {
            let _ = archive_thread_jsonl(dir, &resolved_view);
        }

        Ok(AcceptResult {
            task: resolved_view,
            sync,
            revert: RevertAiRecord {
                task_id: task_id.to_string(),
                file_id,
                block_label: task.block_label,
                applied_from: min_u16,
                applied_to,
                previous_full_slice,
            },
        })
    }

    /// Take Over (Abort) an active task immediately, releasing its soft-lock.
    pub fn abort_task(
        &mut self,
        store: &DocStore,
        task_id: &str,
        archive_dir: Option<&Path>,
    ) -> Result<AiTaskView, LockError> {
        let lock_id = self
            .tasks
            .get(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?
            .lock_id
            .clone();
        if let Some(lid) = lock_id {
            self.locks.remove(&lid);
        }
        if let Some(t) = self.tasks.get_mut(task_id) {
            t.state = TaskState::Aborted;
            t.lock_id = None;
            t.updated_at_ms = now_ms();
        }
        let view = self.task_view(store, task_id)?;
        if let Some(dir) = archive_dir {
            let _ = archive_thread_jsonl(dir, &view);
        }
        Ok(view)
    }

    /// Reject/discard a proposal, releasing its lock while leaving the `.tex` file untouched.
    pub fn reject_task(
        &mut self,
        store: &DocStore,
        task_id: &str,
        archive_dir: Option<&Path>,
    ) -> Result<AiTaskView, LockError> {
        let lock_id = self
            .tasks
            .get(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?
            .lock_id
            .clone();
        if let Some(lid) = lock_id {
            self.locks.remove(&lid);
        }
        if let Some(t) = self.tasks.get_mut(task_id) {
            t.state = TaskState::Discarded;
            t.lock_id = None;
            t.updated_at_ms = now_ms();
        }
        let view = self.task_view(store, task_id)?;
        if let Some(dir) = archive_dir {
            let _ = archive_thread_jsonl(dir, &view);
        }
        Ok(view)
    }

    /// Release all active locks on an unexpected agent crash and transition working tasks to Error.
    pub fn fail_active_tasks_for_file(
        &mut self,
        store: &DocStore,
        file_id: Option<&str>,
        error_msg: &str,
    ) -> Vec<AiTaskView> {
        let affected: Vec<String> = self
            .tasks
            .values()
            .filter(|t| {
                file_id.map(|f| f == t.file_id).unwrap_or(true)
                    && matches!(t.state, TaskState::AiWorking | TaskState::Queued)
            })
            .map(|t| t.task_id.clone())
            .collect();

        let mut views = Vec::new();
        for tid in affected {
            if let Some(t) = self.tasks.get_mut(&tid) {
                if let Some(lid) = t.lock_id.take() {
                    self.locks.remove(&lid);
                }
                t.state = TaskState::Error;
                t.error_message = Some(error_msg.to_string());
                t.updated_at_ms = now_ms();
            }
            if let Ok(v) = self.task_view(store, &tid) {
                views.push(v);
            }
        }
        views
    }

    /// Resolve live UTF-16 coordinates and stale flag for a single task.
    pub fn task_view(&self, store: &DocStore, task_id: &str) -> Result<AiTaskView, LockError> {
        let t = self
            .tasks
            .get(task_id)
            .ok_or_else(|| LockError::TaskNotFound(task_id.to_string()))?;
        let from = store
            .resolve_sticky_index(&t.file_id, &t.start_anchor)
            .unwrap_or(0);
        let to = store
            .resolve_sticky_index(&t.file_id, &t.end_anchor)
            .unwrap_or(from)
            .max(from);
        let comment_from = store
            .resolve_sticky_index(&t.file_id, &t.comment_start_anchor)
            .unwrap_or(0);
        let comment_to = store
            .resolve_sticky_index(&t.file_id, &t.comment_end_anchor)
            .unwrap_or(comment_from)
            .max(comment_from);
        let stale = if t.state == TaskState::ReviewReady && !t.revisions.is_empty() {
            store
                .slice_utf16(&t.file_id, from, to)
                .map(|cur| cur != t.baseline_text)
                .unwrap_or(false)
        } else {
            false
        };

        Ok(AiTaskView {
            task_id: t.task_id.clone(),
            file_id: t.file_id.clone(),
            comment_id: t.comment_id.clone(),
            block_id: t.block_id.clone(),
            block_label: t.block_label.clone(),
            prompt: t.prompt.clone(),
            state: t.state,
            lock_id: t.lock_id.clone(),
            from,
            to,
            comment_from,
            comment_to,
            stale,
            revisions: t.revisions.clone(),
            active_revision: t.active_revision,
            messages: t.messages.clone(),
            streaming_text: t.streaming_text.clone(),
            acp_session_id: t.acp_session_id.clone(),
            error_message: t.error_message.clone(),
            created_at_ms: t.created_at_ms,
            updated_at_ms: t.updated_at_ms,
        })
    }

    pub fn list_tasks(&self, store: &DocStore, file_id: Option<&str>) -> Vec<AiTaskView> {
        let mut ids: Vec<String> = self
            .tasks
            .values()
            .filter(|t| file_id.map(|f| f == t.file_id).unwrap_or(true))
            .map(|t| t.task_id.clone())
            .collect();
        ids.sort();
        ids.into_iter()
            .filter_map(|id| self.task_view(store, &id).ok())
            .collect()
    }

    pub fn list_pending_tasks(&self, store: &DocStore) -> Vec<AiTaskView> {
        self.list_tasks(store, None)
            .into_iter()
            .filter(|t| matches!(t.state, TaskState::Queued | TaskState::AiWorking))
            .collect()
    }

    pub fn list_locks(&self, store: &DocStore, file_id: Option<&str>) -> Vec<LockView> {
        self.locks
            .values()
            .filter(|l| file_id.map(|f| f == l.file_id).unwrap_or(true))
            .filter_map(|l| {
                let from = store.resolve_sticky_index(&l.file_id, &l.start_anchor).ok()?;
                let to = store
                    .resolve_sticky_index(&l.file_id, &l.end_anchor)
                    .ok()?
                    .max(from);
                Some(LockView {
                    lock_id: l.lock_id.clone(),
                    task_id: l.task_id.clone(),
                    file_id: l.file_id.clone(),
                    block_id: l.block_id.clone(),
                    block_label: l.block_label.clone(),
                    from,
                    to,
                })
            })
            .collect()
    }
}

/// Append a resolved/archived thread to `<cacheDir>/threads/<file-hash>.jsonl`.
pub fn archive_thread_jsonl(cache_dir: &Path, task: &AiTaskView) -> std::io::Result<()> {
    let threads_dir = cache_dir.join("threads");
    fs::create_dir_all(&threads_dir)?;
    let mut hasher = Sha256::new();
    hasher.update(task.file_id.as_bytes());
    let hash = format!("{:x}", hasher.finalize());
    let path = threads_dir.join(format!("{}.jsonl", &hash[..16]));
    let mut f = OpenOptions::new().create(true).append(true).open(path)?;
    let line = serde_json::to_string(task).unwrap_or_default();
    writeln!(f, "{line}")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    const SAMPLE_DOC: &str = r#"\documentclass[10pt]{article}
\usepackage[subject=physics]{fancytests}
\begin{document}
\exercise Moto rettilineo.
\begin{parts}
  \itemx[pts=1] Primo quesito.
\end{parts}

\exercise Piano inclinato.
\begin{parts}
  % @ai change to a ski lift
  \itemx[pts=2] Un blocco scende lungo un piano inclinato.
\end{parts}
\finalscore
\end{document}
"#;

    #[test]
    fn concurrent_human_edit_above_locked_region_zero_drift_and_clean_accept() {
        let mut store = DocStore::new();
        let snap = store.open_in_memory("f1", PathBuf::from("exam.tex"), SAMPLE_DOC);
        let mut mgr = LockManager::new();

        let ai = &snap.ast.ai_comments[0];
        let target = &ai.default_target;

        // 1. Dispatch task and claim lock on ex-2.item-1
        let task = mgr
            .create_task(
                &mut store,
                "f1",
                &ai.id,
                &target.block_id,
                &target.label,
                &ai.prompt,
                target.span.start as u32,
                target.span.end as u32,
                ai.comment_span.start as u32,
                ai.comment_span.end as u32,
                None,
            )
            .unwrap();
        let claim = mgr
            .claim_region(&mut store, &task.task_id, "f1", &target.block_id, None, None, 0)
            .unwrap();
        assert_eq!(claim.status, "LOCKED");
        let lock_id = claim.lock_id.unwrap();

        // 2. Human concurrently edits Exercise 1 ABOVE the locked Exercise 2!
        let ex1_pos = store.get_text("f1").unwrap().find("Primo quesito.").unwrap();
        let ex1_u16 = store.get_text("f1").unwrap()[..ex1_pos]
            .encode_utf16()
            .count() as u32;
        store
            .apply_range_replace(
                "f1",
                ex1_u16,
                ex1_u16 + "Primo quesito.".len() as u32,
                "Primo quesito modificato dal docente mentre l'AI lavora!",
            )
            .unwrap();

        // 3. AI proposes an edit for the locked item — lock coordinates must have shifted automatically!
        let proposed = "\\itemx[pts=2] Uno sciatore risale su uno skilift inclinato.";
        let review = mgr
            .propose_edit(
                &store,
                &task.task_id,
                &lock_id,
                proposed,
                "Sostituito il piano inclinato con uno skilift.",
                vec![],
            )
            .unwrap();
        assert_eq!(review.state, TaskState::ReviewReady);
        assert!(!review.stale, "Edit in Exercise 1 must NOT make Exercise 2 stale!");
        assert_eq!(review.revisions.len(), 1);
        assert!(review
            .revisions[0]
            .hunks
            .iter()
            .any(|h| h.kind == DiffLineKind::Add && h.text.contains("skilift")));

        // 4. Accept proposal -> applies replacement + strips `% @ai` line + keeps human edit in Ex 1 intact!
        let accepted = mgr
            .accept_task(&mut store, &task.task_id, None, false, None)
            .unwrap();
        assert_eq!(accepted.task.state, TaskState::Resolved);
        let final_text = store.get_text("f1").unwrap();
        assert!(final_text.contains("Primo quesito modificato dal docente"));
        assert!(final_text.contains("Uno sciatore risale su uno skilift"));
        assert!(!final_text.contains("% @ai"));
        assert!(mgr.list_locks(&store, Some("f1")).is_empty());
    }

    #[test]
    fn stale_detection_and_overlapping_lock_queueing_and_takeover() {
        let mut store = DocStore::new();
        let snap = store.open_in_memory("f1", PathBuf::from("exam.tex"), SAMPLE_DOC);
        let mut mgr = LockManager::new();
        let ai = &snap.ast.ai_comments[0];
        let target = &ai.default_target;

        let t1 = mgr
            .create_task(
                &mut store,
                "f1",
                &ai.id,
                &target.block_id,
                &target.label,
                "first",
                target.span.start as u32,
                target.span.end as u32,
                ai.comment_span.start as u32,
                ai.comment_span.end as u32,
                None,
            )
            .unwrap();
        let t2 = mgr
            .create_task(
                &mut store,
                "f1",
                "ai-2",
                &target.block_id,
                &target.label,
                "second overlapping",
                target.span.start as u32,
                target.span.end as u32,
                ai.comment_span.start as u32,
                ai.comment_span.end as u32,
                None,
            )
            .unwrap();

        let c1 = mgr
            .claim_region(&mut store, &t1.task_id, "f1", &target.block_id, None, None, 0)
            .unwrap();
        assert_eq!(c1.status, "LOCKED");

        // Second overlapping claim must be queued, not double-locked
        let c2 = mgr
            .claim_region(&mut store, &t2.task_id, "f1", &target.block_id, None, None, 0)
            .unwrap();
        assert_eq!(c2.status, "QUEUED_OVERLAP");

        // Propose on t1, then mutate locked region -> must flag stale and block blind Accept
        let lid = c1.lock_id.unwrap();
        mgr.propose_edit(&store, &t1.task_id, &lid, "\\itemx[pts=2] Nuova versione.", "ok", vec![])
            .unwrap();
        let pos = store.get_text("f1").unwrap().find("Un blocco").unwrap();
        let u16_pos = store.get_text("f1").unwrap()[..pos].encode_utf16().count() as u32;
        store
            .apply_range_replace("f1", u16_pos, u16_pos + 9, "Una slitta")
            .unwrap();
        assert!(mgr.task_view(&store, &t1.task_id).unwrap().stale);
        assert!(matches!(
            mgr.accept_task(&mut store, &t1.task_id, None, false, None),
            Err(LockError::StaleProposal)
        ));

        // Take Over aborts t1 and immediately unlocks so t2 can now claim!
        let aborted = mgr.abort_task(&store, &t1.task_id, None).unwrap();
        assert_eq!(aborted.state, TaskState::Aborted);
        let c2_retry = mgr
            .claim_region(&mut store, &t2.task_id, "f1", &target.block_id, None, None, 0)
            .unwrap();
        assert_eq!(c2_retry.status, "LOCKED");
    }
}
