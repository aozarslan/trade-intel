import { normalizeCompanyName } from "@/lib/normalize/company";
import { classifyProduct } from "@/lib/normalize/product";
import type { Country, Shipment, TradeEntity } from "@/lib/trade-data/types";

/**
 * SYNTHETIC DATASET — NOT LIVE TRADE DATA.
 *
 * Every company, supplier, shipment, quantity and value below is invented for
 * development and demos. Names are deliberately fictional so no demo figure
 * can ever be mistaken for a real importer's customs record.
 *
 * The dataset mirrors the *structure* of the target use case (Turkish
 * importers, mostly Chinese suppliers, long-tail product descriptions) and
 * deliberately covers two unrelated industries — automotive spare parts and
 * tomato-paste/food processing — so nothing downstream can quietly become
 * automotive-specific.
 *
 * Generation is seeded and deterministic: the same build always produces the
 * same records, so screenshots and tests stay stable.
 */

export const MOCK_SOURCE = "mock";
const SYNC_TIMESTAMP = "2026-08-31T21:00:00.000Z";

/* ------------------------------------------------------------------ */
/* Seeded PRNG (mulberry32) — deterministic across runs and platforms  */
/* ------------------------------------------------------------------ */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20260901);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const between = (min: number, max: number): number => min + rand() * (max - min);

/* ------------------------------------------------------------------ */
/* Countries                                                           */
/* ------------------------------------------------------------------ */
export const COUNTRIES: Record<string, Country> = {
  tr: { id: "tr", iso2: "TR", iso3: "TUR", name: "Türkiye" },
  cn: { id: "cn", iso2: "CN", iso3: "CHN", name: "China" },
  de: { id: "de", iso2: "DE", iso3: "DEU", name: "Germany" },
  it: { id: "it", iso2: "IT", iso3: "ITA", name: "Italy" },
  in: { id: "in", iso2: "IN", iso3: "IND", name: "India" },
  es: { id: "es", iso2: "ES", iso3: "ESP", name: "Spain" },
};

export const COUNTRY_LIST: Country[] = Object.values(COUNTRIES);

/* ------------------------------------------------------------------ */
/* Entities                                                            */
/* ------------------------------------------------------------------ */
interface EntitySeed {
  id: string;
  legalName: string;
  countryId: string;
  city: string | null;
  address: string | null;
  website: string | null;
  industry: string | null;
  aliases: string[];
  /** Some providers do not expose tax ids; leaving them null is realistic. */
  taxIdentifier: string | null;
}

const BUYER_SEEDS: EntitySeed[] = [
  {
    id: "c-anadolu-aks",
    legalName: "Anadolu Aks Otomotiv Sanayi ve Ticaret A.Ş.",
    countryId: "tr",
    city: "Bursa",
    address: "Nilüfer Organize Sanayi Bölgesi, Bursa",
    website: "https://example.com/anadolu-aks",
    industry: "Automotive Spare Parts",
    aliases: ["ANADOLU AKS OTOMOTIV SAN. VE TIC. A.S.", "Anadolu Aks Otomotiv"],
    taxIdentifier: null,
  },
  {
    id: "c-marmara-fren",
    legalName: "Marmara Fren Sistemleri Limited Şirketi",
    countryId: "tr",
    city: "Kocaeli",
    address: "Gebze OSB, Kocaeli",
    website: null,
    industry: "Automotive Spare Parts",
    aliases: ["MARMARA FREN SISTEMLERI LTD STI"],
    taxIdentifier: null,
  },
  {
    id: "c-ege-yedek",
    legalName: "Ege Yedek Parça Dış Ticaret A.Ş.",
    countryId: "tr",
    city: "İzmir",
    address: "Kemalpaşa, İzmir",
    website: "https://example.com/ege-yedek",
    industry: "Automotive Spare Parts",
    aliases: ["EGE YEDEK PARCA DIS TICARET ANONIM SIRKETI"],
    taxIdentifier: null,
  },
  {
    id: "c-toros-agir",
    legalName: "Toros Ağır Vasıta Otomotiv A.Ş.",
    countryId: "tr",
    city: "Adana",
    address: "Hacı Sabancı OSB, Adana",
    website: null,
    industry: "Commercial Vehicle Parts",
    aliases: ["TOROS AGIR VASITA OTOMOTIV A.S."],
    taxIdentifier: null,
  },
  {
    id: "c-bosphorus-truck",
    legalName: "Bosphorus Truck Parts Anonim Şirketi",
    countryId: "tr",
    city: "İstanbul",
    address: "Hadımköy, İstanbul",
    website: "https://example.com/bosphorus-truck",
    industry: "Commercial Vehicle Parts",
    aliases: ["BOSPHORUS TRUCK PARTS A.S."],
    taxIdentifier: null,
  },
  {
    id: "c-konya-rulman",
    legalName: "Konya Rulman ve Otomotiv Ltd. Şti.",
    countryId: "tr",
    city: "Konya",
    address: "Konya Organize Sanayi Bölgesi",
    website: null,
    industry: "Automotive Spare Parts",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "c-cukurova-salca",
    legalName: "Çukurova Salça ve Gıda Sanayi A.Ş.",
    countryId: "tr",
    city: "Adana",
    address: "Ceyhan, Adana",
    website: "https://example.com/cukurova-salca",
    industry: "Food Processing",
    aliases: ["CUKUROVA SALCA VE GIDA SANAYI ANONIM SIRKETI", "Çukurova Salça"],
    taxIdentifier: null,
  },
  {
    id: "c-bergama-domates",
    legalName: "Bergama Domates İşleme A.Ş.",
    countryId: "tr",
    city: "İzmir",
    address: "Bergama, İzmir",
    website: null,
    industry: "Food Processing",
    aliases: ["BERGAMA DOMATES ISLEME A.S."],
    taxIdentifier: null,
  },
  {
    id: "c-trakya-konserve",
    legalName: "Trakya Konserve Gıda Ltd. Şti.",
    countryId: "tr",
    city: "Tekirdağ",
    address: "Çorlu, Tekirdağ",
    website: null,
    industry: "Food Processing",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "c-menderes-tarim",
    legalName: "Menderes Tarım Ürünleri A.Ş.",
    countryId: "tr",
    city: "Aydın",
    address: "Söke, Aydın",
    website: "https://example.com/menderes-tarim",
    industry: "Food Processing",
    aliases: ["MENDERES TARIM URUNLERI A.S."],
    taxIdentifier: null,
  },
  {
    id: "c-karadeniz-ambalaj",
    legalName: "Karadeniz Gıda Ambalaj Sanayi A.Ş.",
    countryId: "tr",
    city: "Samsun",
    address: "Tekkeköy, Samsun",
    website: null,
    industry: "Food Packaging",
    aliases: [],
    taxIdentifier: null,
  },
];

const SUPPLIER_SEEDS: EntitySeed[] = [
  {
    id: "s-ningbo-yuanhai",
    legalName: "Ningbo Yuanhai Auto Parts Co., Ltd.",
    countryId: "cn",
    city: "Ningbo",
    address: "Jiangbei District, Ningbo, Zhejiang",
    website: null,
    industry: "Automotive Spare Parts",
    aliases: ["NINGBO YUANHAI AUTO PARTS CO LTD"],
    taxIdentifier: null,
  },
  {
    id: "s-guangzhou-hengtai",
    legalName: "Guangzhou Hengtai Brake Systems Co., Ltd.",
    countryId: "cn",
    city: "Guangzhou",
    address: "Baiyun District, Guangzhou, Guangdong",
    website: null,
    industry: "Automotive Spare Parts",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-ruian-jinsheng",
    legalName: "Ruian Jinsheng Vehicle Components Co., Ltd.",
    countryId: "cn",
    city: "Ruian",
    address: "Ruian, Zhejiang",
    website: null,
    industry: "Automotive Spare Parts",
    aliases: ["RUIAN JINSHENG VEHICLE COMPONENTS"],
    taxIdentifier: null,
  },
  {
    id: "s-shandong-weite",
    legalName: "Shandong Weite Bearing Manufacturing Co., Ltd.",
    countryId: "cn",
    city: "Linqing",
    address: "Linqing, Shandong",
    website: null,
    industry: "Bearings",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-hebei-longsheng",
    legalName: "Hebei Longsheng Filtration Technology Co., Ltd.",
    countryId: "cn",
    city: "Shijiazhuang",
    address: "Shijiazhuang, Hebei",
    website: null,
    industry: "Filtration",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-qingdao-sanhe",
    legalName: "Qingdao Sanhe Packaging Machinery Co., Ltd.",
    countryId: "cn",
    city: "Qingdao",
    address: "Chengyang District, Qingdao, Shandong",
    website: null,
    industry: "Packaging Machinery",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-wuxi-jiacheng",
    legalName: "Wuxi Jiacheng Food Machinery Co., Ltd.",
    countryId: "cn",
    city: "Wuxi",
    address: "Wuxi, Jiangsu",
    website: null,
    industry: "Food Processing Machinery",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-rheinwerk",
    legalName: "Rheinwerk Fahrzeugtechnik GmbH",
    countryId: "de",
    city: "Duisburg",
    address: "Duisburg, Nordrhein-Westfalen",
    website: null,
    industry: "Automotive Spare Parts",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-nordbau",
    legalName: "Nordbau Prozesstechnik GmbH",
    countryId: "de",
    city: "Bremen",
    address: "Bremen",
    website: null,
    industry: "Food Processing Machinery",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-valtiberina",
    legalName: "Officine Meccaniche Valtiberina S.r.l.",
    countryId: "it",
    city: "Arezzo",
    address: "Arezzo, Toscana",
    website: null,
    industry: "Food Processing Machinery",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-emiliana-packaging",
    legalName: "Emiliana Packaging S.p.A.",
    countryId: "it",
    city: "Parma",
    address: "Parma, Emilia-Romagna",
    website: null,
    industry: "Food Packaging",
    aliases: [],
    taxIdentifier: null,
  },
  {
    id: "s-surat-hydrocolloids",
    legalName: "Surat Hydrocolloids Private Limited",
    countryId: "in",
    city: "Surat",
    address: "Surat, Gujarat",
    website: null,
    industry: "Food Ingredients",
    aliases: ["SURAT HYDROCOLLOIDS PVT LTD"],
    taxIdentifier: null,
  },
  {
    id: "s-conservas-levante",
    legalName: "Conservas Levante S.A.",
    countryId: "es",
    city: "Murcia",
    address: "Murcia",
    website: null,
    industry: "Food Products",
    aliases: [],
    taxIdentifier: null,
  },
];

function toEntity(seed: EntitySeed): TradeEntity {
  return {
    id: seed.id,
    legalName: seed.legalName,
    normalizedName: normalizeCompanyName(seed.legalName).normalized,
    country: COUNTRIES[seed.countryId],
    city: seed.city,
    address: seed.address,
    taxIdentifier: seed.taxIdentifier,
    website: seed.website,
    industry: seed.industry,
    aliases: seed.aliases,
    provenance: { source: MOCK_SOURCE, sourceId: seed.id, lastSyncedAt: SYNC_TIMESTAMP },
  };
}

export const BUYERS: TradeEntity[] = BUYER_SEEDS.map(toEntity);
export const SUPPLIERS: TradeEntity[] = SUPPLIER_SEEDS.map(toEntity);
export const ENTITIES: TradeEntity[] = [...BUYERS, ...SUPPLIERS];

/* ------------------------------------------------------------------ */
/* Product descriptions                                                */
/* ------------------------------------------------------------------ */
/**
 * Intentionally messy: the same physical product appears under several raw
 * descriptions so product normalization has something real to collapse.
 */
const AUTOMOTIVE_DESCRIPTIONS = [
  "Brake Chamber Brake Room Used in Brake Systems",
  "BRAKE CHAMBER T24 FOR COMMERCIAL VEHICLE",
  "Brake chamber for vehicle, spare part",
  "Brake Pad Set For Heavy Duty Truck",
  "BRAKE LINING KIT, ASSORTED",
  "Brake Disc Ventilated, OEM quality",
  "BRAKE DRUM FOR TRAILER AXLE",
  "Clutch Kit 430mm Including Clutch Disc",
  "CLUTCH COVER ASSEMBLY",
  "Shock Absorber Front Axle",
  "SHOCK ABSORBER, REAR SUSPENSION",
  "Wheel Hub Bearing Unit",
  "HUB BEARING FOR TRUCK AXLE",
  "Air Filter Element For Diesel Engine",
  "AIR CLEANER ELEMENT, PAPER TYPE",
  "Oil Filter Spin On Type",
  "Turbocharger Assembly For Diesel Engine",
  "TURBO CHARGER CARTRIDGE",
  "Leaf Spring Assembly, Parabolic",
  "Air Dryer Cartridge For Brake System",
  "AIR DRIER COMPLETE UNIT",
  "Power Steering Pump For Commercial Vehicle",
  "Rubber Bushing Set For Suspension",
  "Wheel Nut And Stud Set, Steel",
];

const FOOD_DESCRIPTIONS = [
  "Aseptic Bag 220 Litre For Tomato Paste",
  "ASEPTIC LINER, BAG IN DRUM, 1000L",
  "Tinplate Can Body 400g Food Grade",
  "EASY OPEN END 73MM TINPLATE",
  "Citric Acid Anhydrous Food Grade",
  "CITRIC ACID MONOHYDRATE 25KG BAG",
  "Pectin HM Rapid Set Food Grade",
  "Falling Film Evaporator Spare Modules",
  "EVAPORATOR TUBE BUNDLE, STAINLESS STEEL",
  "Aseptic Filler Machine Spare Parts",
  "FILLING MACHINE FOR PASTE PRODUCTS",
  "Stretch Film For Pallet Wrap 23 Micron",
  "PALLET WRAP STRETCH FILM, CLEAR",
  "Tomato Paste 28/30 Brix Cold Break",
  "TOMATO CONCENTRATE 36/38 BRIX HOT BREAK",
  "Stainless Steel Pump For Food Line",
  "Labelling Machine Spare Parts",
  "Carton Packaging Material, Printed",
];

/* ------------------------------------------------------------------ */
/* Trade relationships                                                 */
/* ------------------------------------------------------------------ */
interface RelationshipSeed {
  buyerId: string;
  supplierId: string;
  /** Number of shipments to generate for this edge. */
  shipments: number;
  descriptions: string[];
  unit: "PCS" | "SET" | "KG" | "MT" | "ROLL";
  quantityRange: [number, number];
  unitValueRange: [number, number];
  /** Share of records where the provider does not expose a value. */
  missingValueRate: number;
  missingQuantityRate: number;
}

const AUTO_PORTS_ORIGIN = ["Ningbo", "Shanghai", "Shenzhen", "Qingdao", "Hamburg", "Genoa"];
const TR_PORTS = ["Ambarlı", "Mersin", "İzmir/Aliağa", "Gemlik", "Haydarpaşa"];

/**
 * Edges are hand-authored rather than randomly wired so the graph has the
 * shape the product is meant to expose: shared suppliers across competitors,
 * one dominant source country, and a long tail of secondary origins.
 */
const RELATIONSHIPS: RelationshipSeed[] = [
  // Anadolu Aks — heavy Chinese sourcing, one German secondary supplier
  rel("c-anadolu-aks", "s-ningbo-yuanhai", 34, AUTOMOTIVE_DESCRIPTIONS.slice(0, 8), "PCS", [400, 4200], [6, 42], 0.1, 0.05),
  rel("c-anadolu-aks", "s-guangzhou-hengtai", 21, AUTOMOTIVE_DESCRIPTIONS.slice(0, 7), "SET", [120, 1600], [12, 65], 0.15, 0.1),
  rel("c-anadolu-aks", "s-shandong-weite", 12, AUTOMOTIVE_DESCRIPTIONS.slice(11, 13), "PCS", [300, 2800], [8, 30], 0.1, 0.05),
  rel("c-anadolu-aks", "s-rheinwerk", 5, AUTOMOTIVE_DESCRIPTIONS.slice(5, 10), "SET", [40, 400], [45, 180], 0.2, 0.2),

  // Marmara Fren — braking specialist, shares two suppliers with Anadolu Aks
  rel("c-marmara-fren", "s-guangzhou-hengtai", 28, AUTOMOTIVE_DESCRIPTIONS.slice(0, 7), "SET", [200, 2400], [10, 58], 0.12, 0.08),
  rel("c-marmara-fren", "s-ruian-jinsheng", 17, AUTOMOTIVE_DESCRIPTIONS.slice(0, 6), "PCS", [500, 5000], [5, 28], 0.1, 0.06),
  rel("c-marmara-fren", "s-ningbo-yuanhai", 9, AUTOMOTIVE_DESCRIPTIONS.slice(19, 22), "PCS", [150, 1200], [14, 70], 0.18, 0.12),

  // Ege Yedek — filtration heavy
  rel("c-ege-yedek", "s-hebei-longsheng", 26, AUTOMOTIVE_DESCRIPTIONS.slice(13, 16), "PCS", [800, 9000], [2, 14], 0.08, 0.04),
  rel("c-ege-yedek", "s-ningbo-yuanhai", 14, AUTOMOTIVE_DESCRIPTIONS.slice(0, 9), "PCS", [300, 3000], [6, 40], 0.12, 0.08),
  rel("c-ege-yedek", "s-shandong-weite", 7, AUTOMOTIVE_DESCRIPTIONS.slice(11, 13), "PCS", [200, 1800], [9, 33], 0.15, 0.1),

  // Toros Ağır Vasıta — trailer/axle focus
  rel("c-toros-agir", "s-ruian-jinsheng", 19, AUTOMOTIVE_DESCRIPTIONS.slice(3, 10), "SET", [80, 900], [18, 95], 0.14, 0.1),
  rel("c-toros-agir", "s-guangzhou-hengtai", 11, AUTOMOTIVE_DESCRIPTIONS.slice(0, 7), "SET", [100, 1100], [12, 60], 0.12, 0.08),
  rel("c-toros-agir", "s-rheinwerk", 4, AUTOMOTIVE_DESCRIPTIONS.slice(16, 20), "PCS", [20, 180], [80, 420], 0.25, 0.25),

  // Bosphorus Truck — broad sourcing
  rel("c-bosphorus-truck", "s-ningbo-yuanhai", 23, AUTOMOTIVE_DESCRIPTIONS.slice(0, 12), "PCS", [250, 3600], [7, 48], 0.1, 0.06),
  rel("c-bosphorus-truck", "s-hebei-longsheng", 10, AUTOMOTIVE_DESCRIPTIONS.slice(13, 16), "PCS", [600, 6000], [3, 15], 0.1, 0.05),
  rel("c-bosphorus-truck", "s-ruian-jinsheng", 8, AUTOMOTIVE_DESCRIPTIONS.slice(6, 12), "SET", [90, 800], [20, 88], 0.16, 0.12),

  // Konya Rulman — bearings
  rel("c-konya-rulman", "s-shandong-weite", 22, AUTOMOTIVE_DESCRIPTIONS.slice(11, 13), "PCS", [400, 4500], [7, 26], 0.09, 0.05),
  rel("c-konya-rulman", "s-ningbo-yuanhai", 6, AUTOMOTIVE_DESCRIPTIONS.slice(0, 6), "PCS", [200, 1600], [9, 44], 0.2, 0.15),

  // --- Food / tomato paste industry ------------------------------------
  rel("c-cukurova-salca", "s-qingdao-sanhe", 18, FOOD_DESCRIPTIONS.slice(0, 4), "PCS", [2000, 26000], [1, 9], 0.1, 0.05),
  rel("c-cukurova-salca", "s-surat-hydrocolloids", 12, FOOD_DESCRIPTIONS.slice(4, 7), "KG", [1000, 22000], [1, 12], 0.08, 0.04),
  rel("c-cukurova-salca", "s-valtiberina", 6, FOOD_DESCRIPTIONS.slice(7, 11), "SET", [1, 12], [4500, 42000], 0.22, 0.3),
  rel("c-cukurova-salca", "s-emiliana-packaging", 9, FOOD_DESCRIPTIONS.slice(11, 13), "ROLL", [80, 900], [22, 70], 0.15, 0.1),

  // Bergama Domates — shares Qingdao Sanhe and Surat with Çukurova
  rel("c-bergama-domates", "s-qingdao-sanhe", 15, FOOD_DESCRIPTIONS.slice(0, 4), "PCS", [1500, 18000], [1, 8], 0.12, 0.07),
  rel("c-bergama-domates", "s-wuxi-jiacheng", 11, FOOD_DESCRIPTIONS.slice(7, 12), "SET", [1, 9], [3200, 28000], 0.2, 0.28),
  rel("c-bergama-domates", "s-surat-hydrocolloids", 7, FOOD_DESCRIPTIONS.slice(4, 7), "KG", [800, 14000], [1, 11], 0.1, 0.06),

  // Trakya Konserve
  rel("c-trakya-konserve", "s-qingdao-sanhe", 13, FOOD_DESCRIPTIONS.slice(2, 6), "PCS", [1800, 21000], [1, 7], 0.11, 0.06),
  rel("c-trakya-konserve", "s-nordbau", 5, FOOD_DESCRIPTIONS.slice(7, 11), "SET", [1, 6], [6800, 55000], 0.24, 0.32),
  rel("c-trakya-konserve", "s-conservas-levante", 6, FOOD_DESCRIPTIONS.slice(13, 15), "MT", [18, 240], [620, 1150], 0.14, 0.08),

  // Menderes Tarım
  rel("c-menderes-tarim", "s-wuxi-jiacheng", 14, FOOD_DESCRIPTIONS.slice(7, 12), "SET", [1, 10], [2800, 24000], 0.19, 0.26),
  rel("c-menderes-tarim", "s-surat-hydrocolloids", 9, FOOD_DESCRIPTIONS.slice(4, 7), "KG", [900, 16000], [1, 10], 0.09, 0.05),
  rel("c-menderes-tarim", "s-valtiberina", 4, FOOD_DESCRIPTIONS.slice(7, 11), "SET", [1, 5], [5200, 38000], 0.25, 0.35),

  // Karadeniz Ambalaj — packaging only
  rel("c-karadeniz-ambalaj", "s-emiliana-packaging", 16, FOOD_DESCRIPTIONS.slice(11, 13), "ROLL", [120, 1400], [20, 68], 0.13, 0.09),
  rel("c-karadeniz-ambalaj", "s-qingdao-sanhe", 12, FOOD_DESCRIPTIONS.slice(0, 4), "PCS", [2500, 30000], [1, 6], 0.1, 0.05),
  rel("c-karadeniz-ambalaj", "s-wuxi-jiacheng", 5, FOOD_DESCRIPTIONS.slice(15, 18), "SET", [1, 8], [1800, 16000], 0.22, 0.3),
];

function rel(
  buyerId: string,
  supplierId: string,
  shipments: number,
  descriptions: string[],
  unit: RelationshipSeed["unit"],
  quantityRange: [number, number],
  unitValueRange: [number, number],
  missingValueRate: number,
  missingQuantityRate: number,
): RelationshipSeed {
  return {
    buyerId,
    supplierId,
    shipments,
    descriptions,
    unit,
    quantityRange,
    unitValueRange,
    missingValueRate,
    missingQuantityRate,
  };
}

/* ------------------------------------------------------------------ */
/* Shipment generation                                                 */
/* ------------------------------------------------------------------ */
const WINDOW_START = Date.UTC(2024, 8, 1);
const WINDOW_END = Date.UTC(2026, 7, 31);

const entityById = new Map(ENTITIES.map((entity) => [entity.id, entity]));

function buildShipments(): Shipment[] {
  const shipments: Shipment[] = [];
  let counter = 0;

  for (const edge of RELATIONSHIPS) {
    const buyer = entityById.get(edge.buyerId);
    const supplier = entityById.get(edge.supplierId);
    if (!buyer || !supplier) continue;

    for (let i = 0; i < edge.shipments; i += 1) {
      counter += 1;
      const description = pick(edge.descriptions);
      const classified = classifyProduct(description);

      const hasQuantity = rand() >= edge.missingQuantityRate;
      const quantity = hasQuantity
        ? Math.round(between(edge.quantityRange[0], edge.quantityRange[1]))
        : null;

      const hasValue = rand() >= edge.missingValueRate;
      const declaredValue =
        hasValue && quantity !== null
          ? Math.round(quantity * between(edge.unitValueRange[0], edge.unitValueRange[1]) * 100) / 100
          : hasValue
            ? Math.round(between(4000, 90000) * 100) / 100
            : null;

      const timestamp = Math.floor(between(WINDOW_START, WINDOW_END));
      const shipmentDate = new Date(timestamp).toISOString().slice(0, 10);

      // Ports are frequently blank in customs feeds; reflect that honestly.
      const hasPorts = rand() > 0.22;

      shipments.push({
        id: `sh-${String(counter).padStart(5, "0")}`,
        shipmentDate,
        buyer: { id: buyer.id, legalName: buyer.legalName, countryId: buyer.country.id },
        supplier: { id: supplier.id, legalName: supplier.legalName, countryId: supplier.country.id },
        originCountry: supplier.country,
        destinationCountry: buyer.country,
        quantity,
        quantityUnit: quantity === null ? null : edge.unit,
        declaredValue,
        currency: declaredValue === null ? null : "USD",
        productDescription: description,
        normalizedProduct: classified.label,
        hsCode: classified.hsCode,
        portOfOrigin: hasPorts ? pick(AUTO_PORTS_ORIGIN) : null,
        portOfDestination: hasPorts ? pick(TR_PORTS) : null,
        provenance: {
          source: MOCK_SOURCE,
          sourceId: `mock-${String(counter).padStart(5, "0")}`,
          lastSyncedAt: SYNC_TIMESTAMP,
        },
      });
    }
  }

  return shipments.sort((a, b) => (a.shipmentDate ?? "").localeCompare(b.shipmentDate ?? ""));
}

export const SHIPMENTS: Shipment[] = buildShipments();

export const DATASET_META = {
  source: MOCK_SOURCE,
  lastSyncedAt: SYNC_TIMESTAMP,
  dateRange: {
    from: SHIPMENTS[0]?.shipmentDate ?? "2024-09-01",
    to: SHIPMENTS[SHIPMENTS.length - 1]?.shipmentDate ?? "2026-08-31",
  },
} as const;

export function findEntity(id: string): TradeEntity | null {
  return entityById.get(id) ?? null;
}
