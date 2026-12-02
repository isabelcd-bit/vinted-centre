"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/inventory", label: "Inventory", icon: "◫" },
  { href: "/create", label: "Create", icon: "＋" },
  { href: "/sales", label: "Sales", icon: "€" },
  { href: "/insights", label: "Insights", icon: "✦" },
];

export default function Nav() {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <>
      <header className="hidden md:block fixed top-0 inset-x-0 z-40 bg-cream/95 backdrop-blur border-b border-clay">
        <div className="mx-auto max-w-5xl px-4 h-14 flex items-center gap-6">
          <Link href="/" className="serif text-lg font-semibold tracking-tight">Command Centre</Link>
          <nav className="flex items-center gap-1 text-sm">
            {TABS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className={`rounded-full px-3 py-1.5 transition ${active(t.href) ? "bg-ink text-cream" : "text-taupe hover:text-ink hover:bg-sand"}`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          <Link href="/settings" className={`ml-auto text-sm ${active("/settings") ? "text-ink font-medium" : "text-taupe hover:text-ink"}`}>
            Settings
          </Link>
        </div>
      </header>
      <nav className="bottom-nav md:hidden safe-bottom">
        <div className="grid grid-cols-5">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(t.href) ? "text-ink font-semibold" : "text-taupe"}`}
            >
              <span className={`text-lg leading-none ${t.href === "/create" ? "bg-ink text-cream rounded-full w-9 h-9 flex items-center justify-center" : ""}`}>
                {t.icon}
              </span>
              {t.label}
            </Link>
          ))}
        </div>
      </nav>
      <div className="md:hidden h-4" />
    </>
  );
}
