import type { Snapshot } from "./finance";
import type { Flow, Forecast } from "./forecast";
import { isoDate } from "./format";
import { toChf } from "./credit";

export const HORIZONS = [30, 60, 90, 120] as const;
export type Horizon = (typeof HORIZONS)[number];

/** Horizon lu dans l'URL (`?h=`) : 30, 60, 90 ou 120 jours, sinon 90. */
export function parseHorizon(v: string | string[] | undefined): Horizon {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return (HORIZONS as readonly number[]).includes(n) ? (n as Horizon) : 90;
}

/** Un mois de la projection : montants signés (sorties négatives), en CHF. */
export type MonthRow = {
  month: string; // AAAA-MM
  income: number;
  fixed: number; // récurrents détectés + contrats
  taxes: number;
  debts: number; // cartes et crédits
  other: number; // autres échéances et factures
  variable: number; // dépenses courantes estimées (négatif)
  endBalance: number; // solde du dernier jour couvert du mois
  until?: string; // dernier jour compté, si l'horizon coupe le mois avant sa fin
};

function column(f: Flow): keyof Omit<MonthRow, "month" | "variable" | "endBalance" | "until"> {
  switch (f.source) {
    case "revenu":
      return "income";
    case "recurrent":
      return f.amount > 0 ? "income" : "fixed";
    case "contrat":
      return "fixed";
    case "impot":
      return "taxes";
    case "credit":
      return "debts";
    default:
      return "other";
  }
}

/** Tableau mois par mois à partir de la projection (mêmes flux, aucun recalcul). */
export function monthlyBreakdown(fc: Forecast): MonthRow[] {
  const rows = new Map<string, MonthRow>();
  const row = (month: string) => {
    let r = rows.get(month);
    if (!r) {
      r = { month, income: 0, fixed: 0, taxes: 0, debts: 0, other: 0, variable: 0, endBalance: 0 };
      rows.set(month, r);
    }
    return r;
  };
  // Le premier point est aujourd'hui (solde de départ) ; les jours 1..horizon portent flux et dépenses courantes
  const days = fc.points.slice(1);
  if (!days.length) row(fc.points[0].date.slice(0, 7)).endBalance = fc.points[0].balance;
  for (const p of days) {
    const r = row(p.date.slice(0, 7));
    r.variable -= fc.dailyVariable;
    r.endBalance = p.balance;
  }
  for (const f of fc.flows) {
    const r = rows.get(f.date.slice(0, 7));
    if (r) r[column(f)] += f.amount;
  }
  const out = [...rows.values()].sort((a, b) => a.month.localeCompare(b.month));
  const lastDate = fc.points[fc.points.length - 1].date;
  const monthEnd = new Date(Number(lastDate.slice(0, 4)), Number(lastDate.slice(5, 7)), 0).getDate();
  if (out.length && Number(lastDate.slice(8, 10)) < monthEnd) out[out.length - 1].until = lastDate;
  return out;
}

export type WeekGroup = { weekStart: string; flows: Flow[]; total: number };

const mondayOf = (iso: string) => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoDate(d);
};

/** Mouvements prévus regroupés par semaine (lundi → dimanche), dans l'ordre. */
export function groupByWeek(flows: Flow[]): WeekGroup[] {
  const groups = new Map<string, WeekGroup>();
  for (const f of [...flows].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = mondayOf(f.date);
    const g = groups.get(k) ?? { weekStart: k, flows: [], total: 0 };
    g.flows.push(f);
    g.total += f.amount;
    groups.set(k, g);
  }
  return [...groups.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Simulation « et si » : dépense ponctuelle et/ou remboursement anticipé d'une dette. */
export type WhatIf = { label?: string; amount?: number; date?: string; debtId?: string; extra?: number };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
const money = (v: string | undefined) => {
  if (!v) return undefined;
  let t = v.replace(/['’\s]/g, "");
  // « 1,200.50 » : la virgule sépare les milliers ; « 1200,50 » : c'est la décimale
  t = t.includes(".") ? t.replace(/,/g, "") : t.replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function parseWhatIf(sp: Record<string, string | string[] | undefined>): WhatIf {
  const w: WhatIf = {};
  const label = one(sp.si_libelle);
  const amount = money(one(sp.si_montant));
  const date = one(sp.si_date);
  const debtId = one(sp.si_dette);
  const extra = money(one(sp.si_extra));
  if (label) w.label = label;
  if (amount != null) w.amount = amount;
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(new Date(date + "T00:00:00").getTime())) w.date = date;
  if (debtId) w.debtId = debtId;
  if (extra != null) w.extra = extra;
  return w;
}

const today = () => isoDate(new Date());
const valid = (n: number | undefined): n is number => n != null && Number.isFinite(n) && n > 0;

/** Copie du snapshot avec la simulation appliquée (le snapshot d'origine n'est pas modifié). */
export function applyWhatIf(s: Snapshot, w: WhatIf): Snapshot {
  const added: Snapshot["deadlines"] = [];
  let debts = s.debts;
  if (valid(w.amount) && w.date) {
    added.push({ id: "si-depense", title: w.label ?? "Dépense prévue", due_date: w.date, kind: "autre", amount: w.amount, done: false, document_id: null, contract_id: null, notes: null });
  }
  const target = w.debtId ? s.debts.find((d) => d.id === w.debtId) : undefined;
  if (target && valid(w.extra)) {
    const tomorrow = isoDate(new Date(Date.now() + 86_400_000));
    // Plafonné au solde ; le solde est dans la devise de la dette, le montant saisi en CHF
    const balanceChf = target.balance != null ? toChf(s, target.balance, target.currency) : Infinity;
    const paid = Math.min(w.extra, balanceChf);
    const rate = target.balance && balanceChf !== Infinity ? target.balance / balanceChf : 1;
    // Une carte liée à un compte est déjà comptée dans les liquidités : la payer ne change pas le total
    if (!target.account_id) {
      added.push({ id: "si-remboursement", title: `Remboursement anticipé · ${target.name}`, due_date: target.next_due_date && target.next_due_date > today() ? target.next_due_date : tomorrow, kind: "autre", amount: Math.round(paid * 100) / 100, done: false, document_id: null, contract_id: null, notes: null });
    }
    debts = s.debts.map((d) => (d.id === target.id && d.balance != null ? { ...d, balance: Math.max(0, d.balance - paid * rate) } : d));
  }
  if (!added.length && debts === s.debts) return s;
  return { ...s, debts, deadlines: [...s.deadlines, ...added] };
}
