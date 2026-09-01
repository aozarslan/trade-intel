import { CheckCircle2, CircleSlash, Eye, MinusCircle, XCircle } from "lucide-react";
import Link from "next/link";
import { attempt } from "@/lib/attempt";
import { formatCount, formatDateTime } from "@/lib/format";
import {
  configuredProviderId,
  getAllProviderStatuses,
  type ProviderCapabilities,
  type ProviderStatus,
} from "@/lib/trade-data";
import { isProviderDebugEnabled, isProviderDebugRiskyHere, rawResponseCaptures } from "@/lib/trade-data/debug";
import { recentRequests } from "@/lib/trade-data/usage";
import { ProviderErrorState } from "@/components/trade/data-source";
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

export const metadata = { title: "Provider diagnostics" };
// Health reflects this process's live state, so it is never prerendered.
export const dynamic = "force-dynamic";

/**
 * Operator diagnostics: which providers exist, whether each is configured,
 * what it can answer, and what it has actually done.
 *
 * Nothing here can leak a secret: credentials are reported by environment
 * variable NAME with a present/absent flag, and the request log has no field
 * that could hold a key, header or payload.
 */
export default async function DiagnosticsPage() {
  const loaded = await attempt(() => getAllProviderStatuses());
  if (!loaded.ok) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Provider diagnostics" />
        <ProviderErrorState error={loaded.error} />
      </div>
    );
  }

  const statuses = loaded.data;
  const activeId = attempt2(() => configuredProviderId());
  const requests = recentRequests(40);
  const captures = rawResponseCaptures();

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Diagnostics"
        title="Provider status"
        description="Configuration, capabilities and request history for every registered trade-data provider. Credentials are reported by name only — no secret value is ever read into this page."
        action={
          <Link href="/settings" className="text-xs font-medium text-accent hover:underline">
            Back to settings
          </Link>
        }
      />

      {isProviderDebugRiskyHere() ? (
        <div className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-ink">
          <p className="font-semibold">Raw response capture is enabled in a production build.</p>
          <p className="mt-0.5 text-ink-muted">
            TRADE_PROVIDER_DEBUG=true keeps redacted provider payloads in memory. Turn it off unless
            you are actively mapping an adapter.
          </p>
        </div>
      ) : null}

      <div className="mb-5 space-y-4">
        {statuses.map((status) => (
          <ProviderCard key={status.id} status={status} isActive={status.id === activeId} />
        ))}
      </div>

      <Card className="mb-4">
        <CardHeader
          title="Recent provider requests"
          description="Newest first. Operation names, never URLs — a URL can carry a credential as a query parameter."
        />
        {requests.length === 0 ? (
          <EmptyState
            title="No provider requests recorded yet."
            description="Entries accrue as pages fetch data. Durable accounting belongs in the data_syncs table."
          />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Timestamp</Th>
                <Th>Provider</Th>
                <Th>Operation</Th>
                <Th align="right">Duration</Th>
                <Th align="right">Status</Th>
                <Th align="right">Records</Th>
                <Th>Cache</Th>
                <Th>Result</Th>
              </tr>
            </thead>
            <tbody>
              {requests.map((entry, index) => (
                <tr key={`${entry.timestamp}-${index}`} className="hover:bg-surface-muted/60">
                  <Td numeric className="whitespace-nowrap">
                    {formatDateTime(entry.timestamp)}
                  </Td>
                  <Td>{entry.provider}</Td>
                  <Td className="font-mono text-[11px]">{entry.operation}</Td>
                  <Td align="right" numeric>
                    {entry.durationMs} ms
                  </Td>
                  <Td align="right" numeric>
                    <Value>{entry.statusCode === null ? "N/A" : String(entry.statusCode)}</Value>
                  </Td>
                  <Td align="right" numeric>
                    {formatCount(entry.recordsReturned)}
                  </Td>
                  <Td>{entry.cacheHit ? <Badge tone="accent">hit</Badge> : <Badge>miss</Badge>}</Td>
                  <Td>
                    {entry.success ? (
                      <Badge tone="positive">ok</Badge>
                    ) : (
                      <Badge tone="danger">{entry.errorCode ?? "error"}</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Raw response capture"
          description="Adapter-development aid. Off unless TRADE_PROVIDER_DEBUG=true; bodies are redacted and request headers are never captured."
          action={
            isProviderDebugEnabled() ? (
              <Badge tone="warning">enabled</Badge>
            ) : (
              <Badge>disabled</Badge>
            )
          }
        />
        {!isProviderDebugEnabled() ? (
          <EmptyState
            title="Raw response capture is off."
            description="Set TRADE_PROVIDER_DEBUG=true in development to keep the last redacted provider payloads in memory while mapping an adapter."
          />
        ) : captures.length === 0 ? (
          <EmptyState
            title="No responses captured yet."
            description="Captures appear once a provider returns an HTTP payload. The mock provider makes no HTTP calls."
          />
        ) : (
          <ul className="space-y-3">
            {captures.map((capture, index) => (
              <li key={`${capture.timestamp}-${index}`} className="rounded border border-border">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-surface-muted/60 px-3 py-2 text-[11px]">
                  <Eye className="size-3 text-ink-faint" aria-hidden />
                  <span className="font-medium">{capture.provider}</span>
                  <span className="font-mono text-ink-muted">{capture.operation}</span>
                  <span className="font-mono text-ink-faint">{capture.path}</span>
                  <span className="numeric text-ink-muted">HTTP {capture.statusCode ?? "N/A"}</span>
                  <span className="numeric text-ink-faint">{capture.durationMs} ms</span>
                  {capture.truncated ? <Badge>truncated</Badge> : null}
                </div>
                <pre className="max-h-64 overflow-auto px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-muted">
                  {JSON.stringify(capture.body, null, 2)}
                </pre>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

/** Synchronous variant of `attempt` for a call that may throw. */
function attempt2<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}

function ProviderCard({ status, isActive }: { status: ProviderStatus; isActive: boolean }) {
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {status.label}
            <span className="font-mono text-[11px] font-normal text-ink-faint">{status.id}</span>
            {isActive ? <Badge tone="accent">active</Badge> : null}
            {status.isDemo ? <Badge tone="warning">synthetic</Badge> : null}
          </span>
        }
        description={status.coverage?.limitations[0]}
        action={<ReachabilityBadge status={status} />}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div>
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Credentials
          </h3>
          {status.credentials.length === 0 ? (
            <p className="text-xs text-ink-muted">None required.</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {status.credentials.map((credential) => (
                <li key={credential.envVar} className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px]">{credential.envVar}</span>
                  {credential.present ? (
                    <Badge tone="positive">present</Badge>
                  ) : credential.required ? (
                    <Badge tone="danger">missing</Badge>
                  ) : (
                    <Badge>unset</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h3 className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Activity
          </h3>
          <dl className="space-y-1 text-xs">
            <Row label="Last success" value={formatDateTime(status.lastSuccessAt)} />
            <Row label="Last error" value={formatDateTime(status.lastErrorAt)} />
            <Row label="Upstream requests" value={formatCount(status.requestCount)} />
            <Row label="Cache hits" value={formatCount(status.cacheHitCount)} />
          </dl>
          {status.lastError ? (
            <p className="mt-2 rounded border border-danger/30 bg-danger/8 px-2 py-1.5 text-[11px] text-ink">
              <span className="font-mono">{status.lastError.code}</span> — {status.lastError.message}
            </p>
          ) : null}
        </div>

        <div className="lg:col-span-2">
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Operations
          </h3>
          <CapabilityGrid capabilities={status.capabilities} group="operations" />

          <h3 className="mb-1.5 mt-3 text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Field availability
          </h3>
          <CapabilityGrid capabilities={status.capabilities} group="fields" />
        </div>
      </div>

      {status.notes.length > 0 ? (
        <ul className="mt-4 space-y-1 border-t border-border pt-3 text-[11px] text-ink-muted">
          {status.notes.map((note) => (
            <li key={note}>· {note}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

function CapabilityGrid({
  capabilities,
  group,
}: {
  capabilities: ProviderCapabilities;
  group: "operations" | "fields";
}) {
  const entries = Object.entries(capabilities[group]) as [string, boolean][];
  return (
    <ul className="grid gap-1 text-[11px] sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([key, enabled]) => (
        <li
          key={key}
          className="flex items-center gap-1.5 rounded border border-border px-2 py-1 font-mono"
        >
          {enabled ? (
            <CheckCircle2 className="size-3 shrink-0 text-positive" aria-hidden />
          ) : (
            <MinusCircle className="size-3 shrink-0 text-ink-faint" aria-hidden />
          )}
          <span className={enabled ? "text-ink" : "text-ink-faint"}>{key}</span>
        </li>
      ))}
    </ul>
  );
}

function ReachabilityBadge({ status }: { status: ProviderStatus }) {
  if (status.reachability === "not_configured") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
        <CircleSlash className="size-3.5" aria-hidden /> Not configured
      </span>
    );
  }
  if (status.reachability === "failing") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-danger">
        <XCircle className="size-3.5" aria-hidden /> Failing
      </span>
    );
  }
  if (status.reachability === "ok") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-positive">
        <CheckCircle2 className="size-3.5" aria-hidden /> Responding
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
      <MinusCircle className="size-3.5" aria-hidden /> Configured, not yet exercised
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="numeric font-medium">
        <Value>{value}</Value>
      </dd>
    </div>
  );
}
