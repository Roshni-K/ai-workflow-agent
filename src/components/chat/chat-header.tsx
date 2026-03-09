'use client';

import { Bot, Settings, Github, LogOut, FolderGit2 } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import * as texts from '@/lib/constants/texts';
import { listRepos } from '@/lib/services/apis/repos';

interface ChatHeaderProps {
  onToggleTheme?: () => void;
  selectedRepo?: string | null;
  onRepoChange?: (repoName: string) => void;
}

interface RepoInfo {
  name: string;
  path: string;
  url?: string;
  branch?: string;
}

export function ChatHeader({ selectedRepo, onRepoChange }: ChatHeaderProps) {
  const { data: session, status } = useSession();
  const isLoading = status === 'loading';
  const [repos, setRepos] = useState<RepoInfo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(true);

  useEffect(() => {
    async function fetchRepos() {
      try {
        const response = await listRepos();
        if (response.success && response.data) {
          const repoList = response.data.repos || [];
          setRepos(repoList);
          // Note: Do NOT auto-select first repo - require explicit user selection
        }
      } catch (error) {
        console.error('Failed to load repositories:', error);
      } finally {
        setLoadingRepos(false);
      }
    }
    fetchRepos();
  }, []);

  return (
    <header className="border-b bg-card/50 backdrop-blur supports-[backdrop-filter]:bg-card/50">
      <div className="flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
            <Bot className="h-6 w-6 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">{texts.CHAT_HEADER_TITLE}</h1>
            <p className="text-xs text-muted-foreground">
              {texts.CHAT_HEADER_SUBTITLE}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          {/* Repository Selector - Always show if callback is provided */}
          {onRepoChange && (
            <div className="flex items-center gap-2">
              <FolderGit2 className="h-4 w-4 text-muted-foreground" />
              <Select
                value={selectedRepo || undefined}
                onValueChange={onRepoChange}
                disabled={loadingRepos || repos.length === 0}
              >
                <SelectTrigger className="w-[200px] h-8 text-sm">
                  <SelectValue
                    placeholder={
                      loadingRepos
                        ? "Loading repos..."
                        : repos.length === 0
                          ? "No repos cloned"
                          : "Select repository..."
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {repos.length === 0 ? (
                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                      No repositories. Clone one in admin.
                    </div>
                  ) : (
                    repos.map((repo) => (
                      <SelectItem key={repo.name} value={repo.name}>
                        {repo.name}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* GitHub Auth Button */}
          {isLoading ? (
            <Button variant="ghost" size="sm" disabled>
              <Github className="h-4 w-4 mr-2 animate-pulse" />
              ...
            </Button>
          ) : session?.user ? (
            <div className="flex items-center gap-2">
              {session.user.image && (
                <Image
                  src={session.user.image}
                  alt={session.user.name || 'User'}
                  width={28}
                  height={28}
                  className="rounded-full"
                />
              )}
              <span className="text-sm text-muted-foreground hidden sm:inline">
                {session.user.name}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => signOut()}
                title={texts.AUTH_LOGOUT_BUTTON}
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              onClick={() => signIn('github')}
              title={texts.AUTH_LOGIN_TOOLTIP}
            >
              <Github className="h-4 w-4 mr-2" />
              {texts.AUTH_LOGIN_BUTTON}
            </Button>
          )}

          {/* Admin Link - only show when logged in */}
          {session?.user && (
            <Link href="/admin">
              <Button variant="ghost" size="sm">
                <Settings className="h-4 w-4 mr-2" />
                {texts.CHAT_HEADER_ADMIN_BUTTON}
              </Button>
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
