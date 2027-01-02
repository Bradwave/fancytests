use crate::doc_store::DocStore;
use crate::locks::{find_block_span, AiTaskView, LockManager, LockView};
use crate::parser::parse_document;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, oneshot};

/// Real-time backend events pushed to the Tauri WebView.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum StudioEvent {
    TaskUpdated {
        task: AiTaskView,
    },
    LocksChanged {
        file_id: String,
        locks: Vec<LockView>,
    },
    StreamChunk {
        task_id: String,
        file_id: String,
        chunk: String,
        is_thought: bool,
    },
    AcpStatus {
        running: bool,
        session_id: Option<String>,
        model: Option<String>,
        thought_level: Option<String>,
        message: Option<String>,
    },
    FileReloaded {
        file_id: String,
        yjs_update: Vec<u8>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerInfo {
    pub url: String,
    pub port: u16,
    pub bearer_token: String,
    pub config_snippet: String,
}

/// Shared state accessed by both Tauri IPC commands and the local `studio-bridge` MCP server.
pub struct BridgeState {
    pub docs: Arc<Mutex<DocStore>>,
    pub locks: Arc<Mutex<LockManager>>,
    pub events: broadcast::Sender<StudioEvent>,
    pub user_busy_window_ms: u64,
}

impl BridgeState {
    pub fn new(
        docs: Arc<Mutex<DocStore>>,
        locks: Arc<Mutex<LockManager>>,
        events: broadcast::Sender<StudioEvent>,
    ) -> Self {
        Self {
            docs,
            locks,
            events,
            user_busy_window_ms: 3_000,
        }
    }

    pub fn emit_locks(&self, file_id: &str) {
        let locks_snapshot = {
            let docs = self.docs.lock().unwrap();
            let locks = self.locks.lock().unwrap();
            locks.list_locks(&docs, Some(file_id))
        };
        let _ = self.events.send(StudioEvent::LocksChanged {
            file_id: file_id.to_string(),
            locks: locks_snapshot,
        });
    }
}

pub struct McpServerHandle {
    pub info: McpServerInfo,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl McpServerHandle {
    pub fn shutdown(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }
}

impl Drop for McpServerHandle {
    fn drop(&mut self) {
        self.shutdown();
    }
}

/// Generate a high-entropy 256-bit hex bearer token using OS entropy / timestamp / PID mix (zero extra crates).
fn generate_bearer_token() -> String {
    let mut hasher = Sha256::new();
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    hasher.update(nanos.to_le_bytes());
    hasher.update(std::process::id().to_le_bytes());
    // Mix in stack address + /dev/urandom bytes when available
    let stack_var = 0u64;
    hasher.update((&stack_var as *const u64 as usize).to_le_bytes());
    #[cfg(unix)]
    if let Ok(mut f) = std::fs::File::open("/dev/urandom") {
        use std::io::Read;
        let mut buf = [0u8; 32];
        if f.read_exact(&mut buf).is_ok() {
            hasher.update(buf);
        }
    }
    format!("{:x}", hasher.finalize())
}

/// Start the localhost-only Streamable HTTP MCP server (`127.0.0.1:0` ephemeral port).
pub async fn start_mcp_server(state: Arc<BridgeState>) -> std::io::Result<McpServerHandle> {
    let listener = TcpListener::bind("127.0.0.1:0").await?;
    let addr: SocketAddr = listener.local_addr()?;
    let port = addr.port();
    let bearer_token = generate_bearer_token();
    let url = format!("http://127.0.0.1:{port}/mcp");
    let config_snippet = crate::ai::context::build_external_mcp_config_snippet(&url, &bearer_token);

    let info = McpServerInfo {
        url,
        port,
        bearer_token: bearer_token.clone(),
        config_snippet,
    };

    let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();
    let token_arc = Arc::new(bearer_token);

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut shutdown_rx => {
                    break;
                }
                accept_res = listener.accept() => {
                    match accept_res {
                        Ok((stream, _peer)) => {
                            let st = state.clone();
                            let tok = token_arc.clone();
                            tokio::spawn(async move {
                                let _ = handle_http_connection(stream, st, tok).await;
                            });
                        }
                        Err(_) => break,
                    }
                }
            }
        }
    });

    Ok(McpServerHandle {
        info,
        shutdown_tx: Some(shutdown_tx),
    })
}

async fn handle_http_connection(
    mut stream: TcpStream,
    state: Arc<BridgeState>,
    expected_token: Arc<String>,
) -> std::io::Result<()> {
    let (read_half, mut write_half) = stream.split();
    let mut reader = BufReader::new(read_half);

    let mut request_line = String::new();
    let n = reader.read_line(&mut request_line).await?;
    if n == 0 {
        return Ok(());
    }
    let parts: Vec<&str> = request_line.trim().split_whitespace().collect();
    if parts.len() < 2 {
        write_http_response(&mut write_half, 400, "Bad Request", r#"{"error":"bad request"}"#)
            .await?;
        return Ok(());
    }
    let method = parts[0];
    let path = parts[1].split('?').next().unwrap_or("/");

    let mut headers: HashMap<String, String> = HashMap::new();
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line).await?;
        if read == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    if path == "/health" && method == "GET" {
        write_http_response(&mut write_half, 200, "OK", r#"{"status":"ok"}"#).await?;
        return Ok(());
    }

    // Verify Bearer token on all /mcp requests
    let auth_ok = headers
        .get("authorization")
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(|t| t == expected_token.as_str())
        .unwrap_or(false);
    if !auth_ok {
        write_http_response(
            &mut write_half,
            401,
            "Unauthorized",
            r#"{"error":"missing or invalid bearer token"}"#,
        )
        .await?;
        return Ok(());
    }

    if path != "/mcp" {
        write_http_response(&mut write_half, 404, "Not Found", r#"{"error":"not found"}"#).await?;
        return Ok(());
    }

    if method == "DELETE" {
        write_http_response(&mut write_half, 204, "No Content", "").await?;
        return Ok(());
    }
    if method != "POST" {
        write_http_response(
            &mut write_half,
            405,
            "Method Not Allowed",
            r#"{"error":"use POST /mcp"}"#,
        )
        .await?;
        return Ok(());
    }

    // Read body (Content-Length or chunked)
    let body_bytes = if let Some(te) = headers.get("transfer-encoding") {
        if te.to_ascii_lowercase().contains("chunked") {
            read_chunked_body(&mut reader).await?
        } else {
            Vec::new()
        }
    } else if let Some(cl) = headers.get("content-length") {
        let len: usize = cl.parse().unwrap_or(0).min(8 * 1024 * 1024);
        let mut buf = vec![0u8; len];
        reader.read_exact(&mut buf).await?;
        buf
    } else {
        Vec::new()
    };

    let req_val: Value = match serde_json::from_slice(&body_bytes) {
        Ok(v) => v,
        Err(e) => {
            let err = json!({
                "jsonrpc": "2.0",
                "id": null,
                "error": { "code": -32700, "message": format!("Parse error: {e}") }
            });
            write_http_response(&mut write_half, 200, "OK", &err.to_string()).await?;
            return Ok(());
        }
    };

    match dispatch_mcp_jsonrpc(&state, &req_val) {
        Some(resp) => {
            write_http_response(&mut write_half, 200, "OK", &resp.to_string()).await?;
        }
        None => {
            // JSON-RPC notification (no `id`): 202 Accepted with empty body per Streamable HTTP MCP spec
            write_http_response(&mut write_half, 202, "Accepted", "").await?;
        }
    }
    Ok(())
}

async fn read_chunked_body<R: AsyncBufReadExt + AsyncReadExt + Unpin>(
    reader: &mut R,
) -> std::io::Result<Vec<u8>> {
    let mut out = Vec::new();
    loop {
        let mut size_line = String::new();
        if reader.read_line(&mut size_line).await? == 0 {
            break;
        }
        let hex = size_line.trim().split(';').next().unwrap_or("0");
        let sz = usize::from_str_radix(hex, 16).unwrap_or(0);
        if sz == 0 {
            let mut trailer = String::new();
            let _ = reader.read_line(&mut trailer).await;
            break;
        }
        let mut chunk = vec![0u8; sz];
        reader.read_exact(&mut chunk).await?;
        out.extend_from_slice(&chunk);
        let mut crlf = [0u8; 2];
        let _ = reader.read_exact(&mut crlf).await;
    }
    Ok(out)
}

async fn write_http_response<W: AsyncWriteExt + Unpin>(
    w: &mut W,
    status: u16,
    reason: &str,
    body: &str,
) -> std::io::Result<()> {
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    w.write_all(header.as_bytes()).await?;
    if !body.is_empty() {
        w.write_all(body.as_bytes()).await?;
    }
    w.flush().await
}

/// Dispatch a single MCP JSON-RPC 2.0 request. Returns `None` for notifications.
pub fn dispatch_mcp_jsonrpc(state: &BridgeState, req: &Value) -> Option<Value> {
    let id = req.get("id").cloned();
    let method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");
    let params = req.get("params").cloned().unwrap_or(Value::Null);

    // Notifications (no id) require no JSON-RPC response body
    if id.is_none() || method.starts_with("notifications/") {
        return None;
    }
    let id = id.unwrap();

    let result = match method {
        "initialize" => Ok(json!({
            "protocolVersion": "2025-03-26",
            "capabilities": {
                "tools": { "listChanged": false }
            },
            "serverInfo": {
                "name": "studio-bridge",
                "version": "0.1.0"
            }
        })),
        "ping" => Ok(json!({})),
        "tools/list" => Ok(json!({ "tools": mcp_tool_schemas() })),
        "tools/call" => {
            let name = params.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let args = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            Ok(execute_mcp_tool(state, name, &args))
        }
        _ => Err((-32601, format!("Method not found: {method}"))),
    };

    Some(match result {
        Ok(res) => json!({ "jsonrpc": "2.0", "id": id, "result": res }),
        Err((code, msg)) => json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": code, "message": msg }
        }),
    })
}

fn mcp_tool_schemas() -> Value {
    json!([
        {
            "name": "read_document",
            "description": "Read the live in-memory Yjs LaTeX document (or a specific AST block_id) along with AST metadata, score totals, diagnostics, and queued % @ai tasks.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "file_id": { "type": "string", "description": "Open document file_id (optional if only one file is open)." },
                    "block_id": { "type": "string", "description": "Optional AST BlockId (e.g. 'ex-2', 'ex-2.item-1', 'document')." }
                }
            }
        },
        {
            "name": "get_recent_user_edits",
            "description": "Return a compact unified diff of human edits made since `since_rev` so concurrent human edits are never overwritten.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "file_id": { "type": "string" },
                    "since_rev": { "type": "integer", "minimum": 1 }
                },
                "required": ["file_id", "since_rev"]
            }
        },
        {
            "name": "claim_region",
            "description": "Acquire a visual soft-lock on a target AST block before editing. Returns lock_id and current_text, or BUSY_USER_ACTIVE / QUEUED_OVERLAP.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "task_id": { "type": "string" },
                    "file_id": { "type": "string" },
                    "block_id": { "type": "string" },
                    "start_quote": { "type": "string" },
                    "end_quote": { "type": "string" }
                },
                "required": ["task_id", "file_id", "block_id"]
            }
        },
        {
            "name": "propose_edit",
            "description": "Stage a replacement LaTeX proposal against an active lock_id, rendering an inline review diff card for the teacher to Accept, Follow up, or Reject.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "task_id": { "type": "string" },
                    "lock_id": { "type": "string" },
                    "replacement_tex": { "type": "string" },
                    "explanation": { "type": "string" },
                    "warnings": { "type": "array", "items": { "type": "string" } }
                },
                "required": ["task_id", "lock_id", "replacement_tex", "explanation"]
            }
        },
        {
            "name": "reply_in_thread",
            "description": "Post a conversational answer, math check, or clarifying question inside the inline comment card and AI Drawer without proposing a text edit.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "task_id": { "type": "string" },
                    "message": { "type": "string" },
                    "needs_user_input": { "type": "boolean" }
                },
                "required": ["task_id", "message"]
            }
        },
        {
            "name": "list_pending_tasks",
            "description": "List all currently queued or in-progress % @ai tasks across open documents (used especially in External agy MCP-only mode).",
            "inputSchema": {
                "type": "object",
                "properties": {}
            }
        }
    ])
}

fn tool_ok(payload: Value) -> Value {
    json!({
        "content": [{
            "type": "text",
            "text": serde_json::to_string_pretty(&payload).unwrap_or_default()
        }],
        "isError": false
    })
}

fn tool_err(msg: impl Into<String>) -> Value {
    json!({
        "content": [{
            "type": "text",
            "text": msg.into()
        }],
        "isError": true
    })
}

fn execute_mcp_tool(state: &BridgeState, name: &str, args: &Value) -> Value {
    match name {
        "list_pending_tasks" => {
            let docs = state.docs.lock().unwrap();
            let locks = state.locks.lock().unwrap();
            let pending = locks.list_pending_tasks(&docs);
            let open_files = docs.open_file_ids();
            tool_ok(json!({ "openFiles": open_files, "pendingTasks": pending }))
        }
        "read_document" => {
            let docs = state.docs.lock().unwrap();
            let file_id = args
                .get("file_id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| {
                    let ids = docs.open_file_ids();
                    if ids.len() == 1 {
                        Some(ids[0].clone())
                    } else {
                        None
                    }
                });
            let Some(file_id) = file_id else {
                return tool_err(format!(
                    "Please specify file_id. Open files: {:?}",
                    docs.open_file_ids()
                ));
            };
            let text = match docs.get_text(&file_id) {
                Ok(t) => t,
                Err(e) => return tool_err(e.to_string()),
            };
            let rev = docs.get_rev(&file_id).unwrap_or(1);
            let ast = parse_document(&text);
            let block_id = args.get("block_id").and_then(|v| v.as_str());
            let content = if let Some(bid) = block_id {
                match find_block_span(&text, bid) {
                    Some((span, _)) => docs
                        .slice_utf16(&file_id, span.start as u32, span.end as u32)
                        .unwrap_or_default(),
                    None => return tool_err(format!("Block not found: {bid}")),
                }
            } else {
                text
            };
            let mut locks = state.locks.lock().unwrap();
            locks.mark_ai_observed_rev(&file_id, rev);
            let tasks = locks.list_tasks(&docs, Some(&file_id));
            tool_ok(json!({
                "fileId": file_id,
                "rev": rev,
                "blockId": block_id,
                "content": content,
                "setup": ast.setup,
                "totals": ast.totals,
                "diagnostics": ast.diagnostics,
                "tasks": tasks
            }))
        }
        "get_recent_user_edits" => {
            let Some(file_id) = args.get("file_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: file_id");
            };
            let since_rev = args
                .get("since_rev")
                .and_then(|v| v.as_u64())
                .unwrap_or(1);
            let docs = state.docs.lock().unwrap();
            match docs.get_recent_user_edits(file_id, since_rev) {
                Ok((rev, diff, has_human_edits)) => tool_ok(json!({
                    "fileId": file_id,
                    "currentRev": rev,
                    "hasHumanEdits": has_human_edits,
                    "unifiedDiff": diff
                })),
                Err(e) => tool_err(e.to_string()),
            }
        }
        "claim_region" => {
            let Some(task_id) = args.get("task_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: task_id");
            };
            let Some(file_id) = args.get("file_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: file_id");
            };
            let Some(block_id) = args.get("block_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: block_id");
            };
            let start_quote = args.get("start_quote").and_then(|v| v.as_str());
            let end_quote = args.get("end_quote").and_then(|v| v.as_str());

            let claim_res = {
                let mut docs = state.docs.lock().unwrap();
                let mut locks = state.locks.lock().unwrap();
                let res = locks.claim_region(
                    &mut docs,
                    task_id,
                    file_id,
                    block_id,
                    start_quote,
                    end_quote,
                    state.user_busy_window_ms,
                );
                let task_view = locks.task_view(&docs, task_id).ok();
                (res, task_view)
            };

            match claim_res {
                (Ok(claim), task_view) => {
                    state.emit_locks(file_id);
                    if let Some(task) = task_view {
                        let _ = state.events.send(StudioEvent::TaskUpdated { task });
                    }
                    tool_ok(serde_json::to_value(claim).unwrap_or(Value::Null))
                }
                (Err(e), _) => tool_err(e.to_string()),
            }
        }
        "propose_edit" => {
            let Some(task_id) = args.get("task_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: task_id");
            };
            let Some(lock_id) = args.get("lock_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: lock_id");
            };
            let Some(replacement_tex) = args.get("replacement_tex").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: replacement_tex");
            };
            let explanation = args
                .get("explanation")
                .and_then(|v| v.as_str())
                .unwrap_or("Proposed edit ready for review.");
            let warnings: Vec<String> = args
                .get("warnings")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.as_str().map(|s| s.to_string()))
                        .collect()
                })
                .unwrap_or_default();

            let propose_res = {
                let docs = state.docs.lock().unwrap();
                let mut locks = state.locks.lock().unwrap();
                locks.propose_edit(&docs, task_id, lock_id, replacement_tex, explanation, warnings)
            };
            match propose_res {
                Ok(task) => {
                    let file_id = task.file_id.clone();
                    let rev_count = task.revisions.len();
                    let _ = state.events.send(StudioEvent::TaskUpdated { task });
                    state.emit_locks(&file_id);
                    tool_ok(json!({
                        "status": "REVIEW_READY",
                        "taskId": task_id,
                        "revision": rev_count
                    }))
                }
                Err(e) => tool_err(e.to_string()),
            }
        }
        "reply_in_thread" => {
            let Some(task_id) = args.get("task_id").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: task_id");
            };
            let Some(message) = args.get("message").and_then(|v| v.as_str()) else {
                return tool_err("Missing required parameter: message");
            };
            let res = {
                let docs = state.docs.lock().unwrap();
                let mut locks = state.locks.lock().unwrap();
                locks.reply_in_thread(&docs, task_id, message)
            };
            match res {
                Ok(task) => {
                    let _ = state.events.send(StudioEvent::TaskUpdated { task });
                    tool_ok(json!({ "status": "POSTED", "taskId": task_id }))
                }
                Err(e) => tool_err(e.to_string()),
            }
        }
        other => tool_err(format!("Unknown tool: {other}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[tokio::test]
    async fn mcp_server_enforces_bearer_auth_and_runs_full_claim_propose_flow() {
        let docs = Arc::new(Mutex::new(DocStore::new()));
        let locks = Arc::new(Mutex::new(LockManager::new()));
        let (tx, mut rx) = broadcast::channel(32);

        let sample = "\\documentclass{article}\n\\usepackage{fancytests}\n\\begin{document}\n\\exercise Primo.\n\\begin{parts}\n  % @ai improve wording\n  \\itemx[pts=1] Testo vecchio.\n\\end{parts}\n\\end{document}\n";
        let (task_id, block_id) = {
            let mut d = docs.lock().unwrap();
            let snap = d.open_in_memory("doc1", PathBuf::from("doc1.tex"), sample);
            let ai = &snap.ast.ai_comments[0];
            let mut l = locks.lock().unwrap();
            let t = l
                .create_task(
                    &mut d,
                    "doc1",
                    &ai.id,
                    &ai.default_target.block_id,
                    &ai.default_target.label,
                    &ai.prompt,
                    ai.default_target.span.start as u32,
                    ai.default_target.span.end as u32,
                    ai.comment_span.start as u32,
                    ai.comment_span.end as u32,
                    None,
                )
                .unwrap();
            (t.task_id, ai.default_target.block_id.clone())
        };

        let bridge = Arc::new(BridgeState {
            docs: docs.clone(),
            locks: locks.clone(),
            events: tx,
            user_busy_window_ms: 0,
        });
        let mut handle = start_mcp_server(bridge).await.unwrap();
        let port = handle.info.port;
        let token = handle.info.bearer_token.clone();

        async fn post_mcp(port: u16, auth: Option<&str>, body: &str) -> (u16, String) {
            let mut sock = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
            let auth_hdr = auth
                .map(|t| format!("Authorization: Bearer {t}\r\n"))
                .unwrap_or_default();
            let req = format!(
                "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{auth_hdr}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            sock.write_all(req.as_bytes()).await.unwrap();
            let mut resp = String::new();
            sock.read_to_string(&mut resp).await.unwrap();
            let status: u16 = resp
                .lines()
                .next()
                .unwrap()
                .split_whitespace()
                .nth(1)
                .unwrap()
                .parse()
                .unwrap();
            let body_out = resp.split("\r\n\r\n").nth(1).unwrap_or("").to_string();
            (status, body_out)
        }

        // 1. Missing bearer token -> 401
        let (st_unauth, _) = post_mcp(port, None, r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#).await;
        assert_eq!(st_unauth, 401);

        // 2. tools/list -> 6 tools including all 5 core tools
        let (st_list, body_list) = post_mcp(
            port,
            Some(&token),
            r#"{"jsonrpc":"2.0","id":2,"method":"tools/list"}"#,
        )
        .await;
        assert_eq!(st_list, 200);
        assert!(body_list.contains("claim_region"));
        assert!(body_list.contains("propose_edit"));
        assert!(body_list.contains("get_recent_user_edits"));

        // 3. claim_region -> LOCKED + LockChanged event
        let claim_req = json!({
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "claim_region",
                "arguments": { "task_id": task_id, "file_id": "doc1", "block_id": block_id }
            }
        });
        let (st_claim, body_claim) = post_mcp(port, Some(&token), &claim_req.to_string()).await;
        assert_eq!(st_claim, 200);
        let parsed: Value = serde_json::from_str(&body_claim).unwrap();
        let inner_text = parsed["result"]["content"][0]["text"].as_str().unwrap();
        let claim_payload: Value = serde_json::from_str(inner_text).unwrap();
        assert_eq!(claim_payload["status"], "LOCKED");
        let lock_id = claim_payload["lockId"].as_str().unwrap().to_string();

        // 4. propose_edit -> REVIEW_READY
        let prop_req = json!({
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {
                "name": "propose_edit",
                "arguments": {
                    "task_id": task_id,
                    "lock_id": lock_id,
                    "replacement_tex": "\\itemx[pts=1] Testo migliorato.",
                    "explanation": "Migliorata la chiarezza."
                }
            }
        });
        let (st_prop, body_prop) = post_mcp(port, Some(&token), &prop_req.to_string()).await;
        assert_eq!(st_prop, 200);
        assert!(body_prop.contains("REVIEW_READY"));

        // Verify at least one StudioEvent was broadcast
        assert!(rx.try_recv().is_ok());
        handle.shutdown();
    }
}
