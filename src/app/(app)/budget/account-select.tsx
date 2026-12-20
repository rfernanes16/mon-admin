"use client";

import { useState, useTransition } from "react";
import { Wallet } from "lucide-react";
import { setCategoryAccount } from "../actions";

/** « Payé depuis » : le compte enveloppe d'une catégorie (vide = compte principal). */
export function AccountSelect({ id, value, accounts }: { id: string; value: string | null; accounts: { id: string; name: string }[] }) {
  const [v, setV] = useState(value ?? "");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  return (
    <label className={`flex items-center gap-1.5 text-xs text-ink-mute ${pending ? "opacity-60" : ""}`} title="Le compte depuis lequel tu paies ce budget">
      <Wallet className="size-3.5 shrink-0" />
      <span className="shrink-0">Payé depuis</span>
      <select
        value={v}
        onChange={(e) => {
          const next = e.target.value;
          setV(next);
          setError(false);
          start(async () => {
            try {
              await setCategoryAccount(id, next || null);
            } catch {
              setV(value ?? "");
              setError(true);
            }
          });
        }}
        className="min-w-0 flex-1 truncate rounded-md border border-line bg-bg-soft px-1.5 py-0.5 text-xs text-ink-soft outline-none focus:border-sage/60"
      >
        <option value="">compte principal</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {error && <span className="text-coral">erreur</span>}
    </label>
  );
}
