import "server-only";

import { ProviderError } from "@/lib/trade-data/errors";
import { providerTimeoutMs, type ProviderHttpOptions } from "@/lib/trade-data/http";
import { NO_CAPABILITIES, type ProviderDescriptor } from "@/lib/trade-data/provider";
import type { CoverageInfo, ProviderCapabilities } from "@/lib/trade-data/types";
import { UnmappedTradeDataProvider } from "../base-adapter";

/**
 * TradeAtlas adapter.
 *
 * IMPORTANT — WHAT IS NOT KNOWN
 * TradeAtlas does not publish public API documentation. As of this writing no
 * base URL, authentication scheme, endpoint path, parameter or response shape
 * is confirmable from an official source; the vendor directs integrators to
 * request technical documentation directly.
 *
 * This adapter therefore does NOT construct an HTTP client. An earlier draft
 * assumed an `x-api-key` / `x-api-secret` header pair; that was invented, and
 * inventing an auth scheme is the same class of error as inventing a response
 * field — it produces code that looks integrated and cannot work.
 *
 * What is real here: credential presence checking, capability reporting,
 * health status, and honest `not_supported` failures. Everything else waits
 * for the vendor's documentation. See docs/PROVIDER_COMPARISON.md for the
 * exact list of questions to send them.
 */
export class TradeAtlasTradeDataProvider extends UnmappedTradeDataProvider {
  readonly id = "tradeatlas";
  readonly label = "TradeAtlas";

  protected readonly unsupportedReason =
    "TradeAtlas publishes no public API contract; endpoints, authentication and response shapes must be supplied by the vendor before anything can be mapped";

  /**
   * Held rather than used. The base URL is intentionally not defaulted: there
   * is no documented value to default to, and a plausible-looking guess would
   * be worse than an absent one.
   */
  private readonly http: Pick<ProviderHttpOptions, "provider" | "timeoutMs"> & {
    baseUrl: string | null;
  };

  constructor(config: { apiKey: string; baseUrl?: string | null; timeoutMs?: number }) {
    super();
    this.http = {
      provider: "tradeatlas",
      baseUrl: config.baseUrl ?? null,
      timeoutMs: config.timeoutMs ?? providerTimeoutMs(),
    };
  }

  static fromEnv(): TradeAtlasTradeDataProvider {
    const apiKey = process.env.TRADEATLAS_API_KEY;
    if (!apiKey) throw ProviderError.notConfigured("tradeatlas", ["TRADEATLAS_API_KEY"]);
    return new TradeAtlasTradeDataProvider({
      apiKey,
      baseUrl: process.env.TRADEATLAS_API_BASE_URL || null,
      timeoutMs: providerTimeoutMs(),
    });
  }

  capabilities(): ProviderCapabilities {
    return TRADEATLAS_CAPABILITIES;
  }

  /** True once the vendor's base URL is supplied. Surfaced in diagnostics. */
  get hasBaseUrl(): boolean {
    return this.http.baseUrl !== null;
  }

  async coverage(): Promise<CoverageInfo> {
    return {
      source: this.id,
      sourceLabel: this.label,
      lastSyncedAt: null,
      dateRange: null,
      limitations: [
        "No public API contract is available; no TradeAtlas data is served.",
        "Endpoints, authentication scheme and response shapes require vendor confirmation.",
        "Field availability is reported to differ per market.",
      ],
      isDemoData: false,
    };
  }
}

export const TRADEATLAS_CAPABILITIES: ProviderCapabilities = {
  ...NO_CAPABILITIES,
  operations: { ...NO_CAPABILITIES.operations },
  fields: { ...NO_CAPABILITIES.fields },
};

export const tradeAtlasProviderDescriptor: ProviderDescriptor = {
  id: "tradeatlas",
  label: "TradeAtlas",
  isDemo: false,
  credentials: [
    {
      envVar: "TRADEATLAS_API_KEY",
      required: true,
      description:
        "Vendor-issued API key. The header or parameter it belongs in is not publicly documented.",
    },
    {
      envVar: "TRADEATLAS_API_BASE_URL",
      required: false,
      description: "Vendor-supplied base URL. No documented default exists, so none is assumed.",
    },
  ],
  capabilities: TRADEATLAS_CAPABILITIES,
  notes: [
    "No public API documentation. Base URL, authentication scheme and endpoints are all unconfirmed.",
    "No HTTP client is constructed: an invented auth scheme would be as wrong as an invented response field.",
    "Blocked pending vendor documentation — see docs/PROVIDER_COMPARISON.md.",
  ],
  documentationUrl: null,
  create: () => TradeAtlasTradeDataProvider.fromEnv(),
};
