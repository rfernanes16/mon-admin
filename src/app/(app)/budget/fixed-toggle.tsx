"use client";

import { useTransition } from "react";
import clsx from "clsx";
import { setCategoryFixed } from "../actions";

/** Bascule fixe / variable d'une catégorie. */
export function FixedToggle({ id, fixed }: { id: string; fixed: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => setCategoryFixed(id, !fixed))}
      title={fixed ? "Dépense fixe, prévue d'avance. Cliquer pour la passer en variable." : "Dépense variable. Cliquer pour la passer en fixe."}
      className={clsx("chip whitespace-nowrap text-[10px]", fixed ? "text-ink-mute" : "text-sage", pending && "opacity-50")}
    >
      {fixed ? "Fixe" : "Variable"}
    </button>
  );
}
