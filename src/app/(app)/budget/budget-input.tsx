"use client";

import { useState, useTransition } from "react";
import { setBudget } from "../actions";

export function BudgetInput({ id, value, suggestion, compact = false }: { id: string; value: number | null; suggestion: number | null; compact?: boolean }) {
  const [v, setV] = useState(value != null ? String(value) : "");
  const [pending, start] = useTransition();
  const save = (next: string) => {
    const n = next.trim() === "" ? null : Number(next.replace(/['’\s]/g, "").replace(",", "."));
    if (n !== null && !Number.isFinite(n)) return;
    if (n === value) return;
    start(() => setBudget(id, n));
  };
  return (
    <div className="flex items-center gap-1.5">
      {!v && suggestion != null && (
        <button
          type="button"
          className="chip whitespace-nowrap hover:border-sage/50 hover:text-sage"
          onClick={() => {
            setV(String(suggestion));
            save(String(suggestion));
          }}
          title="Utiliser la moyenne des 3 derniers mois"
        >
          Proposé : {suggestion}
        </button>
      )}
      <label className={`flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2 focus-within:border-sage/60 ${pending ? "opacity-60" : ""}`}>
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={(e) => save(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          inputMode="decimal"
          placeholder={compact ? "Budget" : "Budget"}
          aria-label="Budget mensuel"
          className="num w-16 bg-transparent py-1 text-right text-sm outline-none placeholder:text-ink-mute"
        />
        <span className="text-[10px] text-ink-mute">CHF</span>
      </label>
    </div>
  );
}
