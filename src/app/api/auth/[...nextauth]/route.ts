/**
 * NextAuth.js Route Handler
 *
 * Provides GitHub OAuth authentication for AURA.
 * Token is stored in session-only cookie (cleared on browser close).
 */

import NextAuth from 'next-auth';
import { authOptions } from '@/lib/auth/options';

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
