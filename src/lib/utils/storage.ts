/**
 * Storage Utility Module
 *
 * Provides a safe wrapper around localStorage and sessionStorage with:
 * - Error handling for private browsing mode, quota exceeded, etc.
 * - Automatic JSON serialization/deserialization
 * - Type-safe get/set operations
 * - Namespaced keys to avoid collisions
 */

const STORAGE_PREFIX = 'aura_';

/**
 * Storage error types
 */
export type StorageError = {
  type: 'quota_exceeded' | 'not_available' | 'parse_error' | 'unknown';
  message: string;
};

/**
 * Result type for storage operations
 */
export type StorageResult<T> = {
  success: boolean;
  data?: T;
  error?: StorageError;
};

/**
 * Check if storage is available
 */
function isStorageAvailable(storage: Storage): boolean {
  try {
    const testKey = `${STORAGE_PREFIX}test`;
    storage.setItem(testKey, 'test');
    storage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Get the full key with prefix
 */
function getFullKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

/**
 * Create a storage wrapper for either localStorage or sessionStorage
 */
function createStorageWrapper(storage: Storage | null, storageName: string) {
  const isAvailable = storage ? isStorageAvailable(storage) : false;

  return {
    /**
     * Check if storage is available
     */
    isAvailable(): boolean {
      return isAvailable;
    },

    /**
     * Get an item from storage
     */
    get<T>(key: string, defaultValue?: T): StorageResult<T> {
      if (!isAvailable || !storage) {
        return {
          success: false,
          data: defaultValue,
          error: { type: 'not_available', message: `${storageName} is not available` },
        };
      }

      try {
        const fullKey = getFullKey(key);
        const item = storage.getItem(fullKey);

        if (item === null) {
          return { success: true, data: defaultValue };
        }

        const parsed = JSON.parse(item) as T;
        return { success: true, data: parsed };
      } catch (error) {
        console.warn(`[Storage] Failed to get "${key}" from ${storageName}:`, error);
        return {
          success: false,
          data: defaultValue,
          error: { type: 'parse_error', message: 'Failed to parse stored value' },
        };
      }
    },

    /**
     * Set an item in storage
     */
    set<T>(key: string, value: T): StorageResult<void> {
      if (!isAvailable || !storage) {
        return {
          success: false,
          error: { type: 'not_available', message: `${storageName} is not available` },
        };
      }

      try {
        const fullKey = getFullKey(key);
        const serialized = JSON.stringify(value);
        storage.setItem(fullKey, serialized);
        return { success: true };
      } catch (error) {
        console.warn(`[Storage] Failed to set "${key}" in ${storageName}:`, error);

        // Check for quota exceeded (use name instead of deprecated code)
        if (
          error instanceof DOMException &&
          (error.name === 'QuotaExceededError' ||
            error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
        ) {
          return {
            success: false,
            error: { type: 'quota_exceeded', message: 'Storage quota exceeded' },
          };
        }

        return {
          success: false,
          error: { type: 'unknown', message: 'Failed to store value' },
        };
      }
    },

    /**
     * Remove an item from storage
     */
    remove(key: string): StorageResult<void> {
      if (!isAvailable || !storage) {
        return {
          success: false,
          error: { type: 'not_available', message: `${storageName} is not available` },
        };
      }

      try {
        const fullKey = getFullKey(key);
        storage.removeItem(fullKey);
        return { success: true };
      } catch (error) {
        console.warn(`[Storage] Failed to remove "${key}" from ${storageName}:`, error);
        return {
          success: false,
          error: { type: 'unknown', message: 'Failed to remove value' },
        };
      }
    },

    /**
     * Clear all items with our prefix from storage
     */
    clear(): StorageResult<void> {
      if (!isAvailable || !storage) {
        return {
          success: false,
          error: { type: 'not_available', message: `${storageName} is not available` },
        };
      }

      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key?.startsWith(STORAGE_PREFIX)) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach((key) => storage.removeItem(key));
        return { success: true };
      } catch (error) {
        console.warn(`[Storage] Failed to clear ${storageName}:`, error);
        return {
          success: false,
          error: { type: 'unknown', message: 'Failed to clear storage' },
        };
      }
    },

    /**
     * Get and remove an item (useful for one-time values like pending messages)
     */
    getAndRemove<T>(key: string): StorageResult<T> {
      const result = this.get<T>(key);
      if (result.success && result.data !== undefined) {
        this.remove(key);
      }
      return result;
    },
  };
}

/**
 * Get storage object safely (handles SSR)
 */
function getStorage(type: 'local' | 'session'): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return type === 'local' ? window.localStorage : window.sessionStorage;
}

/**
 * localStorage wrapper with error handling
 */
export const local = createStorageWrapper(getStorage('local'), 'localStorage');

/**
 * sessionStorage wrapper with error handling
 */
export const session = createStorageWrapper(getStorage('session'), 'sessionStorage');

/**
 * Storage keys used in the application
 * Centralized here for easy reference
 */
export const StorageKeys = {
  PENDING_MESSAGE: 'pending_message',
  THEME: 'theme',
  THREAD_ID: 'thread_id',
  SELECTED_REPO: 'selected_repo',
} as const;
