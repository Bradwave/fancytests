use crate::parser::{parse_document, DocumentAst};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use yrs::updates::decoder::Decode;
use yrs::{Doc, GetString, OffsetKind, Options, ReadTxn, StateVector, Text, Transact, Update};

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

struct OpenDoc {
    path: PathBuf,
    doc: Doc,
    dirty: bool,
    rev: u64,
    last_saved_text: String,
}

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
        Self {
            path,
            doc,
            dirty: false,
            rev: 1,
            last_saved_text: content,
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
            // Normalize CRLF on open so UTF-16 spans and Yjs positions are uniform across macOS/Windows.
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

    /// Open an in-memory document (useful for tests or unsaved buffers).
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

        let update =
            Update::decode_v1(update_bytes).map_err(|e| DocStoreError::InvalidUpdate(e.to_string()))?;
        {
            let mut txn = entry.doc.transact_mut();
            txn.apply_update(update)
                .map_err(|e| DocStoreError::InvalidUpdate(e.to_string()))?;
        }

        let text = entry.current_text();
        entry.rev += 1;
        entry.dirty = text != entry.last_saved_text;
        let ast = parse_document(&text);

        Ok(DocSyncResult {
            file_id: file_id.to_string(),
            dirty: entry.dirty,
            rev: entry.rev,
            ast,
            yjs_update: None,
        })
    }

    /// Apply a surgical UTF-16 span replacement initiated on the backend (e.g. Preamble Bar chip edit or AI patch)
    /// and return the binary Yjs diff update to sync back to CodeMirror.
    pub fn apply_range_replace(
        &mut self,
        file_id: &str,
        from_utf16: u32,
        to_utf16: u32,
        replacement: &str,
    ) -> Result<DocSyncResult, DocStoreError> {
        let entry = self
            .docs
            .get_mut(file_id)
            .ok_or_else(|| DocStoreError::NotOpen(file_id.to_string()))?;

        let sv_before = {
            let txn = entry.doc.transact();
            txn.state_vector()
        };

        {
            let text_ref = entry.doc.get_or_insert_text("content");
            let mut txn = entry.doc.transact_mut();
            let current_len = text_ref.len(&txn);
            if from_utf16 > to_utf16 || to_utf16 > current_len {
                return Err(DocStoreError::InvalidRange {
                    from: from_utf16,
                    to: to_utf16,
                    len: current_len,
                });
            }
            if to_utf16 > from_utf16 {
                text_ref.remove_range(&mut txn, from_utf16, to_utf16 - from_utf16);
            }
            if !replacement.is_empty() {
                text_ref.insert(&mut txn, from_utf16, replacement);
            }
        }

        let diff = {
            let txn = entry.doc.transact();
            txn.encode_state_as_update_v1(&sv_before)
        };

        let text = entry.current_text();
        entry.rev += 1;
        entry.dirty = text != entry.last_saved_text;
        let ast = parse_document(&text);

        Ok(DocSyncResult {
            file_id: file_id.to_string(),
            dirty: entry.dirty,
            rev: entry.rev,
            ast,
            yjs_update: Some(diff),
        })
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

        // Mirror client Y.Doc receiving initial state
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

        // Perform a backend UTF-16 range replace after accented character `à`
        let title_pos = initial.find("velocità").unwrap();
        let utf16_from = initial[..title_pos].encode_utf16().count() as u32;
        let utf16_to = utf16_from + "velocità".encode_utf16().count() as u32;

        let res = store
            .apply_range_replace("test-doc", utf16_from, utf16_to, "dinamica")
            .unwrap();
        assert!(res.dirty);
        let diff = res.yjs_update.expect("diff update");

        // Apply diff on client and confirm byte-for-byte convergence
        {
            let mut txn = client.transact_mut();
            let u = Update::decode_v1(&diff).unwrap();
            txn.apply_update(u).unwrap();
        }
        let client_text = client
            .get_or_insert_text("content")
            .get_string(&client.transact());
        assert_eq!(client_text, store.get_text("test-doc").unwrap());
        assert!(client_text.contains("Energia e dinamica"));
        assert!(client_text.contains("Perché cade?"));
    }
}

