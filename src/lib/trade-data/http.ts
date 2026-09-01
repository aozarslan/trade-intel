import { ProviderError } from "./errors";

export interface ProviderHttpOptions {
  provider: string;
  baseUrl: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export interface ProviderRequest {
  path: string;
  method?: "GET" | "POST";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

/**
 * Thin fetch wrapper that maps transport and HTTP failures onto ProviderError
 * so every adapter surfaces the same typed failure modes to the UI.
 *
 * Server-only: adapters run on the server, and API keys never reach the client.
 */
export async function providerFetch<T>(
  options: ProviderHttpOptions,
  request: ProviderRequest,
): Promise<T> {
  const url = new URL(request.path.replace(/^\//, ""), ensureTrailingSlash(options.baseUrl));
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20_000);

  let response: Response;
  try {
    response = await fetch(url, {
      method: request.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(request.body ? { "content-type": "application/json" } : {}),
        ...options.headers,
      },
      body: request.body ? JSON.stringify(request.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (cause) {
    const aborted = cause instanceof Error && cause.name === "AbortError";
    throw new ProviderError(
      aborted ? "timeout" : "unavailable",
      options.provider,
      aborted ? "Provider request timed out." : "Provider request failed at the transport layer.",
      { cause },
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    throw mapHttpStatus(options.provider, response);
  }

  try {
    return (await response.json()) as T;
  } catch (cause) {
    throw new ProviderError(
      "bad_response",
      options.provider,
      "Provider returned a body that is not valid JSON.",
      { cause },
    );
  }
}

function mapHttpStatus(provider: string, response: Response): ProviderError {
  const retryAfterHeader = response.headers.get("retry-after");
  const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;

  if (response.status === 401 || response.status === 403) {
    return new ProviderError("unauthorized", provider, `Provider rejected the credentials (HTTP ${response.status}).`);
  }
  if (response.status === 404) {
    return new ProviderError("not_found", provider, "Provider has no record for this request.");
  }
  if (response.status === 429) {
    return new ProviderError("rate_limited", provider, "Provider rate limit reached.", {
      retryAfter: Number.isFinite(retryAfter) ? retryAfter : null,
    });
  }
  if (response.status === 402) {
    return new ProviderError("quota_exceeded", provider, "Provider reports the account quota is exhausted.");
  }
  if (response.status >= 500) {
    return new ProviderError("unavailable", provider, `Provider is failing (HTTP ${response.status}).`);
  }
  return new ProviderError("bad_response", provider, `Unexpected provider response (HTTP ${response.status}).`);
}

function ensureTrailingSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}
