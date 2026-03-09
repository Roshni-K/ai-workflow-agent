'use client';

import { Settings, ArrowLeft, Brain } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { Card } from '@/components/ui/card';
import { RepositorySelector } from '@/components/admin/repository-selector';
import { IndexActions } from '@/components/admin/index-actions';
import { JobStatusDisplay } from '@/components/admin/job-status-display';
import { JobHistory } from '@/components/admin/job-history';
import { RepositoryStats } from '@/components/admin/repository-stats';
import * as texts from '@/lib/constants/texts';

export default function AdminPage() {
  return (
    <div className="container max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <Link href="/">
          <Button variant="ghost" size="sm" className="mb-4">
            <ArrowLeft className="h-4 w-4 mr-2" />
            {texts.ADMIN_BACK_BUTTON}
          </Button>
        </Link>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
              <Settings className="h-6 w-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold">{texts.ADMIN_PAGE_HEADING}</h1>
              <p className="text-sm text-muted-foreground">
                {texts.ADMIN_PAGE_DESCRIPTION}
              </p>
            </div>
          </div>
          <ThemeToggle />
        </div>
      </div>

      {/* Main Content */}
      <div className="space-y-6">
        {/* Repository Selection */}
        <RepositorySelector />

        {/* Index Actions */}
        <IndexActions />

        {/* Active Job Status */}
        <JobStatusDisplay />

        {/* Repository Stats */}
        <RepositoryStats />

        {/* Job History */}
        <JobHistory />

        {/* Memory Management Link */}
        <Link href="/admin/memory">
          <Card className="p-6 hover:bg-muted/50 transition-colors cursor-pointer">
            <div className="flex items-center gap-3">
              <Brain className="h-5 w-5 text-muted-foreground" />
              <div>
                <h2 className="text-lg font-semibold">Memory Management</h2>
                <p className="text-sm text-muted-foreground">
                  Browse, search, and manage memory artifacts, candidates, and decay
                </p>
              </div>
            </div>
          </Card>
        </Link>
      </div>
    </div>
  );
}
