/**
 * NextAuth Configuration Options
 *
 * Shared configuration for NextAuth.js.
 * Used by both the route handler and getServerSession.
 *
 * GitHub App Configuration:
 * - Uses GitHub App OAuth flow (User-to-Server tokens)
 * - Requires GitHub App Client ID and Client Secret
 * - Permissions are managed at the GitHub App level
 */

import type { NextAuthOptions } from 'next-auth';
import GitHubProvider from 'next-auth/providers/github';

export const authOptions: NextAuthOptions = {
  providers: [
    GitHubProvider({
      clientId: process.env.GITHUB_APP_CLIENT_ID!,
      clientSecret: process.env.GITHUB_APP_CLIENT_SECRET!,
      authorization: {
        // GitHub App OAuth flow
        url: 'https://github.com/login/oauth/authorize',
        params: {
          // Scopes are defined at the GitHub App level, but we still request them
          // For GitHub Apps: read user profile and repository access
          scope: 'repo read:user',
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      // Persist GitHub access token in JWT on initial sign in
      if (account) {
        token.accessToken = account.access_token;
      }
      return token;
    },
    async session({ session, token }) {
      // Make access token available in session (used server-side only)
      session.accessToken = token.accessToken as string;
      return session;
    },
  },
  session: {
    strategy: 'jwt',
    // 24 hours as max age, but cookie is session-only (no explicit expiry)
    maxAge: 24 * 60 * 60,
  },
  cookies: {
    sessionToken: {
      name: 'next-auth.session-token',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        // Set to false for internal HTTP-only deployments
        secure: false,
        // No maxAge = session cookie (cleared when browser closes)
      },
    },
  },
  pages: {
    signIn: '/',
    error: '/',
  },
};
