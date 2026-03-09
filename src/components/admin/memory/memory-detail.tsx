'use client';

import { useState } from 'react';
import { X, Save, Archive, CheckCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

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

interface MemoryDetailProps {
  artifact: Artifact;
  onClose: () => void;
  onSaved: () => void;
}

export function MemoryDetail({ artifact, onClose, onSaved }: MemoryDetailProps) {
  const [title, setTitle] = useState(artifact.title);
  const [content, setContent] = useState(artifact.content);
  const [tags, setTags] = useState(artifact.tags.join(', '));
  const [validated, setValidated] = useState(artifact.validated);
  const [status, setStatus] = useState(artifact.status);
  const [isSaving, setIsSaving] = useState(false);

  const hasChanges =
    title !== artifact.title ||
    content !== artifact.content ||
    tags !== artifact.tags.join(', ') ||
    validated !== artifact.validated ||
    status !== artifact.status;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updates: Record<string, unknown> = {};
      if (title !== artifact.title) updates.title = title;
      if (content !== artifact.content) updates.content = content;
      if (tags !== artifact.tags.join(', ')) {
        updates.tags = tags.split(',').map((t) => t.trim()).filter(Boolean);
      }
      if (validated !== artifact.validated) updates.validated = validated;
      if (status !== artifact.status) updates.status = status;

      const res = await fetch(`/api/v0/memory/${artifact.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });

      if (!res.ok) throw new Error('Failed to save');
      onSaved();
    } catch (err) {
      console.error('Failed to save artifact:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handleArchive = async () => {
    try {
      const res = await fetch(`/api/v0/memory/${artifact.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to archive');
      onSaved();
    } catch (err) {
      console.error('Failed to archive artifact:', err);
    }
  };

  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-popover text-popover-foreground rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-border" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="capitalize">{artifact.type}</Badge>
            <Badge variant="outline" className="capitalize">{artifact.scope}</Badge>
            <Badge variant={artifact.validated ? 'default' : 'outline'}>
              {artifact.validated ? 'Validated' : 'Unvalidated'}
            </Badge>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4">
          {/* ID + Source */}
          <div className="flex gap-4 text-xs text-muted-foreground">
            <span>ID: {artifact.id}</span>
            <span>Source: {artifact.source}</span>
            {artifact.repoId && <span>Repo: {artifact.repoId}</span>}
          </div>

          {/* Title */}
          <div>
            <label className="text-sm font-medium mb-1 block">Title</label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          {/* Content */}
          <div>
            <label className="text-sm font-medium mb-1 block">Content</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              className="w-full rounded-md border px-3 py-2 text-sm bg-background resize-y"
            />
          </div>

          {/* Tags */}
          <div>
            <label className="text-sm font-medium mb-1 block">Tags (comma-separated)</label>
            <Input value={tags} onChange={(e) => setTags(e.target.value)} />
          </div>

          {/* Toggles Row */}
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={validated}
                onChange={(e) => setValidated(e.target.checked)}
                className="rounded"
              />
              Validated
            </label>
            <div className="flex items-center gap-2 text-sm">
              <span>Status:</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="rounded border px-2 py-1 text-sm bg-background"
              >
                <option value="active">Active</option>
                <option value="deprecated">Deprecated</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          {/* Metadata */}
          <div className="grid grid-cols-2 gap-3 text-sm text-muted-foreground bg-muted/30 rounded-md p-3">
            <div>Confidence: {Math.round(artifact.confidence * 100)}%</div>
            <div>Success Count: {artifact.successCount}</div>
            <div>Created: {formatDate(artifact.createdAt)}</div>
            <div>Updated: {formatDate(artifact.updatedAt)}</div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t">
          <Button variant="destructive" size="sm" onClick={handleArchive}>
            <Archive className="h-4 w-4 mr-1" />
            Archive
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button size="sm" onClick={handleSave} disabled={!hasChanges || isSaving}>
              <Save className="h-4 w-4 mr-1" />
              {isSaving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
