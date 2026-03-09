'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface MemoryCreateFormProps {
  onClose: () => void;
  onCreated: () => void;
}

export function MemoryCreateForm({ onClose, onCreated }: MemoryCreateFormProps) {
  const [type, setType] = useState('fact');
  const [scope, setScope] = useState('repo');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [repoId, setRepoId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError('Title and content are required');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const body: Record<string, unknown> = {
        type,
        scope,
        title: title.trim(),
        content: content.trim(),
      };
      if (tags.trim()) {
        body.tags = tags.split(',').map((t) => t.trim()).filter(Boolean);
      }
      if (repoId.trim()) {
        body.repoId = repoId.trim();
      }

      const res = await fetch('/api/v0/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? 'Failed to create');
      }

      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create artifact');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-popover text-popover-foreground rounded-lg shadow-xl max-w-lg w-full border border-border" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b">
          <h3 className="text-lg font-semibold">Create Memory Artifact</h3>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Type + Scope */}
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="text-sm font-medium mb-1 block">Type</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-md border px-3 py-2 text-sm bg-background"
              >
                <option value="fact">Fact</option>
                <option value="guardrail">Guardrail</option>
                <option value="preference">Preference</option>
                <option value="pattern">Pattern</option>
                <option value="episodic">Episodic</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="text-sm font-medium mb-1 block">Scope</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className="w-full rounded-md border px-3 py-2 text-sm bg-background"
              >
                <option value="repo">Repository</option>
                <option value="org">Organization</option>
                <option value="user">User</option>
              </select>
            </div>
          </div>

          {/* Repo ID */}
          {scope === 'repo' && (
            <div>
              <label className="text-sm font-medium mb-1 block">Repository ID (optional)</label>
              <Input
                value={repoId}
                onChange={(e) => setRepoId(e.target.value)}
                placeholder="e.g. my-project"
              />
            </div>
          )}

          {/* Title */}
          <div>
            <label className="text-sm font-medium mb-1 block">Title</label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Short description of the memory"
              required
            />
          </div>

          {/* Content */}
          <div>
            <label className="text-sm font-medium mb-1 block">Content</label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
              placeholder="Full content of the memory artifact..."
              className="w-full rounded-md border px-3 py-2 text-sm bg-background resize-y"
              required
            />
          </div>

          {/* Tags */}
          <div>
            <label className="text-sm font-medium mb-1 block">Tags (comma-separated, optional)</label>
            <Input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="e.g. auth, react, api"
            />
          </div>

          {/* Error */}
          {error && <p className="text-sm text-red-500">{error}</p>}

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Create'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
