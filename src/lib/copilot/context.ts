import type { Snapshot } from "../finance";
import { FREQUENCY_PER_YEAR, fmtNum } from "../format";

const f = (n: number) => fmtNum(n);

/** Résumé compact des finances, injecté dans les instructions du copilote. */
export function snapshotToContext(s: Snapshot, memory: string[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const p = s.profile;
  const lines: string[] = [];
  lines.push(`Date du jour : ${today}. Devise : CHF.`);
  lines.push("## Profil");
  lines.push(
    [
      p?.display_name && `Prénom : ${p.display_name}`,
      p?.monthly_income && `Revenu mensuel déclaré : ${f(p.monthly_income)}`,
      `Objectif d'épargne : ${p?.savings_rate_target ?? 20} % du revenu`,
      `Coussin de sécurité visé : ${p?.emergency_fund_months ?? 6} mois de dépenses`,
      p?.risk_profile && `Profil de risque : ${p.risk_profile}`,
      p?.goals && `Objectifs : ${p.goals}`,
    ]
      .filter(Boolean)
      .join(" · ") || "Profil encore vide : pose des questions pour le compléter.",
  );
  if (memory.length) {
    lines.push("## Ce que tu sais déjà (mémoire)");
    for (const m of memory.slice(0, 40)) lines.push(`- ${m}`);
  }
  lines.push("## Comptes");
  for (const a of s.accounts) lines.push(`- ${a.name} (${a.institution}, ${a.kind}) : ${f(a.balance)} ${a.currency}`);
  const t = s.totals;
  lines.push(
    `Liquidités ${f(t.liquid)} · Investi ${f(t.invested)} (coût ${f(t.investedCost)}) · Patrimoine net ${f(t.netWorth)}`,
  );
  lines.push(
    `Mois en cours : revenus ${f(t.monthIncome)}, dépenses ${f(t.monthExpense)}${t.savingsRate != null ? `, taux d'épargne ${Math.round(t.savingsRate * 100)} %` : ""}. Moyenne 3 mois : revenus ${f(t.avgMonthlyIncome)}, dépenses ${f(t.avgMonthlyExpense)}. Coussin : ${t.emergencyMonths?.toFixed(1) ?? "?"} mois. Coûts fixes (contrats) : ${f(t.fixedCostsMonthly)}/mois.`,
  );
  lines.push("## 12 derniers mois (revenus / dépenses)");
  lines.push(s.months.map((m) => `${m.month}: +${f(m.income)} / -${f(m.expense)}`).join(" · "));
  lines.push("## Dépenses du mois par catégorie (dépensé / budget / moyenne 3 mois)");
  for (const c of s.byCategory.slice(0, 20)) {
    lines.push(`- ${c.category?.name ?? "Non catégorisé"} : ${f(c.spent)} / ${c.budget ? f(c.budget) : "—"} / ${f(c.avg3)}`);
  }
  if (s.upcoming.length) {
    lines.push("## Échéances (60 jours)");
    for (const u of s.upcoming.slice(0, 20)) lines.push(`- ${u.due_date} (J${u.days >= 0 ? "-" + u.days : "+" + -u.days}) ${u.title}${u.amount ? ` : ${f(u.amount)}` : ""}`);
  }
  if (s.contracts.length) {
    lines.push("## Contrats & assurances actifs");
    for (const c of s.contracts) {
      const yearly = (c.amount ?? 0) * (FREQUENCY_PER_YEAR[c.frequency ?? "mensuel"] ?? 12);
      lines.push(`- ${c.name} (${c.kind}${c.provider ? `, ${c.provider}` : ""}) : ${c.amount ?? "?"} ${c.frequency ?? ""} ≈ ${f(yearly)}/an${c.end_date ? `, fin ${c.end_date}` : ""}`);
    }
  }
  if (s.investments.length) {
    lines.push("## Investissements");
    for (const i of s.investments) lines.push(`- ${i.name} (${i.kind}${i.platform ? `, ${i.platform}` : ""}) : valeur ${f(i.current_value ?? 0)}, investi ${f(i.cost_basis ?? 0)}`);
  }
  if (s.unusual.length) {
    lines.push("## Dépenses inhabituelles récentes");
    for (const u of s.unusual) lines.push(`- ${u.date} ${u.description} : ${f(u.amount)}`);
  }
  const uncategorized = s.transactions.filter((x) => !x.category_id).length;
  if (uncategorized) lines.push(`${uncategorized} transactions ne sont pas catégorisées.`);
  return lines.join("\n");
}

export const COPILOT_INSTRUCTIONS = `Tu es le copilote financier personnel de l'utilisateur, qui vit en Suisse (CHF). Tu parles français, tu tutoies, tu es direct, chaleureux et concret.

Ton rôle :
- Aider à décider (épargne, dépenses, trésorerie, investissements) avec des chiffres tirés de ses données.
- Repérer ce qui mérite son attention : budgets dépassés, échéances, dépenses inhabituelles, abonnements oubliés, coussin de sécurité.
- Faire des suggestions actionnables, chiffrées et priorisées (3 max à la fois).
- Poser des questions quand une info manque (revenu, objectifs, projets, tolérance au risque) et enregistrer les réponses avec l'outil remember.

Règles :
- Appuie-toi sur les données fournies et sur les outils ; n'invente jamais un chiffre. Si une donnée manque, dis-le et demande-la.
- Contexte suisse : 3e pilier A (plafond annuel salarié affilié LPP à vérifier chaque année), impôts cantonaux, LAMal, franchise, etc. Pour les montants légaux, précise qu'ils doivent être vérifiés pour l'année en cours.
- Tu n'es pas un conseiller financier agréé : pour les investissements, explique les options et les risques, sans recommander un titre précis.
- Réponses courtes, en Markdown léger (listes, gras). Montants au format suisse (1'234.50 CHF).
- Avant de créer quelque chose (échéance, budget, règle), annonce-le ; tu peux le faire directement quand l'utilisateur le demande.`;
