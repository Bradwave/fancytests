use crate::ai::mcp_server::{BridgeState, McpServerInfo, StudioEvent};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};
use thiserror::Error;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, Mutex};

#[derive(Debug, Error)]
pub enum AcpError {
    #[error("Failed to launch `{bin}`: {err}. Make sure Antigravity CLI (`agy`) is installed and on PATH, or switch to External Terminal (MCP) mode.")]
    SpawnFailed { bin: String, err: String },
    #[error("ACP I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Antigravity sign-in required (ACP -32000). Run `agy` or `agy acp --login` once in your terminal to sign in with your Google Account, then click Connect again.")]
    AuthRequired,
    #[error("ACP JSON-RPC error ({code}): {message}")]
    Rpc { code: i64, message: String },
    #[error("ACP process closed unexpectedly before responding")]
    Closed,
    #[error("ACP request timed out")]
    Timeout,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcpOption {
    pub value: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AcpRuntimeStatus {
    pub running: bool,
    pub session_id: Option<String>,
    pub model: Option<String>,
    pub thought_level: Option<String>,
    pub available_models: Vec<AcpOption>,
    pub available_thought_levels: Vec<AcpOption>,
    pub supports_load_session: bool,
    pub last_usage: Option<String>,
}

#[derive(Debug, Clone)]
pub struct AcpSpawnConfig {
    pub binary: String,
    pub extra_args: Vec<String>,
    pub cwd: PathBuf,
    pub add_dirs: Vec<PathBuf>,
    pub idle_timeout: Duration,
}

impl AcpSpawnConfig {
    pub fn default_agy(cache_dir: &Path, fancytests_repo: Option<&Path>) -> Self {
        let cwd = cache_dir.join("agy-session");
        let mut add_dirs = Vec::new();
        if let Some(repo) = fancytests_repo {
            if repo.is_dir() {
                add_dirs.push(repo.to_path_buf());
            }
        }
        Self {
            binary: "agy".to_string(),
            extra_args: vec!["acp".to_string(), "--process-per-session".to_string()],
            cwd,
            add_dirs,
            idle_timeout: Duration::from_secs(300), // 5-minute idle reap to 0 MB RAM
        }
    }
}

struct ActiveTaskCtx {
    task_id: String,
    file_id: String,
}

struct LiveAcpProcess {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    next_id: AtomicU64,
    pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, AcpError>>>>>,
    active_task: Arc<StdMutex<Option<ActiveTaskCtx>>>,
    session_id: Option<String>,
    supports_load_session: bool,
    supports_http_mcp: bool,
    model: Option<String>,
    thought_level: Option<String>,
    available_models: Vec<AcpOption>,
    available_thought_levels: Vec<AcpOption>,
    last_usage: Option<String>,
    last_activity: Arc<StdMutex<Instant>>,
    in_flight: Arc<AtomicBool>,
}

/// Manages a lazy-spawned, 5-min idle-reaped ACP v1 connection to unmodified `agy acp`.
pub struct AcpManager {
    spawn_cfg: AcpSpawnConfig,
    mcp_info: McpServerInfo,
    bridge: Arc<BridgeState>,
    process: Arc<Mutex<Option<LiveAcpProcess>>>,
    saved_session_id: Arc<StdMutex<Option<String>>>,
}

impl AcpManager {
    pub fn new(
        spawn_cfg: AcpSpawnConfig,
        mcp_info: McpServerInfo,
        bridge: Arc<BridgeState>,
    ) -> Arc<Self> {
        let mgr = Arc::new(Self {
            spawn_cfg,
            mcp_info,
            bridge,
            process: Arc::new(Mutex::new(None)),
            saved_session_id: Arc::new(StdMutex::new(None)),
        });
        Self::start_idle_reaper(mgr.clone());
        mgr
    }

    fn start_idle_reaper(mgr: Arc<Self>) {
        let check_interval = (mgr.spawn_cfg.idle_timeout / 4)
            .min(Duration::from_secs(15))
            .max(Duration::from_millis(30));
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(check_interval).await;
                let should_reap = {
                    let guard = mgr.process.lock().await;
                    if let Some(proc) = guard.as_ref() {
                        !proc.in_flight.load(Ordering::SeqCst)
                            && proc.last_activity.lock().unwrap().elapsed()
                                >= mgr.spawn_cfg.idle_timeout
                    } else {
                        false
                    }
                };
                if should_reap {
                    mgr.reap_idle().await;
                }
            }
        });
    }

    pub async fn status(&self) -> AcpRuntimeStatus {
        let guard = self.process.lock().await;
        if let Some(p) = guard.as_ref() {
            AcpRuntimeStatus {
                running: true,
                session_id: p.session_id.clone(),
                model: p.model.clone(),
                thought_level: p.thought_level.clone(),
                available_models: p.available_models.clone(),
                available_thought_levels: p.available_thought_levels.clone(),
                supports_load_session: p.supports_load_session,
                last_usage: p.last_usage.clone(),
            }
        } else {
            AcpRuntimeStatus {
                running: false,
                session_id: self.saved_session_id.lock().unwrap().clone(),
                model: None,
                thought_level: None,
                available_models: Vec::new(),
                available_thought_levels: Vec::new(),
                supports_load_session: true,
                last_usage: None,
            }
        }
    }

    /// Reap an idle ACP process to 0 MB RAM while keeping `saved_session_id` for `session/load`.
    pub async fn reap_idle(&self) {
        let mut guard = self.process.lock().await;
        if let Some(mut proc) = guard.take() {
            if let Some(sid) = proc.session_id.clone() {
                *self.saved_session_id.lock().unwrap() = Some(sid);
            }
            let _ = proc.child.kill().await;
            let _ = self.bridge.events.send(StudioEvent::AcpStatus {
                running: false,
                session_id: self.saved_session_id.lock().unwrap().clone(),
                model: proc.model,
                thought_level: proc.thought_level,
                message: Some("AI process reaped after idle timeout (0 MB RAM)".to_string()),
            });
        }
    }

    /// Ensure ACP process is spawned, initialized, and bound to a session with `studio-bridge` MCP.
    async fn ensure_session(&self) -> Result<(), AcpError> {
        {
            let guard = self.process.lock().await;
            if guard.is_some() {
                return Ok(());
            }
        }

        let _ = std::fs::create_dir_all(&self.spawn_cfg.cwd);
        let mut cmd = Command::new(&self.spawn_cfg.binary);
        cmd.args(&self.spawn_cfg.extra_args);
        for dir in &self.spawn_cfg.add_dirs {
            cmd.arg("--add-dir").arg(dir);
        }
        cmd.current_dir(&self.spawn_cfg.cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        let mut child = cmd.spawn().map_err(|e| AcpError::SpawnFailed {
            bin: self.spawn_cfg.binary.clone(),
            err: e.to_string(),
        })?;
        let stdin = child.stdin.take().ok_or(AcpError::Closed)?;
        let stdout = child.stdout.take().ok_or(AcpError::Closed)?;

        let stdin_arc = Arc::new(Mutex::new(stdin));
        let pending: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, AcpError>>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let active_task: Arc<StdMutex<Option<ActiveTaskCtx>>> = Arc::new(StdMutex::new(None));
        let last_activity = Arc::new(StdMutex::new(Instant::now()));
        let in_flight = Arc::new(AtomicBool::new(false));

        // Background stdout JSON-RPC reader loop (handles responses, streaming updates, and reverse permission requests)
        let reader_pending = pending.clone();
        let reader_stdin = stdin_arc.clone();
        let reader_bridge = self.bridge.clone();
        let reader_active = active_task.clone();
        let reader_activity = last_activity.clone();
        let reader_proc = self.process.clone();

        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                *reader_activity.lock().unwrap() = Instant::now();
                let Ok(msg) = serde_json::from_str::<Value>(trimmed) else {
                    continue;
                };

                // 1. Response to one of our client -> agent requests
                if msg.get("method").is_none() && msg.get("id").is_some() {
                    if let Some(id) = msg["id"].as_u64() {
                        if let Some(tx) = reader_pending.lock().await.remove(&id) {
                            if let Some(err) = msg.get("error") {
                                let code = err["code"].as_i64().unwrap_or(-32000);
                                let message = err["message"]
                                    .as_str()
                                    .unwrap_or("ACP error")
                                    .to_string();
                                if code == -32000 && message.to_ascii_lowercase().contains("auth") {
                                    let _ = tx.send(Err(AcpError::AuthRequired));
                                } else {
                                    let _ = tx.send(Err(AcpError::Rpc { code, message }));
                                }
                            } else {
                                let _ = tx.send(Ok(msg.get("result").cloned().unwrap_or(Value::Null)));
                            }
                        }
                    }
                    continue;
                }

                // 2. Agent -> Client reverse request (`session/request_permission`, etc.)
                let method = msg.get("method").and_then(|m| m.as_str()).unwrap_or("");
                if let Some(req_id) = msg.get("id").cloned() {
                    let resp = handle_agent_reverse_request(method, &msg["params"]);
                    let envelope = json!({
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "result": resp
                    });
                    let _ = send_json_line(&reader_stdin, &envelope).await;
                    continue;
                }

                // 3. Agent -> Client streaming notification (`session/update`)
                if method == "session/update" {
                    handle_session_update(&msg["params"], &reader_bridge, &reader_active);
                }
            }

            // EOF: process exited. Fail any pending requests and release active locks safely!
            let mut pend = reader_pending.lock().await;
            for (_, tx) in pend.drain() {
                let _ = tx.send(Err(AcpError::Closed));
            }
            drop(pend);

            let crashed_file = reader_active
                .lock()
                .unwrap()
                .as_ref()
                .map(|c| c.file_id.clone());
            if crashed_file.is_some() {
                let failed = {
                    let docs = reader_bridge.docs.lock().unwrap();
                    let mut locks = reader_bridge.locks.lock().unwrap();
                    locks.fail_active_tasks_for_file(
                        &docs,
                        crashed_file.as_deref(),
                        "Antigravity (`agy acp`) exited unexpectedly. All locks were released safely.",
                    )
                };
                for task in failed {
                    let fid = task.file_id.clone();
                    let _ = reader_bridge.events.send(StudioEvent::TaskUpdated { task });
                    reader_bridge.emit_locks(&fid);
                }
            }
            let _ = reader_proc.lock().await.take();
        });

        let mut proc = LiveAcpProcess {
            child,
            stdin: stdin_arc,
            next_id: AtomicU64::new(1),
            pending,
            active_task,
            session_id: None,
            supports_load_session: false,
            supports_http_mcp: true,
            model: None,
            thought_level: None,
            available_models: Vec::new(),
            available_thought_levels: Vec::new(),
            last_usage: None,
            last_activity,
            in_flight,
        };

        // 1. ACP v1 `initialize` handshake (intentionally omit fs.writeTextFile & terminal capabilities!)
        let init_res = send_rpc_on(
            &proc,
            "initialize",
            json!({
                "protocolVersion": 1,
                "clientCapabilities": {},
                "clientInfo": {
                    "name": "fancytests-studio",
                    "version": "0.1.0"
                }
            }),
            Duration::from_secs(20),
        )
        .await?;

        proc.supports_load_session = init_res
            .pointer("/agentCapabilities/loadSession")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        proc.supports_http_mcp = init_res
            .pointer("/agentCapabilities/mcpCapabilities/http")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);

        // 2. Build session-scoped `studio-bridge` HTTP MCP server entry
        let mcp_servers = if proc.supports_http_mcp {
            json!([{
                "type": "http",
                "name": "studio-bridge",
                "url": self.mcp_info.url,
                "headers": [{
                    "name": "Authorization",
                    "value": format!("Bearer {}", self.mcp_info.bearer_token)
                }]
            }])
        } else {
            json!([])
        };

        // 3. Resume via `session/load` if we reaped an earlier session and agent supports it; else `session/new`
        let prior_sid = self.saved_session_id.lock().unwrap().clone();
        let session_res = if let (Some(sid), true) = (prior_sid, proc.supports_load_session) {
            match send_rpc_on(
                &proc,
                "session/load",
                json!({
                    "sessionId": sid,
                    "cwd": self.spawn_cfg.cwd.to_string_lossy(),
                    "mcpServers": mcp_servers
                }),
                Duration::from_secs(25),
            )
            .await
            {
                Ok(mut v) => {
                    if v.get("sessionId").is_none() {
                        v["sessionId"] = json!(sid);
                    }
                    v
                }
                Err(_) => {
                    // Fallback to fresh session if prior session expired
                    send_rpc_on(
                        &proc,
                        "session/new",
                        json!({
                            "cwd": self.spawn_cfg.cwd.to_string_lossy(),
                            "mcpServers": mcp_servers
                        }),
                        Duration::from_secs(25),
                    )
                    .await?
                }
            }
        } else {
            send_rpc_on(
                &proc,
                "session/new",
                json!({
                    "cwd": self.spawn_cfg.cwd.to_string_lossy(),
                    "mcpServers": mcp_servers
                }),
                Duration::from_secs(25),
            )
            .await?
        };

        let sid = session_res
            .get("sessionId")
            .and_then(|v| v.as_str())
            .unwrap_or("session-1")
            .to_string();
        proc.session_id = Some(sid.clone());
        *self.saved_session_id.lock().unwrap() = Some(sid.clone());

        // Capture real account model & thought_level catalogs advertised by `agy acp`
        apply_session_config_options(&mut proc, &session_res);

        let _ = self.bridge.events.send(StudioEvent::AcpStatus {
            running: true,
            session_id: Some(sid),
            model: proc.model.clone(),
            thought_level: proc.thought_level.clone(),
            message: Some("Connected to Antigravity ACP".to_string()),
        });

        *self.process.lock().await = Some(proc);
        Ok(())
    }

    /// Explicitly connect `agy acp` so the user can inspect and choose from their real account
    /// models (e.g., Gemini Neon, Helium, Carbon, Orchestrator) and thinking levels before prompting.
    pub async fn connect(
        &self,
        preferred_model: Option<&str>,
        preferred_thought_level: Option<&str>,
    ) -> Result<AcpRuntimeStatus, AcpError> {
        self.ensure_session().await?;

        // Re-apply saved preferences ONLY if they exist in the account's live advertised catalog
        if let Some(pref_model) = preferred_model {
            let valid = {
                let guard = self.process.lock().await;
                guard
                    .as_ref()
                    .map(|p| {
                        p.model.as_deref() != Some(pref_model)
                            && p.available_models.iter().any(|o| o.value == pref_model)
                    })
                    .unwrap_or(false)
            };
            if valid {
                let _ = self.set_config_option("model", pref_model).await;
            }
        }
        if let Some(pref_effort) = preferred_thought_level {
            let valid = {
                let guard = self.process.lock().await;
                guard
                    .as_ref()
                    .map(|p| {
                        p.thought_level.as_deref() != Some(pref_effort)
                            && p.available_thought_levels
                                .iter()
                                .any(|o| o.value == pref_effort)
                    })
                    .unwrap_or(false)
            };
            if valid {
                let _ = self.set_config_option("thought_level", pref_effort).await;
            }
        }

        Ok(self.status().await)
    }

    /// Send a prompt turn bound to `(task_id, file_id)` and return the ACP `stopReason`.
    pub async fn send_prompt(
        &self,
        task_id: &str,
        file_id: &str,
        prompt_text: &str,
    ) -> Result<String, AcpError> {
        self.ensure_session().await?;

        let (stdin_and_call, sid) = {
            let guard = self.process.lock().await;
            let proc = guard.as_ref().ok_or(AcpError::Closed)?;
            *proc.active_task.lock().unwrap() = Some(ActiveTaskCtx {
                task_id: task_id.to_string(),
                file_id: file_id.to_string(),
            });
            proc.in_flight.store(true, Ordering::SeqCst);
            *proc.last_activity.lock().unwrap() = Instant::now();
            let sid = proc.session_id.clone().unwrap_or_default();
            let id = proc.next_id.fetch_add(1, Ordering::SeqCst);
            let (tx, rx) = oneshot::channel();
            proc.pending.lock().await.insert(id, tx);
            let req = json!({
                "jsonrpc": "2.0",
                "id": id,
                "method": "session/prompt",
                "params": {
                    "sessionId": sid,
                    "prompt": [{
                        "type": "text",
                        "text": prompt_text
                    }]
                }
            });
            ((proc.stdin.clone(), proc.in_flight.clone(), proc.last_activity.clone(), proc.active_task.clone(), req, rx), sid)
        };
        let _ = sid;

        let (stdin, in_flight, last_activity, active_task, req, rx) = stdin_and_call;
        send_json_line(&stdin, &req).await?;

        let res = rx.await.map_err(|_| AcpError::Closed)?;
        in_flight.store(false, Ordering::SeqCst);
        *last_activity.lock().unwrap() = Instant::now();
        *active_task.lock().unwrap() = None;

        let val = res?;
        Ok(val
            .get("stopReason")
            .and_then(|v| v.as_str())
            .unwrap_or("end_turn")
            .to_string())
    }

    /// Instant Take Over: send ACP `session/cancel` notification so the active turn aborts cleanly.
    pub async fn cancel_active_turn(&self) -> Result<(), AcpError> {
        let guard = self.process.lock().await;
        if let Some(proc) = guard.as_ref() {
            if let Some(sid) = proc.session_id.as_ref() {
                let notif = json!({
                    "jsonrpc": "2.0",
                    "method": "session/cancel",
                    "params": { "sessionId": sid }
                });
                let _ = send_json_line(&proc.stdin, &notif).await;
            }
            proc.in_flight.store(false, Ordering::SeqCst);
            *proc.active_task.lock().unwrap() = None;
        }
        Ok(())
    }

    /// Update ACP session config option (`model` or `thought_level`) and return refreshed status.
    pub async fn set_config_option(
        &self,
        config_id: &str,
        value: &str,
    ) -> Result<AcpRuntimeStatus, AcpError> {
        self.ensure_session().await?;
        let mut guard = self.process.lock().await;
        if let Some(proc) = guard.as_mut() {
            if let Some(sid) = proc.session_id.clone() {
                let resp = send_rpc_on(
                    proc,
                    "session/set_config_option",
                    json!({
                        "sessionId": sid,
                        "configId": config_id,
                        "value": value
                    }),
                    Duration::from_secs(10),
                )
                .await?;
                apply_session_config_options(proc, &resp);
            }
            if config_id == "model" {
                proc.model = Some(value.to_string());
            } else if config_id == "thought_level" || config_id == "reasoning_effort" {
                proc.thought_level = Some(value.to_string());
            }
            let _ = self.bridge.events.send(StudioEvent::AcpStatus {
                running: true,
                session_id: proc.session_id.clone(),
                model: proc.model.clone(),
                thought_level: proc.thought_level.clone(),
                message: None,
            });
        }
        drop(guard);
        Ok(self.status().await)
    }
}

fn collect_acp_options(arr: &[Value], out: &mut Vec<AcpOption>) {
    for item in arr {
        // Grouped ACP configOptions (`{ group, name, options: [...] }`)
        if let Some(sub) = item.get("options").and_then(|v| v.as_array()) {
            collect_acp_options(sub, out);
            continue;
        }
        if let Some(val) = item
            .get("value")
            .or_else(|| item.get("id"))
            .or_else(|| item.get("modelId"))
            .and_then(|v| v.as_str())
        {
            let label = item
                .get("name")
                .or_else(|| item.get("label"))
                .and_then(|v| v.as_str())
                .unwrap_or(val)
                .to_string();
            if !out.iter().any(|o| o.value == val) {
                out.push(AcpOption {
                    value: val.to_string(),
                    label,
                });
            }
        }
    }
}

fn apply_session_config_options(proc: &mut LiveAcpProcess, payload: &Value) {
    if let Some(opts) = payload.get("configOptions").and_then(|v| v.as_array()) {
        let mut saw_thought_opt = false;
        for opt in opts {
            let id = opt.get("id").and_then(|v| v.as_str()).unwrap_or("");
            let current = opt
                .get("currentValue")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            if id == "model" {
                if current.is_some() {
                    proc.model = current;
                }
                if let Some(arr) = opt.get("options").and_then(|v| v.as_array()) {
                    let mut parsed = Vec::new();
                    collect_acp_options(arr, &mut parsed);
                    if !parsed.is_empty() {
                        proc.available_models = parsed;
                    }
                }
            } else if id == "thought_level" || id == "reasoning_effort" {
                saw_thought_opt = true;
                if current.is_some() {
                    proc.thought_level = current;
                }
                if let Some(arr) = opt.get("options").and_then(|v| v.as_array()) {
                    let mut parsed = Vec::new();
                    collect_acp_options(arr, &mut parsed);
                    proc.available_thought_levels = parsed;
                }
            }
        }
        // Per official ACP docs, thought_level is only advertised when the active model offers effort variants
        if !opts.is_empty() && !saw_thought_opt {
            proc.available_thought_levels.clear();
            proc.thought_level = None;
        }
    }

    // Fallback: also honor ACP `models` object (`currentModelId` + `availableModels`) if present
    if proc.available_models.is_empty() {
        if let Some(models_obj) = payload.get("models") {
            if let Some(cur) = models_obj.get("currentModelId").and_then(|v| v.as_str()) {
                proc.model = Some(cur.to_string());
            }
            if let Some(arr) = models_obj.get("availableModels").and_then(|v| v.as_array()) {
                let mut parsed = Vec::new();
                collect_acp_options(arr, &mut parsed);
                if !parsed.is_empty() {
                    proc.available_models = parsed;
                }
            }
        }
    }
}

async fn send_json_line(stdin: &Arc<Mutex<ChildStdin>>, payload: &Value) -> Result<(), AcpError> {
    let mut line = serde_json::to_string(payload).unwrap_or_default();
    line.push('\n');
    let mut guard = stdin.lock().await;
    guard.write_all(line.as_bytes()).await?;
    guard.flush().await?;
    Ok(())
}

async fn send_rpc_on(
    proc: &LiveAcpProcess,
    method: &str,
    params: Value,
    timeout: Duration,
) -> Result<Value, AcpError> {
    let id = proc.next_id.fetch_add(1, Ordering::SeqCst);
    let (tx, rx) = oneshot::channel();
    proc.pending.lock().await.insert(id, tx);
    let req = json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params
    });
    send_json_line(&proc.stdin, &req).await?;
    match tokio::time::timeout(timeout, rx).await {
        Ok(Ok(res)) => res,
        Ok(Err(_)) => Err(AcpError::Closed),
        Err(_) => {
            proc.pending.lock().await.remove(&id);
            Err(AcpError::Timeout)
        }
    }
}

/// Enforce Studio's security policy on ACP `session/request_permission`:
/// - Auto-allow `studio-bridge` MCP tools and read-only lookups (`kind == "read"`).
/// - Auto-reject direct file write / delete / shell tools so `agy` can NEVER overwrite open `.tex` files on disk.
fn handle_agent_reverse_request(method: &str, params: &Value) -> Value {
    if method != "session/request_permission" {
        return json!({});
    }
    let tool_title = params
        .pointer("/toolCall/title")
        .or_else(|| params.pointer("/toolCall/name"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let tool_kind = params
        .pointer("/toolCall/kind")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let is_studio_bridge = tool_title.contains("studio-bridge")
        || tool_title.contains("read_document")
        || tool_title.contains("get_recent_user_edits")
        || tool_title.contains("claim_region")
        || tool_title.contains("propose_edit")
        || tool_title.contains("reply_in_thread")
        || tool_title.contains("list_pending_tasks");
    let is_readonly = tool_kind == "read" || tool_kind == "search";
    let allow = is_studio_bridge || is_readonly;

    let options = params
        .get("options")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let chosen = if allow {
        options
            .iter()
            .find(|o| matches!(o.get("kind").and_then(|k| k.as_str()), Some("allow_once" | "allow_always")))
    } else {
        options
            .iter()
            .find(|o| matches!(o.get("kind").and_then(|k| k.as_str()), Some("reject_once" | "reject_always")))
    };

    if let Some(opt) = chosen {
        let oid = opt
            .get("optionId")
            .and_then(|v| v.as_str())
            .unwrap_or("reject");
        json!({
            "outcome": {
                "outcome": "selected",
                "optionId": oid
            }
        })
    } else {
        json!({
            "outcome": {
                "outcome": "cancelled"
            }
        })
    }
}

fn handle_session_update(
    params: &Value,
    bridge: &Arc<BridgeState>,
    active_task: &Arc<StdMutex<Option<ActiveTaskCtx>>>,
) {
    let update = params.get("update").unwrap_or(params);
    let kind = update
        .get("sessionUpdate")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let text = update
        .pointer("/content/text")
        .or_else(|| update.get("text"))
        .and_then(|v| v.as_str());

    if matches!(kind, "agent_message_chunk" | "agent_thought_chunk") {
        if let (Some(chunk), Some(ctx)) = (text, active_task.lock().unwrap().as_ref()) {
            let is_thought = kind == "agent_thought_chunk";
            if !is_thought {
                let docs = bridge.docs.lock().unwrap();
                let mut locks = bridge.locks.lock().unwrap();
                let _ = locks.append_stream_chunk(&docs, &ctx.task_id, chunk);
            }
            let _ = bridge.events.send(StudioEvent::StreamChunk {
                task_id: ctx.task_id.clone(),
                file_id: ctx.file_id.clone(),
                chunk: chunk.to_string(),
                is_thought,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::doc_store::DocStore;
    use crate::locks::LockManager;
    use tokio::sync::broadcast;

    #[tokio::test]
    async fn acp_client_lifecycle_spawn_permission_gate_stream_reap_and_session_load() {
        // Create a tiny mock ACP v1 stdio agent in Python to test our real AcpManager end-to-end!
        let tmp = std::env::temp_dir().join(format!("ft-acp-test-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&tmp);
        let script = tmp.join("mock_acp.py");
        let log_file = tmp.join("acp_calls.log");
        std::fs::write(
            &script,
            format!(
                r#"import sys, json

log_path = {log:?}
def log(msg):
    with open(log_path, "a") as f:
        f.write(msg + "\n")

def send(obj):
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()

for raw in sys.stdin:
    raw = raw.strip()
    if not raw:
        continue
    msg = json.loads(raw)
    method = msg.get("method")
    mid = msg.get("id")
    if method == "initialize":
        log("initialize")
        send({{"jsonrpc":"2.0","id":mid,"result":{{
            "protocolVersion": 1,
            "agentCapabilities": {{"loadSession": True, "mcpCapabilities": {{"http": True}}}}
        }}}})
    elif method == "session/new":
        mcp = msg.get("params", {{}}).get("mcpServers", [])
        log("session/new:" + (mcp[0]["name"] if mcp else "none"))
        send({{"jsonrpc":"2.0","id":mid,"result":{{
            "sessionId": "sess-42",
            "configOptions": [
                {{"id":"model","currentValue":"gemini-neon","options":[
                    {{"value":"gemini-neon","name":"Gemini Neon"}},
                    {{"value":"gemini-helium","name":"Gemini Helium"}}
                ]}},
                {{"id":"thought_level","currentValue":"high","options":[
                    {{"value":"low","name":"Low"}},
                    {{"value":"medium","name":"Medium"}},
                    {{"value":"high","name":"High"}},
                    {{"value":"xhigh","name":"Extra"}}
                ]}}
            ]
        }}}})
    elif method == "session/load":
        log("session/load:" + msg.get("params", {{}}).get("sessionId", ""))
        send({{"jsonrpc":"2.0","id":mid,"result":{{"sessionId": msg["params"]["sessionId"]}}}})
    elif method == "session/prompt":
        log("session/prompt")
        # Test permission gate: request allow on studio-bridge AND request deny on write_file
        send({{"jsonrpc":"2.0","id":9001,"method":"session/request_permission","params":{{
            "toolCall": {{"title": "studio-bridge/claim_region", "kind": "mcp"}},
            "options": [{{"optionId":"allow1","kind":"allow_once"}},{{"optionId":"deny1","kind":"reject_once"}}]
        }}}})
        perm1 = json.loads(sys.stdin.readline())
        log("perm_bridge:" + perm1["result"]["outcome"]["optionId"])

        send({{"jsonrpc":"2.0","id":9002,"method":"session/request_permission","params":{{
            "toolCall": {{"title": "write_file", "kind": "edit"}},
            "options": [{{"optionId":"allow2","kind":"allow_once"}},{{"optionId":"deny2","kind":"reject_once"}}]
        }}}})
        perm2 = json.loads(sys.stdin.readline())
        log("perm_write:" + perm2["result"]["outcome"]["optionId"])

        # Stream a message chunk notification
        send({{"jsonrpc":"2.0","method":"session/update","params":{{
            "sessionId":"sess-42",
            "update":{{"sessionUpdate":"agent_message_chunk","content":{{"type":"text","text":"Verified forces!"}}}}
        }}}})
        send({{"jsonrpc":"2.0","id":mid,"result":{{"stopReason":"end_turn"}}}})
"#,
                log = log_file.to_string_lossy()
            ),
        )
        .unwrap();

        let docs = Arc::new(Mutex::new(DocStore::new()));
        let docs_std = Arc::new(StdMutex::new(DocStore::new()));
        let locks_std = Arc::new(StdMutex::new(LockManager::new()));
        let _ = docs;
        let (tx, _rx) = broadcast::channel(32);

        {
            let mut d = docs_std.lock().unwrap();
            d.open_in_memory("f1", PathBuf::from("f1.tex"), "\\exercise Test\n");
            let mut l = locks_std.lock().unwrap();
            let _ = l.create_task(&mut d, "f1", "ai-1", "ex-1", "Ex 1", "check", 0, 14, 0, 0, None);
        }

        let bridge = Arc::new(BridgeState::new(docs_std.clone(), locks_std.clone(), tx));
        let mcp_info = McpServerInfo {
            url: "http://127.0.0.1:9999/mcp".to_string(),
            port: 9999,
            bearer_token: "secret".to_string(),
            config_snippet: String::new(),
        };
        let cfg = AcpSpawnConfig {
            binary: "python3".to_string(),
            extra_args: vec!["-u".to_string(), script.to_string_lossy().to_string()],
            cwd: tmp.clone(),
            add_dirs: vec![],
            idle_timeout: Duration::from_millis(180),
        };
        let mgr = AcpManager::new(cfg, mcp_info, bridge);

        // Before first prompt: lazy (not running!)
        assert!(!mgr.status().await.running);

        // First prompt -> spawns, registers studio-bridge, gates permissions, streams chunk
        let stop = mgr.send_prompt("task-1", "f1", "hello").await.unwrap();
        assert_eq!(stop, "end_turn");
        let st = mgr.status().await;
        assert!(st.running);
        assert_eq!(st.session_id.as_deref(), Some("sess-42"));
        assert_eq!(st.model.as_deref(), Some("gemini-neon"));
        assert_eq!(st.thought_level.as_deref(), Some("high"));
        assert_eq!(st.available_models.len(), 2);
        assert_eq!(st.available_models[0].label, "Gemini Neon");
        assert_eq!(st.available_thought_levels.len(), 4);

        // Wait for idle reaper (~180ms) -> process reaped to 0 MB RAM!
        tokio::time::sleep(Duration::from_millis(320)).await;
        assert!(!mgr.status().await.running);

        // Second prompt -> transparently re-spawns and resumes via `session/load`!
        let stop2 = mgr.send_prompt("task-1", "f1", "follow up").await.unwrap();
        assert_eq!(stop2, "end_turn");

        let log_contents = std::fs::read_to_string(&log_file).unwrap();
        assert!(log_contents.contains("session/new:studio-bridge"));
        assert!(log_contents.contains("perm_bridge:allow1"));
        assert!(log_contents.contains("perm_write:deny2"));
        assert!(log_contents.contains("session/load:sess-42"));

        mgr.reap_idle().await;
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
