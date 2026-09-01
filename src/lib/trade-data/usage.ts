/**
 * Provider usage accounting.
 *
 * Commercial trade APIs bill per search and per returned record, so every
 * outbound call is recorded. The in-memory sink below is the development
 * default; `data_syncs` in the database is the durable one (see
 * supabase/migrations/0001_init.sql).
 */
export interface ProviderUsageEvent {
  provider: string;
  endpoint: string;
  requestCount: number;
  recordCount: number;
  /** Provider currency units, when a per-call cost is known. Null otherwise. */
  costEstimate: number | null;
  cacheHit: boolean;
  startedAt: string;
  completedAt: string;
  status: "ok" | "error";
  errorCode: string | null;
}

export interface UsageSink {
  record(event: ProviderUsageEvent): void | Promise<void>;
  snapshot(): ProviderUsageEvent[];
}

class InMemoryUsageSink implements UsageSink {
  private events: ProviderUsageEvent[] = [];
  private readonly limit = 500;

  record(event: ProviderUsageEvent): void {
    this.events.push(event);
    if (this.events.length > this.limit) {
      this.events = this.events.slice(-this.limit);
    }
  }

  snapshot(): ProviderUsageEvent[] {
    return [...this.events];
  }
}

let sink: UsageSink = new InMemoryUsageSink();

export function setUsageSink(next: UsageSink): void {
  sink = next;
}

export function getUsageSink(): UsageSink {
  return sink;
}

export interface UsageTotals {
  provider: string;
  requests: number;
  records: number;
  cacheHits: number;
  errors: number;
  costEstimate: number | null;
}

export function usageTotals(): UsageTotals[] {
  const byProvider = new Map<string, UsageTotals>();

  for (const event of sink.snapshot()) {
    const totals = byProvider.get(event.provider) ?? {
      provider: event.provider,
      requests: 0,
      records: 0,
      cacheHits: 0,
      errors: 0,
      costEstimate: null,
    };
    totals.requests += event.requestCount;
    totals.records += event.recordCount;
    if (event.cacheHit) totals.cacheHits += 1;
    if (event.status === "error") totals.errors += 1;
    if (event.costEstimate !== null) {
      totals.costEstimate = (totals.costEstimate ?? 0) + event.costEstimate;
    }
    byProvider.set(event.provider, totals);
  }

  return [...byProvider.values()];
}
