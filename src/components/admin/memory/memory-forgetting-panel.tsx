'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Timer,
  Play,
  RefreshCw,
  Shield,
  BookOpen,
  Repeat,
  Brain,
  Settings2,
  ShieldCheck,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/lib/utils/toast';
import * as texts from '@/lib/constants/texts';

// ---- Types ----

interface HealthItem {
  artifact: {
    id: string;
    type: string;
    title: string;
    content: string;
    status: string;
    successCount: number;
    tags: string[];
  };
  health: number;
  daysSinceUse: number;
  ttl: number;
  protected: boolean;
  willDeprecateIn: number | null;
  willArchiveIn: number | null;
}

interface DecayRule {
  deprecateAfterDays: number;
  archiveAfterDays: number;
  minSuccessCount: number;
}

interface DecayJobResult {
  dryRun: boolean;
  deprecated: number;
  archived: number;
  conflictsFound: number;
  checked: number;
  details: string[];
}

interface JobHistoryEntry {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

// ---- Constants ----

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

const TYPE_BADGE_COLORS: Record<string, string> = {
  guardrail: 'bg-type-guardrail/15 text-type-guardrail border-type-guardrail/25',
  fact: 'bg-type-fact/15 text-type-fact border-type-fact/25',
  pattern: 'bg-type-pattern/15 text-type-pattern border-type-pattern/25',
  episodic: 'bg-type-episodic/15 text-type-episodic border-type-episodic/25',
  preference: 'bg-type-preference/15 text-type-preference border-type-preference/25',
};

function healthColor(health: number): string {
  if (health > 75) return 'bg-green-500';
  if (health > 50) return 'bg-yellow-500';
  if (health > 25) return 'bg-orange-500';
  return 'bg-red-500';
}

function healthTextColor(health: number): string {
  if (health > 75) return 'text-green-600 dark:text-green-400';
  if (health > 50) return 'text-yellow-600 dark:text-yellow-400';
  if (health > 25) return 'text-orange-600 dark:text-orange-400';
  return 'text-red-600 dark:text-red-400';
}

// ---- Component ----

export function MemoryForgettingPanel() {
  const [healthItems, setHealthItems] = useState<HealthItem[]>([]);
  const [decayRules, setDecayRules] = useState<Record<string, DecayRule> | null>(null);
  const [statusCounts, setStatusCounts] = useState({ active: 0, deprecated: 0, archived: 0 });
  const [isLoadingHealth, setIsLoadingHealth] = useState(false);
  const [isRunningDecay, setIsRunningDecay] = useState(false);
  const [dryRun, setDryRun] = useState(true);
  const [lastDecayResult, setLastDecayResult] = useState<DecayJobResult | null>(null);
  const [jobHistory, setJobHistory] = useState<JobHistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showRules, setShowRules] = useState(false);

  const loadHealth = useCallback(async () => {
    setIsLoadingHealth(true);
    try {
      const res = await fetch('/api/v0/memory/health?limit=100');
      if (!res.ok) throw new Error('Failed to load health');
      const data = await res.json();
      setHealthItems(data.items ?? []);
      if (data.decayRules) setDecayRules(data.decayRules);

      // Load status counts
      const [activeRes, deprecatedRes, archivedRes] = await Promise.all([
        fetch('/api/v0/memory?status=active&limit=0'),
        fetch('/api/v0/memory?status=deprecated&limit=0'),
        fetch('/api/v0/memory?status=archived&limit=0'),
      ]);
      const [activeData, deprecatedData, archivedData] = await Promise.all([
        activeRes.json(),
        deprecatedRes.json(),
        archivedRes.json(),
      ]);
      setStatusCounts({
        active: activeData.total ?? 0,
        deprecated: deprecatedData.total ?? 0,
        archived: archivedData.total ?? 0,
      });
    } catch (err) {
      console.error('Failed to load memory health:', err);
      toast.error('Failed to load memory health', {
        description: err instanceof Error ? err.message : 'Database may be unavailable',
      });
    } finally {
      setIsLoadingHealth(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch('/api/v0/memory/jobs?limit=10');
      if (!res.ok) return;
      const data = await res.json();
      setJobHistory(data.history ?? []);
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => {
    loadHealth();
    loadHistory();
  }, [loadHealth, loadHistory]);

  const runDecayJob = async () => {
    setIsRunningDecay(true);
    try {
      const res = await fetch('/api/v0/memory/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? `Decay job failed (${res.status})`);
      }
      const result = await res.json();
      setLastDecayResult(result);
      if (!dryRun) {
        loadHealth();
        loadHistory();
      }
    } catch (err) {
      console.error('Failed to run decay job:', err);
      toast.error('Failed to run decay job', {
        description: err instanceof Error ? err.message : 'Database may be unavailable',
      });
    } finally {
      setIsRunningDecay(false);
    }
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <Card className="p-6">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Timer className="h-5 w-5 text-muted-foreground" />
            <div>
              <h2 className="text-lg font-semibold">{texts.MEMORY_FORGETTING_TITLE}</h2>
              <p className="text-sm text-muted-foreground">
                {texts.MEMORY_FORGETTING_DESCRIPTION}
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={loadHealth} disabled={isLoadingHealth}>
            <RefreshCw className={`h-4 w-4 ${isLoadingHealth ? 'animate-spin' : ''}`} />
          </Button>
        </div>

        {/* Status Cards */}
        <div className="grid grid-cols-3 gap-4">
          <div className="p-4 rounded-md bg-success/10 border border-success/20">
            <p className="text-sm text-muted-foreground">Active</p>
            <p className="text-2xl font-bold text-success">
              {statusCounts.active}
            </p>
          </div>
          <div className="p-4 rounded-md bg-warning/10 border border-warning/20">
            <p className="text-sm text-muted-foreground">Deprecated</p>
            <p className="text-2xl font-bold text-warning">
              {statusCounts.deprecated}
            </p>
          </div>
          <div className="p-4 rounded-md bg-muted/50 border border-border/50">
            <p className="text-sm text-muted-foreground">Archived</p>
            <p className="text-2xl font-bold text-muted-foreground">{statusCounts.archived}</p>
          </div>
        </div>

        {/* Decay Rules (collapsible) */}
        <div className="border rounded-md">
          <button
            onClick={() => setShowRules(!showRules)}
            className="w-full flex items-center justify-between p-3 hover:bg-muted/50 transition-colors"
          >
            <span className="text-sm font-medium">Decay Rules</span>
            {showRules ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
          {showRules && decayRules && (
            <div className="px-3 pb-3">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Deprecate TTL</th>
                    <th className="py-2 pr-3">Archive TTL</th>
                    <th className="py-2">Min Uses</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(decayRules).map(([type, rule]) => {
                    const Icon = TYPE_ICONS[type] ?? Brain;
                    return (
                      <tr key={type} className="border-b last:border-0">
                        <td className="py-2 pr-3">
                          <span className="inline-flex items-center gap-1.5">
                            <Icon className={`h-3.5 w-3.5 ${TYPE_COLORS[type] ?? ''}`} />
                            <span className="capitalize">{type}</span>
                          </span>
                        </td>
                        <td className="py-2 pr-3">{rule.deprecateAfterDays} days</td>
                        <td className="py-2 pr-3">{rule.archiveAfterDays} days</td>
                        <td className="py-2">{rule.minSuccessCount}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Memory Health List */}
        <div>
          <h3 className="text-sm font-medium mb-3">Memory Health</h3>
          {isLoadingHealth ? (
            <div className="text-center py-8 text-muted-foreground">Loading health data...</div>
          ) : healthItems.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No active memories. Memories will appear here after coding sessions.
            </div>
          ) : (
            <div className="space-y-2">
              {healthItems.map((item) => {
                const Icon = TYPE_ICONS[item.artifact.type] ?? Brain;
                return (
                  <div
                    key={item.artifact.id}
                    className="flex items-center gap-3 p-3 rounded-md border hover:bg-muted/30 transition-colors"
                  >
                    {/* Type badge */}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${TYPE_BADGE_COLORS[item.artifact.type] ?? ''}`}
                    >
                      <Icon className="h-3 w-3" />
                      {item.artifact.type}
                    </span>

                    {/* Title */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{item.artifact.title}</p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-xs text-muted-foreground">
                          {item.daysSinceUse}d idle
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {item.artifact.successCount} uses
                        </span>
                        {item.willDeprecateIn !== null && (
                          <span className="text-xs text-muted-foreground">
                            deprecates in {item.willDeprecateIn}d
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Protected badge */}
                    {item.protected && (
                      <Badge
                        variant="outline"
                        className="text-xs shrink-0 border-green-300 text-green-700 dark:border-green-700 dark:text-green-400"
                      >
                        <ShieldCheck className="h-3 w-3 mr-0.5" />
                        {texts.MEMORY_HEALTH_LABEL_PROTECTED}
                      </Badge>
                    )}

                    {/* Health bar + percentage */}
                    <div className="flex items-center gap-2 shrink-0 w-36">
                      <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${healthColor(item.health)}`}
                          style={{ width: `${item.health}%` }}
                        />
                      </div>
                      <span className={`text-xs font-medium w-10 text-right ${healthTextColor(item.health)}`}>
                        {item.health}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Run Decay Job */}
        <div className="border rounded-md p-4 space-y-3">
          <h3 className="text-sm font-medium">{texts.MEMORY_FORGETTING_RUN_DECAY}</h3>
          <div className="flex items-center gap-3">
            <Button
              onClick={runDecayJob}
              disabled={isRunningDecay}
              variant={dryRun ? 'outline' : 'destructive'}
              size="sm"
            >
              {isRunningDecay ? (
                <RefreshCw className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <Play className="h-4 w-4 mr-1.5" />
              )}
              {dryRun ? texts.MEMORY_FORGETTING_DRY_RUN_BUTTON : texts.MEMORY_FORGETTING_RUN_DECAY}
            </Button>
            <label className="flex items-center gap-1.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="rounded border-gray-300"
              />
              {texts.MEMORY_FORGETTING_DRY_RUN_LABEL}
            </label>
          </div>

          {/* Last Decay Result */}
          {lastDecayResult && (
            <div className="p-3 rounded-md bg-muted/50 text-sm space-y-1">
              <div className="flex items-center gap-2">
                {lastDecayResult.dryRun && (
                  <Badge variant="outline" className="text-xs">
                    Dry Run
                  </Badge>
                )}
                <span className="text-muted-foreground">
                  Checked {lastDecayResult.checked} memories
                </span>
              </div>
              <div className="flex gap-4">
                <span>
                  Deprecated: <strong>{lastDecayResult.deprecated}</strong>
                </span>
                <span>
                  Archived: <strong>{lastDecayResult.archived}</strong>
                </span>
                <span>
                  Conflicts: <strong>{lastDecayResult.conflictsFound}</strong>
                </span>
              </div>
              {lastDecayResult.details.length > 0 && (
                <div className="mt-2 text-xs text-muted-foreground space-y-0.5">
                  {lastDecayResult.details.map((d, i) => (
                    <p key={i}>{d}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Job History (collapsible) */}
        <div className="border rounded-md">
          <button
            onClick={() => setShowHistory(!showHistory)}
            className="w-full flex items-center justify-between p-3 hover:bg-muted/50 transition-colors"
          >
            <span className="text-sm font-medium">{texts.MEMORY_FORGETTING_JOB_HISTORY}</span>
            {showHistory ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            )}
          </button>
          {showHistory && (
            <div className="px-3 pb-3">
              {jobHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">
                  No decay jobs have been run yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {jobHistory.map((entry) => {
                    const p = entry.payload as Record<string, number>;
                    return (
                      <div key={entry.id} className="flex items-center justify-between text-sm p-2 rounded bg-muted/30">
                        <span className="text-muted-foreground">{formatDate(entry.createdAt)}</span>
                        <div className="flex gap-3 text-xs">
                          <span>Checked: {p.checked ?? 0}</span>
                          <span>Deprecated: {p.deprecated ?? 0}</span>
                          <span>Archived: {p.archived ?? 0}</span>
                          {(p.conflictsFound ?? 0) > 0 && (
                            <span>Conflicts: {p.conflictsFound}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
