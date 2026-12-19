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
} from "lucide-react";
import clsx from "clsx";

export const NAV = [
  { href: "/", label: "Tableau de bord", short: "Accueil", icon: LayoutDashboard },
  { href: "/pilotage", label: "Pilotage", short: "Pilotage", icon: Gauge },
  { href: "/transactions", label: "Transactions", short: "Opérations", icon: ArrowLeftRight },
  { href: "/budget", label: "Budget", short: "Budget", icon: PieChart },
  { href: "/credits", label: "Crédits & cartes", short: "Crédits", icon: CreditCard },
  { href: "/administratif", label: "Administratif", short: "Admin", icon: FolderOpen },
  { href: "/investissements", label: "Investissements", short: "Invest.", icon: TrendingUp },
  { href: "/copilote", label: "Copilote", short: "Copilote", icon: Sparkles },
  { href: "/reglages", label: "Réglages", short: "Réglages", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SideNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            className={clsx(
              "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
              active ? "bg-panel-2 text-ink" : "text-ink-mute hover:bg-panel/70 hover:text-ink-soft",
            )}
          >
            <Icon className={clsx("size-4", active ? "text-sage" : "text-ink-mute group-hover:text-ink-soft")} />
            <span className="flex-1">{label}</span>
            {href === "/copilote" && unread > 0 && (
              <span className="num rounded-full bg-gold/15 px-1.5 text-[11px] text-gold">{unread}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  const items = NAV.filter((n) => n.href !== "/reglages" && n.href !== "/investissements" && n.href !== "/credits" && n.href !== "/pilotage");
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
