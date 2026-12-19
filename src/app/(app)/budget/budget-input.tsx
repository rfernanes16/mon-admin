"use client";

import { useState, useTransition } from "react";
import { setBudget } from "../actions";

export function BudgetInput({ id, value, suggestion }: { id: string; value: number | null; suggestion: number | null }) {
  const [v, setV] = useState(value != null ? String(value) : "");
  const [pending, start] = useTransition();
  const save = (next: string) => {
    const n = next.trim() === "" ? null : Number(next.replace(",", "."));
    if (n !== null && !Number.isFinite(n)) return;
    if (n === value) return;
    start(() => setBudget(id, n));
  };
  return (
    <div className="flex items-center gap-1.5">
      {!v && suggestion != null && (
        <button
          type="button"
          className="chip hover:border-sage/50 hover:text-sage"
          onClick={() => {
            setV(String(suggestion));
            save(String(suggestion));
          }}
          title="Utiliser la moyenne des 3 derniers mois"
        >
          {suggestion}
        </button>
      )}
      <input
        value={v}
        onChange={(e) => setV(e.target.value)}
        onBlur={(e) => save(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        inputMode="decimal"
        placeholder="—"
        className={`input num w-24 py-1 text-right ${pending ? "opacity-60" : ""}`}
      />
    </div>
  );
}
