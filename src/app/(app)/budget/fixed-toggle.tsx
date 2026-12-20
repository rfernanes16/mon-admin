"use client";

import { useState, useTransition } from "react";
import clsx from "clsx";
import { setCategoryFixed } from "../actions";

/** Bascule fixe / variable d'une catégorie. */
export function FixedToggle({ id, fixed }: { id: string; fixed: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              await setCategoryFixed(id, !fixed);
            } catch (e) {
              setError(e instanceof Error ? e.message : "Impossible d'enregistrer");
            }
          })
        }
        title={fixed ? "Dépense fixe, prévue d'avance. Cliquer pour la passer en variable." : "Dépense variable. Cliquer pour la passer en fixe."}
        className={clsx("chip whitespace-nowrap text-[10px]", fixed ? "text-ink-mute" : "text-sage", pending && "opacity-50")}
      >
        {fixed ? "Fixe" : "Variable"}
      </button>
      {error && <span className="mt-0.5 max-w-40 text-right text-[10px] text-coral">{error}</span>}
    </span>
  );
}
