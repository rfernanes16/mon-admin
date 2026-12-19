import { createClient } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { fmtNum } from "@/lib/format";
import { Amount, Dot, PageHeader } from "@/components/ui";
import { BudgetInput } from "./budget-input";
import { SuggestBudgets } from "./suggest-budgets";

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

  return (
    <div>
      <PageHeader eyebrow={today.toLocaleDateString("fr-CH", { month: "long", year: "numeric" })} title="Budget">
        {suggestions.length > 0 && <SuggestBudgets suggestions={suggestions} />}
      </PageHeader>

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
                    <BudgetInput id={c.id} value={budget} suggestion={null} compact />
                  </div>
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
              <div className="flex justify-end">
                <BudgetInput id={c.id} value={null} suggestion={avg3 > 0 ? Math.ceil(avg3 / 10) * 10 : null} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
