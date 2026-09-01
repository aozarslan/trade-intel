import Link from "next/link";
import { formatCount, formatDateTime } from "@/lib/format";
import { attempt } from "@/lib/attempt";
import { isSupabaseConfigured } from "@/lib/env";
import { configuredProviderId, tryGetTradeDataProvider } from "@/lib/trade-data";
import { usageTotals } from "@/lib/trade-data/usage";
import { DataSourceFooter, ProviderErrorState } from "@/components/trade/data-source";
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  Table,
  Td,
  Th,
  Value,
} from "@/components/ui/primitives";

export const metadata = { title: "Settings" };

/**
 * Internal operations view: which provider is active, what it can answer, and
 * how much of it has been consumed. Provider usage matters because commercial
 * trade APIs bill per search and per record.
 */
export default async function SettingsPage() {
  const resolved = tryGetTradeDataProvider();
  if (!resolved.ok) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader title="Settings" />
        <ProviderErrorState error={resolved.error} />
      </div>
    );
  }
  const provider = resolved.data;
  const capabilities = provider.capabilities();
  const usage = usageTotals();

  const loaded = await attempt(() => provider.coverage());
  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader title="Settings" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }
  const coverage = loaded.data;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow="Configuration"
        title="Settings"
        description="Runtime configuration and provider usage. API keys are read server-side only and are never sent to the browser."
        action={
          <Link
            href="/settings/diagnostics"
            className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            Provider diagnostics
          </Link>
        }
      />

      <Card className="mb-4">
        <CardHeader title="Trade data provider" description="Set with TRADE_DATA_PROVIDER." />
        <dl className="grid gap-x-6 gap-y-3 text-xs sm:grid-cols-3">
          <Item label="Active provider" value={configuredProviderId()} />
          <Item label="Label" value={provider.label} />
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Mode</dt>
            <dd className="mt-0.5">
              {provider.isDemo ? (
                <Badge tone="warning">Demo — synthetic data</Badge>
              ) : (
                <Badge tone="positive">Live provider</Badge>
              )}
            </dd>
          </div>
          <Item label="Last synchronized" value={formatDateTime(coverage.lastSyncedAt)} />
          <Item
            label="Coverage"
            value={coverage.dateRange ? `${coverage.dateRange.from} → ${coverage.dateRange.to}` : "N/A"}
          />
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">Database</dt>
            <dd className="mt-0.5">
              {isSupabaseConfigured ? (
                <Badge tone="positive">Supabase configured</Badge>
              ) : (
                <Badge>Not configured — local mode</Badge>
              )}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="mb-4">
        <CardHeader
          title="Provider capabilities"
          description="What the active provider can answer, and which fields it discloses. Unsupported operations render an explicit empty state rather than a fabricated result."
          action={
            <Link href="/settings/diagnostics" className="text-xs font-medium text-accent hover:underline">
              All providers
            </Link>
          }
        />
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
          Operations
        </h3>
        <CapabilityList entries={Object.entries(capabilities.operations)} />
        <h3 className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
          Field availability
        </h3>
        <CapabilityList entries={Object.entries(capabilities.fields)} />
      </Card>

      <Card>
        <CardHeader
          title="Provider usage"
          description="Requests made in this server process. Cache hits cost no upstream request."
        />
        {usage.length === 0 ? (
          <EmptyState
            title="No provider requests recorded yet."
            description="Usage accrues as pages fetch data. Durable accounting lives in the data_syncs table."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Provider</Th>
                <Th align="right">Upstream requests</Th>
                <Th align="right">Records</Th>
                <Th align="right">Cache hits</Th>
                <Th align="right">Errors</Th>
                <Th align="right">Avg duration</Th>
                <Th align="right">Estimated cost</Th>
              </tr>
            </thead>
            <tbody>
              {usage.map((row) => (
                <tr key={row.provider}>
                  <Td className="font-medium">{row.provider}</Td>
                  <Td align="right" numeric>
                    {formatCount(row.requests)}
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(row.records)}
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(row.cacheHits)}
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(row.errors)}
                  </Td>
                  <Td align="right" numeric>
                    <Value>
                      {row.averageDurationMs === null ? "N/A" : `${row.averageDurationMs} ms`}
                    </Value>
                  </Td>
                  <Td align="right" numeric>
                    <Value>{row.costEstimate === null ? "N/A" : formatCount(row.costEstimate)}</Value>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <DataSourceFooter coverage={coverage} />
    </div>
  );
}

function CapabilityList({ entries }: { entries: [string, boolean][] }) {
  return (
    <ul className="grid gap-1.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([key, enabled]) => (
        <li
          key={key}
          className="flex items-center justify-between gap-2 rounded border border-border px-2.5 py-1.5"
        >
          <span className="font-mono text-[11px] text-ink-muted">{key}</span>
          {enabled ? <Badge tone="positive">yes</Badge> : <Badge>no</Badge>}
        </li>
      ))}
    </ul>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">{label}</dt>
      <dd className="mt-0.5 font-medium text-ink">{value}</dd>
    </div>
  );
}
