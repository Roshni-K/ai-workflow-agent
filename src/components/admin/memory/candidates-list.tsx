'use client';

import { useState, useEffect, useCallback } from 'react';
import { Lightbulb, CheckCircle, XCircle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/lib/utils/toast';

interface FactCandidateItem {
  id: string;
  statement: string;
  scope: string;
  repoId?: string;
  supportingSessions: string[];
  sessionCount: number;
  firstSeenAt: string;
  promotedToFactId: string | null;
  readyForPromotion: boolean;
}

interface PatternCandidateItem {
  id: string;
  supportingEpisodes: string[];
  sessionCount: number;
  proposal: { name: string; description: string; template: string };
  validated: boolean;
  createdAt: string;
}

export function CandidatesList() {
  const [tab, setTab] = useState<'fact' | 'pattern'>('fact');
  const [factCandidates, setFactCandidates] = useState<FactCandidateItem[]>([]);
  const [patternCandidates, setPatternCandidates] = useState<PatternCandidateItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadCandidates = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/v0/memory/candidates?type=${tab}&promoted=false`);
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();
      if (tab === 'fact') {
        setFactCandidates(data.candidates ?? []);
      } else {
        setPatternCandidates(data.candidates ?? []);
      }
    } catch (err) {
      console.error('Failed to load candidates:', err);
      toast.error('Failed to load candidates', {
        description: err instanceof Error ? err.message : 'Database may be unavailable',
      });
    } finally {
      setIsLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    loadCandidates();
  }, [loadCandidates]);

  const handlePromote = async (candidateId: string, candidateType: 'fact' | 'pattern') => {
    try {
      const res = await fetch('/api/v0/memory/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId, candidateType }),
      });
      if (!res.ok) throw new Error('Failed to promote');
      loadCandidates();
    } catch (err) {
      console.error('Failed to promote candidate:', err);
    }
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric',
    });
  };

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-muted-foreground" />
            <h2 className="text-lg font-semibold">Candidates</h2>
          </div>
          <div className="flex rounded-md border">
            <button
              onClick={() => setTab('fact')}
              className={`px-3 py-1 text-sm ${tab === 'fact' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'} rounded-l-md`}
            >
              Facts
            </button>
            <button
              onClick={() => setTab('pattern')}
              className={`px-3 py-1 text-sm ${tab === 'pattern' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'} rounded-r-md`}
            >
              Patterns
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="text-center py-8 text-muted-foreground">Loading...</div>
        ) : tab === 'fact' ? (
          factCandidates.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No pending fact candidates. Facts are auto-discovered from coding sessions.
            </div>
          ) : (
            <div className="space-y-2">
              {factCandidates.map((c) => (
                <div key={c.id} className="flex items-start justify-between p-3 rounded-md border">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{c.statement}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-xs">{c.sessionCount} sessions</Badge>
                      {c.readyForPromotion && (
                        <Badge className="text-xs bg-success/15 text-success border-success/25">
                          Ready
                        </Badge>
                      )}
                      <span className="text-xs text-muted-foreground">First seen: {formatDate(c.firstSeenAt)}</span>
                    </div>
                  </div>
                  <div className="flex gap-1 ml-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handlePromote(c.id, 'fact')}
                      title="Promote to fact"
                    >
                      <CheckCircle className="h-4 w-4 text-green-600" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          patternCandidates.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No pending pattern candidates. Patterns are detected from recurring coding sessions.
            </div>
          ) : (
            <div className="space-y-2">
              {patternCandidates.map((c) => (
                <div key={c.id} className="flex items-start justify-between p-3 rounded-md border">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium">{c.proposal.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{c.proposal.description}</p>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant="outline" className="text-xs">{c.sessionCount} episodes</Badge>
                      <span className="text-xs text-muted-foreground">{formatDate(c.createdAt)}</span>
                    </div>
                  </div>
                  <div className="flex gap-1 ml-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handlePromote(c.id, 'pattern')}
                      title="Promote to pattern"
                    >
                      <CheckCircle className="h-4 w-4 text-green-600" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </Card>
  );
}
