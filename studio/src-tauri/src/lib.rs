use std::path::PathBuf;
use std::sync::Mutex;
use studio_core::doc_store::{DocStore, DocSyncResult, OpenDocSnapshot};
use studio_core::workspace::{
    create_exam_file, list_workspace_files, AiMode, StudioConfig, WorkspaceConfig,
    WorkspaceFileEntry,
};
use tauri::State;

struct AppState {
    config_path: PathBuf,
    config: Mutex<StudioConfig>,
    docs: Mutex<DocStore>,
}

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
    let mut docs = state.docs.lock().map_err(|e| e.to_string())?;
    docs.open_file(&abs).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_doc(state: State<'_, AppState>, abs_path: String) -> Result<OpenDocSnapshot, String> {
    let mut docs = state.docs.lock().map_err(|e| e.to_string())?;
    docs.open_file(&PathBuf::from(abs_path))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn close_doc(state: State<'_, AppState>, file_id: String) -> Result<(), String> {
    let mut docs = state.docs.lock().map_err(|e| e.to_string())?;
    docs.close_file(&file_id);
    Ok(())
}

#[tauri::command]
fn apply_yjs_update(
    state: State<'_, AppState>,
    file_id: String,
    update: Vec<u8>,
) -> Result<DocSyncResult, String> {
    let mut docs = state.docs.lock().map_err(|e| e.to_string())?;
    docs.apply_client_update(&file_id, &update)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn replace_doc_range(
    state: State<'_, AppState>,
    file_id: String,
    from: u32,
    to: u32,
    replacement: String,
) -> Result<DocSyncResult, String> {
    let mut docs = state.docs.lock().map_err(|e| e.to_string())?;
    docs.apply_range_replace(&file_id, from, to, &replacement)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn save_doc(state: State<'_, AppState>, file_id: String) -> Result<bool, String> {
    let mut docs = state.docs.lock().map_err(|e| e.to_string())?;
    docs.save_file(&file_id).map_err(|e| e.to_string())
}

pub fn run() {
    let config_path = StudioConfig::default_config_path();
    let mut config = StudioConfig::load_or_default(&config_path).unwrap_or_default();

    // Auto-detect fancytests repo root on first launch (handy during local dev and monorepo clones)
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

    let state = AppState {
        config_path,
        config: Mutex::new(config),
        docs: Mutex::new(DocStore::new()),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running fancytests Studio");
}
