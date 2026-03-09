'use client';

import { ChevronDown, ChevronRight, CheckCircle2, Loader2, XCircle, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ProgressDetail, ProgressMetadata } from '@/lib/types/messages';
import * as texts from '@/lib/constants/texts';

interface ProgressDetailsProps {
  details: ProgressDetail[];
  isExpanded: boolean;
  onToggle: () => void;
}

// ============================================================================
// Score color helpers
// ============================================================================

const SCORE_COLORS = {
  high: 'text-green-600 dark:text-green-400',
  medium: 'text-yellow-600 dark:text-yellow-400',
  low: 'text-orange-600 dark:text-orange-400',
} as const;

function scoreColor(score: number): string {
  if (score >= 0.7) return SCORE_COLORS.high;
  if (score >= 0.5) return SCORE_COLORS.medium;
  return SCORE_COLORS.low;
}

function confidenceColor(score: number): string {
  if (score >= 0.8) return SCORE_COLORS.high;
  if (score >= 0.6) return SCORE_COLORS.medium;
  return 'text-red-600 dark:text-red-400';
}

// ============================================================================
// Reusable metadata row components
// ============================================================================

/** Simple label: value row */
function MetadataRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-xs">
      <span className="text-muted-foreground">{label}</span> {children}
    </div>
  );
}

/** Scored file list (used for topMatches and final context files) */
function ScoredFileList({
  label,
  files,
  borderColor = 'border-muted',
  textColor = 'text-blue-600 dark:text-blue-400',
  showSource = false,
}: {
  label: string;
  files: Array<{ file: string; score: number; source?: string }>;
  borderColor?: string;
  textColor?: string;
  showSource?: boolean;
}) {
  return (
    <div className="text-xs mt-1">
      <span className="text-muted-foreground">{label}</span>
      <ul className={cn('ml-4 mt-1 space-y-1 max-h-64 overflow-y-auto border-l-2 pl-2', borderColor)}>
        {files.map((file, idx) => (
          <li key={idx} className="flex items-start gap-2">
            <span className={cn('font-semibold flex-shrink-0 mt-0.5', scoreColor(file.score))}>
              {file.score.toFixed(2)}
            </span>
            <div className="flex-1 min-w-0">
              <span className={cn('font-mono text-xs break-all', textColor)}>
                {file.file}
              </span>
              {showSource && file.source && (
                <span className="text-xs text-muted-foreground ml-2">({file.source})</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Tool call status icon */
function ToolCallIcon({ status }: { status: string }) {
  switch (status) {
    case 'completed':
      return <CheckCircle2 className="h-3 w-3 text-green-600 dark:text-green-400" />;
    case 'running':
      return <Loader2 className="h-3 w-3 animate-spin text-blue-600 dark:text-blue-400" />;
    case 'failed':
      return <XCircle className="h-3 w-3 text-red-600 dark:text-red-400" />;
    default:
      return <Clock className="h-3 w-3 text-muted-foreground" />;
  }
}

// ============================================================================
// Metadata section renderers
// ============================================================================

type M = ProgressMetadata;

function renderSearchMetadata(m: M): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  if (m.query) {
    nodes.push(
      <MetadataRow key="query" label={texts.PROGRESS_LABEL_QUERY}>
        <span className="font-mono">&quot;{m.query}&quot;</span>
      </MetadataRow>
    );
  }
  if (m.repository) {
    nodes.push(
      <MetadataRow key="repo" label={texts.PROGRESS_LABEL_REPOSITORY}>
        <span className="font-medium">{m.repository}</span>
      </MetadataRow>
    );
  }
  if (m.documentsFound !== undefined) {
    nodes.push(
      <MetadataRow key="docs" label={texts.PROGRESS_LABEL_DOCUMENTS_FOUND}>
        <span className="font-semibold text-green-600 dark:text-green-400">{m.documentsFound}</span>
      </MetadataRow>
    );
  }
  if (m.topMatches && m.topMatches.length > 0) {
    nodes.push(
      <ScoredFileList key="matches" label={texts.PROGRESS_LABEL_FILES_RETRIEVED} files={m.topMatches} />
    );
  }
  return nodes;
}

function renderRankingMetadata(m: M): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  if (m.snippetsInitial !== undefined) {
    nodes.push(
      <MetadataRow key="snippets" label={texts.PROGRESS_LABEL_SNIPPETS}>
        <span className="font-medium">{m.snippetsFiltered || 0}/{m.snippetsInitial}</span>
      </MetadataRow>
    );
  }
  if (m.confidenceScore !== undefined) {
    nodes.push(
      <MetadataRow key="confidence" label={texts.PROGRESS_LABEL_CONFIDENCE}>
        <span className={cn('font-semibold', confidenceColor(m.confidenceScore))}>
          {(m.confidenceScore * 100).toFixed(0)}%
        </span>
      </MetadataRow>
    );
  }
  if (m.tokensBudget) {
    const pct = ((m.tokensBudget.used / m.tokensBudget.total) * 100).toFixed(0);
    nodes.push(
      <MetadataRow key="tokens" label={texts.PROGRESS_LABEL_TOKENS}>
        <span className="font-medium">
          {m.tokensBudget.used.toLocaleString()}/{m.tokensBudget.total.toLocaleString()}
        </span>
        <span className="text-muted-foreground ml-1">({pct}%)</span>
      </MetadataRow>
    );
  }
  return nodes;
}

function renderDomainMetadata(m: M): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  if (m.modules && m.modules.length > 0) {
    nodes.push(
      <MetadataRow key="modules" label={texts.PROGRESS_LABEL_MODULES}>
        <span className="font-mono">{m.modules.join(', ')}</span>
      </MetadataRow>
    );
  }
  if (m.filesAnalyzed !== undefined) {
    nodes.push(
      <MetadataRow key="files" label={texts.PROGRESS_LABEL_FILES_ANALYZED}>
        <span className="font-medium">{m.filesAnalyzed}</span>
      </MetadataRow>
    );
  }
  if (m.tokensUsed !== undefined) {
    nodes.push(
      <MetadataRow key="tokensUsed" label={texts.PROGRESS_LABEL_TOKENS_USED}>
        <span className="font-medium">{m.tokensUsed.toLocaleString()}</span>
      </MetadataRow>
    );
  }
  return nodes;
}

function renderContextMetadata(m: M): React.ReactNode[] {
  if (m.files && Array.isArray(m.files) && m.files.length > 0) {
    return [
      <div key="finalFiles" className="text-xs mt-1">
        <ScoredFileList
          label={texts.PROGRESS_LABEL_FILES_SENT_TO_LLM(m.filesInContext || m.files.length)}
          files={m.files}
          borderColor="border-green-500"
          textColor="text-green-700 dark:text-green-300"
          showSource
        />
        {m.totalTokens && (
          <div className="text-xs text-muted-foreground mt-1 ml-4">
            {texts.PROGRESS_LABEL_TOTAL_TOKENS(m.totalTokens.toLocaleString())}
          </div>
        )}
      </div>,
    ];
  }
  if (m.filesInContext !== undefined) {
    return [
      <MetadataRow key="filesInContext" label={texts.PROGRESS_LABEL_FILES_IN_CONTEXT}>
        <span className="font-semibold text-green-600 dark:text-green-400">{m.filesInContext}</span>
      </MetadataRow>,
    ];
  }
  return [];
}

function renderLLMMetadata(m: M): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  if (m.model) {
    nodes.push(
      <MetadataRow key="model" label={texts.PROGRESS_LABEL_MODEL}>
        <span className="font-mono text-purple-600 dark:text-purple-400">{m.model}</span>
      </MetadataRow>
    );
  }
  if (m.tools && m.tools.length > 0) {
    nodes.push(
      <MetadataRow key="tools" label={texts.PROGRESS_LABEL_TOOLS_AVAILABLE}>
        <span className="font-medium">{m.tools.length}</span>
        <span className="text-muted-foreground ml-1">
          ({m.tools.slice(0, 3).join(', ')}{m.tools.length > 3 ? '...' : ''})
        </span>
      </MetadataRow>
    );
  }
  if (m.toolCalls && m.toolCalls.length > 0) {
    nodes.push(
      <div key="toolCalls" className="text-xs mt-1">
        <span className="text-muted-foreground">{texts.PROGRESS_LABEL_TOOL_CALLS}</span>
        <ul className="ml-4 mt-1 space-y-1">
          {m.toolCalls.map((call, idx) => (
            <li key={idx} className="flex items-center gap-2 font-mono text-xs">
              <ToolCallIcon status={call.status} />
              <span>{call.tool}({call.args})</span>
              {call.duration && (
                <span className="text-muted-foreground">{(call.duration / 1000).toFixed(1)}s</span>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return nodes;
}

// ============================================================================
// Metadata display (composition)
// ============================================================================

function MetadataDisplay({ metadata }: { metadata: ProgressMetadata }) {
  const sections = [
    ...renderSearchMetadata(metadata),
    ...renderRankingMetadata(metadata),
    ...renderDomainMetadata(metadata),
    ...renderContextMetadata(metadata),
    ...renderLLMMetadata(metadata),
  ];

  if (sections.length === 0) return null;

  return <div className="ml-6 mt-1 space-y-1">{sections}</div>;
}

// ============================================================================
// Progress status rendering
// ============================================================================

const STATUS_ICON_MAP = {
  completed: <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 flex-shrink-0" />,
  running: <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400 flex-shrink-0" />,
  failed: <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 flex-shrink-0" />,
  pending: <Clock className="h-4 w-4 text-muted-foreground flex-shrink-0" />,
} as const;

const STATUS_TEXT_COLOR = {
  completed: 'text-green-600 dark:text-green-400',
  running: 'text-blue-600 dark:text-blue-400',
  failed: 'text-red-600 dark:text-red-400',
  pending: 'text-muted-foreground',
} as const;

function ProgressIcon({ status }: { status: ProgressDetail['status'] }) {
  return STATUS_ICON_MAP[status] ?? STATUS_ICON_MAP.pending;
}

// ============================================================================
// Main component
// ============================================================================

export function ProgressDetails({ details, isExpanded, onToggle }: ProgressDetailsProps) {
  if (!details || details.length === 0) return null;

  return (
    <div className="mt-2">
      <button
        onClick={onToggle}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span>
          {isExpanded
            ? texts.PROGRESS_TOGGLE_HIDE(details.length)
            : texts.PROGRESS_TOGGLE_SHOW(details.length)}
        </span>
      </button>

      {isExpanded && (
        <div className="mt-3 space-y-3 border-l-2 border-muted pl-3">
          {details.map((detail) => (
            <div key={detail.id} className="space-y-1">
              <div className="flex items-start gap-2">
                <ProgressIcon status={detail.status} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className={cn('text-sm', STATUS_TEXT_COLOR[detail.status])}>
                      {detail.message}
                    </span>
                    {detail.duration && detail.status === 'completed' && (
                      <span className="text-xs text-muted-foreground">
                        ({(detail.duration / 1000).toFixed(1)}s)
                      </span>
                    )}
                  </div>
                  {detail.metadata && <MetadataDisplay metadata={detail.metadata} />}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
