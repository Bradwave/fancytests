import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { browserMock } from './browser-mock';
import type {
  AcceptResult,
  AcpRuntimeStatus,
  AiMode,
  AiTaskView,
  BatchExportResult,
  CompileResult,
  DispatchResult,
  DocSyncResult,
  ExamVariant,
  FigureSvgResult,
  GitAiGuardWarning,
  GitCommitEntry,
  GitCommitResult,
  GitWorkspaceStatus,
  LockView,
  McpServerInfo,
  OpenDocSnapshot,
  RevertAiRecord,
  StudioConfig,
  StudioEvent,
  SyncTexPdfTarget,
  SyncTexSourceTarget,
  WorkspaceConfig,
  WorkspaceFileEntry,
} from './types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/* ---- Event Subscription ---- */

export async function subscribeStudioEvents(
  handler: (event: StudioEvent) => void
): Promise<() => void> {
  if (isTauriRuntime()) {
    const unlisten = await listen<StudioEvent>('studio://event', (ev) => {
      handler(ev.payload);
    });
    return unlisten;
  }
  return browserMock.subscribe(handler);
}

/* ---- Phase 1: Workspace & CRDT Document IPC ---- */

export async function getConfig(): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('get_config');
  return browserMock.getConfig();
}

export async function addWorkspace(workspace: WorkspaceConfig): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('add_workspace', { workspace });
  return browserMock.addWorkspace(workspace);
}

export async function removeWorkspace(workspaceId: string): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('remove_workspace', { workspaceId });
  return browserMock.removeWorkspace(workspaceId);
}

export async function setAiMode(mode: AiMode): Promise<StudioConfig> {
  if (isTauriRuntime()) return invoke<StudioConfig>('set_ai_mode', { mode });
  return browserMock.setAiMode(mode);
}

export async function listFiles(workspaceId: string): Promise<WorkspaceFileEntry[]> {
  if (isTauriRuntime()) return invoke<WorkspaceFileEntry[]>('list_files', { workspaceId });
  return browserMock.listFiles(workspaceId);
}

export async function newExamFile(
  workspaceId: string,
  relPath: string,
  title: string,
  className: string,
  subject: string
): Promise<OpenDocSnapshot> {
  if (isTauriRuntime()) {
    return invoke<OpenDocSnapshot>('new_exam_file', {
      workspaceId,
      relPath,
      title,
      className,
      subject,
    });
  }
  return browserMock.newExamFile(workspaceId, relPath, title, className, subject);
}

export async function openDoc(absPath: string): Promise<OpenDocSnapshot> {
  if (isTauriRuntime()) return invoke<OpenDocSnapshot>('open_doc', { absPath });
  return browserMock.openDoc(absPath);
}

export async function closeDoc(fileId: string): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('close_doc', { fileId });
  browserMock.closeDoc(fileId);
}

export async function applyYjsUpdate(
  fileId: string,
  update: Uint8Array
): Promise<DocSyncResult> {
  if (isTauriRuntime()) {
    return invoke<DocSyncResult>('apply_yjs_update', {
      fileId,
      update: Array.from(update),
    });
  }
  return browserMock.applyYjsUpdate(fileId, update);
}

export async function replaceDocRange(
  fileId: string,
  from: number,
  to: number,
  replacement: string
): Promise<DocSyncResult> {
  if (isTauriRuntime()) {
    return invoke<DocSyncResult>('replace_doc_range', {
      fileId,
      from,
      to,
      replacement,
    });
  }
  return browserMock.replaceDocRange(fileId, from, to, replacement);
}

export async function saveDoc(fileId: string): Promise<boolean> {
  if (isTauriRuntime()) return invoke<boolean>('save_doc', { fileId });
  return browserMock.saveDoc(fileId);
}

export async function pickFolder(title: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openDialog({ directory: true, multiple: false, title });
  return typeof selected === 'string' ? selected : null;
}

/* ---- Phase 2: Conflict-Free AI Co-Editing, Locks & ACP/MCP ---- */

export async function dispatchAiTask(params: {
  fileId: string;
  commentId: string;
  blockId: string;
  blockLabel: string;
  prompt: string;
  targetFrom: number;
  targetTo: number;
  commentFrom: number;
  commentTo: number;
  closeCommentFrom?: number | null;
  closeCommentTo?: number | null;
}): Promise<DispatchResult> {
  if (isTauriRuntime()) {
    return invoke<DispatchResult>('dispatch_ai_task', {
      fileId: params.fileId,
      commentId: params.commentId,
      blockId: params.blockId,
      blockLabel: params.blockLabel,
      prompt: params.prompt,
      targetFrom: params.targetFrom,
      targetTo: params.targetTo,
      commentFrom: params.commentFrom,
      commentTo: params.commentTo,
      closeCommentFrom: params.closeCommentFrom ?? null,
      closeCommentTo: params.closeCommentTo ?? null,
    });
  }
  return browserMock.dispatchAiTask(params);
}

export async function followupAiTask(
  taskId: string,
  followupPrompt: string
): Promise<AiTaskView> {
  if (isTauriRuntime()) {
    return invoke<AiTaskView>('followup_ai_task', { taskId, followupPrompt });
  }
  return browserMock.followupAiTask(taskId, followupPrompt);
}

export async function acceptAiTask(
  taskId: string,
  customTex: string | null = null,
  allowStale = false
): Promise<AcceptResult> {
  if (isTauriRuntime()) {
    return invoke<AcceptResult>('accept_ai_task', { taskId, customTex, allowStale });
  }
  return browserMock.acceptAiTask(taskId, customTex, allowStale);
}

export async function revertAiEdit(record: RevertAiRecord): Promise<DocSyncResult> {
  if (isTauriRuntime()) return invoke<DocSyncResult>('revert_ai_edit', { record });
  return browserMock.revertAiEdit(record);
}

export async function takeoverAiTask(taskId: string): Promise<AiTaskView> {
  if (isTauriRuntime()) return invoke<AiTaskView>('takeover_ai_task', { taskId });
  return browserMock.takeoverAiTask(taskId);
}

export async function rejectAiTask(taskId: string): Promise<AiTaskView> {
  if (isTauriRuntime()) return invoke<AiTaskView>('reject_ai_task', { taskId });
  return browserMock.rejectAiTask(taskId);
}

export async function selectAiRevision(taskId: string, index: number): Promise<AiTaskView> {
  if (isTauriRuntime()) return invoke<AiTaskView>('select_ai_revision', { taskId, index });
  return browserMock.selectAiRevision(taskId, index);
}

export async function listAiTasks(fileId?: string): Promise<AiTaskView[]> {
  if (isTauriRuntime()) return invoke<AiTaskView[]>('list_ai_tasks', { fileId: fileId ?? null });
  return browserMock.listAiTasks(fileId);
}

export async function listLocks(fileId?: string): Promise<LockView[]> {
  if (isTauriRuntime()) return invoke<LockView[]>('list_locks', { fileId: fileId ?? null });
  return browserMock.listLocks(fileId);
}

export async function getMcpInfo(): Promise<McpServerInfo> {
  if (isTauriRuntime()) return invoke<McpServerInfo>('get_mcp_info');
  return browserMock.getMcpInfo();
}

export async function getAcpStatus(): Promise<AcpRuntimeStatus> {
  if (isTauriRuntime()) return invoke<AcpRuntimeStatus>('get_acp_status');
  return browserMock.getAcpStatus();
}

export async function connectAcp(): Promise<AcpRuntimeStatus> {
  if (isTauriRuntime()) return invoke<AcpRuntimeStatus>('connect_acp');
  return browserMock.connectAcp();
}

export async function setAcpConfig(configId: string, value: string): Promise<AcpRuntimeStatus> {
  if (isTauriRuntime()) return invoke<AcpRuntimeStatus>('set_acp_config', { configId, value });
  return browserMock.setAcpConfig(configId, value);
}

export async function reapAcpNow(): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('reap_acp_now');
  return browserMock.reapAcpNow();
}

/* ---- Phase 3: LaTeX Compilation, Inline Figure SVG, SyncTeX & Batch Export ---- */

export async function compilePreview(
  fileId: string,
  variant: ExamVariant
): Promise<CompileResult> {
  if (isTauriRuntime()) return invoke<CompileResult>('compile_preview', { fileId, variant });
  return browserMock.compilePreview(fileId, variant);
}

export async function exportExamPdfs(
  fileId: string,
  variants: ExamVariant[]
): Promise<BatchExportResult> {
  if (isTauriRuntime()) return invoke<BatchExportResult>('export_exam_pdfs', { fileId, variants });
  return browserMock.exportExamPdfs(fileId, variants);
}

export async function previewFigureSvg(
  fileId: string,
  figureTex: string
): Promise<FigureSvgResult> {
  if (isTauriRuntime()) {
    return invoke<FigureSvgResult>('preview_figure_svg', { fileId, figureTex });
  }
  return browserMock.previewFigureSvg();
}

export async function synctexForward(
  synctexPath: string,
  sourceFile: string,
  line: number
): Promise<SyncTexPdfTarget | null> {
  if (isTauriRuntime()) {
    return invoke<SyncTexPdfTarget | null>('synctex_forward', {
      synctexPath,
      sourceFile,
      line,
    });
  }
  return browserMock.synctexForward(synctexPath, sourceFile, line);
}

export async function synctexInverse(
  synctexPath: string,
  page: number,
  pdfX: number,
  pdfY: number
): Promise<SyncTexSourceTarget | null> {
  if (isTauriRuntime()) {
    return invoke<SyncTexSourceTarget | null>('synctex_inverse', {
      synctexPath,
      page,
      pdfX,
      pdfY,
    });
  }
  return browserMock.synctexInverse(synctexPath, page, pdfX, pdfY);
}

export async function openPdfExternal(path: string): Promise<void> {
  if (isTauriRuntime()) return invoke<void>('open_pdf_external', { path });
  return browserMock.openPdfExternal();
}

/* ---- Phase 4: Git Service ---- */

export async function gitWorkspaceStatus(workspaceId: string): Promise<GitWorkspaceStatus> {
  if (isTauriRuntime()) {
    return invoke<GitWorkspaceStatus>('git_workspace_status', { workspaceId });
  }
  return browserMock.gitWorkspaceStatus();
}

export async function gitInitHygiene(
  workspaceId: string,
  initRepo: boolean
): Promise<GitWorkspaceStatus> {
  if (isTauriRuntime()) {
    return invoke<GitWorkspaceStatus>('git_init_hygiene', { workspaceId, initRepo });
  }
  return browserMock.gitInitHygiene();
}

export async function gitGetHeadFile(workspaceId: string, relPath: string): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('git_get_head_file', { workspaceId, relPath });
  }
  return browserMock.gitGetHeadFile(workspaceId, relPath);
}

export async function gitCheckAiGuard(
  workspaceId: string,
  relPaths: string[]
): Promise<GitAiGuardWarning[]> {
  if (isTauriRuntime()) {
    return invoke<GitAiGuardWarning[]>('git_check_ai_guard', { workspaceId, relPaths });
  }
  return browserMock.gitCheckAiGuard(workspaceId, relPaths);
}

export async function gitCommit(
  workspaceId: string,
  message: string,
  relPaths?: string[]
): Promise<GitCommitResult> {
  if (isTauriRuntime()) {
    return invoke<GitCommitResult>('git_commit', {
      workspaceId,
      message,
      relPaths: relPaths ?? null,
    });
  }
  return browserMock.gitCommit(workspaceId, message);
}

export async function gitHistory(
  workspaceId: string,
  relPath: string,
  limit = 25
): Promise<GitCommitEntry[]> {
  if (isTauriRuntime()) {
    return invoke<GitCommitEntry[]>('git_history', { workspaceId, relPath, limit });
  }
  return browserMock.gitHistory(workspaceId, relPath);
}

export async function gitFileAtCommit(
  workspaceId: string,
  relPath: string,
  commitHash: string
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('git_file_at_commit', { workspaceId, relPath, commitHash });
  }
  return browserMock.gitFileAtCommit(workspaceId, relPath, commitHash);
}
