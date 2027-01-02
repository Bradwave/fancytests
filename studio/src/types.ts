export type AiMode = 'acp' | 'external-mcp';

export interface WorkspaceConfig {
  id: string;
  name: string;
  sourcesDir: string;
  exportsDir: string;
  defaultSubject: 'math' | 'physics' | string;
  extraStyleGuides: string[];
}

export interface StudioConfig {
  fancytestsRepoPath: string | null;
  aiMode: AiMode;
  preferredModel?: string | null;
  preferredThoughtLevel?: string | null;
  workspaces: WorkspaceConfig[];
}

export interface WorkspaceFileEntry {
  workspaceId: string;
  relPath: string;
  absPath: string;
  name: string;
  isDir: boolean;
  children: WorkspaceFileEntry[];
}

export interface Span {
  start: number;
  end: number;
  startLine: number;
  endLine: number;
}

export interface TestSetupMeta {
  className: string | null;
  subject: string;
  date: string | null;
  title: string | null;
  dsa: string | null;
  style: string | null;
  labels: string | null;
  mcq: string | null;
  copies: number | null;
  seed: string | null;
  diffMarks: string | null;
  recovery: string | null;
  testsetupSpan: Span | null;
  testheaderSpan: Span | null;
  copiesSpan: Span | null;
  usepackageSpan: Span | null;
}

export type FigureKind = 'ft-plot' | 'tikz-picture' | 'custom';

export type BlockKind =
  | { kind: 'preamble' }
  | { kind: 'header' }
  | {
      kind: 'exercise';
      index: number;
      bonus: boolean;
      diff: number | null;
      title: string | null;
      motivation: number | null;
      explicitPts: number | null;
      noreduced: boolean;
    }
  | {
      kind: 'parts';
      cols: number;
      stretch: number | null;
      shuffle: boolean;
    }
  | {
      kind: 'item';
      letter: string;
      pts: number | null;
      ptsRaw: string | null;
      diff: number | null;
      noreduced: boolean;
      motivation: number | null;
    }
  | {
      kind: 'choices';
      cols: number;
      shuffle: boolean;
    }
  | {
      kind: 'choice';
      correct: boolean;
      fixed: boolean;
      condition: string | null;
      textPreview: string;
    }
  | { kind: 'solution' }
  | {
      kind: 'figure';
      figureKind: FigureKind;
      label: string;
      lineCount: number;
      inlineOption: boolean;
    }
  | {
      kind: 'footer';
      macroName: string;
      style: string | null;
    };

export interface BlockNode {
  id: string;
  kind: BlockKind;
  span: Span;
  headSpan: Span;
  tailSpan: Span | null;
  children: BlockNode[];
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export interface Diagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  span: Span;
}

export interface ScopeTarget {
  blockId: string;
  label: string;
  span: Span;
}

export interface AiComment {
  id: string;
  prompt: string;
  commentSpan: Span;
  closeCommentSpan: Span | null;
  explicitBlock: boolean;
  defaultTarget: ScopeTarget;
  scopeChain: ScopeTarget[];
}

export interface ScoreSummary {
  fullPts: number;
  reducedPts: number;
  bonusPts: number;
  exerciseCount: number;
  itemCount: number;
  reducedItemCount: number;
  mcqCount: number;
}

export interface DocumentAst {
  preambleSpan: Span | null;
  preambleStylesHash: string;
  setup: TestSetupMeta;
  blocks: BlockNode[];
  aiComments: AiComment[];
  totals: ScoreSummary;
  diagnostics: Diagnostic[];
}

export interface OpenDocSnapshot {
  fileId: string;
  path: string;
  yjsState: number[];
  text: string;
  dirty: boolean;
  rev: number;
  ast: DocumentAst;
}

export interface DocSyncResult {
  fileId: string;
  dirty: boolean;
  rev: number;
  ast: DocumentAst;
  yjsUpdate: number[] | null;
}

/* ---- Phase 2: AI Co-Editing, Territory Locks & ACP/MCP ---- */

export type TaskState =
  | 'queued'
  | 'ai-working'
  | 'review-ready'
  | 'resolved'
  | 'aborted'
  | 'discarded'
  | 'error';

export type DiffLineKind = 'context' | 'remove' | 'add';

export interface DiffHunk {
  kind: DiffLineKind;
  text: string;
}

export interface AiRevision {
  version: number;
  replacementTex: string;
  explanation: string;
  warnings: string[];
  hunks: DiffHunk[];
  createdAtMs: number;
}

export interface ThreadMessage {
  role: 'user' | 'assistant' | 'system' | string;
  text: string;
  timestampMs: number;
}

export interface LockView {
  lockId: string;
  taskId: string;
  fileId: string;
  blockId: string;
  blockLabel: string;
  from: number;
  to: number;
}

export interface AiTaskView {
  taskId: string;
  fileId: string;
  commentId: string;
  blockId: string;
  blockLabel: string;
  prompt: string;
  state: TaskState;
  lockId: string | null;
  from: number;
  to: number;
  commentFrom: number;
  commentTo: number;
  stale: boolean;
  revisions: AiRevision[];
  activeRevision: number;
  messages: ThreadMessage[];
  streamingText: string;
  acpSessionId: string | null;
  errorMessage: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface RevertAiRecord {
  taskId: string;
  fileId: string;
  blockLabel: string;
  appliedFrom: number;
  appliedTo: number;
  previousFullSlice: string;
}

export interface DispatchResult {
  task: AiTaskView;
  externalTrigger: string | null;
}

export interface AcceptResult {
  task: AiTaskView;
  sync: DocSyncResult;
  revert: RevertAiRecord;
}

export interface McpServerInfo {
  url: string;
  port: number;
  bearerToken: string;
  configSnippet: string;
}

export interface AcpOption {
  value: string;
  label: string;
}

export interface AcpRuntimeStatus {
  running: boolean;
  sessionId: string | null;
  model: string | null;
  thoughtLevel: string | null;
  availableModels: AcpOption[];
  availableThoughtLevels: AcpOption[];
  supportsLoadSession: boolean;
  lastUsage: string | null;
}

export type StudioEvent =
  | { type: 'task-updated'; task: AiTaskView }
  | { type: 'locks-changed'; fileId: string; locks: LockView[] }
  | {
      type: 'stream-chunk';
      taskId: string;
      fileId: string;
      chunk: string;
      isThought: boolean;
    }
  | {
      type: 'acp-status';
      running: boolean;
      sessionId: string | null;
      model: string | null;
      thoughtLevel: string | null;
      message: string | null;
    }
  | { type: 'file-reloaded'; fileId: string; yjsUpdate: number[] };

/* ---- Phase 3: LaTeX Compilation, Inline SVG & SyncTeX ---- */

export type ExamVariant = 'student' | 'teacher' | 'dsa' | 'teacher-dsa';

export interface CompileDiagnostic {
  severity: DiagnosticSeverity;
  line: number | null;
  message: string;
}

export interface CompileResult {
  ok: boolean;
  variant: ExamVariant;
  pdfPath: string | null;
  synctexPath: string | null;
  pdfBytes: number[] | null;
  durationMs: number;
  usedFmt: boolean;
  diagnostics: CompileDiagnostic[];
  logTail: string;
}

export interface ExportedArtifact {
  variant: string;
  outputPath: string;
  sizeBytes: number;
}

export interface BatchExportResult {
  ok: boolean;
  exportsDir: string;
  artifacts: ExportedArtifact[];
  diagnostics: CompileDiagnostic[];
}

export interface FigureSvgResult {
  hash: string;
  svg: string;
  cached: boolean;
  svgPath: string;
}

export interface SyncTexPdfTarget {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SyncTexSourceTarget {
  file: string;
  line: number;
}

/* ---- Phase 4: Git Service ---- */

export interface GitFileStatus {
  relPath: string;
  status: 'modified' | 'added' | 'deleted' | 'untracked' | 'renamed' | string;
  staged: boolean;
}

export interface GitWorkspaceStatus {
  isRepo: boolean;
  branch: string | null;
  hasGitignoreHygiene: boolean;
  missingGitignorePatterns: string[];
  entries: GitFileStatus[];
}

export interface GitCommitEntry {
  hash: string;
  shortHash: string;
  date: string;
  author: string;
  subject: string;
}

export interface GitAiGuardWarning {
  relPath: string;
  count: number;
}

export interface GitCommitResult {
  commitHash: string;
  summary: string;
}
