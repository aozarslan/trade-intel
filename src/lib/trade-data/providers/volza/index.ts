import "server-only";

import { ProviderError } from "@/lib/trade-data/errors";
import { providerFetch, type ProviderHttpOptions, type ProviderRequest } from "@/lib/trade-data/http";
import type { CoverageInfo } from "@/lib/trade-data/types";
import { UnmappedTradeDataProvider } from "../base-adapter";

/**
 * Volza adapter — credentials, transport and error mapping are wired; the
 * per-endpoint response mapping is NOT.
 *
 * Nothing here guesses Volza's payload shapes. Until each operation is mapped
 * against the contract in the account's own API documentation and covered by a
 * fixture test, it inherits the `not_supported` behaviour from the base class,
 * so the UI shows "not exposed by this provider" instead of invented figures.
 *
 * To implement an operation:
 *   1. Capture a real response for the endpoint into tests/fixtures/volza/.
 *   2. Write a Zod schema for that payload in ./schema.ts.
 *   3. Override the method here: request -> parse -> map to domain types.
 *   4. Flip the matching flag in `capabilities()`.
 * The checklist lives in docs/PROVIDER_INTEGRATION.md.
 */
export class VolzaTradeDataProvider extends UnmappedTradeDataProvider {
  readonly id = "volza";
  readonly label = "Volza";

  private readonly http: ProviderHttpOptions;

  constructor(config: { apiKey: string; baseUrl: string; timeoutMs?: number }) {
    super();
    this.http = {
      provider: "volza",
      baseUrl: config.baseUrl,
      timeoutMs: config.timeoutMs,
      headers: { authorization: `Bearer ${config.apiKey}` },
    };
  }

  /** Reads env on the server only. Throws `not_configured` when unset. */
  static fromEnv(): VolzaTradeDataProvider {
    const apiKey = process.env.VOLZA_API_KEY;
    if (!apiKey) throw ProviderError.notConfigured("volza", ["VOLZA_API_KEY"]);
    return new VolzaTradeDataProvider({
      apiKey,
      baseUrl: process.env.VOLZA_API_BASE_URL ?? "https://api.volza.com/",
      timeoutMs: Number(process.env.TRADE_DATA_TIMEOUT_MS ?? 20000),
    });
  }

  async coverage(): Promise<CoverageInfo> {
    return {
      source: this.id,
      sourceLabel: this.label,
      // Populated from the provider once a coverage endpoint is mapped.
      lastSyncedAt: null,
      dateRange: null,
      limitations: [
        "Endpoint response mapping is not implemented yet; no Volza data is served.",
        "Coverage, field availability and history depth depend on the subscribed plan.",
      ],
      isDemoData: false,
    };
  }

  /** Shared transport for future overrides. */
  protected request<T>(request: ProviderRequest): Promise<T> {
    return providerFetch<T>(this.http, request);
  }
}
