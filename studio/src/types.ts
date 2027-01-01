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

export interface ScoreSummary {
  fullPts: number;
  reducedPts: number;
  bonusPts: number;
  exerciseCount: number;
  itemCount: number;
  reducedItemCount: number;
  mcqCount: number;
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
