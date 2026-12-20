import Link from "next/link";
import { ArrowRight, CircleHelp, Plus } from "lucide-react";
import type { Snapshot } from "@/lib/finance";
import { buildForecast, computeDecisions, incomeOccurrences } from "@/lib/forecast";
import { cushion } from "@/lib/cushion";
import { dateFr, fmtNum, isoDate } from "@/lib/format";
import type { ExpectedIncome } from "@/lib/types";
import { Amount } from "@/components/ui";
import { ForecastChart } from "@/components/charts";
import { Field, FormModal } from "@/components/modal";
import { deleteExpectedIncome, saveExpectedIncome } from "./actions";
import { DeleteButton } from "@/components/delete-button";

const RECURRENCE: Record<ExpectedIncome["recurrence"], string> = {
  unique: "Une fois",
  mensuel: "Chaque mois",
  trimestriel: "Chaque trimestre",
  annuel: "Chaque année",
};
const CERTAINTY: Record<ExpectedIncome["certainty"], string> = { sur: "Sûr", probable: "Probable", incertain: "Incertain" };

function IncomeForm({ e: existing, defaults }: { e?: ExpectedIncome; defaults?: Partial<ExpectedIncome> }) {
  const e = existing ?? (defaults as ExpectedIncome | undefined);
  return (
    <>
      {existing && <input type="hidden" name="id" value={existing.id} />}
      <Field label="Libellé">
        <input name="label" className="input" defaultValue={e?.label} placeholder="Ex. Salaire, 13e salaire, bonus, remboursement d'impôt" required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Montant net (CHF)">
          <input name="amount" className="input num" inputMode="decimal" defaultValue={e?.amount} required />
        </Field>
        <Field label="Date effective">
          <input name="expected_date" type="date" className="input" defaultValue={e?.expected_date} required />
        </Field>
        <Field label="Récurrence">
          <select name="recurrence" className="input" defaultValue={e?.recurrence ?? "unique"}>
            {Object.entries(RECURRENCE).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Certitude">
          <select name="certainty" className="input" defaultValue={e?.certainty ?? "sur"}>
            <option value="sur">Sûr</option>
            <option value="probable">Probable</option>
            <option value="incertain">Incertain (hors prévision)</option>
          </select>
        </Field>
        <Field label="Jusqu'au (optionnel)" className="col-span-2">
          <input name="until_date" type="date" className="input" defaultValue={e?.until_date ?? undefined} />
        </Field>
      </div>
      <p className="text-xs text-ink-mute">
        Pour un salaire, indique la date du prochain versement et « Chaque mois ». Le 13e ou un bonus se saisit à part, une fois.
      </p>
    </>
  );
}

/** Prochaine date (après aujourd'hui) tombant le jour `day` du mois. */
function nextDay(day: number) {
  const now = new Date();
  for (let m = 0; m < 2; m++) {
    const last = new Date(now.getFullYear(), now.getMonth() + m + 1, 0).getDate();
    const d = new Date(now.getFullYear(), now.getMonth() + m, Math.min(day, last));
    if (d > now) return isoDate(d);
  }
  return isoDate(new Date(now.getFullYear(), now.getMonth() + 1, Math.min(day, 28)));
}

export function TresorerieSection({ s }: { s: Snapshot }) {
  const fc = buildForecast(s, 90);
  const decisions = computeDecisions(s, fc);
  const cu = cushion(s);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const in90 = new Date(today.getTime() + 90 * 86_400_000);

  const incomes = s.expectedIncomes
    .map((e) => ({ e, next: incomeOccurrences(e, new Date(today.getTime() - 86_400_000), in90) }))
    .sort((a, b) => (a.next[0] ?? "9999").localeCompare(b.next[0] ?? "9999"));
  const totalIn90 = incomes.filter((x) => x.e.certainty !== "incertain").reduce((t, x) => t + x.next.length * x.e.amount, 0);
  const bigOut = fc.flows
    .filter((f) => f.amount < 0)
    .sort((a, b) => a.amount - b.amount)
    .slice(0, 5)
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <section className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div className="card card-pad rise">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">
              Trésorerie prévisionnelle · 90 jours ·{" "}
              <Link href="/projection" className="normal-case tracking-normal text-sage hover:underline">
                Voir la projection détaillée
              </Link>
            </p>
            <p className="mt-1 text-sm text-ink-mute">
              Liquidités prévues avec tes revenus {fc.incomeSource === "declare" ? "déclarés" : fc.incomeSource === "detecte" ? "détectés (à confirmer)" : "(aucun connu)"}, tes fixes et tes dépenses courantes
            </p>
          </div>
          <div className="flex gap-6 text-right">
            <Stat label="Fin du mois" value={fc.endOfMonth} />
            <Stat label={`Point bas · ${dateFr(fc.low.date, { day: "numeric", month: "short" })}`} value={fc.low.balance} warn={fc.low.balance < cu.floor} />
            <Stat label="Dans 90 jours" value={fc.end} />
          </div>
        </div>
        <ForecastChart data={fc.points} buffer={cu.target} />
        <p className="mt-1 text-[11px] text-ink-mute">
          Ligne dorée : objectif d&apos;un mois de dépenses de côté ({fmtNum(cu.target)} CHF) · tu en as {Math.round(cu.progress * 100)} %. Dépenses courantes estimées à{" "}
          {fmtNum(fc.dailyVariable * 30)} CHF/mois.
        </p>

        <div className="mt-5 grid gap-6 border-t border-line pt-5 md:grid-cols-2">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="eyebrow">Revenus prévus</p>
              <FormModal
                title="Revenu prévu"
                action={saveExpectedIncome}
                triggerClassName="text-xs text-sage hover:underline"
                trigger={
                  <span className="inline-flex items-center gap-1">
                    <Plus className="size-3.5" /> Ajouter
                  </span>
                }
              >
                <IncomeForm />
              </FormModal>
            </div>
            {fc.detectedIncomes.length > 0 && (
              <ul className="mb-2 space-y-1.5">
                {fc.detectedIncomes.map((r) => (
                  <li key={r.key} className="flex items-center gap-3 rounded-xl border border-dashed border-gold/40 bg-gold/[0.04] px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{r.label}</span>
                      <span className="block text-xs text-ink-mute">Repéré sur tes relevés, vers le {r.day} de chaque mois</span>
                    </span>
                    <Amount value={r.amount} sign className="text-sm text-sage" />
                    <FormModal title="Enregistrer comme revenu prévu" action={saveExpectedIncome} triggerClassName="text-xs text-sage hover:underline" trigger="Enregistrer">
                      <IncomeForm defaults={{ label: r.label, amount: r.amount, expected_date: nextDay(r.day), recurrence: "mensuel", certainty: "sur" }} />
                    </FormModal>
                  </li>
                ))}
              </ul>
            )}
            {incomes.length ? (
              <ul className="space-y-1">
                {incomes.map(({ e, next }) => (
                  <li key={e.id} className="group flex items-center gap-3 rounded-lg px-1 py-1.5 hover:bg-panel-2/60">
                    <FormModal
                      title="Modifier le revenu"
                      action={saveExpectedIncome}
                      triggerClassName="min-w-0 flex-1 text-left"
                      trigger={
                        <span className="block min-w-0">
                          <span className="block truncate text-sm">{e.label}</span>
                          <span className="block truncate text-xs text-ink-mute">
                            {next[0] ? dateFr(next[0], { day: "numeric", month: "short" }) : "Pas dans les 90 jours"} · {RECURRENCE[e.recurrence]}
                            {e.certainty !== "sur" && <span className="text-gold"> · {CERTAINTY[e.certainty]}</span>}
                          </span>
                        </span>
                      }
                    >
                      <IncomeForm e={e} />
                    </FormModal>
                    <Amount value={e.amount} sign className="text-sm text-sage" />
                    <DeleteButton action={deleteExpectedIncome} id={e.id} icon reveal />
                  </li>
                ))}
                <li className="flex justify-between border-t border-line/60 px-1 pt-2 text-xs text-ink-mute">
                  <span>Total attendu sur 90 jours</span>
                  <span className="num text-ink-soft">{fmtNum(totalIn90)} CHF</span>
                </li>
              </ul>
            ) : (
              <div className="rounded-xl border border-dashed border-gold/40 bg-gold/[0.04] p-3 text-sm">
                <p className="text-ink-soft">Quels revenus vas-tu recevoir ces prochains mois, et à quelle date ?</p>
                <p className="mt-1 text-xs text-ink-mute">Salaire, 13e, bonus, remboursements… Ajoute-les ici ou laisse le copilote te les demander.</p>
                <Link
                  href={`/copilote?q=${encodeURIComponent("Demande-moi quels revenus je vais recevoir ces prochains mois (montant, date effective, récurrence, sûr ou probable) et enregistre-les un par un.")}`}
                  className="mt-2 inline-flex items-center gap-1 text-xs text-sage hover:underline"
                >
                  Répondre au copilote <ArrowRight className="size-3" />
                </Link>
              </div>
            )}
          </div>
          <div>
            <p className="eyebrow mb-2">Grosses sorties à venir</p>
            {bigOut.length ? (
              <ul className="space-y-1">
                {bigOut.map((f) => (
                  <li key={f.date + f.label} className="flex items-center gap-3 px-1 py-1.5">
                    <span className="num w-14 shrink-0 text-xs text-ink-mute">{dateFr(f.date, { day: "numeric", month: "short" })}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">{f.label}</span>
                    <Amount value={f.amount} className="text-sm" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-mute">Rien de prévu. Ajoute tes contrats et échéances pour une prévision complète.</p>
            )}
          </div>
        </div>
      </div>

      <div className="card card-pad rise flex flex-col">
        <div className="mb-3 flex items-center justify-between">
          <p className="eyebrow">Décisions à prendre</p>
          <span className="text-xs text-ink-mute">{decisions.length || "Aucune"}</span>
        </div>
        {decisions.length ? (
          <ul className="space-y-2">
            {decisions.map((d) => (
              <li key={d.key}>
                <Link
                  href={d.ask ? `/copilote?q=${encodeURIComponent(d.ask)}` : "/transactions"}
                  className="group flex gap-3 rounded-xl border border-line bg-bg-soft/60 p-3 transition-colors hover:border-sage/40"
                >
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${d.priority === 1 ? "bg-coral" : d.priority === 2 ? "bg-gold" : "bg-sky"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{d.title}</span>
                    <span className="mt-0.5 block text-xs text-ink-mute">{d.why}</span>
                    <span className="mt-1.5 inline-flex items-center gap-1 text-xs text-sage">
                      {d.ask ? "Décider avec le copilote" : "Catégoriser"} <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center text-sm text-ink-mute">
            <CircleHelp className="size-6" />
            Rien à trancher pour l&apos;instant.
          </div>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className={`num ${warn ? "text-coral" : value < 0 ? "text-coral" : "text-ink"}`}>{fmtNum(value)}</p>
    </div>
  );
}
