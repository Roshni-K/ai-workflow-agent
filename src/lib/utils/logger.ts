/**
 * Client-side Logger Utility
 *
 * Provides structured logging for client-side code with:
 * - Log level filtering based on environment
 * - Consistent formatting with timestamps and component context
 * - Type-safe metadata
 * - Development vs production modes
 */

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
  SILENT = 4,
}

export type LogMeta = Record<string, unknown>;

interface LoggerConfig {
  level: LogLevel;
  prefix?: string;
  enableTimestamps?: boolean;
}

/**
 * Determine log level based on environment
 *
 * Priority:
 * 1. DISABLE_LOGS=true → SILENT (no output)
 * 2. NODE_ENV=development → DEBUG (all logs)
 * 3. NODE_ENV=production → WARN (warnings and errors only)
 * 4. Server-side (no window) → INFO
 */
function getDefaultLogLevel(): LogLevel {
  // Kill switch for all logs (useful for tests, CI, embedding)
  if (process.env.NEXT_PUBLIC_DISABLE_LOGS === 'true') {
    return LogLevel.SILENT;
  }

  // Client-side: development shows all, production shows warnings+
  if (typeof window !== 'undefined') {
    const isDev = process.env.NODE_ENV === 'development';
    return isDev ? LogLevel.DEBUG : LogLevel.WARN;
  }

  // Server-side default
  return LogLevel.INFO;
}

/**
 * Format metadata for logging
 */
function formatMeta(meta?: LogMeta): string {
  if (!meta || Object.keys(meta).length === 0) return '';
  try {
    return ' ' + JSON.stringify(meta);
  } catch {
    return ' [meta serialization failed]';
  }
}

/**
 * Create a logger instance with optional configuration
 */
function createLogger(config: Partial<LoggerConfig> = {}) {
  const {
    level = getDefaultLogLevel(),
    prefix = '',
    enableTimestamps = true,
  } = config;

  const shouldLog = (targetLevel: LogLevel): boolean => {
    return targetLevel >= level;
  };

  const formatMessage = (
    logLevel: string,
    message: string,
    meta?: LogMeta
  ): string => {
    const parts: string[] = [];

    if (enableTimestamps) {
      parts.push(`[${new Date().toISOString()}]`);
    }

    if (prefix) {
      parts.push(`[${prefix}]`);
    }

    parts.push(`${logLevel}:`);
    parts.push(message);
    parts.push(formatMeta(meta));

    return parts.join(' ');
  };

  return {
    /**
     * Debug level - detailed information for debugging
     * Only shown in development mode
     */
    debug(message: string, meta?: LogMeta): void {
      if (shouldLog(LogLevel.DEBUG)) {
        console.log(formatMessage('DEBUG', message, meta));
      }
    },

    /**
     * Info level - general operational messages
     */
    info(message: string, meta?: LogMeta): void {
      if (shouldLog(LogLevel.INFO)) {
        console.log(formatMessage('INFO', message, meta));
      }
    },

    /**
     * Warn level - potentially harmful situations
     */
    warn(message: string, meta?: LogMeta): void {
      if (shouldLog(LogLevel.WARN)) {
        console.warn(formatMessage('WARN', message, meta));
      }
    },

    /**
     * Error level - error events that might still allow the app to continue
     */
    error(message: string, meta?: LogMeta): void {
      if (shouldLog(LogLevel.ERROR)) {
        console.error(formatMessage('ERROR', message, meta));
      }
    },

    /**
     * Create a child logger with a specific prefix
     */
    child(childPrefix: string) {
      const combinedPrefix = prefix ? `${prefix}:${childPrefix}` : childPrefix;
      return createLogger({ level, prefix: combinedPrefix, enableTimestamps });
    },
  };
}

/**
 * Default logger instance for client-side code
 */
export const clientLogger = createLogger();

/**
 * Pre-configured loggers for specific components
 */
export const adminLogger = createLogger({ prefix: 'Admin' });
export const authLogger = createLogger({ prefix: 'Auth' });
export const streamLogger = createLogger({ prefix: 'Stream' }); // Used for chat streaming

/**
 * Factory function to create custom loggers
 */
export { createLogger };

/**
 * Logging categories for consistent prefixes
 */
export const LogCategory = {
  ADMIN: 'Admin',
  AUTH: 'Auth',
  STREAM: 'Stream', // Covers chat streaming
  STORAGE: 'Storage',
  API: 'API',
  UI: 'UI',
} as const;
