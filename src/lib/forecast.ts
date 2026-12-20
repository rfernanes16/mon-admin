import type { Snapshot } from "./finance";
import { cushion } from "./cushion";
import { variableBudgetShift } from "./spending";
import { merchantKey, cleanLabel } from "./clean";
import { FREQUENCY_PER_YEAR, fmtNum, isoDate } from "./format";
import type { ExpectedIncome } from "./types";
import { analyzeAccountCosts, debtViews, SWISS_MAX_RATE, upcomingPayments } from "./credit";
import { cardPlan, computeRatios, paymentAdvice, payoffDebts, simulatePayoff } from "./strategy";

const STEP_MONTHS: Record<ExpectedIncome["recurrence"], number> = { unique: 0, mensuel: 1, trimestriel: 3, annuel: 12 };

/** Dates (ISO) où un revenu prévu tombe entre `from` (exclu) et `to` (inclus). */
export function incomeOccurrences(e: ExpectedIncome, from: Date, to: Date): string[] {
  const a = new Date(e.expected_date + "T00:00:00");
  const step = STEP_MONTHS[e.recurrence];
  const until = e.until_date ? new Date(e.until_date + "T00:00:00") : null;
  if (!step) return a > from && a <= to ? [e.expected_date] : [];
  const out: string[] = [];
  for (let k = 0; k < 400; k++) {
    const lastDay = new Date(a.getFullYear(), a.getMonth() + k * step + 1, 0).getDate();
    const d = new Date(a.getFullYear(), a.getMonth() + k * step, Math.min(a.getDate(), lastDay));
    if (d > to || (until && d > until)) break;
    if (d > from) out.push(isoDate(d));
  }
  return out;
}

export type Flow = { date: string; label: string; amount: number; source: "recurrent" | "contrat" | "echeance" | "impot" | "facture" | "revenu" | "credit"; uncertain?: boolean };
export type Forecast = {
  horizonDays: number;
  start: number;
  points: { date: string; balance: number }[];
  flows: Flow[];
  low: { date: string; balance: number };
  endOfMonth: number;
  end: number;
  dailyVariable: number;
  recurringIn: number; // par mois
  recurringOut: number; // par mois
  incomeSource: "declare" | "detecte" | "aucun";
  detectedIncomes: Recurring[]; // entrées régulières repérées sur les relevés, pas encore déclarées
  variableSource: "budgets" | "moyenne"; // d'où viennent les dépenses courantes
};

export type Recurring = { key: string; label: string; amount: number; day: number };

// Les mois dans un libellé (« Salaire novembre ») changeraient la clé chaque mois
const MONTH_NAMES =
  /\b(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre|januar|februar|m[äa]rz|april|juni|juli|august|oktober|dezember)\b/gi;
/** Clé de marchand sans nom de mois, partagée par la détection des récurrents et les abonnements. */
export const recurringKey = (description: string) => merchantKey(description.normalize("NFC").replace(MONTH_NAMES, " "));
const median = (vals: number[]) => {
  const v = [...vals].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

/** Opérations mensuelles récurrentes : même marchand, au moins 3 des 4 derniers mois, montants proches. */
export function detectRecurring(s: Snapshot): Recurring[] {
  const catKind = new Map(s.categories.map((c) => [c.id, c.kind]));
  const now = new Date();
  const months = new Set<string>();
  for (let i = 1; i <= 4; i++) months.add(isoDate(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7));

  const groups = new Map<string, { label: string; byMonth: Map<string, number>; days: number[] }>();
  for (const t of s.transactions) {
    if (t.category_id && catKind.get(t.category_id) === "transfert") continue;
    const m = t.date.slice(0, 7);
    if (!months.has(m)) continue;
    const key = `${recurringKey(t.description)}|${t.amount > 0 ? "+" : "-"}`;
    const g = groups.get(key) ?? { label: cleanLabel(t.description), byMonth: new Map<string, number>(), days: [] as number[] };
    g.byMonth.set(m, (g.byMonth.get(m) ?? 0) + Number(t.amount));
    g.days.push(Number(t.date.slice(8, 10)));
    groups.set(key, g);
  }
  const out: Recurring[] = [];
  for (const [key, g] of groups) {
    if (g.byMonth.size < 3) continue;
    const vals = [...g.byMonth.values()];
    const day = Math.round(g.days.sort((a, b) => a - b)[Math.floor(g.days.length / 2)]);
    if (key.endsWith("|+")) {
      // Revenu : un 13e ou un rattrapage ne doit ni bloquer la détection ni gonfler le montant
      const med = median(vals);
      if (med < 10 || vals.filter((v) => Math.abs(v - med) <= med * 0.25).length < 3) continue;
      out.push({ key, label: g.label, amount: Math.round(med * 100) / 100, day });
      continue;
    }
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const spread = Math.max(...vals.map((v) => Math.abs(v - avg)));
    if (Math.abs(avg) < 10 || spread > Math.abs(avg) * 0.25) continue; // montants trop variables → pas un fixe
    out.push({ key, label: g.label, amount: Math.round(avg * 100) / 100, day });
  }
  return out;
}

/** Projection du solde des liquidités sur N jours. */
export function buildForecast(s: Snapshot, horizonDays = 90): Forecast {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(today.getTime() + horizonDays * 86_400_000);
  const flows: Flow[] = [];
  const recurring = detectRecurring(s);

  // Revenus déclarés : ils font foi. Sinon on se rabat sur les entrées récurrentes détectées.
  const declared = s.expectedIncomes.filter((e) => e.certainty !== "incertain");
  for (const e of declared) {
    for (const d of incomeOccurrences(e, today, end)) {
      flows.push({ date: d, label: e.label, amount: Number(e.amount), source: "revenu", uncertain: e.certainty === "probable" });
    }
  }
  // Une entrée détectée est remplacée par un revenu déclaré régulier d'un montant proche (±30 %)
  // (seulement les revenus encore actifs ; chaque revenu déclaré ne couvre qu'une entrée détectée)
  const regular = declared.filter((e) => e.recurrence !== "unique" && (!e.until_date || e.until_date >= isoDate(today)));
  const used = new Set<string>();
  const detectedIncomes = recurring
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .filter((r) => {
      const match = regular.find((e) => !used.has(e.id) && Math.abs(Number(e.amount) - r.amount) <= r.amount * 0.3);
      if (match) used.add(match.id);
      return !match;
    });

  for (const r of recurring) {
    if (r.amount > 0 && !detectedIncomes.includes(r)) continue;
    for (let m = 0; m <= Math.ceil(horizonDays / 30) + 1; m++) {
      const lastDay = new Date(today.getFullYear(), today.getMonth() + m + 1, 0).getDate();
      const d = new Date(today.getFullYear(), today.getMonth() + m, Math.min(r.day, lastDay));
      if (d <= today || d > end) continue;
      flows.push({ date: isoDate(d), label: r.label, amount: r.amount, source: "recurrent" });
    }
  }

  // Contrats non couverts par une opération récurrente (ex. assurance annuelle)
  const recurringKeys = recurring.map((r) => r.key.split("|")[0]);
  for (const c of s.contracts) {
    if (!c.amount || !c.frequency || c.frequency === "unique") continue;
    const names = [c.provider, c.name].filter(Boolean).map((x) => merchantKey(x!));
    if (names.some((n) => n && recurringKeys.some((k) => k.includes(n.split(" ")[0]) || n.includes(k.split(" ")[0])))) continue;
    const perYear = FREQUENCY_PER_YEAR[c.frequency] ?? 12;
    const stepMonths = 12 / perYear;
    const anchor = c.end_date ?? c.start_date;
    if (!anchor) continue;
    const a = new Date(anchor + "T00:00:00");
    // échéances passées/futures alignées sur l'ancre
    for (let k = -24; k <= 24; k++) {
      const d = new Date(a.getFullYear(), a.getMonth() + k * stepMonths, a.getDate());
      if (d <= today || d > end) continue;
      flows.push({ date: isoDate(d), label: c.name, amount: -Number(c.amount), source: "contrat" });
    }
  }

  // Échéances de crédits et paiements des cartes non liées à un compte
  // (une carte liée à un compte a ses dépenses déjà dans les liquidités)
  const plan = cardPlan(s);
  for (const v of debtViews(s)) {
    const isCard = v.kind === "carte_credit";
    if ((isCard && v.account_id) || !v.next_due_date) continue;
    const names = [v.lender, v.name].filter(Boolean).map((x) => merchantKey(x!));
    if (names.some((n) => n && recurringKeys.some((k) => k.includes(n.split(" ")[0]) || n.includes(k.split(" ")[0])))) continue;
    const step = isCard ? 1 : v.frequency && v.frequency !== "unique" ? 12 / (FREQUENCY_PER_YEAR[v.frequency] ?? 12) : 0;
    // Carte avec un plan enregistré : montants du plan (déjà en CHF), sinon le minimum
    const planned = isCard ? plan?.byCard.get(v.id) : undefined;
    const amounts = planned ?? upcomingPayments(v, step ? 60 : 1);
    const fx = planned ? 1 : v.rate;
    // Échéance déjà passée : le premier paiement tombe demain et les suivants s'enchaînent à partir de là, sans en sauter
    const due = new Date(v.next_due_date + "T00:00:00");
    const a = due > today ? due : new Date(today.getTime() + 86_400_000);
    for (let k = 0; k < amounts.length; k++) {
      const d = new Date(a.getFullYear(), a.getMonth() + k * step, a.getDate());
      if (d > end) break;
      flows.push({ date: isoDate(d), label: v.name, amount: -amounts[k] * fx, source: "credit" });
      if (!step) break;
    }
  }

  for (const d of s.deadlines) {
    if (d.amount && !d.done) {
      // Le solde du jour est déjà connu : ce qui est dû aujourd'hui ou avant tombe demain
      const dd = d.due_date <= isoDate(today) ? isoDate(new Date(today.getTime() + 86_400_000)) : d.due_date;
      if (dd <= isoDate(end)) flows.push({ date: dd, label: d.title, amount: -Number(d.amount), source: d.kind === "impot" ? "impot" : "echeance" });
    }
  }
  for (const doc of s.documents) {
    if (doc.status === "a_payer" && doc.amount) {
      const due = doc.due_date ?? isoDate(new Date(today.getTime() + 7 * 86_400_000));
      const dd = due <= isoDate(today) ? isoDate(new Date(today.getTime() + 86_400_000)) : due;
      if (dd <= isoDate(end)) flows.push({ date: dd, label: doc.title, amount: -Number(doc.amount), source: "facture" });
    }
  }
  flows.sort((a, b) => a.date.localeCompare(b.date));

  // Dépenses variables : moyenne mensuelle des sorties moins les sorties récurrentes, étalée par jour
  const recurringOut = recurring.filter((r) => r.amount < 0).reduce((t, r) => t - r.amount, 0);
  const recurringIn = detectedIncomes.reduce((t, r) => t + r.amount, 0);
  // Dépenses courantes : les budgets variables s'ils sont remplis, sinon la moyenne des sorties moins les récurrentes
  // Base : moyenne des sorties moins les récurrentes (déjà dans les flux). Si des budgets variables existent,
  // on remplace la moyenne de ces catégories par leur budget, sans toucher au reste (fixes non récurrents compris).
  const budgetShift = variableBudgetShift(s);
  const variableSource: "budgets" | "moyenne" = budgetShift != null ? "budgets" : "moyenne";
  const dailyVariable = Math.max(0, s.totals.avgMonthlyExpense - recurringOut + (budgetShift ?? 0)) / 30;

  const byDate = new Map<string, number>();
  for (const f of flows) byDate.set(f.date, (byDate.get(f.date) ?? 0) + f.amount);

  let bal = s.totals.liquid;
  const points = [{ date: isoDate(today), balance: Math.round(bal) }];
  let low = { date: isoDate(today), balance: bal };
  const eom = isoDate(new Date(today.getFullYear(), today.getMonth() + 1, 0));
  let endOfMonth = bal;
  for (let i = 1; i <= horizonDays; i++) {
    const d = isoDate(new Date(today.getTime() + i * 86_400_000));
    bal += (byDate.get(d) ?? 0) - dailyVariable;
    points.push({ date: d, balance: Math.round(bal) });
    if (bal < low.balance) low = { date: d, balance: bal };
    if (d === eom) endOfMonth = bal;
  }
  if (eom === isoDate(today)) endOfMonth = s.totals.liquid;

  return {
    horizonDays,
    start: s.totals.liquid,
    points,
    flows,
    low,
    endOfMonth,
    end: bal,
    dailyVariable,
    recurringIn,
    recurringOut,
    incomeSource: declared.length && !detectedIncomes.length ? "declare" : detectedIncomes.length ? "detecte" : declared.length ? "declare" : "aucun",
    detectedIncomes,
    variableSource,
  };
}

export type Decision = {
  key: string;
  priority: 1 | 2 | 3;
  title: string;
  why: string;
  ask: string; // question envoyée au copilote
};

/** Décisions à prendre, calculées à partir des données (sans IA). */
export function computeDecisions(s: Snapshot, f: Forecast): Decision[] {
  const out: Decision[] = [];
  const fmt = (n: number) => `${Math.round(n).toLocaleString("en-US").replace(/,/g, "'")} CHF`;
  const now = new Date();
  const month = now.getMonth() + 1;
  const buffer = cushion(s).floor;
  const target = (s.profile?.emergency_fund_months ?? 6) * s.totals.avgMonthlyExpense;

  if (f.low.balance < buffer) {
    out.push({
      key: "tresorerie-basse",
      priority: 1,
      title: `Trésorerie tendue le ${f.low.date.split("-").reverse().join(".")}`,
      why: `Le solde prévu descend à ${fmt(f.low.balance)}. Prévois une réserve ou décale une dépense.`,
      ask: `Ma trésorerie prévue descend à ${fmt(f.low.balance)} le ${f.low.date}. Que me conseilles-tu : quoi décaler, quoi transférer, et comment éviter ça à l'avenir ?`,
    });
  }

  if (s.totals.avgMonthlyExpense > 0 && s.totals.liquid > target * 1.25 && f.low.balance > target) {
    const excess = s.totals.liquid - target;
    out.push({
      key: "excedent",
      priority: 2,
      title: `${fmt(excess)} de liquidités au-delà de ton coussin`,
      why: "Cet argent dort. Le placer (3a, épargne rémunérée, ETF) pourrait rapporter plus, selon tes projets.",
      ask: `J'ai environ ${fmt(excess)} de liquidités au-delà de mon coussin de sécurité. Aide-moi à décider quoi en faire selon mes objectifs et le contexte suisse (3a, épargne, investissement, projets).`,
    });
  }

  const paid3a = s.transactions
    .filter((t) => t.date.startsWith(String(now.getFullYear())) && /3a|pilier|viac|frankly|finpension/i.test(t.description) && t.amount < 0)
    .reduce((t, x) => t - x.amount, 0);
  if (month >= 9 && s.profile?.lpp_affiliated !== false && paid3a < 7258) {
    out.push({
      key: "3a",
      priority: month >= 11 ? 1 : 2,
      title: paid3a > 0 ? `3e pilier : encore ${fmt(7258 - paid3a)} déductibles cette année` : "3e pilier : rien versé cette année",
      why: "Le versement doit être crédité au 31 décembre pour être déduit des impôts (plafond à confirmer).",
      ask: `J'ai versé ${fmt(paid3a)} en 3a cette année. Combien devrais-je verser avant le 31 décembre vu ma trésorerie, et quelle économie d'impôt cela représente-t-il ?`,
    });
  }

  if ((month === 10 || month === 11) && now.getDate() <= 30) {
    out.push({
      key: "lamal",
      priority: month === 11 ? 1 : 2,
      title: "LAMal : changement possible jusqu'au 30 novembre",
      why: "Comparer caisse, franchise et modèle peut faire économiser plusieurs centaines de francs par an.",
      ask: "Aide-moi à décider si je change de caisse maladie, de franchise ou de modèle pour l'an prochain.",
    });
  }
  if (month >= 1 && month <= 3 && s.debts.some((d) => (d.interest_rate ?? 0) > 0 && d.payment_mode !== "total")) {
    out.push({
      key: "attestations-interets",
      priority: 2,
      title: "Intérêts de cartes et crédits : demande les attestations",
      why: "Ils sont déductibles de ta déclaration (code « intérêts et dettes privés »), et le solde au 31.12 réduit ta fortune imposable. La déduction générale disparaît dès 2029.",
      ask: "Liste les attestations d'intérêts et de soldes au 31 décembre à demander pour mes cartes et crédits, et estime ce que la déduction me fait économiser selon mon canton et mon revenu.",
    });
  }
  if (month >= 1 && month <= 3) {
    out.push({
      key: "impots",
      priority: 2,
      title: "Déclaration d'impôts à préparer",
      why: "Délai cantonal en général entre mi-mars et fin mars, prolongation possible.",
      ask: "Aide-moi à préparer ma déclaration d'impôts de cette année : délai, documents et déductions.",
    });
  }

  for (const c of s.byCategory) {
    if (c.category && c.budget && c.spent > c.budget) {
      out.push({
        key: `budget-${c.category.id}`,
        priority: 2,
        title: `Budget « ${c.category.name} » dépassé de ${fmt(c.spent - c.budget)}`,
        why: "Ajuster le budget ou freiner jusqu'à la fin du mois ?",
        ask: `Mon budget ${c.category.name} est dépassé (${fmt(c.spent)} pour ${fmt(c.budget)}). Analyse ces dépenses et dis-moi s'il faut ajuster le budget ou changer mes habitudes.`,
      });
    }
  }

  for (const u of s.upcoming) {
    if (u.source === "contract" && u.days >= 0 && u.days <= 45) {
      out.push({
        key: `contrat-${u.id}`,
        priority: u.days <= 14 ? 1 : 2,
        title: u.title,
        why: `Dans ${u.days} jours. Garder, renégocier ou résilier ?`,
        ask: `${u.title} arrive dans ${u.days} jours. Aide-moi à décider si je garde, renégocie ou résilie ce contrat, et prépare la lettre si besoin.`,
      });
    }
  }

  // Crédits, cartes, avantages
  const views = debtViews(s);
  for (const v of views) {
    if (v.overCap) {
      out.push({
        key: `taux-${v.id}`,
        priority: 1,
        title: `${v.name} : taux de ${v.interest_rate} % au-dessus du plafond légal`,
        why: `Le maximum autorisé est ${v.kind === "carte_credit" ? SWISS_MAX_RATE.overdraft : SWISS_MAX_RATE.cash} % (à confirmer). Vérifie le contrat et conteste.`,
        ask: `Mon ${v.name} a un taux de ${v.interest_rate} %. Est-ce légal en Suisse cette année ? Que dois-je faire et peux-tu préparer un courrier ?`,
      });
    }
    if (v.overLimit) {
      out.push({
        key: `limite-${v.id}`,
        priority: 1,
        title: `${v.name} : ${fmtNum(v.overLimit, 2)} ${v.currency} au-dessus de la limite`,
        why: "Revenir sous la limite évite des frais de dépassement et un blocage de la carte.",
        ask: `Ma carte ${v.name} dépasse sa limite de ${fmtNum(v.overLimit, 2)} ${v.currency} (solde ${fmtNum(v.balanceNative ?? 0, 2)} ${v.currency}, limite ${v.credit_limit} ${v.currency}). Combien dois-je payer et quand pour revenir sous la limite, et quels frais je risque ?`,
      });
    }
  }
  const costly = views
    .filter((v) => v.kind !== "carte_credit" && v.kind !== "hypotheque" && (v.interest_rate ?? 0) >= 4 && v.effectiveBalance > 0)
    .sort((a, b) => (b.interest_rate ?? 0) - (a.interest_rate ?? 0))[0];
  if (costly && s.totals.liquid > target + Math.min(costly.effectiveBalance, 2000)) {
    out.push({
      key: `rembourser-${costly.id}`,
      priority: 1,
      title: `Rembourser « ${costly.name} » par anticipation ?`,
      why: `${costly.interest_rate} % d'intérêt sur ${fmt(costly.effectiveBalance)}, alors que tu as des liquidités au-delà de ton coussin.`,
      ask: `J'ai un crédit « ${costly.name} » à ${costly.interest_rate} % avec ${fmt(costly.effectiveBalance)} restants. Dois-je le rembourser par anticipation avec mes liquidités ? Calcule l'économie et les conditions (LCC).`,
    });
  }
  for (const c of analyzeAccountCosts(s)) {
    if (c.isCard && c.fees.interet > 0) {
      out.push({
        key: `interets-carte-${c.accountId}`,
        priority: 1,
        title: `${fmt(c.fees.interet)} d'intérêts payés sur ${c.name}`,
        why: "Payer le solde total chaque mois évite ces intérêts (jusqu'à 12 %).",
        ask: `J'ai payé ${fmt(c.fees.interet)} d'intérêts sur ma carte ${c.name} cette année. Aide-moi à arrêter : plan pour solder la carte, paiement par LSV du montant total, et alternatives moins chères.`,
      });
    } else if (c.isCard && c.netCost > 50) {
      out.push({
        key: `cout-carte-${c.accountId}`,
        priority: 3,
        title: `${c.name} te coûte ${fmt(c.netCost)} par an`,
        why: "Cotisation, frais de change, retraits. Une carte gratuite ou multi-devises ferait peut-être mieux.",
        ask: `Ma carte ${c.name} me coûte environ ${fmt(c.netCost)} par an (frais : ${Object.entries(c.fees).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${fmt(v)}`).join(", ") || "cotisation estimée"}). Compare avec les meilleures cartes suisses pour mon usage et dis-moi si je dois en changer.`,
      });
    }
  }
  for (const b of s.benefits) {
    const days = b.renewal_date ? Math.round((new Date(b.renewal_date + "T00:00:00").getTime() - now.getTime()) / 86_400_000) : null;
    if (days != null && days >= 0 && days <= 45 && (b.annual_cost ?? 0) > 0) {
      const saving = b.estimated_yearly_saving ?? 0;
      out.push({
        key: `avantage-${b.id}`,
        priority: saving < (b.annual_cost ?? 0) ? 1 : 2,
        title: `Renouveler « ${b.name} » (${fmt(b.annual_cost ?? 0)}) ?`,
        why: saving ? `Économie estimée ${fmt(saving)} par an, renouvellement dans ${days} jours.` : `Renouvellement dans ${days} jours. Est-ce que tu l'utilises vraiment ?`,
        ask: `Mon abonnement/sociétariat « ${b.name} »${b.provider ? ` (${b.provider})` : ""} coûte ${fmt(b.annual_cost ?? 0)} par an et se renouvelle dans ${days} jours. Avantages : ${b.perks ?? "à préciser"}. Aide-moi à décider si je le garde, en comparant avec mon usage et ce que j'ai déjà (doublons avec mes assurances ou cartes).`,
      });
    }
    const pd = b.points_expiry ? Math.round((new Date(b.points_expiry + "T00:00:00").getTime() - now.getTime()) / 86_400_000) : null;
    if (pd != null && pd >= 0 && pd <= 60 && (b.points_balance ?? 0) > 0) {
      out.push({
        key: `points-${b.id}`,
        priority: 2,
        title: `${fmtNum(b.points_balance ?? 0)} ${b.points_unit ?? "points"} ${b.name} expirent dans ${pd} jours`,
        why: b.chf_per_point ? `Environ ${fmt((b.points_balance ?? 0) * b.chf_per_point)} de valeur à utiliser.` : "Utilise-les avant qu'ils ne soient perdus.",
        ask: `J'ai ${b.points_balance} ${b.points_unit ?? "points"} ${b.name} qui expirent le ${b.points_expiry}. Comment les utiliser au mieux ?`,
      });
    }
  }

  // Désendettement et délais de paiement
  const pd = payoffDebts(views).filter((d) => d.rate > 0 || !d.prepayable);
  if (pd.some((d) => d.prepayable && d.rate > 0)) {
    const { freeCashFlow } = computeRatios(s);
    const extra = Math.max(0, Math.floor((freeCashFlow * 0.5) / 50) * 50);
    if (extra > 0) {
      const base = simulatePayoff(pd, 0, "avalanche");
      const plan = simulatePayoff(pd, extra, "avalanche");
      if (base.totalInterest - plan.totalInterest > 50) {
        out.push({
          key: "desendettement",
          priority: 2,
          title: `+${fmt(extra)}/mois sur tes cartes : ${fmt(base.totalInterest - plan.totalInterest)} d'intérêts économisés`,
          why: `${base.cardsMonths >= 600 ? `Cartes à zéro en ${plan.cardsMonths} mois au lieu de jamais au minimum` : `Cartes à zéro ${base.cardsMonths - plan.cardsMonths} mois plus tôt`}, la plus chère d'abord. Tes crédits, eux, suivent leur contrat.`,
          ask: `Je veux solder mes cartes de crédit (pas mes crédits, qui suivent leur contrat). Propose-moi un plan : +${extra} CHF par mois sur les cartes, ou mieux selon ma situation. Dis-moi aussi s'il vaut mieux utiliser une partie de mes liquidités.`,
        });
      }
    }
  }
  for (const a of paymentAdvice(s, f)) {
    if (a.action === "demander-delai" || a.action === "en-retard") {
      out.push({
        key: `delai-${a.id}`,
        priority: 1,
        title: `${a.action === "en-retard" ? "En retard" : "Demander un délai"} : ${a.title}`,
        why: a.why,
        ask: a.ask,
      });
    }
  }

  const in60 = new Date(now.getTime() + 60 * 86_400_000);
  const nextIncome = s.expectedIncomes.flatMap((e) => incomeOccurrences(e, new Date(now.getTime() - 86_400_000), in60));
  if (!s.expectedIncomes.length || !nextIncome.length) {
    out.push({
      key: "revenus-prevus",
      priority: 1,
      title: s.expectedIncomes.length ? "Aucun revenu prévu dans les 60 prochains jours" : "Indique tes revenus des prochains mois",
      why: "Avec les dates effectives (salaire, bonus, 13e, remboursements), la trésorerie prévue devient fiable.",
      ask: "Demande-moi quels revenus je vais recevoir ces prochains mois (montant, date effective, récurrence, sûr ou probable) et enregistre-les un par un.",
    });
  }

  const uncategorized = s.transactions.filter((t) => !t.category_id).length;
  if (uncategorized >= 5) {
    out.push({
      key: "categoriser",
      priority: 3,
      title: `${uncategorized} opérations à catégoriser`,
      why: "Les analyses et le budget seront plus justes.",
      ask: "",
    });
  }
  if (!s.profile?.canton || !s.profile?.monthly_income) {
    out.push({
      key: "profil",
      priority: 2,
      title: "Complète ton profil (canton, revenu, situation)",
      why: "Indispensable pour des conseils fiscaux et de prévoyance précis.",
      ask: "Pose-moi les questions dont tu as besoin pour compléter mon profil (canton, revenu, situation, prévoyance).",
    });
  }
  return out.sort((a, b) => a.priority - b.priority).slice(0, 8);
}
