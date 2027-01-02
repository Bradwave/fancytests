use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use studio_core::ai::acp_client::{AcpManager, AcpRuntimeStatus, AcpSpawnConfig};
use studio_core::ai::context::{
    build_external_mcp_trigger, build_first_turn_prompt, build_followup_turn_prompt,
};
use studio_core::ai::mcp_server::{start_mcp_server, BridgeState, McpServerHandle, McpServerInfo, StudioEvent};
use studio_core::compiler::figure_cache::{render_figure_svg, FigureSvgResult};
use studio_core::compiler::latex::{
    batch_export, compile_variant, open_externally, BatchExportResult, CompileResult, ExamVariant,
};
use studio_core::compiler::synctex::{SyncTexIndex, SyncTexPdfTarget, SyncTexSourceTarget};
use studio_core::doc_store::{DocStore, DocSyncResult, OpenDocSnapshot};
use studio_core::git::{
    git_commit_snapshot, git_ensure_hygiene, git_file_history, git_head_content,
    git_show_file_at_commit, git_status, scan_unresolved_ai_comments, GitAiGuardWarning,
    GitCommitEntry, GitCommitResult, GitWorkspaceStatus,
};
use studio_core::locks::{AcceptResult, AiTaskView, LockManager, LockView, RevertAiRecord};
use studio_core::parser::parse_document;
use studio_core::workspace::{
    create_exam_file, list_workspace_files, AiMode, StudioConfig, WorkspaceConfig,
    WorkspaceFileEntry,
};
use tauri::{Emitter, State};
use tokio::sync::broadcast;

struct AppState {
    config_path: PathBuf,
    config: Mutex<StudioConfig>,
    bridge: Arc<BridgeState>,
    mcp_info: McpServerInfo,
    _mcp_handle: Mutex<Option<McpServerHandle>>,
    acp: Arc<AcpManager>,
}

impl AppState {
    fn find_workspace_for_file(&self, file_id: &str) -> Option<WorkspaceConfig> {
        let cfg = self.config.lock().ok()?;
        let path = PathBuf::from(file_id);
        cfg.workspaces
            .iter()
            .find(|w| {
                let root = std::fs::canonicalize(&w.sources_dir).unwrap_or_else(|_| w.sources_dir.clone());
                path.starts_with(&root) || path.starts_with(&w.sources_dir)
            })
            .cloned()
    }

    fn cache_dir_for_file(&self, file_id: &str) -> PathBuf {
        if let Some(ws) = self.find_workspace_for_file(file_id) {
            StudioConfig::workspace_cache_dir(&ws.id)
        } else {
            StudioConfig::default_cache_dir().join("default")
        }
    }
}

/* ---- Phase 1: Workspace & CRDT Document Commands ---- */

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> Result<StudioConfig, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    Ok(cfg.clone())
}

#[tauri::command]
fn save_config(state: State<'_, AppState>, config: StudioConfig) -> Result<StudioConfig, String> {
    config.save(&state.config_path).map_err(|e| e.to_string())?;
    let mut guard = state.config.lock().map_err(|e| e.to_string())?;
    *guard = config.clone();
    Ok(config)
}

#[tauri::command]
fn add_workspace(
    state: State<'_, AppState>,
    workspace: WorkspaceConfig,
) -> Result<StudioConfig, String> {
    let mut cfg = state.config.lock().map_err(|e| e.to_string())?;
    if let Some(existing) = cfg.workspaces.iter_mut().find(|w| w.id == workspace.id) {
        *existing = workspace;
    } else {
        cfg.workspaces.push(workspace);
    }
    cfg.save(&state.config_path).map_err(|e| e.to_string())?;
    Ok(cfg.clone())
}

#[tauri::command]
fn remove_workspace(state: State<'_, AppState>, workspace_id: String) -> Result<StudioConfig, String> {
    let mut cfg = state.config.lock().map_err(|e| e.to_string())?;
    cfg.workspaces.retain(|w| w.id != workspace_id);
    cfg.save(&state.config_path).map_err(|e| e.to_string())?;
    Ok(cfg.clone())
}

#[tauri::command]
fn set_ai_mode(state: State<'_, AppState>, mode: AiMode) -> Result<StudioConfig, String> {
    let mut cfg = state.config.lock().map_err(|e| e.to_string())?;
    cfg.ai_mode = mode;
    cfg.save(&state.config_path).map_err(|e| e.to_string())?;
    Ok(cfg.clone())
}

#[tauri::command]
fn list_files(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<Vec<WorkspaceFileEntry>, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    list_workspace_files(ws).map_err(|e| e.to_string())
}

#[tauri::command]
fn new_exam_file(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
    title: String,
    class_name: String,
    subject: String,
) -> Result<OpenDocSnapshot, String> {
    let abs = {
        let cfg = state.config.lock().map_err(|e| e.to_string())?;
        let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
        create_exam_file(ws, &rel_path, &title, &class_name, &subject)
            .map_err(|e| e.to_string())?
    };
    let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    docs.open_file(&abs).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_doc(state: State<'_, AppState>, abs_path: String) -> Result<OpenDocSnapshot, String> {
    let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    docs.open_file(&PathBuf::from(abs_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn close_doc(state: State<'_, AppState>, file_id: String) -> Result<(), String> {
    let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    docs.close_file(&file_id);
    Ok(())
}

#[tauri::command]
fn apply_yjs_update(
    state: State<'_, AppState>,
    file_id: String,
    update: Vec<u8>,
) -> Result<DocSyncResult, String> {
    let res = {
        let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        docs.apply_client_update(&file_id, &update)
            .map_err(|e| e.to_string())?
    };
    // Re-emit re-mapped lock & task offsets whenever document changes so UI highlights never drift
    state.bridge.emit_locks(&file_id);
    Ok(res)
}

#[tauri::command]
fn replace_doc_range(
    state: State<'_, AppState>,
    file_id: String,
    from: u32,
    to: u32,
    replacement: String,
) -> Result<DocSyncResult, String> {
    let res = {
        let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        docs.apply_range_replace(&file_id, from, to, &replacement)
            .map_err(|e| e.to_string())?
    };
    state.bridge.emit_locks(&file_id);
    Ok(res)
}

#[tauri::command]
fn save_doc(state: State<'_, AppState>, file_id: String) -> Result<bool, String> {
    let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    docs.save_file(&file_id).map_err(|e| e.to_string())
}

/* ---- Phase 2: Conflict-Free AI Co-Editing, Locks, MCP & ACP Commands ---- */

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DispatchResult {
    task: AiTaskView,
    external_trigger: Option<String>,
}

#[tauri::command]
async fn dispatch_ai_task(
    state: State<'_, AppState>,
    file_id: String,
    comment_id: String,
    block_id: String,
    block_label: String,
    prompt: String,
    target_from: u32,
    target_to: u32,
    comment_from: u32,
    comment_to: u32,
    close_comment_from: Option<u32>,
    close_comment_to: Option<u32>,
) -> Result<DispatchResult, String> {
    let close_pair = close_comment_from.zip(close_comment_to);
    let task = {
        let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .create_task(
                &mut docs,
                &file_id,
                &comment_id,
                &block_id,
                &block_label,
                &prompt,
                target_from,
                target_to,
                comment_from,
                comment_to,
                close_pair,
            )
            .map_err(|e| e.to_string())?
    };

    let _ = state
        .bridge
        .events
        .send(StudioEvent::TaskUpdated { task: task.clone() });

    let (ai_mode, cfg_snapshot) = {
        let cfg = state.config.lock().map_err(|e| e.to_string())?;
        (cfg.ai_mode, cfg.clone())
    };

    if ai_mode == AiMode::ExternalMcp {
        let trigger = build_external_mcp_trigger(&task.task_id, &file_id, &block_id);
        return Ok(DispatchResult {
            task,
            external_trigger: Some(trigger),
        });
    }

    // Mode 1: Official ACP (`agy acp --process-per-session`)
    let ws = state.find_workspace_for_file(&file_id);
    let (prompt_payload, working_task) = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        let live_text = docs.get_text(&file_id).map_err(|e| e.to_string())?;
        let rev = docs.get_rev(&file_id).unwrap_or(1);
        let ast = parse_document(&live_text);
        let had_session = locks.get_file_session(&file_id).is_some();
        let payload = if !had_session {
            build_first_turn_prompt(
                &cfg_snapshot,
                ws.as_ref(),
                &file_id,
                &ast,
                &task.task_id,
                &block_id,
                &prompt,
                rev,
            )
        } else {
            let since = locks.last_ai_observed_rev(&file_id);
            let delta = docs
                .get_recent_user_edits(&file_id, since)
                .ok()
                .map(|(_, d, _)| d);
            build_followup_turn_prompt(
                &file_id,
                &task.task_id,
                &block_id,
                &prompt,
                delta.as_deref(),
                false,
            )
        };
        let working = locks
            .mark_working(&docs, &task.task_id)
            .map_err(|e| e.to_string())?;
        (payload, working)
    };

    let _ = state.bridge.events.send(StudioEvent::TaskUpdated {
        task: working_task.clone(),
    });

    // Spawn async prompt turn so UI stays 100% responsive and concurrent editing works immediately
    let acp = state.acp.clone();
    let bridge = state.bridge.clone();
    let tid = working_task.task_id.clone();
    let fid = file_id.clone();
    tokio::spawn(async move {
        match acp.send_prompt(&tid, &fid, &prompt_payload).await {
            Ok(_) => {
                let st = acp.status().await;
                if let Some(sid) = st.session_id {
                    bridge.locks.lock().unwrap().set_file_session(&fid, sid);
                }
                // If agent answered in text without calling propose_edit / reply_in_thread, surface streaming text as reply
                let maybe_update = {
                    let docs = bridge.docs.lock().unwrap();
                    let mut locks = bridge.locks.lock().unwrap();
                    if let Ok(cur) = locks.task_view(&docs, &tid) {
                        if cur.state == studio_core::locks::TaskState::AiWorking
                            && !cur.streaming_text.trim().is_empty()
                        {
                            let msg = cur.streaming_text.clone();
                            locks.reply_in_thread(&docs, &tid, &msg).ok()
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                };
                if let Some(updated) = maybe_update {
                    let _ = bridge.events.send(StudioEvent::TaskUpdated { task: updated });
                }
            }
            Err(e) => {
                let failed = {
                    let docs = bridge.docs.lock().unwrap();
                    let mut locks = bridge.locks.lock().unwrap();
                    locks.fail_active_tasks_for_file(&docs, Some(&fid), &e.to_string())
                };
                for t in failed {
                    let _ = bridge.events.send(StudioEvent::TaskUpdated { task: t });
                }
                bridge.emit_locks(&fid);
            }
        }
    });

    Ok(DispatchResult {
        task: working_task,
        external_trigger: None,
    })
}

#[tauri::command]
async fn followup_ai_task(
    state: State<'_, AppState>,
    task_id: String,
    followup_prompt: String,
) -> Result<AiTaskView, String> {
    let (task, delta) = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        let t = locks
            .queue_followup(&docs, &task_id, &followup_prompt)
            .map_err(|e| e.to_string())?;
        let since = locks.last_ai_observed_rev(&t.file_id);
        let d = docs
            .get_recent_user_edits(&t.file_id, since)
            .ok()
            .map(|(_, diff, _)| diff);
        (t, d)
    };

    let _ = state
        .bridge
        .events
        .send(StudioEvent::TaskUpdated { task: task.clone() });

    let ai_mode = state.config.lock().map_err(|e| e.to_string())?.ai_mode;
    if ai_mode == AiMode::Acp {
        let payload = build_followup_turn_prompt(
            &task.file_id,
            &task.task_id,
            &task.block_id,
            &followup_prompt,
            delta.as_deref(),
            true,
        );
        let acp = state.acp.clone();
        let bridge = state.bridge.clone();
        let tid = task.task_id.clone();
        let fid = task.file_id.clone();
        tokio::spawn(async move {
            if let Err(e) = acp.send_prompt(&tid, &fid, &payload).await {
                let failed = {
                    let docs = bridge.docs.lock().unwrap();
                    let mut locks = bridge.locks.lock().unwrap();
                    locks.fail_active_tasks_for_file(&docs, Some(&fid), &e.to_string())
                };
                for t in failed {
                    let _ = bridge.events.send(StudioEvent::TaskUpdated { task: t });
                }
                bridge.emit_locks(&fid);
            }
        });
    }

    Ok(task)
}

#[tauri::command]
fn accept_ai_task(
    state: State<'_, AppState>,
    task_id: String,
    custom_tex: Option<String>,
    allow_stale: bool,
) -> Result<AcceptResult, String> {
    let file_id = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .task_view(&docs, &task_id)
            .map_err(|e| e.to_string())?
            .file_id
    };
    let cache_dir = state.cache_dir_for_file(&file_id);
    let res = {
        let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .accept_task(
                &mut docs,
                &task_id,
                custom_tex.as_deref(),
                allow_stale,
                Some(&cache_dir),
            )
            .map_err(|e| e.to_string())?
    };
    let _ = state.bridge.events.send(StudioEvent::TaskUpdated {
        task: res.task.clone(),
    });
    state.bridge.emit_locks(&file_id);
    Ok(res)
}

#[tauri::command]
fn revert_ai_edit(
    state: State<'_, AppState>,
    record: RevertAiRecord,
) -> Result<DocSyncResult, String> {
    let sync = {
        let mut docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        docs.apply_range_replace(
            &record.file_id,
            record.applied_from,
            record.applied_to,
            &record.previous_full_slice,
        )
        .map_err(|e| e.to_string())?
    };
    state.bridge.emit_locks(&record.file_id);
    Ok(sync)
}

#[tauri::command]
async fn takeover_ai_task(
    state: State<'_, AppState>,
    task_id: String,
) -> Result<AiTaskView, String> {
    let _ = state.acp.cancel_active_turn().await;
    let file_id = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .task_view(&docs, &task_id)
            .map_err(|e| e.to_string())?
            .file_id
    };
    let cache_dir = state.cache_dir_for_file(&file_id);
    let view = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .abort_task(&docs, &task_id, Some(&cache_dir))
            .map_err(|e| e.to_string())?
    };
    let _ = state
        .bridge
        .events
        .send(StudioEvent::TaskUpdated { task: view.clone() });
    state.bridge.emit_locks(&file_id);
    Ok(view)
}

#[tauri::command]
fn reject_ai_task(state: State<'_, AppState>, task_id: String) -> Result<AiTaskView, String> {
    let file_id = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .task_view(&docs, &task_id)
            .map_err(|e| e.to_string())?
            .file_id
    };
    let cache_dir = state.cache_dir_for_file(&file_id);
    let view = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
        locks
            .reject_task(&docs, &task_id, Some(&cache_dir))
            .map_err(|e| e.to_string())?
    };
    let _ = state
        .bridge
        .events
        .send(StudioEvent::TaskUpdated { task: view.clone() });
    state.bridge.emit_locks(&file_id);
    Ok(view)
}

#[tauri::command]
fn select_ai_revision(
    state: State<'_, AppState>,
    task_id: String,
    index: usize,
) -> Result<AiTaskView, String> {
    let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    let mut locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
    locks
        .select_revision(&docs, &task_id, index)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_ai_tasks(
    state: State<'_, AppState>,
    file_id: Option<String>,
) -> Result<Vec<AiTaskView>, String> {
    let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    let locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
    Ok(locks.list_tasks(&docs, file_id.as_deref()))
}

#[tauri::command]
fn list_locks(
    state: State<'_, AppState>,
    file_id: Option<String>,
) -> Result<Vec<LockView>, String> {
    let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
    let locks = state.bridge.locks.lock().map_err(|e| e.to_string())?;
    Ok(locks.list_locks(&docs, file_id.as_deref()))
}

#[tauri::command]
fn get_mcp_info(state: State<'_, AppState>) -> McpServerInfo {
    state.mcp_info.clone()
}

#[tauri::command]
async fn get_acp_status(state: State<'_, AppState>) -> Result<AcpRuntimeStatus, String> {
    Ok(state.acp.status().await)
}

#[tauri::command]
async fn connect_acp(state: State<'_, AppState>) -> Result<AcpRuntimeStatus, String> {
    let (pref_model, pref_effort) = {
        let cfg = state.config.lock().map_err(|e| e.to_string())?;
        (
            cfg.preferred_model.clone(),
            cfg.preferred_thought_level.clone(),
        )
    };
    state
        .acp
        .connect(pref_model.as_deref(), pref_effort.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_acp_config(
    state: State<'_, AppState>,
    config_id: String,
    value: String,
) -> Result<AcpRuntimeStatus, String> {
    {
        let mut cfg = state.config.lock().map_err(|e| e.to_string())?;
        if config_id == "model" {
            cfg.preferred_model = Some(value.clone());
        } else if config_id == "thought_level" {
            cfg.preferred_thought_level = Some(value.clone());
        }
        let _ = cfg.save(&state.config_path);
    }
    state
        .acp
        .set_config_option(&config_id, &value)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn reap_acp_now(state: State<'_, AppState>) -> Result<(), String> {
    state.acp.reap_idle().await;
    Ok(())
}

/* ---- Phase 3: LaTeX Compilation, Figure SVG Cache, SyncTeX & Batch Export ---- */

#[tauri::command]
fn compile_preview(
    state: State<'_, AppState>,
    file_id: String,
    variant: ExamVariant,
) -> Result<CompileResult, String> {
    let (source_path, live_text, dirty) = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let path = docs
            .get_path(&file_id)
            .ok_or_else(|| format!("Document not open: {file_id}"))?;
        let text = docs.get_text(&file_id).map_err(|e| e.to_string())?;
        let dirty = docs.is_dirty(&file_id).unwrap_or(false);
        (path, text, dirty)
    };
    let ast = parse_document(&live_text);
    let ws = state.find_workspace_for_file(&file_id);
    let sources_dir = ws
        .as_ref()
        .map(|w| w.sources_dir.clone())
        .or_else(|| source_path.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."));
    let cache_dir = state.cache_dir_for_file(&file_id);
    let repo = state
        .config
        .lock()
        .map_err(|e| e.to_string())?
        .fancytests_repo_path
        .clone();

    compile_variant(
        &source_path,
        &live_text,
        dirty,
        &ast.preamble_styles_hash,
        variant,
        &sources_dir,
        &cache_dir,
        repo.as_deref(),
        true,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn export_exam_pdfs(
    state: State<'_, AppState>,
    file_id: String,
    variants: Vec<ExamVariant>,
) -> Result<BatchExportResult, String> {
    let (source_path, live_text, dirty) = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let path = docs
            .get_path(&file_id)
            .ok_or_else(|| format!("Document not open: {file_id}"))?;
        let text = docs.get_text(&file_id).map_err(|e| e.to_string())?;
        let dirty = docs.is_dirty(&file_id).unwrap_or(false);
        (path, text, dirty)
    };
    let ast = parse_document(&live_text);
    let ws = state.find_workspace_for_file(&file_id);
    let sources_dir = ws
        .as_ref()
        .map(|w| w.sources_dir.clone())
        .or_else(|| source_path.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."));
    let exports_dir = ws
        .as_ref()
        .map(|w| w.exports_dir.clone())
        .unwrap_or_else(|| sources_dir.join("exports"));
    let cache_dir = state.cache_dir_for_file(&file_id);
    let repo = state
        .config
        .lock()
        .map_err(|e| e.to_string())?
        .fancytests_repo_path
        .clone();

    let selected = if variants.is_empty() {
        vec![ExamVariant::Student, ExamVariant::Teacher, ExamVariant::Dsa]
    } else {
        variants
    };

    batch_export(
        &source_path,
        &live_text,
        dirty,
        &ast.preamble_styles_hash,
        &selected,
        &sources_dir,
        &exports_dir,
        &cache_dir,
        repo.as_deref(),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn preview_figure_svg(
    state: State<'_, AppState>,
    file_id: String,
    figure_tex: String,
) -> Result<FigureSvgResult, String> {
    let (source_path, live_text) = {
        let docs = state.bridge.docs.lock().map_err(|e| e.to_string())?;
        let path = docs
            .get_path(&file_id)
            .ok_or_else(|| format!("Document not open: {file_id}"))?;
        let text = docs.get_text(&file_id).map_err(|e| e.to_string())?;
        (path, text)
    };
    let ast = parse_document(&live_text);
    let ws = state.find_workspace_for_file(&file_id);
    let sources_dir = ws
        .as_ref()
        .map(|w| w.sources_dir.clone())
        .or_else(|| source_path.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."));
    let cache_dir = state.cache_dir_for_file(&file_id);
    let repo = state
        .config
        .lock()
        .map_err(|e| e.to_string())?
        .fancytests_repo_path
        .clone();

    render_figure_svg(
        &live_text,
        &ast.preamble_styles_hash,
        &ast.setup.subject,
        &figure_tex,
        &sources_dir,
        &cache_dir,
        repo.as_deref(),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn synctex_forward(
    synctex_path: String,
    source_file: String,
    line: u32,
) -> Result<Option<SyncTexPdfTarget>, String> {
    let idx = SyncTexIndex::load(&PathBuf::from(synctex_path)).map_err(|e| e.to_string())?;
    Ok(idx.forward(&source_file, line))
}

#[tauri::command]
fn synctex_inverse(
    synctex_path: String,
    page: u32,
    pdf_x: f64,
    pdf_y: f64,
) -> Result<Option<SyncTexSourceTarget>, String> {
    let idx = SyncTexIndex::load(&PathBuf::from(synctex_path)).map_err(|e| e.to_string())?;
    Ok(idx.inverse(page, pdf_x, pdf_y))
}

#[tauri::command]
fn open_pdf_external(path: String) -> Result<(), String> {
    open_externally(&PathBuf::from(path)).map_err(|e| e.to_string())
}

/* ---- Phase 4: Git Service (Scoped Strictly to Workspace sourcesDir) ---- */

#[tauri::command]
fn git_workspace_status(
    state: State<'_, AppState>,
    workspace_id: String,
) -> Result<GitWorkspaceStatus, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    git_status(&ws.sources_dir).map_err(|e| e.to_string())
}

#[tauri::command]
fn git_init_hygiene(
    state: State<'_, AppState>,
    workspace_id: String,
    init_repo: bool,
) -> Result<GitWorkspaceStatus, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    git_ensure_hygiene(&ws.sources_dir, init_repo).map_err(|e| e.to_string())
}

#[tauri::command]
fn git_get_head_file(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
) -> Result<String, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    git_head_content(&ws.sources_dir, &rel_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn git_check_ai_guard(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_paths: Vec<String>,
) -> Result<Vec<GitAiGuardWarning>, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    Ok(scan_unresolved_ai_comments(&ws.sources_dir, &rel_paths))
}

#[tauri::command]
fn git_commit(
    state: State<'_, AppState>,
    workspace_id: String,
    message: String,
    rel_paths: Option<Vec<String>>,
) -> Result<GitCommitResult, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    git_commit_snapshot(&ws.sources_dir, &message, rel_paths.as_deref()).map_err(|e| e.to_string())
}

#[tauri::command]
fn git_history(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
    limit: Option<usize>,
) -> Result<Vec<GitCommitEntry>, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    git_file_history(&ws.sources_dir, &rel_path, limit.unwrap_or(25)).map_err(|e| e.to_string())
}

#[tauri::command]
fn git_file_at_commit(
    state: State<'_, AppState>,
    workspace_id: String,
    rel_path: String,
    commit_hash: String,
) -> Result<String, String> {
    let cfg = state.config.lock().map_err(|e| e.to_string())?;
    let ws = cfg.find_workspace(&workspace_id).map_err(|e| e.to_string())?;
    git_show_file_at_commit(&ws.sources_dir, &rel_path, &commit_hash).map_err(|e| e.to_string())
}

/* ---- Application Entry Point ---- */

pub fn run() {
    let config_path = StudioConfig::default_config_path();
    let mut config = StudioConfig::load_or_default(&config_path).unwrap_or_default();

    // Auto-detect fancytests repo root on first launch
    if config.fancytests_repo_path.is_none() {
        if let Ok(cwd) = std::env::current_dir() {
            if let Some(repo) = StudioConfig::detect_fancytests_repo(&cwd) {
                if config.workspaces.is_empty() {
                    let examples = repo.join("examples");
                    let verifiche = repo.join("verifiche");
                    if examples.is_dir() {
                        config.workspaces.push(WorkspaceConfig {
                            id: "ws-examples".to_string(),
                            name: "Examples (fancytests)".to_string(),
                            sources_dir: examples,
                            exports_dir: repo.join("verifiche"),
                            default_subject: "math".to_string(),
                            extra_style_guides: Vec::new(),
                        });
                    }
                    if verifiche.is_dir() {
                        config.workspaces.push(WorkspaceConfig {
                            id: "ws-verifiche".to_string(),
                            name: "Verifiche".to_string(),
                            sources_dir: verifiche.clone(),
                            exports_dir: verifiche.join("pdf"),
                            default_subject: "physics".to_string(),
                            extra_style_guides: Vec::new(),
                        });
                    }
                }
                config.fancytests_repo_path = Some(repo);
            }
        }
    }

    let docs = Arc::new(Mutex::new(DocStore::new()));
    let locks = Arc::new(Mutex::new(LockManager::new()));
    let (events_tx, _) = broadcast::channel::<StudioEvent>(128);
    let bridge = Arc::new(BridgeState::new(docs, locks, events_tx));

    let mcp_handle = tauri::async_runtime::block_on(start_mcp_server(bridge.clone()))
        .expect("failed to bind local studio-bridge MCP server");
    let mcp_info = mcp_handle.info.clone();

    let acp_cfg = AcpSpawnConfig::default_agy(
        &StudioConfig::default_cache_dir(),
        config.fancytests_repo_path.as_deref(),
    );
    let acp = AcpManager::new(acp_cfg, mcp_info.clone(), bridge.clone());

    let bridge_for_events = bridge.clone();

    let state = AppState {
        config_path,
        config: Mutex::new(config),
        bridge,
        mcp_info,
        _mcp_handle: Mutex::new(Some(mcp_handle)),
        acp,
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .setup(move |app| {
            let handle = app.handle().clone();
            let mut rx = bridge_for_events.events.subscribe();
            tauri::async_runtime::spawn(async move {
                while let Ok(ev) = rx.recv().await {
                    let _ = handle.emit("studio://event", &ev);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Phase 1
            get_config,
            save_config,
            add_workspace,
            remove_workspace,
            set_ai_mode,
            list_files,
            new_exam_file,
            open_doc,
            close_doc,
            apply_yjs_update,
            replace_doc_range,
            save_doc,
            // Phase 2
            dispatch_ai_task,
            followup_ai_task,
            accept_ai_task,
            revert_ai_edit,
            takeover_ai_task,
            reject_ai_task,
            select_ai_revision,
            list_ai_tasks,
            list_locks,
            get_mcp_info,
            get_acp_status,
            connect_acp,
            set_acp_config,
            reap_acp_now,
            // Phase 3
            compile_preview,
            export_exam_pdfs,
            preview_figure_svg,
            synctex_forward,
            synctex_inverse,
            open_pdf_external,
            // Phase 4
            git_workspace_status,
            git_init_hygiene,
            git_get_head_file,
            git_check_ai_guard,
            git_commit,
            git_history,
            git_file_at_commit,
        ])
        .run(tauri::generate_context!())
        .expect("error while running fancytests Studio");
}
