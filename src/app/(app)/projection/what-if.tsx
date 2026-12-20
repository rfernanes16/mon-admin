import Link from "next/link";
import { FlaskConical } from "lucide-react";
import type { Debt } from "@/lib/types";
import type { WhatIf } from "@/lib/projection";

/** Formulaire « et si » : tout passe par l'URL, rien n'est enregistré. */
export function WhatIfForm({ horizon, w, debts }: { horizon: number; w: WhatIf; debts: Debt[] }) {
  const active = w.amount != null || (w.debtId && w.extra != null);
  return (
    <form method="get" action="/projection" className="card card-pad rise space-y-4">
      <input type="hidden" name="h" value={horizon} />
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow inline-flex items-center gap-1.5">
          <FlaskConical className="size-3.5" /> Et si…
        </p>
        {active && (
          <Link href={`/projection?h=${horizon}`} className="text-xs text-ink-mute hover:text-ink">
            Effacer la simulation
          </Link>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs text-ink-mute">
          <span>Dépense ponctuelle</span>
          <input name="si_libelle" defaultValue={w.label ?? ""} placeholder="Ex. pneus, voyage" className="input" />
        </label>
        <label className="space-y-1 text-xs text-ink-mute">
          <span>Montant (CHF)</span>
          <input name="si_montant" defaultValue={w.amount ?? ""} inputMode="decimal" placeholder="Ex. 800" className="input num" />
        </label>
        <label className="space-y-1 text-xs text-ink-mute">
          <span>Date</span>
          <input name="si_date" type="date" defaultValue={w.date ?? ""} className="input" />
        </label>
      </div>
      {debts.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs text-ink-mute sm:col-span-2">
            <span>Rembourser en plus</span>
            <select name="si_dette" defaultValue={w.debtId ?? ""} className="input">
              <option value="">—</option>
              {debts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs text-ink-mute">
            <span>Montant en plus (CHF)</span>
            <input name="si_extra" defaultValue={w.extra ?? ""} inputMode="decimal" placeholder="Ex. 300" className="input num" />
          </label>
        </div>
      )}
      <div className="flex items-center gap-3">
        <button className="btn-primary">Simuler</button>
        <p className="text-xs text-ink-mute">Rien n&apos;est enregistré : c&apos;est juste pour voir l&apos;effet sur ta trésorerie.</p>
      </div>
    </form>
  );
}
