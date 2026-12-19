import type { Snapshot } from "./finance";
import { merchantKey, cleanLabel } from "./clean";
import { FREQUENCY_PER_YEAR, isoDate } from "./format";
import type { ExpectedIncome } from "./types";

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

export type Flow = { date: string; label: string; amount: number; source: "recurrent" | "contrat" | "echeance" | "facture" | "revenu"; uncertain?: boolean };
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
};

type Recurring = { key: string; label: string; amount: number; day: number };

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
    const key = `${merchantKey(t.description)}|${t.amount > 0 ? "+" : "-"}`;
    const g = groups.get(key) ?? { label: cleanLabel(t.description), byMonth: new Map<string, number>(), days: [] as number[] };
    g.byMonth.set(m, (g.byMonth.get(m) ?? 0) + Number(t.amount));
    g.days.push(Number(t.date.slice(8, 10)));
    groups.set(key, g);
  }
  const out: Recurring[] = [];
  for (const [key, g] of groups) {
    if (g.byMonth.size < 3) continue;
    const vals = [...g.byMonth.values()];
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const spread = Math.max(...vals.map((v) => Math.abs(v - avg)));
    if (Math.abs(avg) < 10 || spread > Math.abs(avg) * 0.25) continue; // montants trop variables → pas un fixe
    const day = Math.round(g.days.sort((a, b) => a - b)[Math.floor(g.days.length / 2)]);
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
  const useDetectedIncome = s.expectedIncomes.length === 0;

  for (const r of recurring) {
    if (r.amount > 0 && !useDetectedIncome) continue;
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

  for (const d of s.deadlines) {
    if (d.amount && !d.done) {
      const dd = d.due_date < isoDate(today) ? isoDate(new Date(today.getTime() + 86_400_000)) : d.due_date;
      if (new Date(dd) <= end) flows.push({ date: dd, label: d.title, amount: -Number(d.amount), source: "echeance" });
    }
  }
  for (const doc of s.documents) {
    if (doc.status === "a_payer" && doc.amount) {
      const due = doc.due_date ?? isoDate(new Date(today.getTime() + 7 * 86_400_000));
      const dd = due < isoDate(today) ? isoDate(new Date(today.getTime() + 86_400_000)) : due;
      if (new Date(dd) <= end) flows.push({ date: dd, label: doc.title, amount: -Number(doc.amount), source: "facture" });
    }
  }
  flows.sort((a, b) => a.date.localeCompare(b.date));

  // Dépenses variables : moyenne mensuelle des sorties moins les sorties récurrentes, étalée par jour
  const recurringOut = recurring.filter((r) => r.amount < 0).reduce((t, r) => t - r.amount, 0);
  const recurringIn = recurring.filter((r) => r.amount > 0).reduce((t, r) => t + r.amount, 0);
  const dailyVariable = Math.max(0, s.totals.avgMonthlyExpense - recurringOut) / 30;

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
    incomeSource: !useDetectedIncome ? "declare" : recurringIn > 0 ? "detecte" : "aucun",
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
  const buffer = Math.max(500, s.totals.avgMonthlyExpense * 0.25);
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
  return out.sort((a, b) => a.priority - b.priority).slice(0, 6);
}
