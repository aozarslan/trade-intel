/**
 * Provider request log.
 *
 * Two jobs: cost control (commercial trade APIs bill per search and per
 * returned record) and auditability (every figure on screen must be traceable
 * to a request that actually happened).
 *
 * SAFETY RULES, enforced by construction:
 *   - No API keys, tokens or Authorization headers are ever placed on an
 *     entry. The log has no field that could hold one.
 *   - No request or response payloads by default. Raw bodies live only in the
 *     separate, explicitly opt-in debug buffer (see ./debug.ts).
 *   - Error information is the typed code plus mapped copy, never raw
 *     provider output, which can echo credentials back in error strings.
 *
 * The in-memory sink below is the development default; `data_syncs` in the
 * database is the durable one (supabase/migrations/0001_init.sql).
 */
export interface ProviderRequestLogEntry {
  /** Provider id, e.g. "mock" | "volza". */
  provider: string;
  /** Domain operation name, e.g. "getSuppliers". Not a URL — URLs can carry keys. */
  operation: string;
  /** ISO timestamp of when the call started. */
  timestamp: string;
  /** Wall-clock duration in milliseconds. */
  durationMs: number;
  success: boolean;
  /** HTTP status when the call reached transport. Null for cache hits and non-HTTP providers. */
  statusCode: number | null;
  recordsReturned: number;
  cacheHit: boolean;
  /** ProviderErrorCode, or null on success. */
  errorCode: string | null;
  /** Safe, mapped message. Null on success. */
  errorMessage: string | null;
  /** Billable upstream requests: 0 for a cache hit, 1 otherwise. */
  billableRequests: number;
  /** Provider currency units, when a per-record price is configured. */
  costEstimate: number | null;
}

export interface RequestLogSink {
  record(entry: ProviderRequestLogEntry): void | Promise<void>;
  snapshot(): ProviderRequestLogEntry[];
  clear(): void;
}

class InMemoryRequestLog implements RequestLogSink {
  private entries: ProviderRequestLogEntry[] = [];
  private readonly limit: number;

  constructor(limit = 500) {
    this.limit = limit;
  }

  record(entry: ProviderRequestLogEntry): void {
    this.entries.push(entry);
    if (this.entries.length > this.limit) {
      this.entries = this.entries.slice(-this.limit);
    }
  }

  snapshot(): ProviderRequestLogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }
}

let sink: RequestLogSink = new InMemoryRequestLog();

/** Swap the sink, e.g. for a Postgres-backed `data_syncs` writer. */
export function setRequestLogSink(next: RequestLogSink): void {
  sink = next;
}

export function getRequestLogSink(): RequestLogSink {
  return sink;
}

export function recordProviderRequest(entry: ProviderRequestLogEntry): void {
  void sink.record(entry);
}

/** Most recent entries, newest first. */
export function recentRequests(limit = 50): ProviderRequestLogEntry[] {
  return sink.snapshot().slice(-limit).reverse();
}

export interface UsageTotals {
  provider: string;
  /** Upstream requests actually issued (cache hits excluded). */
  requests: number;
  records: number;
  cacheHits: number;
  errors: number;
  costEstimate: number | null;
  averageDurationMs: number | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: { code: string; message: string } | null;
}

export function usageTotals(): UsageTotals[] {
  const byProvider = new Map<string, UsageTotals>();
  const durations = new Map<string, number[]>();

  for (const entry of sink.snapshot()) {
    const totals = byProvider.get(entry.provider) ?? {
      provider: entry.provider,
      requests: 0,
      records: 0,
      cacheHits: 0,
      errors: 0,
      costEstimate: null,
      averageDurationMs: null,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
    };

    totals.requests += entry.billableRequests;
    totals.records += entry.recordsReturned;
    if (entry.cacheHit) totals.cacheHits += 1;

    if (entry.success) {
      if (!totals.lastSuccessAt || entry.timestamp > totals.lastSuccessAt) {
        totals.lastSuccessAt = entry.timestamp;
      }
    } else {
      totals.errors += 1;
      if (!totals.lastErrorAt || entry.timestamp > totals.lastErrorAt) {
        totals.lastErrorAt = entry.timestamp;
        totals.lastError = {
          code: entry.errorCode ?? "unknown",
          message: entry.errorMessage ?? "",
        };
      }
    }

    if (entry.costEstimate !== null) {
      totals.costEstimate = (totals.costEstimate ?? 0) + entry.costEstimate;
    }

    // Cache hits would flatter the latency figure, so they are excluded.
    if (!entry.cacheHit) {
      const list = durations.get(entry.provider) ?? [];
      list.push(entry.durationMs);
      durations.set(entry.provider, list);
    }

    byProvider.set(entry.provider, totals);
  }

  for (const [provider, list] of durations) {
    const totals = byProvider.get(provider);
    if (!totals || list.length === 0) continue;
    totals.averageDurationMs = Math.round(list.reduce((a, b) => a + b, 0) / list.length);
  }

  return [...byProvider.values()];
}

export function usageFor(provider: string): UsageTotals | null {
  return usageTotals().find((totals) => totals.provider === provider) ?? null;
}
