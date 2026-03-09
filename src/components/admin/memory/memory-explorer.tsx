'use client';

import { useState, useEffect, useCallback } from 'react';
import { Search, Plus, Shield, BookOpen, Repeat, Brain, Settings2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { MemoryDetail } from './memory-detail';
import { MemoryCreateForm } from './memory-create-form';
import { toast } from '@/lib/utils/toast';

interface Artifact {
  id: string;
  type: string;
  scope: string;
  title: string;
  content: string;
  tags: string[];
  repoId?: string;
  orgId: string;
  confidence: number;
  validated: boolean;
  status: string;
  source: string;
  successCount: number;
  createdAt: string;
  updatedAt: string;
}

const TYPE_ICON_MAP: Record<string, typeof Shield> = {
  guardrail: Shield,
  fact: BookOpen,
  pattern: Repeat,
  episodic: Brain,
  preference: Settings2,
};

const TYPE_BADGE_COLORS: Record<string, string> = {
  guardrail: 'bg-type-guardrail/15 text-type-guardrail border-type-guardrail/25',
  fact: 'bg-type-fact/15 text-type-fact border-type-fact/25',
  pattern: 'bg-type-pattern/15 text-type-pattern border-type-pattern/25',
  episodic: 'bg-type-episodic/15 text-type-episodic border-type-episodic/25',
  preference: 'bg-type-preference/15 text-type-preference border-type-preference/25',
};

const SCOPE_COLORS: Record<string, string> = {
  repo: 'bg-muted text-muted-foreground',
  org: 'bg-accent/15 text-accent',
  user: 'bg-warning/15 text-warning',
};

const TYPES = ['', 'guardrail', 'fact', 'pattern', 'episodic', 'preference'] as const;
const SCOPES = ['', 'repo', 'org', 'user'] as const;
const STATUSES = ['active', 'deprecated', 'archived'] as const;

export function MemoryExplorer() {
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedArtifact, setSelectedArtifact] = useState<Artifact | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Filters
  const [typeFilter, setTypeFilter] = useState('');
  const [scopeFilter, setScopeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 20;

  const loadArtifacts = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter) params.set('type', typeFilter);
      if (scopeFilter) params.set('scope', scopeFilter);
      if (statusFilter) params.set('status', statusFilter);
      params.set('limit', String(pageSize));
      params.set('offset', String(page * pageSize));

      let url: string;
      if (searchQuery.trim()) {
        params.set('q', searchQuery.trim());
        url = `/api/v0/memory/search?${params}`;
      } else {
        url = `/api/v0/memory?${params}`;
      }

      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();

      if (searchQuery.trim()) {
        setArtifacts(data.results?.map((r: { artifact: Artifact }) => r.artifact) ?? []);
        setTotal(data.total ?? 0);
      } else {
        setArtifacts(data.artifacts ?? []);
        setTotal(data.total ?? 0);
      }
    } catch (err) {
      console.error('Failed to load artifacts:', err);
      toast.error('Failed to load memory artifacts', {
        description: err instanceof Error ? err.message : 'Database may be unavailable',
      });
    } finally {
      setIsLoading(false);
    }
  }, [typeFilter, scopeFilter, statusFilter, searchQuery, page]);

  useEffect(() => {
    loadArtifacts();
  }, [loadArtifacts]);

  const handleFilterChange = () => {
    setPage(0);
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  };

  return (
    <Card className="p-6">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Memory Artifacts</h2>
          <Button size="sm" onClick={() => setShowCreateForm(true)}>
            <Plus className="h-4 w-4 mr-1" />
            Create
          </Button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search memories..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); handleFilterChange(); }}
              className="pl-9"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => { setTypeFilter(e.target.value); handleFilterChange(); }}
            className="rounded-md border px-3 py-2 text-sm bg-background"
          >
            <option value="">All Types</option>
            {TYPES.filter(Boolean).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <select
            value={scopeFilter}
            onChange={(e) => { setScopeFilter(e.target.value); handleFilterChange(); }}
            className="rounded-md border px-3 py-2 text-sm bg-background"
          >
            <option value="">All Scopes</option>
            {SCOPES.filter(Boolean).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); handleFilterChange(); }}
            className="rounded-md border px-3 py-2 text-sm bg-background"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {/* Table */}
        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground">Loading...</div>
        ) : artifacts.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No artifacts found. {!searchQuery && 'Memories will appear here after coding sessions.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Scope</th>
                  <th className="py-2 pr-3">Tags</th>
                  <th className="py-2 pr-3">Confidence</th>
                  <th className="py-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {artifacts.map((artifact) => {
                  const Icon = TYPE_ICON_MAP[artifact.type] ?? Brain;
                  return (
                    <tr
                      key={artifact.id}
                      className="border-b hover:bg-muted/50 cursor-pointer transition-colors"
                      onClick={() => setSelectedArtifact(artifact)}
                    >
                      <td className="py-2 pr-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${TYPE_BADGE_COLORS[artifact.type] ?? ''}`}>
                          <Icon className="h-3 w-3" />
                          {artifact.type}
                        </span>
                      </td>
                      <td className="py-2 pr-3 max-w-[300px] truncate font-medium">
                        {artifact.title}
                      </td>
                      <td className="py-2 pr-3">
                        <span className={`inline-block px-2 py-0.5 rounded text-xs ${SCOPE_COLORS[artifact.scope] ?? ''}`}>
                          {artifact.scope}
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        <div className="flex gap-1 flex-wrap">
                          {artifact.tags.slice(0, 3).map((tag) => (
                            <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>
                          ))}
                          {artifact.tags.length > 3 && (
                            <span className="text-xs text-muted-foreground">+{artifact.tags.length - 3}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 pr-3">
                        <span className="text-xs">{Math.round(artifact.confidence * 100)}%</span>
                      </td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {formatDate(artifact.createdAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {total > pageSize && (
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Showing {page * pageSize + 1}-{Math.min((page + 1) * pageSize, total)} of {total}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => p + 1)}
                disabled={(page + 1) * pageSize >= total}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selectedArtifact && (
        <MemoryDetail
          artifact={selectedArtifact}
          onClose={() => setSelectedArtifact(null)}
          onSaved={() => { setSelectedArtifact(null); loadArtifacts(); }}
        />
      )}

      {/* Create Form Modal */}
      {showCreateForm && (
        <MemoryCreateForm
          onClose={() => setShowCreateForm(false)}
          onCreated={() => { setShowCreateForm(false); loadArtifacts(); }}
        />
      )}
    </Card>
  );
}
