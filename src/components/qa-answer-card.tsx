'use client';

import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, ExternalLink, FileCode, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import ReactMarkdown from 'react-markdown';
import * as texts from '@/lib/constants/texts';
import { parseOwnerRepo } from '@/lib/utils';

interface QAAnswerCardProps {
  answer: string;
  repoUrl?: string | null;
}

interface ParsedAnswer {
  summary: string;
  keyPoints: string[];
  details: string;
  references: string[];
}

// Exact heading strings produced by the LLM (defined in qa.user.md prompt)
const SECTION_MARKERS = [
  '### 1. Summary',
  '### 2. Key Points',
  '### 3. Details',
  '### 4. Code Examples',
  '## 📚 References',
] as const;

/**
 * Extract text between a heading marker and the next heading marker.
 * Uses simple indexOf — no regex splitting, so #### subheadings inside
 * Details are preserved instead of being treated as section boundaries.
 */
function getSection(answer: string, marker: string): string {
  const start = answer.indexOf(marker);
  if (start === -1) return '';

  const lineEnd = answer.indexOf('\n', start);
  if (lineEnd === -1) return '';

  const content = answer.slice(lineEnd + 1);

  // Find nearest next section marker
  let end = content.length;
  for (const m of SECTION_MARKERS) {
    const idx = content.indexOf(m);
    if (idx !== -1 && idx < end) end = idx;
  }

  // Also stop at horizontal rule before references
  const hrIdx = content.indexOf('\n---\n');
  if (hrIdx !== -1 && hrIdx < end) end = hrIdx;

  return content.slice(0, end).trim();
}

/**
 * Parse bullet points (•, *, -) with multi-line continuation support.
 * Lines not starting with a bullet are joined to the previous bullet.
 */
function parseBulletPoints(raw: string): string[] {
  const points: string[] = [];
  let current = '';

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current) { points.push(current); current = ''; }
      continue;
    }
    if (/^[•*-]\s/.test(trimmed)) {
      if (current) points.push(current);
      current = trimmed.replace(/^[•*-]\s*/, '').trim();
    } else if (current) {
      current += ' ' + trimmed;
    }
  }
  if (current) points.push(current);

  return points;
}

/**
 * Parse numbered reference lines like "1. `src/file.ts:23-67`"
 */
function parseReferences(raw: string): string[] {
  return raw
    .split('\n')
    .filter(l => /^\d+\./.test(l.trim()))
    .map(l => l.replace(/^\d+\.\s*/, '').replace(/`/g, '').trim())
    .filter(Boolean);
}

function parseQAAnswer(answer: string): ParsedAnswer {
  return {
    summary: getSection(answer, '### 1. Summary'),
    keyPoints: parseBulletPoints(getSection(answer, '### 2. Key Points')),
    details: getSection(answer, '### 3. Details'),
    references: parseReferences(getSection(answer, '## 📚 References')),
  };
}

// ============================================================================
// GitHub File Link Helpers
// ============================================================================

/** Matches file paths like `src/file.ts`, `src/file.ts:23`, `src/file.ts:23-67` */
const FILE_PATH_PATTERN = /^[\w@\-./]+\.\w+(?::\d+(?:-\d+)?)?$/;

/**
 * Build GitHub blob URL from file path.
 */
function buildGitHubFileUrl(filePath: string, repoUrl: string): string | null {
  const parsed = parseOwnerRepo(repoUrl);
  if (!parsed) return null;

  // Split path and optional line range (e.g. "src/file.ts:23-67")
  const [pathPart, linesPart] = filePath.split(':');
  let url = `https://github.com/${parsed.owner}/${parsed.repo}/blob/master/${pathPart}`;

  if (linesPart) {
    const [startLine, endLine] = linesPart.split('-');
    url += `#L${startLine}`;
    if (endLine) url += `-L${endLine}`;
  }

  return url;
}

/**
 * Collapsible section component
 */
function CollapsibleSection({
  title,
  icon: Icon,
  isExpanded,
  onToggle,
  children,
}: {
  title: string;
  icon?: typeof ChevronDown;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg bg-white/80 dark:bg-gray-900/50">
      <button
        onClick={onToggle}
        className="flex w-full items-center justify-between p-3 text-left hover:bg-gray-100/50 dark:hover:bg-gray-800/50 rounded-lg transition-colors"
      >
        <div className="flex items-center gap-2">
          {Icon && <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
          <h4 className="text-xs font-semibold text-blue-900 dark:text-blue-100">
            {title}
          </h4>
        </div>
        {isExpanded ? (
          <ChevronUp className="h-4 w-4 text-gray-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-gray-500" />
        )}
      </button>
      {isExpanded && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

/**
 * QA Answer Card - Displays structured Q&A responses
 */
export function QAAnswerCard({ answer, repoUrl }: QAAnswerCardProps) {
  const [showReferences, setShowReferences] = useState(false);

  const sections = parseQAAnswer(answer);
  const hasStructuredContent = sections.summary || sections.keyPoints.length > 0;

  // Fallback: render raw markdown if parsing fails
  if (!hasStructuredContent) {
    return (
      <Card className="border-blue-500/30 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30">
        <div className="p-4">
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown>{answer}</ReactMarkdown>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="border-blue-500/30 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30">
      <div className="p-4 space-y-4">
        {/* Header */}
        <div className="flex items-start gap-3">
          <BookOpen className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-1" />
          <h3 className="font-semibold text-blue-900 dark:text-blue-100">{texts.QA_ANSWER_HEADING}</h3>
        </div>

        {/* Summary */}
        {sections.summary && (
          <div className="rounded-lg bg-white/80 dark:bg-gray-900/50 p-3">
            <div className="flex items-start gap-2">
              <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                {sections.summary}
              </p>
            </div>
          </div>
        )}

        {/* Key Points */}
        {sections.keyPoints.length > 0 && (
          <div className="rounded-lg bg-white/80 dark:bg-gray-900/50 p-3">
            <h4 className="text-xs font-semibold text-blue-900 dark:text-blue-100 mb-2">
              {texts.QA_ANSWER_KEY_FINDINGS}
            </h4>
            <ul className="space-y-2">
              {sections.keyPoints.map((point, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm">
                  <span className="text-blue-600 dark:text-blue-400 font-bold mt-0.5">•</span>
                  <span className="flex-1 text-gray-800 dark:text-gray-200">
                    <ReactMarkdown
                      components={{
                        p: ({ children }) => <>{children}</>,
                        code: ({ children }) => {
                          const text = String(children).trim();
                          const githubUrl = repoUrl && FILE_PATH_PATTERN.test(text) ? buildGitHubFileUrl(text, repoUrl) : null;
                          if (githubUrl) {
                            return (
                              <a
                                href={githubUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-1 py-0.5 rounded bg-blue-100 dark:bg-blue-900/40 text-xs font-mono text-blue-700 dark:text-blue-300 hover:underline"
                              >
                                {text}
                              </a>
                            );
                          }
                          return (
                            <code className="px-1 py-0.5 rounded bg-gray-200 dark:bg-gray-800 text-xs font-mono">
                              {children}
                            </code>
                          );
                        },
                      }}
                    >
                      {point}
                    </ReactMarkdown>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Details (Always Visible - per prompt: "DO NOT SKIP") */}
        {sections.details && (
          <div className="rounded-lg bg-white/80 dark:bg-gray-900/50 p-3">
            <h4 className="text-xs font-semibold text-blue-900 dark:text-blue-100 mb-2">
              {texts.QA_ANSWER_DETAILS}
            </h4>
            <div className="text-sm text-gray-700 dark:text-gray-300 prose prose-sm dark:prose-invert max-w-none">
              <ReactMarkdown>{sections.details}</ReactMarkdown>
            </div>
          </div>
        )}

        {/* References (Collapsible) */}
        {sections.references.length > 0 && (
          <CollapsibleSection
            title={`${texts.QA_ANSWER_SOURCE_FILES} (${sections.references.length})`}
            icon={FileCode}
            isExpanded={showReferences}
            onToggle={() => setShowReferences(!showReferences)}
          >
            <div className="space-y-1.5">
              {sections.references.map((ref, idx) => {
                const githubUrl = repoUrl ? buildGitHubFileUrl(ref, repoUrl) : null;
                if (githubUrl) {
                  return (
                    <a
                      key={idx}
                      href={githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-xs font-mono text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-2 py-1.5 rounded transition-colors"
                    >
                      <span>{ref}</span>
                      <ExternalLink className="h-3 w-3 flex-shrink-0" />
                    </a>
                  );
                }
                return (
                  <div
                    key={idx}
                    className="text-xs font-mono text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 px-2 py-1.5 rounded"
                  >
                    {ref}
                  </div>
                );
              })}
            </div>
          </CollapsibleSection>
        )}
      </div>
    </Card>
  );
}
