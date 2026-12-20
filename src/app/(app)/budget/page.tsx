import Link from "next/link";
import { CheckCircle2, Repeat } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { envelopePlan, type Envelope } from "@/lib/envelopes";
import { dateFr, fmtNum } from "@/lib/format";
import { Amount, Dot, PageHeader, Progress } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { BudgetInput } from "./budget-input";
import { SuggestBudgets } from "./suggest-budgets";
import { AccountSelect } from "./account-select";
import { FixedToggle } from "./fixed-toggle";
import { isFixedCategory, spendingSplit } from "@/lib/spending";
import { markTransferDone, saveAutoTransfer, undoTransfer } from "../actions";

export const metadata = { title: "Budget" };

export default async function BudgetPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const s = await loadSnapshot(supabase, user!.id);

  const spendById = new Map(s.byCategory.filter((c) => c.category).map((c) => [c.category!.id, c]));
  const rows = s.categories
    .filter((c) => c.kind === "depense")
    .map((c) => ({
      c,
      spent: spendById.get(c.id)?.spent ?? 0,
      avg3: spendById.get(c.id)?.avg3 ?? 0,
      budget: c.monthly_budget ? Number(c.monthly_budget) : null,
    }));
  const budgeted = rows.filter((r) => r.budget).sort((a, b) => b.spent / b.budget! - a.spent / a.budget!);
  const unbudgeted = rows.filter((r) => !r.budget).sort((a, b) => b.avg3 + b.spent - (a.avg3 + a.spent));
  const suggestions = unbudgeted.filter((r) => r.avg3 > 0).map((r) => ({ id: r.c.id, amount: Math.ceil(r.avg3 / 10) * 10 }));

  const totalBudget = budgeted.reduce((t, r) => t + r.budget!, 0);
  const spentBudgeted = budgeted.reduce((t, r) => t + r.spent, 0);
  const totalSpent = rows.reduce((t, r) => t + r.spent, 0);
  const income = s.profile?.monthly_income ? Number(s.profile.monthly_income) : s.totals.avgMonthlyIncome;
  const savingsTarget = (s.profile?.savings_rate_target ?? 20) / 100;
  const spendable = income * (1 - savingsTarget);

  const today = new Date();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthProgress = today.getDate() / daysInMonth;
  const daysLeft = daysInMonth - today.getDate();
  const leftToSpend = spendable - totalSpent;
  const plan = envelopePlan(s);
  const split = spendingSplit(s);
  const accountsLite = s.accounts.filter((a) => a.kind !== "investissement" && a.kind !== "3a").map((a) => ({ id: a.id, name: a.name }));

  return (
    <div>
      <PageHeader eyebrow={today.toLocaleDateString("fr-CH", { month: "long", year: "numeric" })} title="Budget">
        {suggestions.length > 0 && <SuggestBudgets suggestions={suggestions} />}
      </PageHeader>

      {/* Fixes et variables */}
      <section className="mb-6 grid gap-4 md:grid-cols-[1fr_1.4fr]">
        <div className="card card-pad rise">
          <p className="eyebrow">Dépenses fixes · prévues d&apos;avance</p>
          <p className="display num mt-2 text-3xl">{fmtNum(split.fixed.planned)}</p>
          <p className="text-xs text-ink-mute">CHF ce mois · loyer, assurances, abonnements, mensualités</p>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-ink-mute">Déjà payé</p>
              <p className="num">{fmtNum(split.fixed.paid)}</p>
            </div>
            <div>
              <p className="text-xs text-ink-mute">Encore à venir</p>
              <p className="num">{fmtNum(split.fixed.toCome)}</p>
            </div>
          </div>
        </div>
        <div className="card card-pad rise">
          <p className="eyebrow">Dépenses variables · reste à dépenser</p>
          {split.variable.budget > 0 ? (
            <>
              <p className={`display num mt-2 text-4xl ${split.variable.left < 0 ? "text-coral" : "text-sage"}`}>
                {split.variable.left < 0 ? `+${fmtNum(-split.variable.left)}` : fmtNum(split.variable.left)}
              </p>
              <p className="text-xs text-ink-mute">
                {split.variable.left < 0
                  ? "CHF de dépassement sur tes budgets variables"
                  : `CHF sur ${fmtNum(split.variable.budget)} · soit ${fmtNum(split.variable.perDay)} CHF/jour pendant ${split.daysLeft} j`}
              </p>
              <div className="mt-3">
                <Progress
                  value={split.variable.spent / split.variable.budget}
                  tone={split.variable.left < 0 ? "coral" : split.variable.spent > split.variable.budget * split.monthProgress * 1.15 ? "gold" : "sage"}
                />
              </div>
              {split.variable.rows.some((r) => r.status === "depasse" || r.status === "rythme") && (
                <ul className="mt-3 space-y-1 text-xs">
                  {split.variable.rows
                    .filter((r) => r.status === "depasse" || r.status === "rythme")
                    .map((r) => (
                      <li key={r.id} className={r.status === "depasse" ? "text-coral" : "text-gold"}>
                        {r.name} :{" "}
                        {r.status === "depasse" ? `dépassé de ${fmtNum(-(r.left ?? 0))} CHF` : `${fmtNum(r.spent)} sur ${fmtNum(r.budget ?? 0)}, plus vite que le mois`}
                      </li>
                    ))}
                </ul>
              )}
              {split.variable.unbudgetedSpent > 0 && (
                <p className="mt-2 text-xs text-ink-mute">+ {fmtNum(split.variable.unbudgetedSpent)} CHF dans des catégories variables sans budget.</p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-ink-mute">Fixe un budget sur tes catégories variables (courses, sorties…) : je te dirai combien il te reste à dépenser et te préviendrai si tu vas trop vite.</p>
          )}
        </div>
      </section>

      {/* Vue d'ensemble */}
      <section className="card card-pad rise mb-6">
        <div className="grid gap-6 md:grid-cols-4">
          <div>
            <p className="eyebrow">Dépensé ce mois</p>
            <p className="display num mt-2 text-4xl">{fmtNum(totalSpent)}</p>
            <p className="text-xs text-ink-mute">CHF, hors virements et épargne</p>
          </div>
          <div>
            <p className="eyebrow">Peut encore être dépensé</p>
            <p className={`display num mt-2 text-4xl ${leftToSpend < 0 ? "text-coral" : "text-sage"}`}>{fmtNum(leftToSpend)}</p>
            <p className="text-xs text-ink-mute">
              soit {fmtNum(Math.max(0, leftToSpend) / Math.max(daysLeft, 1))} CHF/jour sur {daysLeft} j
            </p>
          </div>
          <div>
            <p className="eyebrow">Revenu de référence</p>
            <p className="display num mt-2 text-4xl">{fmtNum(income)}</p>
            <p className="text-xs text-ink-mute">{s.profile?.monthly_income ? "déclaré dans ton profil" : "moyenne des 3 derniers mois"}</p>
          </div>
          <div>
            <p className="eyebrow">Épargne visée</p>
            <p className="display num mt-2 text-4xl">{fmtNum(income * savingsTarget)}</p>
            <p className="text-xs text-ink-mute">{Math.round(savingsTarget * 100)} % du revenu</p>
          </div>
        </div>
        <div className="mt-6">
          <div className="relative h-3 overflow-hidden rounded-full bg-line/70">
            <div
              className={`bar-grow h-full rounded-full ${totalSpent > spendable ? "bg-coral" : totalSpent > spendable * monthProgress * 1.1 ? "bg-gold" : "bg-sage"}`}
              style={{ width: `${Math.min(100, (totalSpent / Math.max(spendable, 1)) * 100)}%` }}
            />
            <span className="absolute inset-y-0 w-0.5 bg-ink/70" style={{ left: `${monthProgress * 100}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-xs text-ink-mute">
            <span>
              {Math.round((totalSpent / Math.max(spendable, 1)) * 100)} % du disponible dépensé · le trait = aujourd&apos;hui ({Math.round(monthProgress * 100)} % du mois)
            </span>
            <span className="num">
              {fmtNum(spentBudgeted)} / {fmtNum(totalBudget)} CHF sur les catégories budgétées
            </span>
          </div>
        </div>
      </section>

      {budgeted.length > 0 && accountsLite.length > 1 && <Envelopes plan={plan} />}

      {/* Catégories avec budget */}
      {budgeted.length > 0 && (
        <section className="mb-8">
          <p className="eyebrow mb-3 px-1">Catégories suivies</p>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {budgeted.map(({ c, spent, avg3, budget }) => {
              const ratio = spent / budget!;
              const pace = spent / Math.max(budget! * monthProgress, 1);
              const tone = ratio >= 1 ? "coral" : pace > 1.15 ? "gold" : "sage";
              const color = tone === "coral" ? "bg-coral" : tone === "gold" ? "bg-gold" : "bg-sage";
              const left = budget! - spent;
              return (
                <div key={c.id} className="card card-pad rise flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Dot color={c.color} />
                      <p className="truncate font-medium">{c.name}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <FixedToggle id={c.id} fixed={isFixedCategory(c)} />
                      <BudgetInput id={c.id} value={budget} suggestion={null} compact />
                    </div>
                  </div>
                  {accountsLite.length > 1 && <AccountSelect id={c.id} value={c.account_id ?? null} accounts={accountsLite} />}
                  <div>
                    <p className={`display num text-3xl ${left < 0 ? "text-coral" : ""}`}>
                      {left < 0 ? `+${fmtNum(-left)}` : fmtNum(left)}
                      <span className="ml-1.5 text-sm text-ink-mute">{left < 0 ? "CHF de dépassement" : "CHF restants"}</span>
                    </p>
                  </div>
                  <div>
                    <div className="relative h-2 overflow-hidden rounded-full bg-line/70">
                      <div className={`bar-grow h-full rounded-full ${color}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                      <span className="absolute inset-y-0 w-0.5 bg-ink/60" style={{ left: `${monthProgress * 100}%` }} />
                    </div>
                    <div className="mt-2 flex justify-between text-xs text-ink-mute">
                      <span className="num">
                        <Amount value={spent} className="text-ink-soft" /> / {fmtNum(budget!)}
                      </span>
                      <span className="num">moy. 3 mois {fmtNum(avg3)}</span>
                    </div>
                  </div>
                  {tone !== "sage" && (
                    <p className={`text-xs ${tone === "coral" ? "text-coral" : "text-gold"}`}>
                      {tone === "coral" ? "Budget dépassé." : `Rythme trop rapide : ${Math.round(ratio * 100)} % dépensé à ${Math.round(monthProgress * 100)} % du mois.`}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Catégories sans budget */}
      <section>
        <p className="eyebrow mb-3 px-1">{budgeted.length ? "Sans budget" : "Fixe un budget par catégorie"}</p>
        <div className="card divide-y divide-line/60">
          {unbudgeted.map(({ c, spent, avg3 }) => (
            <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 md:grid-cols-[minmax(0,1fr)_9rem_9rem_13rem]">
              <span className="flex min-w-0 items-center gap-2.5 text-sm">
                <Dot color={c.color} /> <span className="truncate">{c.name}</span>
              </span>
              <span className="hidden text-right text-sm md:block">
                <span className="text-xs text-ink-mute">ce mois </span>
                <Amount value={spent} />
              </span>
              <span className="hidden text-right text-sm text-ink-mute md:block">
                <span className="text-xs">moy. </span>
                <span className="num">{fmtNum(avg3)}</span>
              </span>
              <div className="flex items-center justify-end gap-1.5">
                <FixedToggle id={c.id} fixed={isFixedCategory(c)} />
                <BudgetInput id={c.id} value={null} suggestion={avg3 > 0 ? Math.ceil(avg3 / 10) * 10 : null} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Enveloppes : combien virer sur chaque compte ce mois-ci, et validation du virement */
function Envelopes({ plan }: { plan: ReturnType<typeof envelopePlan> }) {
  const { month, envelopes, unassigned, mismatches } = plan;
  const monthName = new Date(month + "-01T00:00:00").toLocaleDateString("fr-CH", { month: "long" });
  if (!envelopes.length) {
    return (
      <section className="mb-8 rounded-2xl border border-dashed border-line-strong/70 p-5 text-sm text-ink-mute">
        <p className="font-medium text-ink-soft">Enveloppes : un compte par budget</p>
        <p className="mt-1">
          Choisis « Payé depuis » sur tes catégories ci-dessous (ex. Shopping et Restaurants → Revolut CHF). Chaque mois, je te dis combien virer sur chaque compte et tu valides le virement ici. S&apos;il part en ordre permanent, je le repère dans tes relevés.
        </p>
      </section>
    );
  }
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 px-1">
        <p className="eyebrow">Enveloppes · virements de {monthName}</p>
        {unassigned > 0 && <p className="text-xs text-ink-mute">{fmtNum(unassigned)} CHF de budgets restent sur le compte principal</p>}
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {envelopes.map((e) => (
          <EnvelopeCard key={e.accountId} e={e} month={month} />
        ))}
      </div>
      {mismatches.length > 0 && (
        <div className="mt-3 rounded-xl border border-gold/40 bg-gold/5 p-3 text-xs text-gold">
          <p className="mb-1 font-medium">Payé depuis le mauvais compte ce mois-ci</p>
          <ul className="space-y-0.5">
            {mismatches.map((m) => (
              <li key={m.categoryId}>
                <Link href={`/transactions?cat=${m.categoryId}&mois=${month}`} className="hover:underline">
                  {m.categoryName} : {m.count} dépense{m.count > 1 ? "s" : ""}, {fmtNum(m.amount, 2)} CHF depuis {m.paidFrom.join(", ")} (prévu : {m.expectedAccount})
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function EnvelopeCard({ e, month }: { e: Envelope; month: string }) {
  const st = e.status;
  const ratio = e.total > 0 ? e.spent / e.total : 0;
  const markForm = (
    <form action={markTransferDone} className="flex items-center gap-2">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="account_id" value={e.accountId} />
      <label className="flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2 focus-within:border-sage/60">
        <input name="amount" defaultValue={(e.topUp ?? e.expected).toFixed(2)} inputMode="decimal" aria-label="Montant viré" className="num w-20 bg-transparent py-1 text-right text-sm outline-none" />
        <span className="text-[10px] text-ink-mute">CHF</span>
      </label>
      <button className="rounded-lg border border-sage/40 px-2.5 py-1 text-xs text-sage hover:bg-sage/10">Virement fait</button>
    </form>
  );
  return (
    <div className="card card-pad flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{e.accountName}</p>
          <p className="text-xs text-ink-mute">{e.categories.map((c) => `${c.name} ${fmtNum(c.budget)}`).join(" · ")}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="eyebrow">À virer</p>
          <p className="display num text-2xl">
            {fmtNum(e.expected)}
            <span className="ml-1 text-xs text-ink-mute">CHF</span>
          </p>
        </div>
      </div>

      <div>
        <Progress value={ratio} tone={ratio >= 1 ? "coral" : ratio > 0.8 ? "gold" : "sage"} />
        <p className="mt-1.5 flex justify-between text-xs text-ink-mute">
          <span className="num">
            {fmtNum(e.spent)} / {fmtNum(e.total)} CHF dépensés
          </span>
          <span className="num">
            solde {fmtNum(e.balance)} {e.currency}
          </span>
        </p>
      </div>

      {st.kind === "fait" ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-sage">
          <CheckCircle2 className="size-4" />
          <span>
            {fmtNum(st.amount, 2)} CHF virés le {dateFr(st.date, { day: "numeric", month: "short" })}
            {st.how === "detecte" && <span className="text-xs text-ink-mute"> · vu sur le relevé</span>}
          </span>
          {st.how === "coche" && e.transfer && (
            <form action={undoTransfer} className="ml-auto">
              <input type="hidden" name="id" value={e.transfer.id} />
              <button className="text-xs text-ink-mute hover:text-ink">Annuler</button>
            </form>
          )}
        </div>
      ) : st.kind === "auto-a-venir" ? (
        <p className="flex items-center gap-1.5 text-xs text-ink-mute">
          <Repeat className="size-3.5" /> Ordre permanent le {dateFr(st.date, { day: "numeric", month: "long" })} : rien à faire.
        </p>
      ) : (
        <div className="space-y-2">
          {st.kind === "auto-a-verifier" && (
            <p className={`flex items-center gap-1.5 text-xs ${st.late ? "text-gold" : "text-ink-mute"}`}>
              <Repeat className="size-3.5" /> Ordre permanent prévu le {dateFr(st.date, { day: "numeric", month: "long" })}, pas encore vu sur le relevé : importe-le, ou confirme ici.
            </p>
          )}
          {e.topUp != null && <p className="text-xs text-ink-mute">Il reste {fmtNum(e.balance)} {e.currency} sur le compte : {fmtNum(e.topUp)} CHF suffisent pour compléter l&apos;enveloppe.</p>}
          {markForm}
        </div>
      )}

      {e.autoGap != null && (
        <p className="text-xs text-gold">
          L&apos;ordre permanent vire {fmtNum(e.auto!.amount!, 2)} CHF pour {fmtNum(e.total, 2)} CHF de budgets : ajuste-le à la banque, puis ici.
        </p>
      )}

      <div className="mt-auto border-t border-line pt-3 text-xs">
        <FormModal
          title={`Ordre permanent vers ${e.accountName}`}
          action={saveAutoTransfer}
          triggerClassName="inline-flex items-center gap-1 text-ink-mute hover:text-ink"
          trigger={
            <>
              <Repeat className="size-3.5" /> {e.auto ? `Ordre permanent le ${e.auto.day}${e.auto.amount != null ? ` · ${fmtNum(e.auto.amount)} CHF` : ""}` : "Passer en virement automatique"}
            </>
          }
        >
          <input type="hidden" name="account_id" value={e.accountId} />
          <p className="text-sm text-ink-soft">
            Crée l&apos;ordre permanent dans ton e-banking (depuis ton compte principal vers {e.accountName}), puis indique-le ici : je vérifierai chaque mois qu&apos;il est bien arrivé sur le relevé.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Jour du mois">
              <input name="auto_transfer_day" className="input num" inputMode="numeric" defaultValue={e.auto?.day ?? ""} placeholder="Ex. 25" />
            </Field>
            <Field label="Montant (CHF)">
              <input name="auto_transfer_amount" className="input num" inputMode="decimal" defaultValue={e.auto?.amount ?? e.total} />
            </Field>
          </div>
          <p className="text-xs text-ink-mute">Laisse le jour vide pour revenir au virement à la main.</p>
        </FormModal>
      </div>
    </div>
  );
}
