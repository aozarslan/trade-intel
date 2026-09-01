import { describe, expect, it } from "vitest";
import {
  VOLZA_BASE_URL,
  VOLZA_ENDPOINTS,
  VolzaTradeDataProvider,
  volzaProviderDescriptor,
} from "@/lib/trade-data/providers/volza";
import { runProviderContract } from "./run-provider-contract";

/**
 * The Volza adapter runs the SAME contract suite as the mock provider.
 *
 * It passes today by being honestly unsupported: every capability is false, so
 * the suite requires every operation to reject with `not_supported`. As each
 * operation is mapped and its capability flipped on, this file starts
 * enforcing the full data contract for that operation with no changes here.
 *
 * A placeholder key is used deliberately — no network call is possible while
 * every operation is unmapped, so the suite needs no credentials and no
 * account.
 */
runProviderContract("volza (unmapped)", () => new VolzaTradeDataProvider({ apiKey: "test-key" }));

describe("volza adapter safety", () => {
  it("declares no capability it has not implemented", () => {
    const capabilities = volzaProviderDescriptor.capabilities;
    const declared = [
      ...Object.values(capabilities.operations),
      ...Object.values(capabilities.fields),
    ];
    expect(declared.every((flag) => flag === false)).toBe(true);
  });

  it("uses the documented base URL rather than an assumed one", () => {
    // Confirmed at https://docs.volza.com/docs/api/getting-started
    expect(VOLZA_BASE_URL).toBe("https://backend.volza.com");
  });

  it("records only endpoint paths that the published docs state", () => {
    expect(VOLZA_ENDPOINTS.countryList).toBe("/api/v1/countries/list");
    expect(VOLZA_ENDPOINTS.companySearch).toBe("/api/v1/companies/search");
    expect(VOLZA_ENDPOINTS.globalShipments).toBe("/api/v1/global-shipments");
  });

  it("requires a credential and never exposes its value", () => {
    const credential = volzaProviderDescriptor.credentials.find(
      (entry) => entry.envVar === "VOLZA_API_KEY",
    );
    expect(credential?.required).toBe(true);
    // The descriptor carries names and descriptions only — no value field
    // exists for a secret to land in.
    expect(JSON.stringify(volzaProviderDescriptor)).not.toContain("test-key");
  });

  it("explains why it cannot serve data", async () => {
    const coverage = await new VolzaTradeDataProvider({ apiKey: "test-key" }).coverage();
    expect(coverage.isDemoData).toBe(false);
    expect(coverage.limitations.join(" ")).toMatch(/mapping is not implemented/i);
  });
});
