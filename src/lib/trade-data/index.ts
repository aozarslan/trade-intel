import "server-only";

import type { Attempt } from "@/lib/attempt";
import { CachingTradeDataProvider } from "./cache";
import { ProviderError } from "./errors";
import type { TradeDataProvider } from "./provider";
import { MockTradeDataProvider } from "./providers/mock";
import { TradeAtlasTradeDataProvider } from "./providers/tradeatlas";
import { VolzaTradeDataProvider } from "./providers/volza";

export const PROVIDER_IDS = ["mock", "volza", "tradeatlas"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

function isProviderId(value: string): value is ProviderId {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

/**
 * The single place the application decides which trade-data source to use.
 * Everything else depends on the `TradeDataProvider` interface only, so
 * switching sources is an environment change, not a code change.
 */
export function configuredProviderId(): ProviderId {
  const raw = (process.env.TRADE_DATA_PROVIDER ?? "mock").trim().toLowerCase();
  if (!isProviderId(raw)) {
    throw new ProviderError(
      "not_configured",
      raw,
      `Unknown TRADE_DATA_PROVIDER "${raw}". Expected one of: ${PROVIDER_IDS.join(", ")}.`,
    );
  }
  return raw;
}

function construct(id: ProviderId): TradeDataProvider {
  switch (id) {
    case "volza":
      return VolzaTradeDataProvider.fromEnv();
    case "tradeatlas":
      return TradeAtlasTradeDataProvider.fromEnv();
    case "mock":
    default:
      return new MockTradeDataProvider();
  }
}

// Cached per process so the TTL cache and in-flight dedup map survive across
// requests in the same server instance.
let instance: TradeDataProvider | null = null;
let instanceId: ProviderId | null = null;

export function getTradeDataProvider(): TradeDataProvider {
  const id = configuredProviderId();
  if (instance && instanceId === id) return instance;

  const inner = construct(id);
  instance = new CachingTradeDataProvider(inner, {
    ttlMs: Number(process.env.TRADE_DATA_CACHE_TTL_MS ?? 6 * 60 * 60 * 1000),
    // Demo data is free to recompute; real providers bill per record.
    costPerRecord: inner.isDemo ? null : Number(process.env.TRADE_DATA_COST_PER_RECORD ?? 0) || null,
  });
  instanceId = id;
  return instance;
}

/**
 * Non-throwing resolver.
 *
 * Constructing a provider can fail (missing credentials, unknown id). That
 * must render as an honest error state, not crash the layout — so callers in
 * the React tree resolve the provider through this instead of letting the
 * throw escape into rendering.
 */
export function tryGetTradeDataProvider(): Attempt<TradeDataProvider> {
  try {
    return { ok: true, data: getTradeDataProvider() };
  } catch (error) {
    return { ok: false, error };
  }
}

/** Test seam: force a specific provider instance. */
export function setTradeDataProvider(provider: TradeDataProvider | null): void {
  instance = provider;
  instanceId = provider ? (provider.id as ProviderId) : null;
}

export type { TradeDataProvider } from "./provider";
export * from "./types";
export { ProviderError, isProviderError, describeProviderError } from "./errors";
