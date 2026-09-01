import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-operation transport context.
 *
 * The caching wrapper knows the domain operation and its timing; only the
 * fetch layer knows the HTTP status code. Rather than leaking HTTP details
 * up through every adapter signature, the wrapper opens a context that
 * `providerFetch` writes into.
 *
 * AsyncLocalStorage rather than a module-level variable: several provider
 * calls run concurrently on one server (a page issues them with
 * `Promise.all`), and a shared mutable global would attribute one request's
 * status code to another.
 *
 * The context deliberately has no field for headers, credentials or bodies.
 */
export interface ProviderCallContext {
  provider: string;
  operation: string;
  /** Set by the transport layer when a response is received. */
  statusCode: number | null;
}

const storage = new AsyncLocalStorage<ProviderCallContext>();

export function runInProviderCallContext<T>(
  context: ProviderCallContext,
  run: () => Promise<T>,
): Promise<T> {
  return storage.run(context, run);
}

export function currentProviderCallContext(): ProviderCallContext | undefined {
  return storage.getStore();
}

/** Called by the transport layer; a no-op outside a provider call. */
export function reportTransportStatus(statusCode: number): void {
  const context = storage.getStore();
  if (context) context.statusCode = statusCode;
}
