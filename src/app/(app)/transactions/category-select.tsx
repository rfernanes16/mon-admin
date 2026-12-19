"use client";

import { useState, useTransition } from "react";
import type { Category } from "@/lib/types";
import { setTransactionCategory } from "../actions";

export function CategorySelect({ id, value, categories }: { id: string; value: string | null; categories: Category[] }) {
  const [current, setCurrent] = useState(value ?? "");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const color = categories.find((c) => c.id === current)?.color;

  return (
    <div
      className={`relative flex w-full items-center gap-2 rounded-full border px-3 py-1 transition hover:border-line-strong ${current ? "border-line bg-bg-soft/60" : "border-gold/40 bg-gold/5"}`}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: color ?? "transparent", border: color ? "none" : "1px dashed #e3c27a" }} />
      <select
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          setCurrent(next);
          start(async () => {
            const res = await setTransactionCategory(id, next || null, true);
            setMsg(res.applied > 0 ? `+${res.applied} similaires` : null);
          });
        }}
        className={`min-w-0 flex-1 cursor-pointer appearance-none truncate bg-transparent pr-4 text-xs outline-none ${current ? "text-ink-soft" : "text-gold"}`}
      >
        <option value="">À catégoriser</option>
        {(["depense", "revenu", "transfert"] as const).map((k) => (
          <optgroup key={k} label={k === "depense" ? "Dépenses" : k === "revenu" ? "Revenus" : "Transferts"}>
            {categories
              .filter((c) => c.kind === k)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <span className="pointer-events-none absolute right-3 text-[10px] text-ink-mute">▾</span>
      {msg && <span className="absolute -bottom-4 left-3 text-[10px] text-sage">{msg}</span>}
    </div>
  );
}
