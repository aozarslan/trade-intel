import type { ReactNode } from "react";

/**
 * Plain GET form. Filter state lives in the URL, which keeps result sets
 * shareable and makes every filtered view a single server render — no
 * client-side refetch loop against a per-record billed provider.
 */
export function FilterBar({
  action,
  children,
  hidden = {},
}: {
  action: string;
  children: ReactNode;
  hidden?: Record<string, string | undefined>;
}) {
  return (
    <form
      method="get"
      action={action}
      className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-surface px-4 py-3"
    >
      {Object.entries(hidden).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      {children}
      <div className="ml-auto flex gap-2">
        <button
          type="submit"
          className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          Apply filters
        </button>
        <a
          href={action}
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-ink-muted hover:bg-surface-muted"
        >
          Reset
        </a>
      </div>
    </form>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-faint">{label}</span>
      {children}
    </label>
  );
}

const CONTROL =
  "rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20";

export function TextField({
  name,
  defaultValue,
  placeholder,
  type = "text",
  width = "w-44",
}: {
  name: string;
  defaultValue?: string;
  placeholder?: string;
  type?: string;
  width?: string;
}) {
  return (
    <input
      type={type}
      name={name}
      defaultValue={defaultValue}
      placeholder={placeholder}
      className={`${CONTROL} ${width}`}
    />
  );
}

export function SelectField({
  name,
  defaultValue,
  options,
  width = "w-40",
}: {
  name: string;
  defaultValue?: string;
  options: { value: string; label: string }[];
  width?: string;
}) {
  return (
    <select name={name} defaultValue={defaultValue ?? ""} className={`${CONTROL} ${width}`}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
