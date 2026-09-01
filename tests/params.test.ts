import { describe, expect, it } from "vitest";
import { dateRange, first, flatten, list, pageNumber } from "@/lib/params";
import { ProviderError, describeProviderError } from "@/lib/trade-data/errors";

describe("search param parsing", () => {
  it("takes the first value of a repeated param", () => {
    expect(first(["a", "b"])).toBe("a");
    expect(first("a")).toBe("a");
    expect(first(undefined)).toBeUndefined();
  });

  it("parses comma-separated multi-value filters", () => {
    expect(list("cn,de")).toEqual(["cn", "de"]);
    expect(list(" cn , de ")).toEqual(["cn", "de"]);
    expect(list("")).toBeUndefined();
    expect(list(",,")).toBeUndefined();
  });

  it("rejects malformed dates instead of passing them to the provider", () => {
    expect(dateRange("2025-01-01", "2025-12-31")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(dateRange("not-a-date", undefined)).toBeUndefined();
    expect(dateRange("2025-01-01", "nope")).toEqual({ from: "2025-01-01", to: undefined });
  });

  it("falls back to page 1 for junk input", () => {
    expect(pageNumber("3")).toBe(3);
    expect(pageNumber("0")).toBe(1);
    expect(pageNumber("-2")).toBe(1);
    expect(pageNumber("abc")).toBe(1);
    expect(pageNumber(undefined)).toBe(1);
  });

  it("flattens params for round-tripping into pagination links", () => {
    expect(flatten({ q: "brake", country: ["cn", "de"], page: undefined })).toEqual({
      q: "brake",
      country: "cn",
      page: undefined,
    });
  });
});

describe("provider error descriptions", () => {
  it("maps every error code to user-facing copy", () => {
    const codes = [
      "not_configured",
      "unauthorized",
      "rate_limited",
      "quota_exceeded",
      "timeout",
      "unavailable",
      "not_supported",
      "bad_response",
      "not_found",
    ] as const;

    for (const code of codes) {
      const described = describeProviderError(new ProviderError(code, "volza", "x"));
      expect(described.code).toBe(code);
      expect(described.title.length).toBeGreaterThan(0);
      expect(described.detail.length).toBeGreaterThan(0);
    }
  });

  it("handles non-provider errors without pretending data exists", () => {
    const described = describeProviderError(new Error("boom"));
    expect(described.code).toBe("unknown");
  });

  it("lists the missing variables when a provider is unconfigured", () => {
    const error = ProviderError.notConfigured("volza", ["VOLZA_API_KEY"]);
    expect(error.code).toBe("not_configured");
    expect(error.message).toContain("VOLZA_API_KEY");
  });
});
