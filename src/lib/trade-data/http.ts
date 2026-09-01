import { captureRawResponse, safePath } from "./debug";
import { currentProviderCallContext, reportTransportStatus } from "./context";
import { ProviderError } from "./errors";

export interface ProviderHttpOptions {
  provider: string;
  baseUrl: string;
  timeoutMs?: number;
  /**
   * Auth and content headers. These are sent to the provider and are NEVER
   * logged, captured or attached to an error — see ./debug.ts.
   */
  headers?: Record<string, string>;
}

export interface ProviderRequest {
  path: string;
  method?: "GET" | "POST";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  /** Domain operation name, used for the request log and debug captures. */
  operation?: string;
}

export function providerTimeoutMs(): number {
  const raw = Number(process.env.TRADE_PROVIDER_TIMEOUT_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : 15_000;
}

/**
 * Thin fetch wrapper that maps transport and HTTP failures onto ProviderError
 * so every adapter surfaces the same typed failure modes to the UI.
 *
 * Server-only: adapters run on the server, and API keys never reach the
 * client. Nothing here writes a header value anywhere except the outgoing
 * request itself.
 */
export async function providerFetch<T>(
  options: ProviderHttpOptions,
  request: ProviderRequest,
): Promise<T> {
  const url = new URL(request.path.replace(/^\//, ""), ensureTrailingSlash(options.baseUrl));
  for (const [key, value] of Object.entries(request.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const operation = request.operation ?? currentProviderCallContext()?.operation ?? "unknown";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? providerTimeoutMs());
  const startedAt = Date.now();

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

  reportTransportStatus(response.status);

  if (!response.ok) {
    // The error body is not attached: providers sometimes echo the submitted
    // credential back inside error text.
    throw mapHttpStatus(options.provider, response);
  }

  const text = await response.text();
  let parsed: T;
  try {
    parsed = JSON.parse(text) as T;
  } catch (cause) {
    throw new ProviderError(
      "bad_response",
      options.provider,
      "Provider returned a body that is not valid JSON.",
      { cause, httpStatus: response.status },
    );
  }

  captureRawResponse({
    provider: options.provider,
    operation,
    url: safePath(url.toString()),
    statusCode: response.status,
    durationMs: Date.now() - startedAt,
    body: parsed,
  });

  return parsed;
}

function mapHttpStatus(provider: string, response: Response): ProviderError {
  const retryAfterHeader = response.headers.get("retry-after");
  const retryAfterValue = retryAfterHeader ? Number(retryAfterHeader) : null;
  const retryAfter = Number.isFinite(retryAfterValue) ? retryAfterValue : null;
  const httpStatus = response.status;

  if (httpStatus === 401 || httpStatus === 403) {
    return new ProviderError(
      "unauthorized",
      provider,
      `Provider rejected the credentials (HTTP ${httpStatus}).`,
      { httpStatus },
    );
  }
  if (httpStatus === 404) {
    return new ProviderError("not_found", provider, "Provider has no record for this request.", {
      httpStatus,
    });
  }
  if (httpStatus === 429) {
    return new ProviderError("rate_limited", provider, "Provider rate limit reached.", {
      retryAfter,
      httpStatus,
    });
  }
  if (httpStatus === 402) {
    return new ProviderError(
      "quota_exceeded",
      provider,
      "Provider reports the account quota or credit balance is exhausted.",
      { httpStatus },
    );
  }
  if (httpStatus >= 500) {
    return new ProviderError("unavailable", provider, `Provider is failing (HTTP ${httpStatus}).`, {
      httpStatus,
    });
  }
  return new ProviderError(
    "bad_response",
    provider,
    `Unexpected provider response (HTTP ${httpStatus}).`,
    { httpStatus },
  );
}

function ensureTrailingSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}
