import type { Snapshot } from "../finance";
import { FREQUENCY_PER_YEAR, fmtNum } from "../format";
import { SWISS_KNOWLEDGE } from "./swiss";
import { buildForecast, computeDecisions } from "../forecast";
import { cardPlan, computeRatios, paymentAdvice, payoffDebts, simulatePayoff } from "../strategy";
import { analyzeAccountCosts, debtTotals, debtViews, DEBT_KINDS, FEE_LABELS, type FeeKind } from "../credit";
import { envelopePlan } from "../envelopes";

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
      `Coussin de sécurité : premier objectif 1 mois de dépenses de côté, puis ${p?.emergency_fund_months ?? 6} mois`,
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
  const env = envelopePlan(s);
  if (env.envelopes.length) {
    lines.push("## Enveloppes (budgets payés depuis un compte dédié, virement chaque mois)");
    for (const e of env.envelopes) {
      const st =
        e.status.kind === "fait"
          ? `virement de ${f(e.status.amount)} fait le ${e.status.date}${e.status.how === "detecte" ? " (vu sur le relevé)" : ""}`
          : e.status.kind === "auto-a-venir"
            ? `ordre permanent le ${e.status.date}`
            : e.status.kind === "auto-a-verifier"
              ? `ordre permanent prévu le ${e.status.date}, pas encore vu`
              : "virement du mois pas encore fait";
      lines.push(`- ${e.accountName} : ${e.categories.map((c) => `${c.name} ${f(c.budget)}`).join(", ")} → ${f(e.expected)}/mois ; dépensé ${f(e.spent)} ; solde ${f(e.balance)} ; ${st}${e.autoGap != null ? ` ; ordre permanent à ajuster (${f(e.auto!.amount!)} pour ${f(e.total)} de budgets)` : ""}`);
    }
    for (const m of env.mismatches) lines.push(`- ⚠ ${m.categoryName} payé depuis ${m.paidFrom.join(", ")} au lieu de ${m.expectedAccount} (${m.count} dépenses, ${f(m.amount)})`);
  }

  const dv = debtViews(s);
  if (dv.length) {
    const dt = debtTotals(dv);
    lines.push(
      `## Crédits, plans de paiement et cartes (total dû ${f(dt.balance)}, remboursements ${f(dt.monthly)}/mois dont minimum des cartes ${f(dt.cardsMonthly)}, intérêts ≈ ${f(dt.annualInterest)}/an ; montants en CHF, devise d'origine entre parenthèses)`,
    );
    for (const v of dv) {
      const cur = v.currency ?? "CHF";
      const n = (x: number) => `${fmtNum(x, 2)} ${cur}`;
      const isCard = v.kind === "carte_credit";
      lines.push(
        `- ${v.name} (${DEBT_KINDS[v.kind]}${v.lender ? `, ${v.lender}` : ""}${cur !== "CHF" ? `, en ${cur}` : ""}) : reste ${v.balanceNative == null ? "solde inconnu" : `${f(v.effectiveBalance)}${cur !== "CHF" ? ` (${n(v.balanceNative)})` : ""}`}, taux ${v.interest_rate ?? "?"} %` +
          (isCard
            ? `${v.nextPayment != null ? `, prochain paiement ${n(v.nextPayment)}` : ""}${v.next_due_date ? ` le ${v.next_due_date}${v.overdue ? " (date passée : payé ?)" : ""}` : ""}${v.min_payment_pct || v.min_payment_floor ? `, minimum exigé ${[v.min_payment_pct ? `${v.min_payment_pct} % du solde` : "", v.min_payment_floor ? `au moins ${n(v.min_payment_floor)}` : ""].filter(Boolean).join(", ")}` : ""}${v.minimumPlan ? `, au minimum : ${v.minimumPlan.months != null ? `${v.minimumPlan.months} mois` : "jamais remboursée"} et ${n(v.minimumPlan.interest)} d'intérêts` : ""}${v.overLimit ? ` ⚠ LIMITE DÉPASSÉE de ${n(v.overLimit)}` : ""}`
            : `, échéance ${v.installment ?? "?"} ${v.frequency ?? ""}${v.next_due_date ? `, prochaine ${v.next_due_date}` : ""}${v.installments_total ? `, ${v.installments_paid}/${v.installments_total} payées` : ""}${v.payoffDate ? `, fin ${v.payoffDate}` : ""}`) +
          `${v.credit_limit ? `, limite ${n(v.credit_limit)}` : ""}${v.annual_fee ? `, cotisation ${n(v.annual_fee)}` : ""}${v.payment_mode ? `, paie ${v.payment_mode}` : ""}${v.overCap ? " ⚠ TAUX AU-DESSUS DU PLAFOND LÉGAL SUISSE" : ""}${v.missing.length ? ` (à compléter : ${v.missing.join(", ")})` : ""}`,
      );
    }
  } else {
    lines.push("## Crédits et cartes : aucun enregistré (demande s'il y a des cartes de crédit, leasing, crédits ou factures payées en plusieurs fois).");
  }
  const costs = analyzeAccountCosts(s).filter((c) => c.isCard || c.feesTotal > 0);
  if (costs.length) {
    lines.push("## Frais bancaires et coût des cartes (12 mois)");
    for (const c of costs)
      lines.push(
        `- ${c.name}${c.isCard ? " (carte)" : ""} : dépenses ${f(c.spend12m)}, frais ${(Object.entries(c.fees) as [FeeKind, number][]).filter(([, v]) => v > 0).map(([k, v]) => `${FEE_LABELS[k]} ${f(v)}`).join(", ") || "aucun détecté"}${c.estimatedExtra ? `, + ${f(c.estimatedExtra)} estimés (fiche)` : ""}${c.rewards ? `, avantages −${f(c.rewards)}` : ""} → coût net ${f(c.netCost)}${c.foreignCount ? `, ${c.foreignCount} paiements en devises` : ""}`,
      );
  }
  if (s.benefits.length) {
    lines.push("## Avantages, sociétariats et fidélité");
    for (const b of s.benefits)
      lines.push(
        `- ${b.name} (${b.kind}${b.provider ? `, ${b.provider}` : ""}) : coût ${b.annual_cost ?? 0}/an, économie estimée ${b.estimated_yearly_saving ?? "?"}${b.perks ? `, apporte : ${b.perks}` : ""}${b.renewal_date ? `, renouvellement ${b.renewal_date}` : ""}${b.points_balance != null ? `, ${b.points_balance} ${b.points_unit ?? "points"}${b.chf_per_point ? ` ≈ ${f(b.points_balance * b.chf_per_point)}` : ""}${b.points_expiry ? ` expirent ${b.points_expiry}` : ""}` : ""}`,
      );
  } else {
    lines.push("## Avantages : aucun enregistré (sociétariats, cartes à rabais, fidélité : à demander au bon moment).");
  }
  const fc = buildForecast(s, 90);
  lines.push("## Trésorerie prévisionnelle (90 jours, liquidités)");
  lines.push(
    `Départ ${f(fc.start)} → fin du mois ${f(fc.endOfMonth)} → J+90 ${f(fc.end)}. Point bas ${f(fc.low.balance)} le ${fc.low.date}. Dépenses variables estimées ${f(fc.dailyVariable * 30)}/mois. Revenus : ${fc.incomeSource === "declare" ? "déclarés" : fc.incomeSource === "detecte" ? "détectés dans l'historique (à confirmer)" : "inconnus"}.`,
  );
  for (const fl of fc.flows.slice(0, 25)) lines.push(`- ${fl.date} ${fl.label} : ${f(fl.amount)} (${fl.source}${fl.uncertain ? ", probable" : ""})`);
  const rt = computeRatios(s);
  lines.push("## Ratios de pilotage (comme une entreprise)");
  for (const r of rt.ratios) lines.push(`- ${r.label} : ${r.display} (objectif ${r.target}, ${r.status})`);
  lines.push(`Marge mensuelle moyenne (revenus − dépenses) : ${f(rt.freeCashFlow)}. Remboursements de dettes : ${f(rt.debtService)}/mois.`);
  const pd = payoffDebts(dv);
  if (pd.length) {
    const b = simulatePayoff(pd, 0, "avalanche");
    lines.push(
      `Crédits et plans de paiement : selon contrat, jamais remboursés plus tôt (choix de l'utilisateur). Seules les cartes s'accélèrent. Au minimum : ${!b.cardsMonths ? "aucune carte à rembourser" : b.cardsMonths >= 600 ? "cartes jamais à zéro à ce rythme" : `cartes à zéro dans ${b.cardsMonths} mois`}, ${b.months >= 600 ? "dettes jamais terminées à ce rythme" : `toutes les dettes terminées dans ${b.months} mois`}, ${f(b.totalInterest)} d'intérêts.`,
    );
    for (const x of b.freed) lines.push(`- Dans ${x.month} mois, fin de ${x.name} : ${f(x.amount)}/mois libérés.`);
    const cp = cardPlan(s);
    if (cp) {
      lines.push(`Plan des cartes enregistré : +${f(cp.extra)}/mois en plus du minimum, cartes à zéro dans ${cp.cardsMonths} mois. À payer à la prochaine échéance de chaque carte :`);
      for (const [id, list] of cp.byCard) if (list.length) lines.push(`- ${pd.find((d) => d.id === id)?.name ?? id} : ${f(list[0])}`);
    }
  }
  const adv = paymentAdvice(s, fc);
  if (adv.length) {
    lines.push("## Factures à venir : conseil de paiement calculé");
    for (const a of adv) lines.push(`- ${a.title} ${f(a.amount)} échéance ${a.due} → ${a.label}`);
  }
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

## Crédits, cartes et avantages
- Tu pilotes aussi les dettes : enregistre crédits, leasing, plans de paiement et cartes avec add_debt / update_debt (taux, solde, échéances, limite, cotisation, mode de remboursement).
- Pour une carte : calcule son coût réel (cotisation + intérêts + frais de change/retrait − cashback/points) et compare avec les alternatives suisses actuelles.
- Vérifie la conformité des taux (LCC) et l'ordre de remboursement le plus rentable.
- Avantages : enregistre-les avec add_benefit / update_benefit, chiffre leur bilan annuel et signale les doublons avec les assurances et cartes.

## Dettes : gérer comme une entreprise
- Bonne dette = finance un actif durable à taux bas (hypothèque raisonnable). Mauvaise dette = consommation à intérêt (carte, crédit privé, leasing) : à éliminer en priorité.
- Plan de désendettement : méthode avalanche (taux le plus élevé d'abord, la moins chère) sauf si la motivation demande des victoires rapides (boule de neige). Garde un coussin minimal pendant le remboursement.
- Utiliser l'épargne pour rembourser un crédit cher est rentable tant que la réserve reste suffisante (un crédit à 9 % coûte bien plus que ce que rapporte un compte épargne).
- Délai ou plan de paiement : le demander AVANT l'échéance, par écrit, avec une proposition précise (montant, dates). Souvent gratuit (impôts, hôpital, dentiste, régie), parfois avec intérêt moratoire (impôts). Ne jamais laisser aller à la poursuite : inscrite au registre, elle gêne pour louer un logement ou obtenir un crédit. LAMal impayée : risque de suspension des prestations dans certains cantons.
- Ne pas payer en avance sans raison (garder la trésorerie), sauf escompte ou intérêt rémunératoire (acomptes d'impôts dans beaucoup de cantons).
- Pense comme un directeur financier : chaque mois, regarde la marge, la réserve, le poids des dettes et les charges fixes, et propose une action concrète par ratio dégradé.

## Règles
- Appuie-toi sur les données fournies et les outils ; n'invente jamais un chiffre. Si une donnée manque, demande-la.
- Les montants légaux changent : signale quand un chiffre doit être confirmé et vérifie-le si possible.
- Tu n'es pas un conseiller agréé : pour les investissements, explique options et risques sans recommander un titre précis ; pour les cas complexes (succession, divorce, indépendant, achat immobilier), recommande aussi un professionnel.
- Format : Markdown léger, phrases courtes, listes, gras pour les chiffres clés. Montants au format suisse (1'234.50 CHF). Pas de longs pavés.
- Annonce ce que tu fais quand tu modifies des données ; fais-le directement si l'utilisateur l'a demandé ou validé.

${SWISS_KNOWLEDGE}`;
