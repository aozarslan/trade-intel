import {
  Boxes,
  Building2,
  Factory,
  LayoutDashboard,
  Package,
  Search,
  Settings,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { publicEnv } from "@/lib/env";
import { GlobalSearchForm } from "@/components/trade/search-form";
import { NavLink } from "./nav-link";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/suppliers", label: "Suppliers", icon: Factory },
  { href: "/shipments", label: "Shipments", icon: Boxes },
  { href: "/products", label: "Products", icon: Package },
  { href: "/search", label: "Search", icon: Search },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 border-r border-border bg-surface md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <Link href="/dashboard" className="flex items-center gap-2 px-4 py-4">
            <span className="grid size-7 place-items-center rounded bg-accent text-xs font-bold text-white">
              TI
            </span>
            <span className="truncate text-sm font-semibold tracking-tight text-ink">
              {publicEnv.NEXT_PUBLIC_APP_NAME}
            </span>
          </Link>
          <nav className="flex-1 space-y-0.5 px-2" aria-label="Primary">
            {NAV.map((item) => (
              <NavLink key={item.href} href={item.href}>
                <item.icon className="size-4 shrink-0" aria-hidden />
                {item.label}
              </NavLink>
            ))}
          </nav>
          <p className="px-4 py-4 text-[11px] leading-relaxed text-ink-faint">
            Trade figures are provider-sourced. Unavailable fields render as N/A.
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
          <div className="flex items-center gap-4 px-4 py-2.5">
            <div className="max-w-xl flex-1">
              <GlobalSearchForm />
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto border-t border-border px-2 py-1 md:hidden" aria-label="Primary mobile">
            {NAV.map((item) => (
              <NavLink key={item.href} href={item.href} compact>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main className="flex-1 px-4 py-6 lg:px-6">{children}</main>
      </div>
    </div>
  );
}
