import Link from "next/link";
import { formatCount } from "@/lib/format";
import type { Paged } from "@/lib/trade-data/types";
import { cn } from "@/lib/utils";

/**
 * Server-rendered pagination. Page state lives in the URL so a result set is
 * shareable and so a page change is one provider call, not a refetch of all
 * pages (see the cost-control notes in docs/ARCHITECTURE.md).
 */
export function Pagination<T>({
  page,
  basePath,
  searchParams,
  label = "records",
}: {
  page: Paged<T>;
  basePath: string;
  searchParams: Record<string, string | undefined>;
  label?: string;
}) {
  if (page.total !== null && page.total <= page.pageSize) return null;

  const buildHref = (target: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) {
      if (value && key !== "page") params.set(key, value);
    }
    params.set("page", String(target));
    return `${basePath}?${params.toString()}`;
  };

  const from = (page.page - 1) * page.pageSize + 1;
  const to = from + page.items.length - 1;
  const linkClass =
    "rounded border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted";
  const disabledClass = "pointer-events-none opacity-40";

  return (
    <nav className="mt-3 flex items-center justify-between gap-4" aria-label="Pagination">
      <p className="text-xs text-ink-muted">
        <span className="numeric">
          {formatCount(from)}–{formatCount(to)}
        </span>{" "}
        of <span className="numeric">{page.total === null ? "many" : formatCount(page.total)}</span>{" "}
        {label}
      </p>
      <div className="flex items-center gap-2">
        <Link
          href={buildHref(page.page - 1)}
          className={cn(linkClass, page.page <= 1 && disabledClass)}
          aria-disabled={page.page <= 1}
        >
          Previous
        </Link>
        <Link
          href={buildHref(page.page + 1)}
          className={cn(linkClass, !page.hasMore && disabledClass)}
          aria-disabled={!page.hasMore}
        >
          Next
        </Link>
      </div>
    </nav>
  );
}
