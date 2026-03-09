'use client';

import { useState, useEffect, useCallback } from 'react';
import { BarChart3, RefreshCw, Shield, BookOpen, Repeat, Brain, Settings2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { toast } from '@/lib/utils/toast';

interface StatsData {
  totalArtifacts: number;
  byType: Record<string, number>;
  byStatus: Record<string, number>;
  byScope: Record<string, number>;
  factCandidates: number;
  patternCandidates: number;
}

const TYPE_ICONS: Record<string, typeof Shield> = {
  guardrail: Shield,
  fact: BookOpen,
  pattern: Repeat,
  episodic: Brain,
  preference: Settings2,
};

const TYPE_COLORS: Record<string, string> = {
  guardrail: 'text-type-guardrail',
  fact: 'text-type-fact',
  pattern: 'text-type-pattern',
  episodic: 'text-type-episodic',
  preference: 'text-type-preference',
};

export function MemoryStats() {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadStats = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/v0/memory?limit=0');
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();
      // The list endpoint returns total + filters, but we need stats from a stats-like view
      // We can derive stats from the artifacts or use a dedicated call
      // For now, fetch all and compute client-side
      const allRes = await fetch('/api/v0/memory?limit=10000&status=active');
      const allData = await allRes.json();
      const artifacts = allData.artifacts ?? [];

      const byType: Record<string, number> = {};
      const byScope: Record<string, number> = {};
      const byStatus: Record<string, number> = {};

      for (const a of artifacts) {
        byType[a.type] = (byType[a.type] ?? 0) + 1;
        byScope[a.scope] = (byScope[a.scope] ?? 0) + 1;
        byStatus[a.status] = (byStatus[a.status] ?? 0) + 1;
      }

      // Get candidates count
      const factsRes = await fetch('/api/v0/memory/candidates?type=fact&promoted=false');
      const factsData = await factsRes.json();
      const patternsRes = await fetch('/api/v0/memory/candidates?type=pattern&promoted=false');
      const patternsData = await patternsRes.json();

      setStats({
        totalArtifacts: data.total ?? artifacts.length,
        byType,
        byStatus,
        byScope,
        factCandidates: factsData.total ?? 0,
        patternCandidates: patternsData.total ?? 0,
      });
    } catch (err) {
      console.error('Failed to load memory stats:', err);
      toast.error('Failed to load memory stats', {
        description: err instanceof Error ? err.message : 'Database may be unavailable',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Memory Overview</h2>
          </div>
          <Button variant="outline" size="sm" onClick={loadStats} disabled={isLoading}>
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {stats ? (
          <>
            {/* Total + Candidates */}
            <div className="grid grid-cols-3 gap-4">
              <div className="p-4 rounded-md bg-muted/50 border border-border/50">
                <p className="text-sm text-muted-foreground">Total Artifacts</p>
                <p className="text-2xl font-bold text-foreground">{stats.totalArtifacts}</p>
              </div>
              <div className="p-4 rounded-md bg-muted/50 border border-border/50">
                <p className="text-sm text-muted-foreground">Fact Candidates</p>
                <p className="text-2xl font-bold text-foreground">{stats.factCandidates}</p>
              </div>
              <div className="p-4 rounded-md bg-muted/50 border border-border/50">
                <p className="text-sm text-muted-foreground">Pattern Candidates</p>
                <p className="text-2xl font-bold text-foreground">{stats.patternCandidates}</p>
              </div>
            </div>

            {/* By Type */}
            <div className="grid grid-cols-5 gap-3">
              {(['guardrail', 'fact', 'pattern', 'episodic', 'preference'] as const).map((type) => {
                const Icon = TYPE_ICONS[type];
                const count = stats.byType[type] ?? 0;
                return (
                  <div key={type} className="p-3 rounded-md bg-muted/30 border border-border/30 text-center">
                    <Icon className={`h-4 w-4 mx-auto mb-1 ${TYPE_COLORS[type]}`} />
                    <p className="text-lg font-semibold text-foreground">{count}</p>
                    <p className="text-xs text-muted-foreground capitalize">{type}</p>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            {isLoading ? 'Loading...' : 'No stats available'}
          </div>
        )}
      </div>
    </Card>
  );
}
