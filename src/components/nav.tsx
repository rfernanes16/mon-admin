"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ArrowLeftRight,
  PieChart,
  FolderOpen,
  TrendingUp,
  Sparkles,
  Settings,
  CreditCard,
  Gauge,
  Repeat,
  LineChart,
  Map as MapIcon,
  Menu,
  type LucideIcon,
} from "lucide-react";
import clsx from "clsx";

type NavItem = { href: string; label: string; short: string; icon: LucideIcon };

export const NAV_SECTIONS: { title: string | null; items: NavItem[] }[] = [
  { title: null, items: [{ href: "/", label: "Tableau de bord", short: "Accueil", icon: LayoutDashboard }] },
  {
    title: "Argent",
    items: [
      { href: "/transactions", label: "Transactions", short: "Opérations", icon: ArrowLeftRight },
      { href: "/budget", label: "Budget", short: "Budget", icon: PieChart },
      { href: "/abonnements", label: "Abonnements", short: "Abos", icon: Repeat },
    ],
  },
  {
    title: "Avenir",
    items: [
      { href: "/projection", label: "Projection", short: "Projection", icon: LineChart },
      { href: "/plan", label: "Mon plan", short: "Plan", icon: MapIcon },
      { href: "/pilotage", label: "Pilotage", short: "Pilotage", icon: Gauge },
    ],
  },
  { title: "Dettes", items: [{ href: "/credits", label: "Crédits & cartes", short: "Crédits", icon: CreditCard }] },
  { title: "Papiers", items: [{ href: "/administratif", label: "Administratif", short: "Admin", icon: FolderOpen }] },
  { title: "Patrimoine", items: [{ href: "/investissements", label: "Investissements", short: "Invest.", icon: TrendingUp }] },
  {
    title: null,
    items: [
      { href: "/copilote", label: "Copilote", short: "Copilote", icon: Sparkles },
      { href: "/reglages", label: "Réglages", short: "Réglages", icon: Settings },
    ],
  },
];

export const NAV: NavItem[] = NAV_SECTIONS.flatMap((x) => x.items);

const BOTTOM = ["/", "/projection", "/transactions", "/budget", "/copilote"];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SideNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-4">
      {NAV_SECTIONS.map((sec, i) => (
        <div key={sec.title ?? `s${i}`} className="flex flex-col gap-1">
          {sec.title && <p className="eyebrow px-3 pb-0.5">{sec.title}</p>}
          {sec.items.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(pathname, item.href)} unread={unread} />
          ))}
        </div>
      ))}
    </nav>
  );
}

function NavLink({ item: { href, label, icon: Icon }, active, unread }: { item: NavItem; active: boolean; unread: number }) {
  return (
    <Link
      href={href}
      className={clsx(
        "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
        active ? "bg-panel-2 text-ink" : "text-ink-mute hover:bg-panel/70 hover:text-ink-soft",
      )}
    >
      <Icon className={clsx("size-4", active ? "text-sage" : "text-ink-mute group-hover:text-ink-soft")} />
      <span className="flex-1">{label}</span>
      {href === "/copilote" && unread > 0 && <span className="num rounded-full bg-gold/15 px-1.5 text-[11px] text-gold">{unread}</span>}
    </Link>
  );
}

/** Menu complet sur mobile (la barre du bas ne montre que 5 pages). */
export function MobileMenu({ unread }: { unread: number }) {
  const pathname = usePathname();
  return (
    <details key={pathname} className="group relative mb-4 md:hidden">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-xl border border-line bg-panel/60 px-3 py-2 text-sm text-ink-soft [&::-webkit-details-marker]:hidden">
        <Menu className="size-4" /> Menu
      </summary>
      <div className="absolute left-0 z-40 mt-2 w-64 rounded-2xl border border-line bg-bg/95 p-3 shadow-xl backdrop-blur-lg">
        <SideNav unread={unread} />
      </div>
    </details>
  );
}

export function BottomNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  const items = BOTTOM.map((h) => NAV.find((n) => n.href === h)!);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg/90 backdrop-blur-lg md:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {items.map(({ href, short, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link key={href} href={href} className={clsx("relative flex flex-col items-center gap-1 py-2.5 text-[10px]", active ? "text-sage" : "text-ink-mute")}>
              <Icon className="size-5" />
              {short}
              {href === "/copilote" && unread > 0 && <span className="absolute right-[30%] top-2 size-1.5 rounded-full bg-gold" />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
