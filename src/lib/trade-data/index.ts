import "server-only";

import type { Attempt } from "@/lib/attempt";
import { CachingTradeDataProvider } from "./cache";
import { ProviderError, describeProviderError, isProviderError } from "./errors";
import type { ProviderDescriptor, TradeDataProvider } from "./provider";
import { mockProviderDescriptor } from "./providers/mock";
import { tradeAtlasProviderDescriptor } from "./providers/tradeatlas";
import { volzaProviderDescriptor } from "./providers/volza";
import type { CredentialRequirement, ProviderStatus } from "./types";
import { usageFor } from "./usage";

export const PROVIDER_IDS = ["mock", "volza", "tradeatlas"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

const DESCRIPTORS: Record<ProviderId, ProviderDescriptor> = {
  mock: mockProviderDescriptor,
  volza: volzaProviderDescriptor,
  tradeatlas: tradeAtlasProviderDescriptor,
};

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

export function providerDescriptor(id: ProviderId): ProviderDescriptor {
  return DESCRIPTORS[id];
}

export function allProviderDescriptors(): ProviderDescriptor[] {
  return PROVIDER_IDS.map((id) => DESCRIPTORS[id]);
}

// Cached per process so the TTL cache and in-flight dedup map survive across
// requests in the same server instance.
let instance: TradeDataProvider | null = null;
let instanceId: ProviderId | null = null;

export function getTradeDataProvider(): TradeDataProvider {
  const id = configuredProviderId();
  if (instance && instanceId === id) return instance;

  const inner = DESCRIPTORS[id].create();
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

/* ------------------------------------------------------------------ */
/* Health / diagnostics                                                */
/* ------------------------------------------------------------------ */

/**
 * Credential presence, derived by name only.
 *
 * The value is never read into the returned object, so a status payload
 * cannot leak a key even if it is serialized to the client by mistake.
 */
function inspectCredentials(descriptor: ProviderDescriptor): CredentialRequirement[] {
  return descriptor.credentials.map((credential) => ({
    envVar: credential.envVar,
    required: credential.required,
    present: Boolean(process.env[credential.envVar]?.trim()),
    description: credential.description,
  }));
}

/**
 * Operational status for one provider, safe to render.
 *
 * Works for providers that cannot be constructed: the descriptor supplies
 * identity, credentials and capabilities without instantiating anything, so
 * an unconfigured Volza still reports what it would need.
 */
export async function getProviderStatus(id: ProviderId): Promise<ProviderStatus> {
  const descriptor = DESCRIPTORS[id];
  const credentials = inspectCredentials(descriptor);
  const missing = credentials.filter((c) => c.required && !c.present);

  const usage = usageFor(id);
  const notes = [...descriptor.notes];

  let configured = missing.length === 0;
  let coverage = null as ProviderStatus["coverage"];
  let lastError: ProviderStatus["lastError"] = usage?.lastError ?? null;
  let reachability: ProviderStatus["reachability"] = "unknown";

  if (missing.length > 0) {
    reachability = "not_configured";
    notes.push(
      `Missing required environment ${missing.length === 1 ? "variable" : "variables"}: ${missing
        .map((c) => c.envVar)
        .join(", ")}.`,
    );
  } else {
    try {
      // Construction is cheap and offline; coverage() must not make a billed
      // call, so nothing here consumes provider credits.
      const provider = descriptor.create();
      coverage = await provider.coverage();
    } catch (error) {
      configured = false;
      const described = describeProviderError(error);
      lastError = { code: described.code, message: described.title };
      reachability = isProviderError(error) && error.code === "not_configured" ? "not_configured" : "failing";
    }
  }

  if (reachability === "unknown" && usage) {
    // Derived from observed traffic, not from a probe: health reporting must
    // never itself spend a billed request.
    if (usage.lastErrorAt && (!usage.lastSuccessAt || usage.lastErrorAt > usage.lastSuccessAt)) {
      reachability = "failing";
    } else if (usage.lastSuccessAt) {
      reachability = "ok";
    }
  }

  return {
    id: descriptor.id,
    label: descriptor.label,
    isDemo: descriptor.isDemo,
    configured,
    credentials,
    capabilities: descriptor.capabilities,
    coverage,
    reachability,
    lastSuccessAt: usage?.lastSuccessAt ?? null,
    lastErrorAt: usage?.lastErrorAt ?? null,
    lastError,
    requestCount: usage?.requests ?? 0,
    cacheHitCount: usage?.cacheHits ?? 0,
    notes,
  };
}

export async function getAllProviderStatuses(): Promise<ProviderStatus[]> {
  return Promise.all(PROVIDER_IDS.map((id) => getProviderStatus(id)));
}

/** Test seam: force a specific provider instance. */
export function setTradeDataProvider(provider: TradeDataProvider | null): void {
  instance = provider;
  instanceId = provider ? (provider.id as ProviderId) : null;
}

export type { TradeDataProvider, ProviderDescriptor } from "./provider";
export { supportsOperation, OPERATION_CAPABILITY } from "./provider";
export * from "./types";
export { ProviderError, isProviderError, describeProviderError } from "./errors";
