/**
 * Run a provider call and capture failure as a value.
 *
 * Pages need to render an honest error state when a provider fails, but JSX
 * must not be constructed inside a try/catch — React renders lazily, so a
 * render-time throw would escape the catch anyway. Fetching returns a result
 * object; rendering then branches on it.
 */
export type Attempt<T> = { ok: true; data: T } | { ok: false; error: unknown };

export async function attempt<T>(run: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (error) {
    return { ok: false, error };
  }
}
