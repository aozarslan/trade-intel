import "server-only";

import { ProviderError } from "@/lib/trade-data/errors";
import {
  providerFetch,
  providerTimeoutMs,
  type ProviderHttpOptions,
  type ProviderRequest,
} from "@/lib/trade-data/http";
import { NO_CAPABILITIES, type ProviderDescriptor } from "@/lib/trade-data/provider";
import type { CoverageInfo, ProviderCapabilities } from "@/lib/trade-data/types";
import { UnmappedTradeDataProvider } from "../base-adapter";

/**
 * Volza adapter.
 *
 * WHAT IS REAL HERE
 * Everything in this file is taken from Volza's published API documentation at
 * https://docs.volza.com — base URL, Bearer authentication, the documented
 * error codes, the four-block response envelope, and the endpoint paths in
 * `VOLZA_ENDPOINTS` that the docs state explicitly.
 *
 * WHAT IS DELIBERATELY ABSENT
 * Per-endpoint request parameters and response field names. The docs describe
 * the envelope and the endpoints, but the exact field names inside
 * `api_records` must be confirmed against a real response before anything is
 * mapped. Guessing them would produce plausible, wrong trade data — the one
 * outcome this codebase exists to prevent.
 *
 * Consequently `capabilities()` is all-false and every operation inherits
 * `not_supported` from the base class. See docs/PROVIDER_INTEGRATION.md for
 * the checklist that turns each of those into a mapped, tested operation, and
 * docs/PROVIDER_COMPARISON.md for what still needs confirming.
 */

/** Confirmed from https://docs.volza.com/docs/api/getting-started. */
export const VOLZA_BASE_URL = "https://backend.volza.com";

/**
 * Endpoint paths stated in the published documentation.
 *
 * Listed here so the integration work has a verified starting point — NOT
 * called anywhere yet, because a path alone is not enough to map a response.
 */
export const VOLZA_ENDPOINTS = {
  /** GET, documented as requiring no authentication. */
  countryList: "/api/v1/countries/list",
  /** GET. Documented operators: contains, equals, startswith. Paginated. */
  companySearch: "/api/v1/companies/search",
  /** POST with a JSON body. Documented example uses hsn_code/start_date/end_date. */
  globalShipments: "/api/v1/global-shipments",
} as const;

/**
 * Documented response envelope. Every trade API is stated to return these four
 * blocks. The contents of `api_records` are provider- and endpoint-specific
 * and are NOT modelled until a real payload is available.
 */
export const VOLZA_RESPONSE_BLOCKS = [
  "api_request_details",
  "api_summary",
  "api_records",
  "api_pagination",
] as const;

/**
 * Documented billing model: charged per search (even when zero results) and
 * per record returned. This is why the caching layer exists.
 */
export const VOLZA_BILLING_MODEL = "per search + per record" as const;

export class VolzaTradeDataProvider extends UnmappedTradeDataProvider {
  readonly id = "volza";
  readonly label = "Volza";

  protected readonly unsupportedReason =
    "endpoint response mapping is not implemented; field names must be confirmed against a real Volza payload first";

  private readonly http: ProviderHttpOptions;

  constructor(config: { apiKey: string; baseUrl?: string; timeoutMs?: number }) {
    super();
    this.http = {
      provider: "volza",
      baseUrl: config.baseUrl ?? VOLZA_BASE_URL,
      timeoutMs: config.timeoutMs ?? providerTimeoutMs(),
      // Documented scheme: Authorization: Bearer <API_KEY>.
      headers: { authorization: `Bearer ${config.apiKey}` },
    };
  }

  /** Reads env on the server only. Throws `not_configured` when unset. */
  static fromEnv(): VolzaTradeDataProvider {
    const apiKey = process.env.VOLZA_API_KEY;
    if (!apiKey) throw ProviderError.notConfigured("volza", ["VOLZA_API_KEY"]);
    return new VolzaTradeDataProvider({
      apiKey,
      baseUrl: process.env.VOLZA_API_BASE_URL || VOLZA_BASE_URL,
      timeoutMs: providerTimeoutMs(),
    });
  }

  capabilities(): ProviderCapabilities {
    // Every flag stays false until the matching operation is mapped and
    // covered by a fixture test. Flip one flag per completed operation.
    return VOLZA_CAPABILITIES;
  }

  async coverage(): Promise<CoverageInfo> {
    return {
      source: this.id,
      sourceLabel: this.label,
      // Populated from the provider once a coverage/summary endpoint is mapped.
      lastSyncedAt: null,
      dateRange: null,
      limitations: [
        "Endpoint response mapping is not implemented yet; no Volza data is served.",
        "Coverage, field availability and history depth depend on the subscribed plan.",
        "Billing is per search and per record, including searches that return nothing.",
      ],
      isDemoData: false,
    };
  }

  /** Shared transport for future overrides. Unused until mapping begins. */
  protected request<T>(request: ProviderRequest): Promise<T> {
    return providerFetch<T>(this.http, request);
  }
}

export const VOLZA_CAPABILITIES: ProviderCapabilities = {
  ...NO_CAPABILITIES,
  operations: { ...NO_CAPABILITIES.operations },
  fields: { ...NO_CAPABILITIES.fields },
};

export const volzaProviderDescriptor: ProviderDescriptor = {
  id: "volza",
  label: "Volza",
  isDemo: false,
  credentials: [
    {
      envVar: "VOLZA_API_KEY",
      required: true,
      description: "Bearer token generated in the Volza dashboard under Settings → API Keys.",
    },
    {
      envVar: "VOLZA_API_BASE_URL",
      required: false,
      description: `Override for the documented base URL (${VOLZA_BASE_URL}).`,
    },
  ],
  capabilities: VOLZA_CAPABILITIES,
  notes: [
    "Transport, Bearer authentication and HTTP error mapping are implemented.",
    "No operation is mapped yet: response field names inside api_records need confirmation against a real payload.",
    "Documented endpoints are recorded in VOLZA_ENDPOINTS for the integration work.",
  ],
  documentationUrl: "https://docs.volza.com/",
  create: () => VolzaTradeDataProvider.fromEnv(),
};
