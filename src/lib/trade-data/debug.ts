/**
 * Opt-in raw response capture for provider development.
 *
 * Mapping a commercial API requires seeing its actual payloads. This buffer
 * makes that possible without ever putting raw provider output on the normal
 * request log, and without changing what the UI renders: the normalized
 * domain model remains the only source the application reads.
 *
 * Enabled only by TRADE_PROVIDER_DEBUG=true. Off by default, everywhere.
 *
 * Guarantees:
 *   - Request headers are never captured, so an Authorization header cannot
 *     be recorded even by accident.
 *   - Response bodies pass through `redact()`, which strips any key that
 *     looks like a credential and masks bearer-token-shaped strings.
 *   - Captures live in a bounded in-process ring buffer. Nothing is written
 *     to disk, and nothing survives a restart.
 */
const CREDENTIAL_KEY = /(authorization|api[-_]?key|api[-_]?secret|access[-_]?token|refresh[-_]?token|token|secret|password|passwd|cookie|set-cookie|session|credential|bearer|signature)/i;
const BEARER_LIKE = /\bBearer\s+[\w.\-~+/]+=*/gi;
const REDACTED = "[REDACTED]";

export interface RawResponseCapture {
  provider: string;
  operation: string;
  /** Path only. Query strings are dropped — some APIs accept keys as params. */
  path: string;
  statusCode: number | null;
  timestamp: string;
  durationMs: number;
  /** Redacted response body, truncated. */
  body: unknown;
  truncated: boolean;
}

export function isProviderDebugEnabled(): boolean {
  return process.env.TRADE_PROVIDER_DEBUG === "true";
}

/**
 * True when debug capture is on in a production build. Not blocked — an
 * operator may deliberately need it — but surfaced in diagnostics so it
 * cannot be left on unnoticed.
 */
export function isProviderDebugRiskyHere(): boolean {
  return isProviderDebugEnabled() && process.env.NODE_ENV === "production";
}

const MAX_CAPTURES = 25;
const MAX_BODY_CHARS = 20_000;
const captures: RawResponseCapture[] = [];

/**
 * Recursively remove anything credential-shaped.
 *
 * Keys are matched by name, string values are scrubbed of bearer-token
 * patterns, and depth is bounded so a cyclic or pathological payload cannot
 * hang the server.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    return value.replace(BEARER_LIKE, REDACTED);
  }
  if (typeof value !== "object") return value;

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redact(item, depth + 1));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    out[key] = CREDENTIAL_KEY.test(key) ? REDACTED : redact(entry, depth + 1);
  }
  return out;
}

/** Strip query strings: some providers accept credentials as query params. */
export function safePath(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.pathname;
  } catch {
    return url.split("?")[0] ?? url;
  }
}

export function captureRawResponse(input: {
  provider: string;
  operation: string;
  url: string;
  statusCode: number | null;
  durationMs: number;
  body: unknown;
}): void {
  if (!isProviderDebugEnabled()) return;

  const serialized = JSON.stringify(redact(input.body)) ?? "";
  const truncated = serialized.length > MAX_BODY_CHARS;

  captures.push({
    provider: input.provider,
    operation: input.operation,
    path: safePath(input.url),
    statusCode: input.statusCode,
    timestamp: new Date().toISOString(),
    durationMs: input.durationMs,
    body: truncated ? `${serialized.slice(0, MAX_BODY_CHARS)}…` : redact(input.body),
    truncated,
  });

  if (captures.length > MAX_CAPTURES) captures.shift();
}

export function rawResponseCaptures(): RawResponseCapture[] {
  return isProviderDebugEnabled() ? [...captures].reverse() : [];
}

export function clearRawResponseCaptures(): void {
  captures.length = 0;
}
