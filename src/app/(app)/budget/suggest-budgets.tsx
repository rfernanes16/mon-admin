"use client";

import { useTransition } from "react";
import { Wand2 } from "lucide-react";
import { applyBudgetSuggestions } from "../actions";

export function SuggestBudgets({ suggestions }: { suggestions: { id: string; amount: number }[] }) {
  const [pending, start] = useTransition();
  return (
    <button className="btn-ghost" disabled={pending} onClick={() => start(() => applyBudgetSuggestions(suggestions))}>
      <Wand2 className="size-4 text-gold" />
      {pending ? "Un instant…" : `Proposer ${suggestions.length} budget${suggestions.length > 1 ? "s" : ""} d'après mes 3 derniers mois`}
    </button>
  );
}
