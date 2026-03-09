/**
 * Toast Utility Module
 *
 * Provides standardized toast notification patterns using sonner.
 * Centralizes toast styling and behavior for consistent UX.
 */

import { toast as sonnerToast, ExternalToast } from 'sonner';

/**
 * Toast types for consistent styling
 */
export type ToastType = 'success' | 'error' | 'warning' | 'info' | 'loading';

/**
 * Standard toast options
 */
export interface ToastOptions {
  description?: string;
  duration?: number;
  id?: string | number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

/**
 * Toast result with ID for updating/dismissing
 */
export type ToastId = string | number;

/**
 * Default durations for different toast types (in ms)
 */
const TOAST_DURATIONS = {
  success: 4000,
  error: 6000,
  warning: 5000,
  info: 4000,
  loading: Infinity, // Loading toasts persist until dismissed
} as const;

/**
 * Convert our options to sonner's ExternalToast format
 */
function toSonnerOptions(options?: ToastOptions, type?: ToastType): ExternalToast {
  return {
    description: options?.description,
    duration: options?.duration ?? (type ? TOAST_DURATIONS[type] : undefined),
    id: options?.id,
    action: options?.action
      ? {
          label: options.action.label,
          onClick: options.action.onClick,
        }
      : undefined,
  };
}

/**
 * Standardized toast utility
 */
export const toast = {
  /**
   * Show a success toast
   */
  success(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.success(message, toSonnerOptions(options, 'success'));
  },

  /**
   * Show an error toast
   */
  error(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.error(message, toSonnerOptions(options, 'error'));
  },

  /**
   * Show a warning toast
   */
  warning(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.warning(message, toSonnerOptions(options, 'warning'));
  },

  /**
   * Show an info toast
   */
  info(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.info(message, toSonnerOptions(options, 'info'));
  },

  /**
   * Show a loading toast - returns ID to update later
   */
  loading(message: string, options?: ToastOptions): ToastId {
    return sonnerToast.loading(message, toSonnerOptions(options, 'loading'));
  },

  /**
   * Update a toast (typically to change loading → success/error)
   */
  update(id: ToastId, message: string, type: ToastType, options?: ToastOptions): void {
    const sonnerOptions = { ...toSonnerOptions(options, type), id };

    switch (type) {
      case 'success':
        sonnerToast.success(message, sonnerOptions);
        break;
      case 'error':
        sonnerToast.error(message, sonnerOptions);
        break;
      case 'warning':
        sonnerToast.warning(message, sonnerOptions);
        break;
      case 'info':
        sonnerToast.info(message, sonnerOptions);
        break;
      case 'loading':
        sonnerToast.loading(message, sonnerOptions);
        break;
    }
  },

  /**
   * Dismiss a specific toast or all toasts
   */
  dismiss(id?: ToastId): void {
    if (id !== undefined) {
      sonnerToast.dismiss(id);
    } else {
      sonnerToast.dismiss();
    }
  },

  /**
   * Promise-based toast - shows loading, then success/error
   * Returns the toast ID (not the promise result)
   */
  promise<T>(
    promise: Promise<T>,
    messages: {
      loading: string;
      success: string | ((data: T) => string);
      error: string | ((error: unknown) => string);
    },
    options?: ToastOptions
  ): ToastId {
    return sonnerToast.promise(promise, {
      loading: messages.loading,
      success: messages.success,
      error: messages.error,
      ...toSonnerOptions(options),
    }) as unknown as ToastId;
  },
};

/**
 * Re-export sonner toast for cases where direct access is needed
 */
export { sonnerToast };
