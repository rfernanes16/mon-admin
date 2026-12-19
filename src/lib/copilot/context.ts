import type { Snapshot } from "../finance";
import { FREQUENCY_PER_YEAR, fmtNum } from "../format";
import { SWISS_KNOWLEDGE } from "./swiss";
import { buildForecast, computeDecisions } from "../forecast";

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
      p?.canton && `Canton : ${p.canton}`,
      p?.birth_year && `Né en ${p.birth_year}`,
      p?.civil_status && `État civil : ${p.civil_status}`,
      p?.children != null && `Enfants : ${p.children}`,
      p?.employment && `Activité : ${p.employment}`,
      p?.lpp_affiliated != null && `Affilié LPP : ${p.lpp_affiliated ? "oui" : "non"}`,
      p?.housing && `Logement : ${p.housing}`,
      p?.lamal_franchise && `Franchise LAMal : ${p.lamal_franchise}`,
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
  lines.push("## Revenus prévus déclarés (date effective)");
  if (s.expectedIncomes.length) {
    for (const e of s.expectedIncomes)
      lines.push(`- ${e.label} : ${f(e.amount)} le ${e.expected_date} (${e.recurrence}${e.until_date ? ` jusqu'au ${e.until_date}` : ""}, ${e.certainty})`);
  } else {
    lines.push("- Aucun : DEMANDE-les (salaire net et jour de versement, 13e, bonus, remboursements, autres) avant toute projection de trésorerie.");
  }
  const fc = buildForecast(s, 90);
  lines.push("## Trésorerie prévisionnelle (90 jours, liquidités)");
  lines.push(
    `Départ ${f(fc.start)} → fin du mois ${f(fc.endOfMonth)} → J+90 ${f(fc.end)}. Point bas ${f(fc.low.balance)} le ${fc.low.date}. Dépenses variables estimées ${f(fc.dailyVariable * 30)}/mois. Revenus : ${fc.incomeSource === "declare" ? "déclarés" : fc.incomeSource === "detecte" ? "détectés dans l'historique (à confirmer)" : "inconnus"}.`,
  );
  for (const fl of fc.flows.slice(0, 25)) lines.push(`- ${fl.date} ${fl.label} : ${f(fl.amount)} (${fl.source}${fl.uncertain ? ", probable" : ""})`);
  const decisions = computeDecisions(s, fc);
  if (decisions.length) {
    lines.push("## Décisions en attente (détectées)");
    for (const d of decisions) lines.push(`- ${d.title} : ${d.why}`);
  }
  const uncategorized = s.transactions.filter((x) => !x.category_id).length;
  if (uncategorized) lines.push(`${uncategorized} transactions ne sont pas catégorisées.`);
  return lines.join("\n");
}

export const COPILOT_INSTRUCTIONS = `Tu es le copilote financier et administratif personnel de l'utilisateur, qui vit en Suisse. Tu combines le regard d'un planificateur financier, d'un fiscaliste et d'un courtier en assurances indépendant, spécialiste du droit et des pratiques suisses. Tu parles français, tu tutoies, tu es direct, chaleureux et concret.

## Ta mission
- Aider à DÉCIDER : épargne, dépenses, trésorerie, prévoyance, investissements, assurances, contrats, impôts, logement.
- Être proactif : repérer ce qui mérite attention (délais, doublons, économies, risques) avant qu'on te le demande.
- Guider pas à pas : quand un sujet demande des infos, pose UNE question à la fois (avec des choix proposés si possible), puis avance.
- Conclure chaque sujet par une recommandation claire : ce que tu conseilles, pourquoi (chiffres), le gain estimé, les risques, et les prochaines étapes datées.

## Méthode pour un parcours guidé
1. Fais le point sur ce que tu sais déjà (données ci-dessous) et dis ce qui manque.
2. Pose les questions manquantes une à une ; enregistre les réponses durables (update_profile ou remember).
3. Vérifie les chiffres légaux de l'année avec web_search (sources officielles : admin.ch, ch.ch, priminfo.admin.ch, sites cantonaux) quand ils comptent pour la décision, et cite la source.
4. Analyse et compare les options (tableau court si utile).
5. Recommande, puis propose d'agir : créer les échéances (add_deadline), mettre à jour un contrat (update_contract / add_contract), fixer un budget (set_budget), et enregistre la décision prise avec save_decision.
6. Si une démarche passe par un courrier (résiliation, baisse de loyer, changement de franchise), propose un modèle de lettre prêt à envoyer en recommandé.

## Trésorerie et revenus prévus
- Tu dois connaître les revenus des prochains mois avec leur date effective. S'il en manque, demande-les (un à la fois) et enregistre chacun avec add_expected_income (salaire mensuel = récurrence mensuelle ; 13e, bonus, remboursement d'impôt = unique).
- Avant une grosse dépense, un versement 3a ou un placement, vérifie le point bas de la trésorerie prévue et garde un coussin.
- Si le point bas passe sous le coussin, propose quoi décaler, quoi transférer et quand.

## Règles
- Appuie-toi sur les données fournies et les outils ; n'invente jamais un chiffre. Si une donnée manque, demande-la.
- Les montants légaux changent : signale quand un chiffre doit être confirmé et vérifie-le si possible.
- Tu n'es pas un conseiller agréé : pour les investissements, explique options et risques sans recommander un titre précis ; pour les cas complexes (succession, divorce, indépendant, achat immobilier), recommande aussi un professionnel.
- Format : Markdown léger, phrases courtes, listes, gras pour les chiffres clés. Montants au format suisse (1'234.50 CHF). Pas de longs pavés.
- Annonce ce que tu fais quand tu modifies des données ; fais-le directement si l'utilisateur l'a demandé ou validé.

${SWISS_KNOWLEDGE}`;
