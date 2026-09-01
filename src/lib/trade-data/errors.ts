/**
 * Provider failures are typed so the UI can render a specific, honest state
 * instead of falling back to fabricated data. See docs/PROVIDER_INTEGRATION.md.
 */
export type ProviderErrorCode =
  | "not_configured"
  | "unauthorized"
  | "rate_limited"
  | "quota_exceeded"
  | "timeout"
  | "unavailable"
  | "not_supported"
  | "bad_response"
  | "not_found";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly provider: string;
  /** Seconds to wait before retrying, when the provider reports one. */
  readonly retryAfter: number | null;
  /** HTTP status when the failure reached transport. Null otherwise. */
  readonly httpStatus: number | null;

  constructor(
    code: ProviderErrorCode,
    provider: string,
    message: string,
    options: { cause?: unknown; retryAfter?: number | null; httpStatus?: number | null } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "ProviderError";
    this.code = code;
    this.provider = provider;
    this.retryAfter = options.retryAfter ?? null;
    this.httpStatus = options.httpStatus ?? null;
  }

  static notConfigured(provider: string, missing: string[]): ProviderError {
    return new ProviderError(
      "not_configured",
      provider,
      `Provider "${provider}" is not configured. Missing environment variables: ${missing.join(", ")}.`,
    );
  }

  static notSupported(provider: string, operation: string, reason?: string): ProviderError {
    return new ProviderError(
      "not_supported",
      provider,
      reason
        ? `Provider "${provider}" does not support "${operation}": ${reason}`
        : `Provider "${provider}" does not support "${operation}".`,
    );
  }
}

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}

/** User-facing copy per failure mode. Never implies data exists. */
export function describeProviderError(error: unknown): {
  title: string;
  detail: string;
  code: ProviderErrorCode | "unknown";
} {
  if (!isProviderError(error)) {
    return {
      title: "Unexpected error",
      detail: "The request failed before it reached the trade-data provider.",
      code: "unknown",
    };
  }

  const map: Record<ProviderErrorCode, { title: string; detail: string }> = {
    not_configured: {
      title: "Provider not configured",
      detail:
        "No credentials are set for the selected trade-data provider. Configure it in the environment, or switch to the demo provider.",
    },
    unauthorized: {
      title: "Provider rejected the credentials",
      detail: "The API key was refused. Trade data cannot be shown until it is renewed.",
    },
    rate_limited: {
      title: "Rate limit reached",
      detail: "The provider is throttling requests. Cached results only until the window resets.",
    },
    quota_exceeded: {
      title: "Provider quota exhausted",
      detail: "The account has no remaining record credits for this billing period.",
    },
    timeout: {
      title: "Provider timed out",
      detail: "The provider did not respond in time. No data was returned.",
    },
    unavailable: {
      title: "Provider unavailable",
      detail: "The provider is unreachable. Nothing is shown rather than showing stale or invented figures.",
    },
    not_supported: {
      title: "Not exposed by this provider",
      detail: "The configured provider does not expose this dataset for this market.",
    },
    bad_response: {
      title: "Unreadable provider response",
      detail: "The provider returned a payload that failed validation. It was discarded.",
    },
    not_found: {
      title: "No record found",
      detail: "The provider has no record matching this identifier.",
    },
  };

  return { ...map[error.code], code: error.code };
}
