'use client';

import { CheckCircle2, Loader2, AlertCircle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatusBadgeProps {
  message: string;
  type?: 'loading' | 'success' | 'error' | 'info';
  className?: string;
}

export function StatusBadge({ message, type = 'info', className }: StatusBadgeProps) {
  const Icon = {
    loading: Loader2,
    success: CheckCircle2,
    error: AlertCircle,
    info: Info,
  }[type];

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 px-3 py-2 rounded-full text-sm font-medium transition-all animate-fade-in',
        type === 'loading' && 'bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 shadow-sm',
        type === 'success' && 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300 shadow-sm',
        type === 'error' && 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 shadow-sm',
        type === 'info' && 'bg-slate-50 dark:bg-slate-950/30 text-slate-700 dark:text-slate-300 shadow-sm',
        className
      )}
    >
      <Icon
        className={cn(
          'h-4 w-4 flex-shrink-0',
          type === 'loading' && 'animate-spin'
        )}
      />
      <span className="leading-none">{message}</span>
    </div>
  );
}
