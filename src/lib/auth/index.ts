/**
 * Auth Module Exports
 *
 * Re-exports auth-related utilities and types.
 */

// Type augmentations (side-effect import)
import './types';

// Re-export next-auth utilities for convenience
export { getServerSession } from 'next-auth';
export { signIn, signOut, useSession } from 'next-auth/react';

// Re-export session provider
export { SessionProvider } from './session-provider';
