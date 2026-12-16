import { readSharedAccessToken, writeSharedAccessToken } from "./auth/sharedAccessToken";
import { browserSessionUrl, isCookieSessionPath } from "./auth/browserSessionEndpoint";
import { getSessionGeneration, isSessionGenerationCurrent } from "./auth/sessionGeneration";

/**
 * app/lib/platformApi.ts
 * ---------------------------------------------------------
 * FRONTEND API CLIENT FOR ELEEVEON BACKEND
 * ---------------------------------------------------------
 */

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL || process.env.NEXT_PUBLIC_BACKEND_URL ||
  "http://localhost:4000"
).replace(/\/$/, "");

export function getAuthToken() { return readSharedAccessToken() || ""; }
export function saveAuthToken(token?: string | null) {
  if (token) writeSharedAccessToken(token);
}

export function extractToken(data: any) {
  return data?.accessToken || data?.token || data?.access_token || null;
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = readSharedAccessToken();
  const generation = getSessionGeneration();
  const route = path.startsWith("/") ? path : `/${path}`;
  const url = browserSessionUrl(route, API_BASE_URL);

  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token) {
    (headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  let response = await fetch(url, {
    ...options,
    headers,
    credentials: options.credentials ?? "include",
  });

  if (response.status === 401 && token && !isCookieSessionPath(route) && !options.signal?.aborted && isSessionGenerationCurrent(generation)) {
    const { renewAccessToken } = await import("./auth/renewAccessToken");
    const renewed = await renewAccessToken(API_BASE_URL, token);
    if (renewed && isSessionGenerationCurrent(generation) && !options.signal?.aborted) {
      const retryHeaders = new Headers(headers);
      retryHeaders.set("Authorization", `Bearer ${renewed}`);
      response = await fetch(url, { ...options, headers: retryHeaders, credentials: options.credentials ?? "include" });
    }
  }
  const text = await response.text();
  let data: any = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const message =
      data?.message ||
      data?.error ||
      `Request failed with status ${response.status}`;
    const error = new Error(Array.isArray(message) ? message.join(", ") : message) as Error & { status: number; statusCode: number };
    error.status = response.status;
    error.statusCode = response.status;
    throw error;
  }

  return data as T;
}

export async function apiList<T = any>(path: string) {
  return apiRequest<T[]>(path);
}

export async function apiCreate<T = any>(path: string, body: any) {
  return apiRequest<T>(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function apiUpdate<T = any>(path: string, body: any) {
  return apiRequest<T>(path, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function apiDelete<T = any>(path: string) {
  return apiRequest<T>(path, { method: "DELETE" });
}
