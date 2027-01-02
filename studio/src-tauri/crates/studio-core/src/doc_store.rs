use crate::parser::{parse_document, DocumentAst};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;
use yrs::updates::decoder::Decode;
use yrs::{
    Assoc, Doc, GetString, IndexedSequence, OffsetKind, Options, ReadTxn, StateVector, StickyIndex,
    Text, Transact, Update,
};

#[derive(Debug, Error)]
pub enum DocStoreError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Document not open: {0}")]
    NotOpen(String),
    #[error("Invalid Yjs update payload: {0}")]
    InvalidUpdate(String),
    #[error("Invalid edit range: {from}..{to} (len {len})")]
    InvalidRange { from: u32, to: u32, len: u32 },
    #[error("Could not create CRDT relative anchor at UTF-16 offset {0}")]
    AnchorFailed(u32),
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenDocSnapshot {
    pub file_id: String,
    pub path: PathBuf,
    pub yjs_state: Vec<u8>,
    pub text: String,
    pub dirty: bool,
    pub rev: u64,
    pub ast: DocumentAst,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DocSyncResult {
    pub file_id: String,
    pub dirty: bool,
    pub rev: u64,
    pub ast: DocumentAst,
    /// Present when the backend initiated the edit so the frontend Y.Doc can apply it.
    pub yjs_update: Option<Vec<u8>>,
}

#[derive(Debug, Clone)]
struct RevSnapshot {
    rev: u64,
    text: String,
    by_human: bool,
}

struct OpenDoc {
    path: PathBuf,
    doc: Doc,
    dirty: bool,
    rev: u64,
    last_saved_text: String,
    last_human_edit_ms: u64,
    last_human_edit_range: Option<(u32, u32)>,
    history: VecDeque<RevSnapshot>,
}

const MAX_HISTORY: usize = 32;

impl OpenDoc {
    fn new(path: PathBuf, content: String) -> Self {
        let mut opts = Options::default();
        opts.offset_kind = OffsetKind::Utf16;
        let doc = Doc::with_options(opts);
        {
            let text = doc.get_or_insert_text("content");
            let mut txn = doc.transact_mut();
            text.insert(&mut txn, 0, &content);
        }
        let mut history = VecDeque::with_capacity(MAX_HISTORY);
        history.push_back(RevSnapshot {
            rev: 1,
            text: content.clone(),
            by_human: false,
        });
        Self {
            path,
            doc,
            dirty: false,
            rev: 1,
            last_saved_text: content,
            last_human_edit_ms: 0,
            last_human_edit_range: None,
            history,
        }
    }

    fn current_text(&self) -> String {
        let text = self.doc.get_or_insert_text("content");
        let txn = self.doc.transact();
        text.get_string(&txn)
    }

    fn full_state_update(&self) -> Vec<u8> {
        let txn = self.doc.transact();
        txn.encode_state_as_update_v1(&StateVector::default())
    }

    fn push_history(&mut self, text: String, by_human: bool) {
        if self.history.len() >= MAX_HISTORY {
            self.history.pop_front();
        }
        self.history.push_back(RevSnapshot {
            rev: self.rev,
            text,
            by_human,
        });
    }
}

/// Convert UTF-16 code-unit offset inside `s` to a valid UTF-8 byte offset.
pub fn utf16_to_byte_offset(s: &str, utf16_pos: u32) -> usize {
    let target = utf16_pos as usize;
    let mut u16_acc = 0usize;
    for (byte_idx, ch) in s.char_indices() {
        if u16_acc >= target {
            return byte_idx;
        }
        u16_acc += ch.len_utf16();
    }
    s.len()
}

/// Compute a minimal changed UTF-16 range between two strings (for human activity tracking).
fn approx_changed_utf16_range(old: &str, new: &str) -> Option<(u32, u32)> {
    if old == new {
        return None;
    }
    let old_u16: Vec<u16> = old.encode_utf16().collect();
    let new_u16: Vec<u16> = new.encode_utf16().collect();
    let mut prefix = 0usize;
    let min_len = old_u16.len().min(new_u16.len());
    while prefix < min_len && old_u16[prefix] == new_u16[prefix] {
        prefix += 1;
    }
    let mut suffix = 0usize;
    while suffix < (min_len - prefix)
        && old_u16[old_u16.len() - 1 - suffix] == new_u16[new_u16.len() - 1 - suffix]
    {
        suffix += 1;
    }
    let end = new_u16.len().saturating_sub(suffix);
    Some((prefix as u32, end.max(prefix) as u32))
}

/// Produce a compact unified line diff between `old` and `new` for `get_recent_user_edits`.
pub fn format_unified_diff(old: &str, new: &str) -> String {
    if old == new {
        return String::new();
    }
    let old_lines: Vec<&str> = old.lines().collect();
    let new_lines: Vec<&str> = new.lines().collect();
    let mut prefix = 0usize;
    while prefix < old_lines.len()
        && prefix < new_lines.len()
        && old_lines[prefix] == new_lines[prefix]
    {
        prefix += 1;
    }
    let mut suffix = 0usize;
    while suffix < (old_lines.len() - prefix)
        && suffix < (new_lines.len() - prefix)
        && old_lines[old_lines.len() - 1 - suffix] == new_lines[new_lines.len() - 1 - suffix]
    {
        suffix += 1;
    }
    let old_mid_end = old_lines.len() - suffix;
    let new_mid_end = new_lines.len() - suffix;
    let ctx_start = prefix.saturating_sub(2);
    let ctx_end_old = (old_mid_end + 2).min(old_lines.len());
    let ctx_end_new = (new_mid_end + 2).min(new_lines.len());

    let mut out = String::new();
    out.push_str(&format!(
        "@@ -{},{} +{},{} @@\n",
        ctx_start + 1,
        ctx_end_old - ctx_start,
        ctx_start + 1,
        ctx_end_new - ctx_start
    ));
    for line in &old_lines[ctx_start..prefix] {
        out.push(' ');
        out.push_str(line);
        out.push('\n');
    }
    for line in &old_lines[prefix..old_mid_end] {
        out.push('-');
        out.push_str(line);
        out.push('\n');
    }
    for line in &new_lines[prefix..new_mid_end] {
        out.push('+');
        out.push_str(line);
        out.push('\n');
    }
    for line in &old_lines[old_mid_end..ctx_end_old] {
        out.push(' ');
        out.push_str(line);
        out.push('\n');
    }
    out
}

/// Authoritative CRDT document registry for all currently open tabs.
#[derive(Default)]
pub struct DocStore {
    docs: HashMap<String, OpenDoc>,
}

impl DocStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn open_file(&mut self, path: &Path) -> Result<OpenDocSnapshot, DocStoreError> {
        let canonical = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        let file_id = canonical.to_string_lossy().to_string();

        if !self.docs.contains_key(&file_id) {
            let raw = fs::read_to_string(&canonical)?;
            let normalized = raw.replace("\r\n", "\n");
            self.docs
                .insert(file_id.clone(), OpenDoc::new(canonical.clone(), normalized));
        }

        let entry = self
            .docs
            .get(&file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.clone()))?;
        let text = entry.current_text();
        let ast = parse_document(&text);
        Ok(OpenDocSnapshot {
            file_id,
            path: entry.path.clone(),
            yjs_state: entry.full_state_update(),
            text,
            dirty: entry.dirty,
            rev: entry.rev,
            ast,
        })
    }

    pub fn open_in_memory(&mut self, file_id: &str, path: PathBuf, content: &str) -> OpenDocSnapshot {
        let normalized = content.replace("\r\n", "\n");
        let entry = OpenDoc::new(path.clone(), normalized);
        let text = entry.current_text();
        let yjs_state = entry.full_state_update();
        let rev = entry.rev;
        let ast = parse_document(&text);
        self.docs.insert(file_id.to_string(), entry);
        OpenDocSnapshot {
            file_id: file_id.to_string(),
            path,
            yjs_state,
            text,
            dirty: false,
            rev,
            ast,
        }
    }

    pub fn close_file(&mut self, file_id: &str) {
        self.docs.remove(file_id);
    }

    pub fn open_file_ids(&self) -> Vec<String> {
        self.docs.keys().cloned().collect()
    }

    pub fn get_path(&self, file_id: &str) -> Option<PathBuf> {
        self.docs.get(file_id).map(|d| d.path.clone())
    }

    pub fn get_rev(&self, file_id: &str) -> Option<u64> {
        self.docs.get(file_id).map(|d| d.rev)
    }

    pub fn is_dirty(&self, file_id: &str) -> Option<bool> {
        self.docs.get(file_id).map(|d| d.dirty)
    }

    /// Apply a binary Yjs v1 update emitted by CodeMirror 6 (`y-codemirror.next`).
    pub fn apply_client_update(
        &mut self,
        file_id: &str,
        update_bytes: &[u8],
    ) -> Result<DocSyncResult, DocStoreError> {
        let entry = self
            .docs
            .get_mut(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;

        let prev_text = entry.current_text();
        let update =
            Update::decode_v1(update_bytes).map_err(|e| DocStoreError::InvalidUpdate(e.to_string()))?;
        {
            let mut txn = entry.doc.transact_mut();
            txn.apply_update(update)
                .map_err(|e| DocStoreError::InvalidUpdate(e.to_string()))?;
        }

        let text = entry.current_text();
        if let Some(changed) = approx_changed_utf16_range(&prev_text, &text) {
            entry.last_human_edit_ms = now_ms();
            entry.last_human_edit_range = Some(changed);
        }
        entry.rev += 1;
        entry.dirty = text != entry.last_saved_text;
        entry.push_history(text.clone(), true);
        let ast = parse_document(&text);

        Ok(DocSyncResult {
            file_id: file_id.to_string(),
            dirty: entry.dirty,
            rev: entry.rev,
            ast,
            yjs_update: None,
        })
    }

    /// Apply a surgical UTF-16 span replacement initiated on the backend.
    pub fn apply_range_replace(
        &mut self,
        file_id: &str,
        from_utf16: u32,
        to_utf16: u32,
        replacement: &str,
    ) -> Result<DocSyncResult, DocStoreError> {
        self.apply_multi_range_edits(file_id, vec![(from_utf16, to_utf16, replacement.to_string())])
    }

    /// Apply multiple non-overlapping UTF-16 edits in a single atomic Yjs transaction
    /// (e.g. AI Accept: replaces target block + strips `% @ai` comment lines atomically).
    pub fn apply_multi_range_edits(
        &mut self,
        file_id: &str,
        mut edits: Vec<(u32, u32, String)>,
    ) -> Result<DocSyncResult, DocStoreError> {
        let entry = self
            .docs
            .get_mut(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;

        // Sort descending by start offset so earlier replacements never shift later offsets.
        edits.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));

        let sv_before = {
            let txn = entry.doc.transact();
            txn.state_vector()
        };

        {
            let text_ref = entry.doc.get_or_insert_text("content");
            let mut txn = entry.doc.transact_mut();
            let current_len = text_ref.len(&txn);
            // Validate ranges before mutating
            for &(from, to, _) in &edits {
                if from > to || to > current_len {
                    return Err(DocStoreError::InvalidRange {
                        from,
                        to,
                        len: current_len,
                    });
                }
            }
            for (from, to, replacement) in edits {
                if to > from {
                    text_ref.remove_range(&mut txn, from, to - from);
                }
                if !replacement.is_empty() {
                    text_ref.insert(&mut txn, from, &replacement);
                }
            }
        }

        let diff = {
            let txn = entry.doc.transact();
            txn.encode_state_as_update_v1(&sv_before)
        };

        let text = entry.current_text();
        entry.rev += 1;
        entry.dirty = text != entry.last_saved_text;
        entry.push_history(text.clone(), false);
        let ast = parse_document(&text);

        Ok(DocSyncResult {
            file_id: file_id.to_string(),
            dirty: entry.dirty,
            rev: entry.rev,
            ast,
            yjs_update: Some(diff),
        })
    }

    /// Create a CRDT `StickyIndex` relative anchor at a UTF-16 offset.
    pub fn create_sticky_index(
        &mut self,
        file_id: &str,
        utf16_offset: u32,
        assoc: Assoc,
    ) -> Result<StickyIndex, DocStoreError> {
        let entry = self
            .docs
            .get_mut(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;
        let text_ref = entry.doc.get_or_insert_text("content");
        let mut txn = entry.doc.transact_mut();
        let len = text_ref.len(&txn);
        let clamped = utf16_offset.min(len);
        text_ref
            .sticky_index(&mut txn, clamped, assoc)
            .ok_or(DocStoreError::AnchorFailed(clamped))
    }

    /// Resolve a previously created `StickyIndex` back to its current live UTF-16 offset.
    pub fn resolve_sticky_index(
        &self,
        file_id: &str,
        anchor: &StickyIndex,
    ) -> Result<u32, DocStoreError> {
        let entry = self
            .docs
            .get(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;
        let text_ref = entry.doc.get_or_insert_text("content");
        let txn = entry.doc.transact();
        let len = text_ref.len(&txn);
        Ok(anchor
            .get_offset(&txn)
            .map(|o| o.index.min(len))
            .unwrap_or(len))
    }

    /// Read a UTF-16 slice of the current live Yjs document.
    pub fn slice_utf16(
        &self,
        file_id: &str,
        from_utf16: u32,
        to_utf16: u32,
    ) -> Result<String, DocStoreError> {
        let text = self.get_text(file_id)?;
        let b_from = utf16_to_byte_offset(&text, from_utf16);
        let b_to = utf16_to_byte_offset(&text, to_utf16).max(b_from);
        Ok(text[b_from..b_to].to_string())
    }

    /// Check if the human edited overlapping `[from, to]` within `window_ms` (e.g. 3000ms).
    pub fn is_user_active_in_range(
        &self,
        file_id: &str,
        from_utf16: u32,
        to_utf16: u32,
        window_ms: u64,
    ) -> bool {
        let Some(entry) = self.docs.get(file_id) else {
            return false;
        };
        if entry.last_human_edit_ms == 0 {
            return false;
        }
        let elapsed = now_ms().saturating_sub(entry.last_human_edit_ms);
        if elapsed > window_ms {
            return false;
        }
        if let Some((h_from, h_to)) = entry.last_human_edit_range {
            h_from <= to_utf16 && h_to >= from_utf16
        } else {
            false
        }
    }

    /// Return a compact unified diff of edits since `since_rev` (Cleo attribution awareness).
    pub fn get_recent_user_edits(
        &self,
        file_id: &str,
        since_rev: u64,
    ) -> Result<(u64, String, bool), DocStoreError> {
        let entry = self
            .docs
            .get(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;
        let current = entry.current_text();
        let baseline = entry
            .history
            .iter()
            .rev()
            .find(|s| s.rev <= since_rev)
            .or_else(|| entry.history.front());
        let has_human = entry
            .history
            .iter()
            .any(|s| s.rev > since_rev && s.by_human);
        let diff = match baseline {
            Some(snap) => format_unified_diff(&snap.text, &current),
            None => String::new(),
        };
        Ok((entry.rev, diff, has_human))
    }

    /// Reload a clean open file if changed externally on disk (e.g. git checkout).
    pub fn reload_from_disk_if_clean(
        &mut self,
        file_id: &str,
    ) -> Result<Option<DocSyncResult>, DocStoreError> {
        let (path, dirty, current_len) = {
            let entry = self
                .docs
                .get(file_id)
                .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;
            let len = entry.current_text().encode_utf16().count() as u32;
            (entry.path.clone(), entry.dirty, len)
        };
        if dirty || !path.is_file() {
            return Ok(None);
        }
        let disk = fs::read_to_string(&path)?.replace("\r\n", "\n");
        let cur = self.get_text(file_id)?;
        if disk == cur {
            return Ok(None);
        }
        let mut res = self.apply_range_replace(file_id, 0, current_len, &disk)?;
        if let Some(entry) = self.docs.get_mut(file_id) {
            entry.last_saved_text = disk;
            entry.dirty = false;
            res.dirty = false;
        }
        Ok(Some(res))
    }

    pub fn save_file(&mut self, file_id: &str) -> Result<bool, DocStoreError> {
        let entry = self
            .docs
            .get_mut(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;
        let text = entry.current_text();
        let tmp = entry.path.with_extension("tex.studio-tmp");
        fs::write(&tmp, &text)?;
        fs::rename(&tmp, &entry.path)?;
        entry.last_saved_text = text;
        entry.dirty = false;
        Ok(true)
    }

    pub fn get_text(&self, file_id: &str) -> Result<String, DocStoreError> {
        let entry = self
            .docs
            .get(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;
        Ok(entry.current_text())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use yrs::updates::decoder::Decode;

    #[test]
    fn yrs_doc_store_handles_utf16_italian_edits_and_binary_sync() {
        let mut store = DocStore::new();
        let initial = "\\testheader[title={Energia e velocità}]\n\\exercise Perché cade?\n";
        let snap = store.open_in_memory("test-doc", PathBuf::from("test.tex"), initial);
        assert!(!snap.dirty);

        let mut opts = Options::default();
        opts.offset_kind = OffsetKind::Utf16;
        let client = Doc::with_options(opts);
        {
            let mut txn = client.transact_mut();
            let u = Update::decode_v1(&snap.yjs_state).unwrap();
            txn.apply_update(u).unwrap();
        }
        assert_eq!(
            client.get_or_insert_text("content").get_string(&client.transact()),
            initial
        );

        // Anchor the start of "\exercise" before inserting above it
        let ex_pos = initial.find("\\exercise").unwrap();
        let ex_u16 = initial[..ex_pos].encode_utf16().count() as u32;
        let anchor = store
            .create_sticky_index("test-doc", ex_u16, Assoc::After)
            .unwrap();

        let title_pos = initial.find("velocità").unwrap();
        let utf16_from = initial[..title_pos].encode_utf16().count() as u32;
        let utf16_to = utf16_from + "velocità".encode_utf16().count() as u32;

        let res = store
            .apply_range_replace("test-doc", utf16_from, utf16_to, "dinamica e lavoro")
            .unwrap();
        assert!(res.dirty);
        let diff = res.yjs_update.expect("diff update");

        // Verify relative anchor tracked the exact shifted position of "\exercise"!
        let shifted = store.resolve_sticky_index("test-doc", &anchor).unwrap();
        let live_text = store.get_text("test-doc").unwrap();
        let new_ex_u16 = live_text[..live_text.find("\\exercise").unwrap()]
            .encode_utf16()
            .count() as u32;
        assert_eq!(shifted, new_ex_u16);

        // Verify client convergence
        {
            let mut txn = client.transact_mut();
            let u = Update::decode_v1(&diff).unwrap();
            txn.apply_update(u).unwrap();
        }
        let client_text = client
            .get_or_insert_text("content")
            .get_string(&client.transact());
        assert_eq!(client_text, live_text);
        assert!(client_text.contains("Energia e dinamica e lavoro"));
        assert!(client_text.contains("Perché cade?"));
    }
}
