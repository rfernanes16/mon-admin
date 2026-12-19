"use client";

import { useState, useTransition } from "react";
import { Wand2 } from "lucide-react";
import { categorizeWithAI, recategorizeAll } from "../actions";

/** Classe les opérations restantes : d'abord avec les règles, puis avec le copilote. */
export function RecategorizeButton({ count, ai }: { count: number; ai: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <button
      className="btn-ghost"
      disabled={pending}
      title={ai ? "Classer avec tes règles puis avec le copilote" : "Classer avec tes règles"}
      onClick={() =>
        start(async () => {
          const byRules = await recategorizeAll();
          let byAi = 0;
          if (ai) {
            const r = await categorizeWithAI();
            if ("classified" in r) byAi = r.classified ?? 0;
          }
          setMsg(`${byRules + byAi} classée(s)`);
        })
      }
    >
      <Wand2 className="size-4 text-gold" />
      {pending ? "Classement en cours…" : msg ?? `Classer ${count} opération${count > 1 ? "s" : ""}`}
    </button>
  );
}
