import { AlertTriangle, Database, Info } from "lucide-react";
import { describeProviderError } from "@/lib/trade-data/errors";
import { formatDateTime } from "@/lib/format";
import type { CoverageInfo } from "@/lib/trade-data/types";
import { Badge } from "@/components/ui/primitives";

/**
 * Persistent, unmissable marker that the figures on screen are synthetic.
 * Rendered whenever the active provider reports `isDemo`.
 */
export function DemoBanner({ sourceLabel }: { sourceLabel: string }) {
  return (
    <div className="flex items-center gap-2 border-b border-demo/40 bg-demo/12 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-demo">
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      <span>Demo data — not live trade data</span>
      <span className="font-normal normal-case tracking-normal text-ink-muted">
        Every company, supplier, quantity and value below is synthetic ({sourceLabel}).
      </span>
    </div>
  );
}

/**
 * Data-source transparency block. Required on every page that renders trade
 * data: the product presents provider data, it does not own customs records.
 */
export function DataSourceFooter({ coverage }: { coverage: CoverageInfo }) {
  return (
    <footer className="mt-6 rounded-lg border border-border bg-surface-muted/60 px-4 py-3 text-xs text-ink-muted">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <Database className="size-3.5" aria-hidden />
          Data source: {coverage.sourceLabel}
        </span>
        <span>
          Last synchronized: <span className="numeric">{formatDateTime(coverage.lastSyncedAt)}</span>
        </span>
        <span>
          Coverage:{" "}
          <span className="numeric">
            {coverage.dateRange ? `${coverage.dateRange.from} → ${coverage.dateRange.to}` : "N/A"}
          </span>
        </span>
        {coverage.isDemoData ? <Badge tone="warning">Synthetic</Badge> : null}
      </div>
      {coverage.limitations.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-ink-faint">
          {coverage.limitations.map((limitation) => (
            <li key={limitation} className="flex gap-1.5">
              <Info className="mt-0.5 size-3 shrink-0" aria-hidden />
              <span>{limitation}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-ink-faint">
        Figures are aggregated from provider records. Fields the provider does not expose are shown
        as N/A and are never filled with estimates.
      </p>
    </footer>
  );
}

/**
 * Honest failure state. Renders what went wrong and shows nothing else —
 * a provider outage must never degrade into fallback numbers.
 */
export function ProviderErrorState({ error }: { error: unknown }) {
  const { title, detail, code } = describeProviderError(error);
  return (
    <div className="rounded-lg border border-danger/30 bg-danger/8 px-5 py-6">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
        <div>
          <p className="text-sm font-semibold text-ink">{title}</p>
          <p className="mt-1 max-w-xl text-xs text-ink-muted">{detail}</p>
          <p className="mt-2 font-mono text-[11px] text-ink-faint">provider_error: {code}</p>
        </div>
      </div>
    </div>
  );
}
