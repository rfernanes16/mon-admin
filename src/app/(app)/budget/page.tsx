import { createClient } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { Amount, Dot, PageHeader, Progress } from "@/components/ui";
import { BudgetInput } from "./budget-input";
import { fmtNum } from "@/lib/format";

export const metadata = { title: "Budget" };

export default async function BudgetPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const s = await loadSnapshot(supabase, user!.id);

  const spendById = new Map(s.byCategory.filter((c) => c.category).map((c) => [c.category!.id, c]));
  const expenseCats = s.categories.filter((c) => c.kind === "depense");
  const rows = expenseCats
    .map((c) => ({ c, spent: spendById.get(c.id)?.spent ?? 0, avg3: spendById.get(c.id)?.avg3 ?? 0, budget: c.monthly_budget ? Number(c.monthly_budget) : null }))
    .sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0) || b.spent - a.spent);

  const totalBudget = rows.reduce((s, r) => s + (r.budget ?? 0), 0);
  const totalSpent = rows.reduce((s, r) => s + r.spent, 0);
  const income = s.profile?.monthly_income ? Number(s.profile.monthly_income) : s.totals.avgMonthlyIncome;
  const savingsTarget = (s.profile?.savings_rate_target ?? 20) / 100;
  const room = income * (1 - savingsTarget) - totalBudget;

  const today = new Date();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthProgress = today.getDate() / daysInMonth;

  return (
    <div>
      <PageHeader eyebrow={today.toLocaleDateString("fr-CH", { month: "long", year: "numeric" })} title="Budget" />

      <section className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="card card-pad">
          <p className="eyebrow">Dépensé ce mois</p>
          <p className="display num mt-2 text-4xl">{fmtNum(totalSpent)}</p>
          <p className="mt-1 text-sm text-ink-mute">sur {fmtNum(totalBudget)} CHF budgétés</p>
          <div className="mt-4">
            <Progress value={totalBudget ? totalSpent / totalBudget : 0} tone={totalSpent > totalBudget * monthProgress * 1.1 ? "gold" : "sage"} />
            <p className="mt-2 text-xs text-ink-mute">Mois écoulé à {Math.round(monthProgress * 100)} %</p>
          </div>
        </div>
        <div className="card card-pad">
          <p className="eyebrow">Revenu de référence</p>
          <p className="mt-2">
            <Amount value={income} className="display text-4xl" />
          </p>
          <p className="mt-1 text-sm text-ink-mute">{s.profile?.monthly_income ? "Déclaré dans ton profil" : "Moyenne des 3 derniers mois"}</p>
        </div>
        <div className="card card-pad">
          <p className="eyebrow">Marge après épargne ({Math.round(savingsTarget * 100)} %)</p>
          <p className="mt-2">
            <Amount value={room} className={`display text-4xl ${room < 0 ? "text-coral" : "text-sage"}`} />
          </p>
          <p className="mt-1 text-sm text-ink-mute">{room < 0 ? "Tes budgets dépassent ce que tu peux dépenser en tenant ton objectif d'épargne." : "Ce qu'il reste à répartir sans toucher à ton épargne."}</p>
        </div>
      </section>

      <div className="card">
        <div className="hidden grid-cols-[1.4fr_2fr_0.8fr_0.8fr_0.9fr] gap-4 border-b border-line px-5 py-3 text-xs text-ink-mute md:grid">
          <span>Catégorie</span>
          <span>Progression</span>
          <span className="text-right">Dépensé</span>
          <span className="text-right">Moy. 3 mois</span>
          <span className="text-right">Budget</span>
        </div>
        {rows.map(({ c, spent, avg3, budget }) => {
          const ratio = budget ? spent / budget : 0;
          return (
            <div key={c.id} className="table-row grid grid-cols-2 items-center gap-x-4 gap-y-2 px-5 py-3.5 md:grid-cols-[1.4fr_2fr_0.8fr_0.8fr_0.9fr]">
              <span className="flex items-center gap-2.5 text-sm">
                <Dot color={c.color} /> {c.name}
              </span>
              <div className="order-last col-span-2 md:order-none md:col-span-1">
                {budget ? (
                  <div className="relative">
                    <Progress value={ratio} tone={ratio >= 1 ? "coral" : ratio >= 0.8 ? "gold" : "sage"} />
                    <span className="absolute -top-1 h-3.5 w-px bg-ink-mute/60" style={{ left: `${monthProgress * 100}%` }} title="Aujourd'hui" />
                  </div>
                ) : (
                  <span className="text-xs text-ink-mute">Pas de budget</span>
                )}
              </div>
              <Amount value={spent} className={`hidden text-right text-sm md:block ${budget && spent > budget ? "text-coral" : ""}`} />
              <Amount value={avg3} className="hidden text-right text-sm text-ink-mute md:block" />
              <div className="flex justify-end">
                <BudgetInput id={c.id} value={budget} suggestion={avg3 > 0 ? Math.ceil(avg3 / 10) * 10 : null} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 px-1 text-xs text-ink-mute">Astuce : la moyenne des 3 derniers mois est proposée comme budget de départ. Le trait vertical indique où on en est dans le mois.</p>
    </div>
  );
}
