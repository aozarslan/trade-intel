import "server-only";

import { ProviderError } from "@/lib/trade-data/errors";
import { providerFetch, type ProviderHttpOptions, type ProviderRequest } from "@/lib/trade-data/http";
import type { CoverageInfo } from "@/lib/trade-data/types";
import { UnmappedTradeDataProvider } from "../base-adapter";

/**
 * TradeAtlas adapter. Same contract as the Volza adapter: transport and auth
 * are wired, response mapping is deliberately absent until it can be verified
 * against real payloads. See docs/PROVIDER_INTEGRATION.md.
 */
export class TradeAtlasTradeDataProvider extends UnmappedTradeDataProvider {
  readonly id = "tradeatlas";
  readonly label = "TradeAtlas";

  private readonly http: ProviderHttpOptions;

  constructor(config: { apiKey: string; apiSecret: string; baseUrl: string; timeoutMs?: number }) {
    super();
    this.http = {
      provider: "tradeatlas",
      baseUrl: config.baseUrl,
      timeoutMs: config.timeoutMs,
      headers: {
        "x-api-key": config.apiKey,
        "x-api-secret": config.apiSecret,
      },
    };
  }

  static fromEnv(): TradeAtlasTradeDataProvider {
    const apiKey = process.env.TRADEATLAS_API_KEY;
    const apiSecret = process.env.TRADEATLAS_API_SECRET;
    const missing = [
      !apiKey ? "TRADEATLAS_API_KEY" : null,
      !apiSecret ? "TRADEATLAS_API_SECRET" : null,
    ].filter((value): value is string => value !== null);
    if (missing.length > 0) throw ProviderError.notConfigured("tradeatlas", missing);

    return new TradeAtlasTradeDataProvider({
      apiKey: apiKey as string,
      apiSecret: apiSecret as string,
      baseUrl: process.env.TRADEATLAS_API_BASE_URL ?? "https://api.tradeatlas.com/",
      timeoutMs: Number(process.env.TRADE_DATA_TIMEOUT_MS ?? 20000),
    });
  }

  async coverage(): Promise<CoverageInfo> {
    return {
      source: this.id,
      sourceLabel: this.label,
      lastSyncedAt: null,
      dateRange: null,
      limitations: [
        "Endpoint response mapping is not implemented yet; no TradeAtlas data is served.",
        "Field availability differs per market; several markets expose no supplier-level records.",
      ],
      isDemoData: false,
    };
  }

  protected request<T>(request: ProviderRequest): Promise<T> {
    return providerFetch<T>(this.http, request);
  }
}
