import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({
  children,
  className,
  padded = true,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-lg border border-border bg-surface",
        padded && "p-4",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-3 flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-xs text-ink-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-ink-faint">{eyebrow}</p>
        ) : null}
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-xs text-ink-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

/**
 * A headline metric. `value` is pre-formatted by the caller so the N/A rule
 * (see lib/format.ts) is applied consistently — this component never turns a
 * missing value into a zero.
 */
export function StatTile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "accent";
}) {
  return (
    <div className="rounded-lg border border-border bg-surface px-4 py-3">
      <p className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">{label}</p>
      <p
        className={cn(
          "numeric mt-1 text-2xl font-semibold tracking-tight",
          tone === "accent" ? "text-accent" : "text-ink",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 truncate text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "positive" | "warning" | "danger";
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "border-border bg-surface-muted text-ink-muted",
    accent: "border-accent/30 bg-accent-soft text-accent",
    positive: "border-positive/30 bg-positive/10 text-positive",
    warning: "border-warning/40 bg-warning/10 text-warning",
    danger: "border-danger/30 bg-danger/10 text-danger",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium leading-tight",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  hints,
}: {
  title: string;
  description: string;
  hints?: string[];
}) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-surface-muted/50 px-6 py-10 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs text-ink-muted">{description}</p>
      {hints?.length ? (
        <ul className="mx-auto mt-3 max-w-md space-y-1 text-xs text-ink-faint">
          {hints.map((hint) => (
            <li key={hint}>· {hint}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full min-w-max border-collapse text-left text-xs", className)}>
        {children}
      </table>
    </div>
  );
}

export function Th({
  children,
  align = "left",
  className,
}: {
  children: ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={cn(
        "whitespace-nowrap border-b border-border px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink-faint",
        align === "right" && "text-right",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  align = "left",
  numeric = false,
  className,
}: {
  children: ReactNode;
  align?: "left" | "right";
  numeric?: boolean;
  className?: string;
}) {
  return (
    <td
      className={cn(
        "border-b border-border/60 px-3 py-2 align-top text-ink",
        align === "right" && "text-right",
        numeric && "numeric",
        className,
      )}
    >
      {children}
    </td>
  );
}

/** Renders "N/A" in a visually recessed style so gaps read as gaps. */
export function Value({ children }: { children: string }) {
  const missing = children === "N/A";
  return <span className={missing ? "text-ink-faint" : undefined}>{children}</span>;
}

export function EntityLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn("font-medium text-accent underline-offset-2 hover:underline", className)}
    >
      {children}
    </Link>
  );
}

export function Divider() {
  return <hr className="my-4 border-border" />;
}
