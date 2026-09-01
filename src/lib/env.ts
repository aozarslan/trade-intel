import { z } from "zod";

/**
 * Environment contract.
 *
 * Supabase is optional so the application boots and the whole UI is usable
 * against the mock provider with no external accounts. When the Supabase vars
 * are absent the app runs unauthenticated in local mode; when they are present
 * auth is enforced. `isSupabaseConfigured` is the single check for that.
 */

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default("Trade Intelligence"),
});

const serverSchema = z.object({
  TRADE_DATA_PROVIDER: z.enum(["mock", "volza", "tradeatlas"]).default("mock"),
  TRADE_DATA_CACHE_TTL_MS: z.coerce.number().int().positive().optional(),
  TRADE_PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  TRADE_DATA_COST_PER_RECORD: z.coerce.number().nonnegative().optional(),
  /**
   * Raw provider response capture, for adapter development only. Off by
   * default; never enable it casually in production. See lib/trade-data/debug.ts.
   */
  TRADE_PROVIDER_DEBUG: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  VOLZA_API_KEY: z.string().min(1).optional(),
  VOLZA_API_BASE_URL: z.string().url().optional(),
  TRADEATLAS_API_KEY: z.string().min(1).optional(),
  // No TRADEATLAS_API_SECRET: TradeAtlas publishes no auth contract, so
  // assuming a key/secret pair would be inventing provider behaviour.
  TRADEATLAS_API_BASE_URL: z.string().url().optional(),
});

// Next.js inlines NEXT_PUBLIC_* only when referenced statically, so these are
// spelled out rather than read off a dynamic key.
export const publicEnv = publicSchema.parse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
});

let cachedServerEnv: z.infer<typeof serverSchema> | null = null;

export function serverEnv(): z.infer<typeof serverSchema> {
  if (!cachedServerEnv) {
    const parsed = serverSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
      throw new Error(`Invalid server environment:\n${issues.join("\n")}`);
    }
    cachedServerEnv = parsed.data;
  }
  return cachedServerEnv;
}

export const isSupabaseConfigured =
  Boolean(publicEnv.NEXT_PUBLIC_SUPABASE_URL) && Boolean(publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY);
