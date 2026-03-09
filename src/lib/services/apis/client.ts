/**
 * Common HTTP Client
 *
 * Provides a standardized API client with consistent error handling
 * and response format across all API calls.
 */

/** Base API URL prefix */
const API_BASE = '/api/v0';

/** Standardized API response wrapper */
export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  error: string | null;
}

/** HTTP methods supported by the client */
export enum HttpMethod {
  GET = 'GET',
  POST = 'POST',
  PUT = 'PUT',
  DELETE = 'DELETE',
  PATCH = 'PATCH',
}

/** Request options for the HTTP client */
interface RequestOptions {
  method?: HttpMethod;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
}

/**
 * Creates a standardized error response
 */
function createErrorResponse<T>(message: string): ApiResponse<T> {
  return {
    success: false,
    data: null,
    error: message,
  };
}

/**
 * Creates a standardized success response
 */
function createSuccessResponse<T>(data: T): ApiResponse<T> {
  return {
    success: true,
    data,
    error: null,
  };
}

/**
 * Core HTTP request function
 *
 * @param endpoint - API endpoint (without base URL)
 * @param options - Request options
 * @returns Standardized API response
 */
export async function request<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<ApiResponse<T>> {
  const { method = HttpMethod.GET, body, headers = {} } = options;

  const url = `${API_BASE}${endpoint}`;

  const requestHeaders: Record<string, string> = {
    ...headers,
  };

  // Add Content-Type for requests with body
  if (body) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body ? JSON.stringify(body) : undefined,
    });

    // Parse response body
    const data = await response.json();

    // Check for HTTP errors
    if (!response.ok) {
      const errorMessage = data.error || `Request failed with status ${response.status}`;
      return createErrorResponse<T>(errorMessage);
    }

    // Check for error in response body
    if (data.error) {
      return createErrorResponse<T>(data.error);
    }

    return createSuccessResponse<T>(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'An unexpected error occurred';
    return createErrorResponse<T>(message);
  }
}

/**
 * Raw fetch request for SSE streaming endpoints
 * Returns the raw Response object for stream processing
 *
 * @param endpoint - API endpoint (without base URL)
 * @param options - Request options
 * @returns Raw Response object
 * @throws Error if request fails
 */
export async function requestStream(
  endpoint: string,
  options: RequestOptions = {}
): Promise<Response> {
  const { method = HttpMethod.POST, body, headers = {} } = options;

  const url = `${API_BASE}${endpoint}`;

  const requestHeaders: Record<string, string> = {
    Accept: 'text/event-stream',
    ...headers,
  };

  if (body) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }

    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Stream request failed';
    throw new Error(message);
  }
}

/**
 * Convenience methods for common HTTP verbs
 */
export const http = {
  get: <T>(endpoint: string, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: HttpMethod.GET, headers }),

  post: <T>(endpoint: string, body?: Record<string, unknown>, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: HttpMethod.POST, body, headers }),

  put: <T>(endpoint: string, body?: Record<string, unknown>, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: HttpMethod.PUT, body, headers }),

  delete: <T>(endpoint: string, body?: Record<string, unknown>, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: HttpMethod.DELETE, body, headers }),

  patch: <T>(endpoint: string, body?: Record<string, unknown>, headers?: Record<string, string>) =>
    request<T>(endpoint, { method: HttpMethod.PATCH, body, headers }),

  stream: (endpoint: string, body?: Record<string, unknown>, headers?: Record<string, string>) =>
    requestStream(endpoint, { method: HttpMethod.POST, body, headers }),
};
