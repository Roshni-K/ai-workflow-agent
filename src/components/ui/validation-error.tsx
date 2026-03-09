'use client';

import { XCircle } from 'lucide-react';

export interface ValidationErrorData {
  type: 'validation-error';
  data: {
    title: string;
    errors: string;
  };
}

interface ValidationErrorCardProps {
  title: string;
  errors: string;
}

/**
 * A reusable component for displaying validation errors
 * with professional styling in red theme
 */
export function ValidationErrorCard({ title, errors }: ValidationErrorCardProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <XCircle className="h-4 w-4 flex-shrink-0 text-red-500" />
        <span className="font-semibold text-red-600 dark:text-red-400">{title}</span>
      </div>
      <div className="ml-6 p-3 rounded-md bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 overflow-x-auto">
        <pre className="text-xs text-red-700 dark:text-red-300 whitespace-pre font-mono leading-relaxed">
          {errors}
        </pre>
      </div>
    </div>
  );
}

/**
 * Try to parse a string as a structured validation error message
 */
export function tryParseValidationError(line: string): ValidationErrorData | null {
  try {
    const parsed = JSON.parse(line);
    if (parsed && parsed.type === 'validation-error' && parsed.data) {
      return parsed as ValidationErrorData;
    }
  } catch {
    // Not JSON, ignore
  }
  return null;
}
