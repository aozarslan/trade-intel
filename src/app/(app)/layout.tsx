import { AppShell } from "@/components/layout/app-shell";
import { DemoBanner } from "@/components/trade/data-source";
import { tryGetTradeDataProvider } from "@/lib/trade-data";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // A provider that fails to construct (missing credentials, unknown id) must
  // not take down the shell — the page below renders the typed error state.
  const resolved = tryGetTradeDataProvider();
  const showDemoBanner = resolved.ok && resolved.data.isDemo;

  return (
    <>
      {showDemoBanner && resolved.ok ? <DemoBanner sourceLabel={resolved.data.label} /> : null}
      <AppShell>{children}</AppShell>
    </>
  );
}
