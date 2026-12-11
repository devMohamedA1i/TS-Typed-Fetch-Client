import type { ZodTypeAny, infer as ZodInfer } from "zod";

export interface RequestInterceptor {
  onRequest?: (init: RequestInit) => RequestInit | Promise<RequestInit>;
  onResponse?: (response: Response) => Response | Promise<Response>;
  onError?: (error: unknown) => Promise<never>;
}

export interface FetchClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  headers?: Record<string, string>;
  interceptors?: RequestInterceptor[];
  fetchFn?: typeof fetch;
}

export class FetchTimeoutError extends Error {}
export class FetchValidationError extends Error {}

function joinUrl(base: string | undefined, path: string): string {
  if (!base) return path;
  if (/^https?:\/\//.test(path)) return path;
  return `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
}

export class TypedFetchClient {
  private baseUrl?: string;
  private timeoutMs: number;
  private retries: number;
  private retryDelayMs: number;
  private headers: Record<string, string>;
  private interceptors: RequestInterceptor[];
  private fetchFn: typeof fetch;

  constructor(options: FetchClientOptions = {}) {
    this.baseUrl = options.baseUrl;
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.retries = options.retries ?? 0;
    this.retryDelayMs = options.retryDelayMs ?? 250;
    this.headers = options.headers ?? {};
    this.interceptors = options.interceptors ?? [];
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
  }

  async request<T = unknown>(path: string, init: RequestInit = {}, schema?: ZodTypeAny): Promise<T> {
    let currentInit: RequestInit = {
      ...init,
      headers: { ...this.headers, ...(init.headers as Record<string, string> | undefined) },
    };
    for (const interceptor of this.interceptors) {
      if (interceptor.onRequest) currentInit = await interceptor.onRequest(currentInit);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt += 1) {
      try {
        const response = await this.withTimeout(joinUrl(this.baseUrl, path), currentInit);
        let finalResponse = response;
        for (const interceptor of this.interceptors) {
          if (interceptor.onResponse) finalResponse = await interceptor.onResponse(finalResponse);
        }
        if (schema) {
          const data = finalResponse.status === 204 ? null : await finalResponse.clone().json().catch(() => null);
          const parsed = schema.safeParse(data);
          if (!parsed.success) {
            throw new FetchValidationError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
          }
          return parsed.data as T;
        }
        if (finalResponse.status === 204) return undefined as T;
        const text = await finalResponse.text();
        return (text ? JSON.parse(text) : null) as T;
      } catch (err) {
        lastError = err;
        for (const interceptor of this.interceptors) {
          if (interceptor.onError) await interceptor.onError(err);
        }
        if (attempt >= this.retries || err instanceof FetchValidationError) break;
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * 2 ** attempt));
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  async get<T = unknown>(path: string, schema?: ZodTypeAny): Promise<T> {
    return this.request<T>(path, { method: "GET" }, schema);
  }

  async post<T = unknown>(path: string, body: unknown, schema?: ZodTypeAny): Promise<T> {
    return this.request<T>(path, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }, schema);
  }

  private async withTimeout(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await this.fetchFn(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (controller.signal.aborted) throw new FetchTimeoutError(`request timed out after ${this.timeoutMs}ms`);
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export type FetchResult<S extends ZodTypeAny> = ZodInfer<S>;
