import { describe, expect, it } from "vitest";
import {
  classifyProduct,
  normalizeProductDescription,
  productGroupKey,
} from "@/lib/normalize/product";

describe("normalizeProductDescription", () => {
  it("removes filler tokens without touching the raw value", () => {
    const result = normalizeProductDescription("Brake Chamber Brake Room Used in Brake Systems");
    expect(result.raw).toBe("Brake Chamber Brake Room Used in Brake Systems");
    expect(result.tokens).not.toContain("used");
    expect(result.tokens).not.toContain("in");
    expect(result.normalized).toContain("brake chamber");
  });
});

describe("classifyProduct", () => {
  it("groups differently worded descriptions of the same product", () => {
    const descriptions = [
      "Brake Chamber Brake Room Used in Brake Systems",
      "BRAKE CHAMBER T24 FOR COMMERCIAL VEHICLE",
      "Brake chamber for vehicle, spare part",
    ];
    const labels = descriptions.map((description) => classifyProduct(description).label);
    expect(new Set(labels)).toEqual(new Set(["Brake Chamber"]));
  });

  it("classifies a food-industry description, proving the rules are not automotive-only", () => {
    const result = classifyProduct("ASEPTIC LINER, BAG IN DRUM, 1000L");
    expect(result.label).toBe("Aseptic Bag");
    expect(result.category).toBe("Food Packaging");
  });

  it("never overwrites an HS code supplied by the source record", () => {
    const result = classifyProduct("Brake Pad Set For Heavy Duty Truck", "8708.99");
    expect(result.hsCode).toBe("8708.99");
  });

  it("fills in an indicative HS code only when the source has none", () => {
    const result = classifyProduct("Brake Pad Set For Heavy Duty Truck");
    expect(result.hsCode).toBe("8708.30");
    expect(result.classification?.method).toBe("rule");
  });

  it("leaves an unmatched description unclassified rather than guessing", () => {
    const result = classifyProduct("Miscellaneous consignment as per invoice");
    expect(result.label).toBeNull();
    expect(result.classification).toBeNull();
    expect(result.raw).toBe("Miscellaneous consignment as per invoice");
  });

  it("falls back to the normalized description as a group key when unclassified", () => {
    const key = productGroupKey("Miscellaneous consignment as per invoice");
    expect(key.length).toBeGreaterThan(0);
    expect(key).not.toBe("Brake Chamber");
  });

  it("reports a confidence inside the documented band", () => {
    const result = classifyProduct("Brake Chamber");
    expect(result.classification?.confidence).toBeGreaterThanOrEqual(0.7);
    expect(result.classification?.confidence).toBeLessThanOrEqual(0.99);
  });
});
