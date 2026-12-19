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
    <div className="flex items-center gap-2">
      <span className="size-2 rounded-full" style={{ background: color ?? "transparent", border: color ? "none" : "1px dashed #7c8780" }} />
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
        className={`w-44 cursor-pointer rounded-lg border border-transparent bg-transparent px-2 py-1 text-xs outline-none hover:border-line focus:border-sage/50 ${current ? "text-ink-soft" : "text-gold"}`}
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
      {msg && <span className="text-[10px] text-sage">{msg}</span>}
    </div>
  );
}
