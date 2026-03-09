'use client';

/**
 * Session Provider Wrapper
 *
 * Client component wrapper for NextAuth SessionProvider.
 * Required because the root layout is a server component.
 */

import { SessionProvider as NextAuthSessionProvider } from 'next-auth/react';
import type { ReactNode } from 'react';

interface SessionProviderProps {
  children: ReactNode;
}

export function SessionProvider({ children }: SessionProviderProps) {
  return <NextAuthSessionProvider>{children}</NextAuthSessionProvider>;
}
