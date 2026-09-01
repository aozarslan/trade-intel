import { describe, expect, it } from "vitest";
import {
  TradeAtlasTradeDataProvider,
  tradeAtlasProviderDescriptor,
} from "@/lib/trade-data/providers/tradeatlas";
import { runProviderContract } from "./run-provider-contract";

/**
 * TradeAtlas runs the same suite and, like Volza, passes by being honestly
 * unsupported. Its blocker is more fundamental: no public API contract exists,
 * so not even the base URL or authentication scheme is known.
 */
runProviderContract(
  "tradeatlas (unmapped)",
  () => new TradeAtlasTradeDataProvider({ apiKey: "test-key" }),
);

describe("tradeatlas adapter safety", () => {
  it("declares no capability it has not implemented", () => {
    const capabilities = tradeAtlasProviderDescriptor.capabilities;
    const declared = [
      ...Object.values(capabilities.operations),
      ...Object.values(capabilities.fields),
    ];
    expect(declared.every((flag) => flag === false)).toBe(true);
  });

  it("assumes no base URL, because none is documented", () => {
    const provider = new TradeAtlasTradeDataProvider({ apiKey: "test-key" });
    // Inventing a plausible host would be as wrong as inventing a response field.
    expect(provider.hasBaseUrl).toBe(false);
  });

  it("does not claim an authentication scheme", () => {
    const envVars = tradeAtlasProviderDescriptor.credentials.map((entry) => entry.envVar);
    // An earlier draft assumed an x-api-key/x-api-secret pair. That was invented.
    expect(envVars).not.toContain("TRADEATLAS_API_SECRET");
    expect(envVars).toContain("TRADEATLAS_API_KEY");
  });

  it("states that the integration is blocked on vendor documentation", () => {
    expect(tradeAtlasProviderDescriptor.documentationUrl).toBeNull();
    expect(tradeAtlasProviderDescriptor.notes.join(" ")).toMatch(/no public api documentation/i);
  });
});
