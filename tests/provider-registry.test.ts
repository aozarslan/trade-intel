import { afterEach, describe, expect, it } from "vitest";
import { configuredProviderId, setTradeDataProvider, tryGetTradeDataProvider } from "@/lib/trade-data";

/**
 * The registry is the only place the application chooses a data source.
 * Switching providers must be an environment change with no code change, and
 * a provider that cannot be constructed must surface as a value, not a throw.
 */
const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
  setTradeDataProvider(null);
});

describe("provider registry", () => {
  it("defaults to the mock provider when nothing is configured", () => {
    delete process.env.TRADE_DATA_PROVIDER;
    setTradeDataProvider(null);
    const resolved = tryGetTradeDataProvider();
    expect(resolved.ok).toBe(true);
    expect(resolved.ok && resolved.data.id).toBe("mock");
    expect(resolved.ok && resolved.data.isDemo).toBe(true);
  });

  it("rejects an unknown provider id instead of silently falling back", () => {
    process.env.TRADE_DATA_PROVIDER = "definitely-not-a-provider";
    setTradeDataProvider(null);
    expect(() => configuredProviderId()).toThrow(/Unknown TRADE_DATA_PROVIDER/);

    const resolved = tryGetTradeDataProvider();
    expect(resolved.ok).toBe(false);
  });

  it("reports missing credentials as a value rather than crashing the caller", () => {
    process.env.TRADE_DATA_PROVIDER = "volza";
    delete process.env.VOLZA_API_KEY;
    setTradeDataProvider(null);

    const resolved = tryGetTradeDataProvider();
    expect(resolved.ok).toBe(false);
    expect(resolved.ok === false && (resolved.error as Error).message).toContain("VOLZA_API_KEY");
  });

  it("constructs the tradeatlas adapter when both secrets are present", () => {
    process.env.TRADE_DATA_PROVIDER = "tradeatlas";
    process.env.TRADEATLAS_API_KEY = "key";
    process.env.TRADEATLAS_API_SECRET = "secret";
    setTradeDataProvider(null);

    const resolved = tryGetTradeDataProvider();
    expect(resolved.ok).toBe(true);
    expect(resolved.ok && resolved.data.id).toBe("tradeatlas");
    expect(resolved.ok && resolved.data.isDemo).toBe(false);
  });

  it("wraps every provider in the caching layer without changing its identity", () => {
    delete process.env.TRADE_DATA_PROVIDER;
    setTradeDataProvider(null);
    const first = tryGetTradeDataProvider();
    const second = tryGetTradeDataProvider();
    // Same process-level instance, so the TTL cache survives across requests.
    expect(first.ok && second.ok && first.data === second.data).toBe(true);
  });
});
