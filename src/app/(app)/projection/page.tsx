import Link from "next/link";
import clsx from "clsx";
import { requireUser } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { buildForecast, type Flow } from "@/lib/forecast";
import { cushion } from "@/lib/cushion";
import { applyWhatIf, groupByWeek, HORIZONS, monthlyBreakdown, parseHorizon, parseWhatIf, type MonthRow } from "@/lib/projection";
import { dateFr, fmtNum } from "@/lib/format";
import { Amount, Empty, PageHeader, Progress } from "@/components/ui";
import { ForecastChart } from "@/components/charts";
import { WhatIfForm } from "./what-if";

export const metadata = { title: "Projection" };

const SOURCES: Record<Flow["source"], { label: string; href: string; cls: string }> = {
  revenu: { label: "Revenu", href: "/", cls: "bg-sage/15 text-sage" },
  recurrent: { label: "Récurrent", href: "/transactions", cls: "bg-panel-2 text-ink-soft" },
  contrat: { label: "Contrat", href: "/administratif?tab=contrats", cls: "bg-panel-2 text-ink-soft" },
  credit: { label: "Carte / crédit", href: "/credits", cls: "bg-violet/15 text-violet" },
  impot: { label: "Impôts", href: "/administratif", cls: "bg-gold/15 text-gold" },
  echeance: { label: "Échéance", href: "/administratif", cls: "bg-panel-2 text-ink-soft" },
  facture: { label: "Facture", href: "/administratif?tab=documents", cls: "bg-coral/15 text-coral" },
};

const COLUMNS: { key: keyof Omit<MonthRow, "month" | "endBalance" | "until">; label: string }[] = [
  { key: "income", label: "Revenus" },
  { key: "fixed", label: "Fixes" },
  { key: "taxes", label: "Impôts" },
  { key: "debts", label: "Cartes & crédits" },
  { key: "other", label: "Autres échéances" },
  { key: "variable", label: "Dépenses courantes" },
];

export default async function ProjectionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireUser();
  const s = await loadSnapshot(supabase, user.id);
  const h = parseHorizon(sp.h);
  const w = parseWhatIf(sp);
  const simulated = applyWhatIf(s, w);
  const isSim = simulated !== s;

  const base = buildForecast(s, h);
  const fc = isSim ? buildForecast(simulated, h) : base;
  const rows = monthlyBreakdown(fc);
  const weeks = groupByWeek(fc.flows);
  const cu = cushion(s);
  const buffer = cu.floor;
  const keep = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (k !== "h" && typeof v === "string" && v ? [[k, v]] : [])));
  const hrefFor = (n: number) => `/projection?${new URLSearchParams([["h", String(n)], ...keep]).toString()}`;
  const simLabel = [
    w.amount != null && w.date ? `${w.label ?? "dépense"} de ${fmtNum(w.amount)} CHF le ${dateFr(w.date)}` : null,
    w.debtId && w.extra != null ? `${fmtNum(w.extra)} CHF de plus sur ${s.debts.find((d) => d.id === w.debtId)?.name ?? "la dette"}` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Avenir" title="Projection">
        <div className="flex rounded-xl border border-line bg-panel/60 p-1 text-sm">
          {HORIZONS.map((n) => (
            <Link key={n} href={hrefFor(n)} className={clsx("rounded-lg px-3 py-1.5 transition", n === h ? "bg-panel-2 text-ink" : "text-ink-mute hover:text-ink-soft")}>
              {n} j
            </Link>
          ))}
        </div>
      </PageHeader>

      {isSim && (
        <p className="rounded-xl border border-violet/40 bg-violet/5 px-4 py-2.5 text-sm text-violet">
          Simulation : {simLabel.join(" · ")}. Dans {h} jours : {fmtNum(base.end)} → {fmtNum(fc.end)} CHF ; point bas : {fmtNum(base.low.balance)} → {fmtNum(fc.low.balance)} CHF.
        </p>
      )}

      <section className="card card-pad rise">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Liquidités prévues · {h} jours</p>
            <p className="mt-1 text-sm text-ink-mute">
              Départ : {fmtNum(fc.start)} CHF · revenus {fc.incomeSource === "declare" ? "déclarés" : fc.incomeSource === "detecte" ? "détectés (à confirmer)" : "inconnus"} · dépenses courantes ≈{" "}
              {fmtNum(fc.dailyVariable * 30)} CHF/mois {fc.variableSource === "budgets" ? "(tes budgets variables)" : "(moyenne des derniers mois)"}
            </p>
          </div>
          <div className="flex flex-wrap gap-6 text-right">
            <Stat label="Fin du mois" value={fc.endOfMonth} />
            <Stat label={`Point bas · ${dateFr(fc.low.date, { day: "numeric", month: "short" })}`} value={fc.low.balance} warn={fc.low.balance < buffer} />
            <Stat label={`Dans ${h} jours`} value={fc.end} />
          </div>
        </div>
        <ForecastChart data={fc.points} buffer={cu.target} />
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-ink-mute">
          <span>Ligne dorée : objectif d&apos;un mois de dépenses de côté ({fmtNum(cu.target)} CHF)</span>
          <span className="w-32">
            <Progress value={cu.progress} tone={cu.progress >= 1 ? "sage" : "gold"} />
          </span>
          <span className="num text-ink-soft">{cu.progress >= 1 ? "atteint" : `${Math.round(cu.progress * 100)} %`}</span>
          <span>· en rouge sous {fmtNum(cu.floor)} CHF</span>
        </div>
      </section>

      <section className="card rise overflow-x-auto">
        <p className="eyebrow px-5 pb-3 pt-5 md:px-6">Mois par mois</p>
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-y border-line text-xs text-ink-mute">
              <th className="px-5 py-2 text-left font-normal md:px-6">Mois</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="px-3 py-2 text-right font-normal">
                  {c.label}
                </th>
              ))}
              <th className="px-5 py-2 text-right font-normal md:px-6">Solde fin de mois</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/60">
            {rows.map((r) => (
              <tr key={r.month}>
                <td className="px-5 py-2.5 md:px-6">
                  <span className="capitalize">{dateFr(r.month + "-01", { month: "long", year: "numeric" })}</span>
                  {r.until && <span className="block text-[11px] text-gold">jusqu&apos;au {dateFr(r.until, { day: "numeric", month: "short" })} seulement</span>}
                </td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className={clsx("num px-3 py-2.5 text-right", r[c.key] > 0 ? "text-sage" : r[c.key] < 0 ? "text-ink-soft" : "text-ink-mute/50")}>
                    {r[c.key] === 0 ? "–" : `${r[c.key] > 0 ? "+" : "−"}${fmtNum(Math.abs(r[c.key]))}`}
                  </td>
                ))}
                <td className={clsx("num px-5 py-2.5 text-right font-medium md:px-6", r.endBalance < buffer && "text-coral")}>{fmtNum(r.endBalance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-5 py-3 text-[11px] text-ink-mute md:px-6">Le mois en cours ne compte que les jours restants ; le dernier mois s&apos;arrête à la fin de l&apos;horizon ({h} jours). Passe à {h < 120 ? `${h + 30} jours` : "un horizon plus long"} pour le voir en entier.</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="card rise overflow-hidden">
          <p className="eyebrow px-5 pb-3 pt-5 md:px-6">Mouvements prévus, semaine par semaine</p>
          {weeks.length ? (
            <div className="divide-y divide-line">
              {weeks.map((g) => (
                <div key={g.weekStart} className="px-5 py-3 md:px-6">
                  <div className="mb-1.5 flex items-center justify-between text-xs text-ink-mute">
                    <span>Semaine du {dateFr(g.weekStart, { day: "numeric", month: "short" })}</span>
                    <Amount value={g.total} sign className={g.total > 0 ? "text-sage" : ""} />
                  </div>
                  <ul className="space-y-1">
                    {g.flows.map((f, i) => {
                      const src = SOURCES[f.source];
                      return (
                        <li key={`${f.date}-${f.label}-${i}`} className="flex items-center gap-3 text-sm">
                          <span className="num w-14 shrink-0 text-xs text-ink-mute">{dateFr(f.date, { day: "numeric", month: "short" })}</span>
                          <Link href={src.href} className="min-w-0 flex-1 truncate hover:underline" title={`Modifier : ${src.label}`}>
                            {f.label}
                            {f.uncertain && <span className="text-xs text-ink-mute"> · probable</span>}
                          </Link>
                          <span className={clsx("hidden shrink-0 rounded-full px-2 py-0.5 text-[10px] sm:inline", src.cls)}>{src.label}</span>
                          <Amount value={f.amount} sign className={clsx("w-28 shrink-0 text-right", f.amount > 0 && "text-sage")} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-5">
              <Empty title="Aucun mouvement prévu">Ajoute tes revenus prévus (tableau de bord), tes contrats et tes échéances pour remplir la projection.</Empty>
            </div>
          )}
        </section>
        <WhatIfForm horizon={h} w={w} debts={s.debts} />
      </div>
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className={clsx("display num mt-1 text-2xl", warn && "text-coral")}>{fmtNum(value)}</p>
    </div>
  );
}
