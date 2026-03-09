'use client';

import { Bot, MessageSquare, Code2, GitPullRequest, Sparkles } from 'lucide-react';
import * as texts from '@/lib/constants/texts';

export function WelcomeScreen() {
  return (
    <div className="flex h-full flex-col items-center justify-center space-y-8 py-20">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 shadow-lg animate-fade-in">
        <Bot className="h-10 w-10 text-primary" />
      </div>

      <div className="text-center space-y-3 animate-fade-in">
        <h2 className="text-2xl font-semibold">{texts.CHAT_WELCOME_HEADING}</h2>
        <p className="text-base text-muted-foreground max-w-md">
          {texts.CHAT_WELCOME_DESCRIPTION}
        </p>
      </div>

      {/* Feature Highlights */}
      <div className="grid grid-cols-2 gap-4 w-full max-w-md animate-fade-in-up">
        <div className="flex items-start gap-3 p-4 rounded-lg bg-card/30 border border-border/50">
          <MessageSquare className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-medium">{texts.CHAT_FEATURE_QA_TITLE}</h3>
            <p className="text-xs text-muted-foreground mt-1">{texts.CHAT_FEATURE_QA_DESCRIPTION}</p>
          </div>
        </div>
        <div className="flex items-start gap-3 p-4 rounded-lg bg-card/30 border border-border/50">
          <Code2 className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-medium">{texts.CHAT_FEATURE_CODE_TITLE}</h3>
            <p className="text-xs text-muted-foreground mt-1">{texts.CHAT_FEATURE_CODE_DESCRIPTION}</p>
          </div>
        </div>
        <div className="flex items-start gap-3 p-4 rounded-lg bg-card/30 border border-border/50">
          <GitPullRequest className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-medium">{texts.CHAT_FEATURE_PR_TITLE}</h3>
            <p className="text-xs text-muted-foreground mt-1">{texts.CHAT_FEATURE_PR_DESCRIPTION}</p>
          </div>
        </div>
        <div className="flex items-start gap-3 p-4 rounded-lg bg-card/30 border border-border/50">
          <Sparkles className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-medium">{texts.CHAT_FEATURE_UPDATES_TITLE}</h3>
            <p className="text-xs text-muted-foreground mt-1">{texts.CHAT_FEATURE_UPDATES_DESCRIPTION}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
