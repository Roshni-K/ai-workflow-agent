'use client';

import { ExternalLink, GitPullRequest, CheckCircle2, XCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import * as texts from '@/lib/constants/texts';

interface PRCardProps {
  title: string;
  url: string;
  description?: string;
  status: 'success' | 'error';
  message?: string;
}

export function PRCard({ title, url, description, status, message }: PRCardProps) {

  return (
    <Card className="border-l-4 border-l-primary">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <GitPullRequest className="h-5 w-5 text-primary" />
            <CardTitle className="text-base font-semibold">{texts.PR_CARD_TITLE}</CardTitle>
          </div>
          <Badge variant={status === 'success' ? 'success' : 'destructive'} className="gap-1">
            {status === 'success' ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                {texts.PR_CARD_SUCCESS_BADGE}
              </>
            ) : (
              <>
                <XCircle className="h-3 w-3" />
                {texts.PR_CARD_ERROR_BADGE}
              </>
            )}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className="text-sm font-medium text-muted-foreground">{texts.PR_CARD_TITLE_LABEL}</div>
          <div className="text-sm font-semibold">{title}</div>
        </div>

        {description && (
          <div className="space-y-2">
            <div className="text-sm font-medium text-muted-foreground">{texts.PR_CARD_DESCRIPTION_LABEL}</div>
            <div className="text-sm whitespace-pre-wrap text-muted-foreground/90">
              {description}
            </div>
          </div>
        )}

        {message && status === 'error' && (
          <div className="space-y-2">
            <div className="text-sm font-medium text-destructive">{texts.PR_CARD_ERROR_LABEL}</div>
            <div className="text-sm text-destructive/90">{message}</div>
          </div>
        )}

        {status === 'success' && url && (
          <div className="pt-2">
            {/* Clickable URL display with icon */}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 p-3 bg-muted/50 rounded-md border text-sm font-mono text-primary hover:underline hover:bg-muted/70 transition-colors group"
            >
              <span className="break-all flex-1">{url}</span>
              <ExternalLink className="h-4 w-4 flex-shrink-0 opacity-60 group-hover:opacity-100 transition-opacity" />
            </a>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
