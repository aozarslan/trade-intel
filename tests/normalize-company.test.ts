import { describe, expect, it } from "vitest";
import {
  compareCompanyNames,
  companyIdentityKey,
  normalizeCompanyName,
  resolveCompany,
} from "@/lib/normalize/company";

describe("normalizeCompanyName", () => {
  it("folds Turkish characters and strips legal suffixes to one identity core", () => {
    const variants = [
      "Kolaş Motor Anonim Şirketi",
      "Kolaş Motor A.Ş.",
      "KOLAS MOTOR",
      "KOLAS MOTOR ANONIM SIRKETI",
      "Kolas Motor A.S.",
      "  kolas   motor  ",
    ];

    const cores = variants.map((variant) => normalizeCompanyName(variant).normalized);
    expect(new Set(cores)).toEqual(new Set(["kolas motor"]));
  });

  it("handles the dotless I correctly in both directions", () => {
    expect(companyIdentityKey("IZMIR Ticaret")).toBe("izmir");
    expect(companyIdentityKey("İzmir Ticaret")).toBe("izmir");
    expect(companyIdentityKey("Işıl Otomotiv")).toBe("isil otomotiv");
  });

  it("strips multi-word Turkish boilerplate before single tokens", () => {
    expect(companyIdentityKey("Anadolu Aks Otomotiv Sanayi ve Ticaret A.Ş.")).toBe("anadolu aks otomotiv");
    expect(companyIdentityKey("Ege Yedek Parça Dış Ticaret A.Ş.")).toBe("ege yedek parca");
  });

  it("strips international legal forms", () => {
    // "Parts" is kept: it is part of the trade name, not a legal form.
    expect(companyIdentityKey("Ningbo Yuanhai Auto Parts Co., Ltd.")).toBe("ningbo yuanhai auto parts");
    expect(companyIdentityKey("NINGBO YUANHAI AUTO PARTS CO LTD")).toBe("ningbo yuanhai auto parts");
    expect(companyIdentityKey("Rheinwerk Fahrzeugtechnik GmbH")).toBe("rheinwerk fahrzeugtechnik");
  });

  it("never normalizes to an empty string", () => {
    const result = normalizeCompanyName("Holding Group A.Ş.");
    expect(result.normalized.length).toBeGreaterThan(0);
  });

  it("records which tokens were treated as legal boilerplate", () => {
    const result = normalizeCompanyName("Marmara Fren Sistemleri Limited Şirketi");
    expect(result.legalTokens).toContain("limited");
    expect(result.normalized).toBe("marmara fren sistemleri");
  });
});

describe("compareCompanyNames", () => {
  it("treats suffix-only differences as an exact identity match", () => {
    const match = compareCompanyNames("Kolaş Motor A.Ş.", "KOLAS MOTOR ANONIM SIRKETI");
    expect(match.score).toBe(1);
    expect(match.level).toBe("exact");
    expect(match.autoMergeable).toBe(true);
  });

  it("scores a one-word difference below the auto-merge threshold", () => {
    const match = compareCompanyNames("Kolaş Motor A.Ş.", "Kolaş Motor Yedek Parça A.Ş.");
    expect(match.score).toBeLessThan(0.98);
    expect(match.autoMergeable).toBe(false);
    expect(["probable", "uncertain"]).toContain(match.level);
  });

  it("does not match unrelated companies", () => {
    const match = compareCompanyNames("Kolaş Motor A.Ş.", "Çukurova Salça ve Gıda Sanayi A.Ş.");
    expect(match.level).toBe("no_match");
  });

  it("is order-insensitive across reordered tokens", () => {
    const match = compareCompanyNames("Motor Kolaş A.Ş.", "Kolaş Motor A.Ş.");
    expect(match.score).toBe(1);
  });
});

describe("resolveCompany", () => {
  const known = [
    { id: "a", name: "Anadolu Aks Otomotiv Sanayi ve Ticaret A.Ş.", aliases: ["ANADOLU AKS OTOMOTIV"] },
    { id: "b", name: "Marmara Fren Sistemleri Limited Şirketi", aliases: [] as string[] },
  ];

  it("ranks the correct entity first and marks it auto-mergeable", () => {
    const candidates = resolveCompany(
      "ANADOLU AKS OTOMOTIV SAN. VE TIC. A.S.",
      known,
      (entity) => entity.name,
      (entity) => entity.aliases,
    );
    expect(candidates[0]?.entity.id).toBe("a");
    expect(candidates[0]?.match.autoMergeable).toBe(true);
  });

  it("returns no candidates for an unrelated name", () => {
    const candidates = resolveCompany("Trakya Konserve Gıda", known, (entity) => entity.name);
    expect(candidates).toHaveLength(0);
  });
});
