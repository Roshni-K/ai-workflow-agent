/**
 * Object Utilities
 *
 * Common helper functions for object type checking and validation.
 */

/**
 * Check if value is a non-null object
 */
export function isObject(obj: unknown): obj is Record<string, unknown> {
  return typeof obj === 'object' && obj !== null;
}

/**
 * Check if object has all specified keys
 */
export function hasKeys<T extends string>(obj: Record<string, unknown>, ...keys: T[]): boolean {
  return keys.every((key) => key in obj);
}
