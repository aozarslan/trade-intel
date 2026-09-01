"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

/**
 * Global entity search. Submits to /search, which fans out to company and
 * supplier lookups against the configured provider — it never answers from
 * anything but provider records.
 */
export function GlobalSearchForm({
  defaultValue = "",
  placeholder = "Search company, supplier, product…",
  action = "/search",
  autoFocus = false,
}: {
  defaultValue?: string;
  placeholder?: string;
  action?: string;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = value.trim();
    router.push(query ? `${action}?q=${encodeURIComponent(query)}` : action);
  }

  return (
    <form onSubmit={onSubmit} role="search" className="relative w-full">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
        aria-hidden
      />
      <input
        type="search"
        name="q"
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label="Search trade intelligence"
        className="w-full rounded-md border border-border bg-surface py-2 pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-accent focus:ring-2 focus:ring-accent/20"
      />
    </form>
  );
}
