'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, FileCode } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { FileDiff } from './types';

interface SandboxDiffCardProps {
  changes: FileDiff[];
  modifiedCount: number;
  totalCount: number;
}

export function SandboxDiffCard({ changes, modifiedCount, totalCount }: SandboxDiffCardProps) {
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set());

  const toggleFile = (path: string) => {
    setExpandedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const renderDiffLine = (line: string, idx: number) => {
    if (line.startsWith('+') && !line.startsWith('+++')) {
      return (
        <div key={idx} className="bg-green-500/10 text-green-700 dark:text-green-300 px-2">
          {line}
        </div>
      );
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      return (
        <div key={idx} className="bg-red-500/10 text-red-700 dark:text-red-300 px-2">
          {line}
        </div>
      );
    } else if (line.startsWith('@@')) {
      return (
        <div key={idx} className="bg-blue-500/10 text-blue-700 dark:text-blue-300 px-2 font-semibold">
          {line}
        </div>
      );
    } else if (line.startsWith('diff --git') || line.startsWith('index ')) {
      return null; // Skip git metadata lines
    } else {
      return (
        <div key={idx} className="text-muted-foreground px-2">
          {line}
        </div>
      );
    }
  };

  return (
    <Card className="p-4 shadow-sm transition-shadow hover:shadow-md bg-card/50 backdrop-blur-sm border-l-4 border-l-primary">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <FileCode className="h-4 w-4 text-primary" />
            <span>Code Changes (All Steps)</span>
          </div>
          <span className="text-xs text-muted-foreground font-normal px-2 py-1 bg-muted/50 rounded">
            {modifiedCount} modified · {totalCount - modifiedCount} unchanged · {totalCount} total
          </span>
        </div>

        <div className="space-y-2">
          {changes.map((file) => {
            const isExpanded = expandedFiles.has(file.path);
            const diffLines = file.diff.split('\n').filter(line => line.trim());

            return (
              <div key={file.path} className="border rounded-md overflow-hidden">
                <button
                  onClick={() => toggleFile(file.path)}
                  className={cn(
                    'w-full px-3 py-2 flex items-center gap-2 text-left text-sm hover:bg-muted/50 transition-colors',
                    file.hasChanges ? 'bg-muted/30' : 'bg-muted/10'
                  )}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 flex-shrink-0" />
                  ) : (
                    <ChevronRight className="h-4 w-4 flex-shrink-0" />
                  )}
                  <span className="font-mono text-xs truncate">{file.path}</span>
                  {!file.hasChanges && (
                    <span className="ml-auto text-xs text-muted-foreground">No changes</span>
                  )}
                </button>

                {isExpanded && (
                  <div className="border-t bg-muted/5">
                    {file.hasChanges ? (
                      <pre className="text-xs font-mono overflow-x-auto p-3 max-h-96 overflow-y-auto">
                        {diffLines.map((line, idx) => renderDiffLine(line, idx))}
                      </pre>
                    ) : (
                      <div className="p-3 text-xs text-muted-foreground">
                        No changes detected
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}
