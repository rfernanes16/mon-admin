import clsx from "clsx";
import type { ReactNode } from "react";
import { fmtNum } from "@/lib/format";

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 rise">
      <div>
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="display text-4xl md:text-5xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Amount({ value, className, sign = false, currency = "CHF" }: { value: number | null | undefined; className?: string; sign?: boolean; currency?: string }) {
  if (value == null) return <span className={className}>–</span>;
  const abs = fmtNum(Math.abs(value), 2);
  const prefix = value < 0 ? "−" : sign && value > 0 ? "+" : "";
  return (
    <span className={clsx("num whitespace-nowrap", className)}>
      {prefix}
      {abs}
      <span className="ml-1 text-[0.75em] text-ink-mute">{currency}</span>
    </span>
  );
}

export function Progress({ value, tone = "sage" }: { value: number; tone?: "sage" | "gold" | "coral" }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  const color = tone === "coral" ? "bg-coral" : tone === "gold" ? "bg-gold" : "bg-sage";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line/70">
      <div className={clsx("bar-grow h-full rounded-full", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong/70 px-6 py-10 text-center">
      <p className="display text-2xl text-ink-soft">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-sm text-ink-mute">{children}</div>}
    </div>
  );
}

export function Dot({ color }: { color?: string | null }) {
  return <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: color ?? "#94a3b8" }} />;
}

export function SeverityDot({ severity }: { severity: "info" | "attention" | "urgent" }) {
  return (
    <span
      className={clsx(
        "mt-1.5 inline-block size-2 shrink-0 rounded-full",
        severity === "urgent" ? "bg-coral shadow-[0_0_10px] shadow-coral/60" : severity === "attention" ? "bg-gold" : "bg-sky",
      )}
    />
  );
}
