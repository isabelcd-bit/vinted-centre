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
      <header className="hidden md:block fixed top-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-b-2 border-vinted/15 shadow-card">
        <div className="mx-auto max-w-5xl px-6 h-20 flex items-center gap-8">
          <Link href="/" className="text-[22px] font-bold tracking-tight text-vinted-dark">Command Centre</Link>
          <nav className="flex items-center gap-2 text-[15px]">
            {TABS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className={`rounded-full px-4 py-2 transition ${active(t.href) ? "bg-vinted text-white font-semibold" : "text-taupe hover:text-vinted-dark hover:bg-vinted-light"}`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
          <Link href="/settings" className={`ml-auto text-[15px] ${active("/settings") ? "text-vinted-dark font-semibold" : "text-taupe hover:text-vinted-dark"}`}>
            Settings
          </Link>
        </div>
      </header>
      <div className="hidden md:block h-20" />
      <nav className="bottom-nav md:hidden safe-bottom bg-white/95 border-vinted/15">
        <div className="grid grid-cols-5">
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(t.href) ? "text-vinted font-semibold" : "text-taupe"}`}
            >
              <span className={`text-lg leading-none ${t.href === "/create" ? "bg-vinted text-white rounded-full w-9 h-9 flex items-center justify-center" : ""}`}>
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
