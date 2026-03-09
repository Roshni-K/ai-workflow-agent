'use client';

import { Brain, ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { MemoryStats } from '@/components/admin/memory/memory-stats';
import { MemoryExplorer } from '@/components/admin/memory/memory-explorer';
import { CandidatesList } from '@/components/admin/memory/candidates-list';
import { MemoryForgettingPanel } from '@/components/admin/memory/memory-forgetting-panel';

export default function MemoryAdminPage() {
  return (
    <div className="container max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <Link href="/admin">
          <Button variant="ghost" size="sm" className="mb-4">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Admin
          </Button>
        </Link>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
              <Brain className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold">Memory Management</h1>
              <p className="text-sm text-muted-foreground">
                Browse, search, and manage memory artifacts
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </div>

      {/* Main Content */}
      <div className="space-y-6">
        <MemoryStats />
        <MemoryForgettingPanel />
        <MemoryExplorer />
        <CandidatesList />
      </div>
    </div>
  );
}
