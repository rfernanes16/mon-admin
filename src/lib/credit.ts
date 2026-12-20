import type { Snapshot } from "./finance";
import type { Debt, Transaction } from "./types";
import { FEE_PATTERN } from "./categorize";
import { FREQUENCY_PER_YEAR, isoDate } from "./format";

/** Plafonds légaux suisses (LCC/OCC) en vigueur depuis le 1.1.2026, à revérifier chaque année. */
export const SWISS_MAX_RATE = { cash: 10, overdraft: 12 } as const;

export const DEBT_KINDS: Record<Debt["kind"], string> = {
  plan_paiement: "Plan de paiement",
  credit_prive: "Crédit privé",
  pret_personnel: "Prêt (famille, employeur…)",
  leasing: "Leasing",
  hypotheque: "Hypothèque",
  carte_credit: "Carte de crédit",
  autre: "Autre",
};

export const CURRENCIES = ["CHF", "EUR", "USD", "GBP"] as const;

/** Montant converti en CHF au cours du jour chargé dans le snapshot. */
export function toChf(s: Pick<Snapshot, "fx">, amount: number, currency?: string | null) {
  return amount * fxRate(s, currency);
}
const fxRate = (s: Pick<Snapshot, "fx">, currency?: string | null) => (currency && currency !== "CHF" ? s.fx?.[currency] ?? 1 : 1);

/** Paiement minimum exigé par la carte pour un solde donné (devise de la carte), ou null si la règle est inconnue. */
export function minPaymentFor(d: Pick<Debt, "min_payment_pct" | "min_payment_floor">, balance: number): number | null {
  if (!d.min_payment_pct && !d.min_payment_floor) return null;
  if (balance <= 0) return 0;
  const pct = d.min_payment_pct ? (balance * d.min_payment_pct) / 100 : 0;
  return Math.min(balance, Math.max(pct, d.min_payment_floor ?? 0));
}

/** Plancher supposé quand seul le % est connu : sans plancher, un solde payé en % ne s'annule jamais. */
export const ASSUMED_FLOOR = 20;

/**
 * Rembourser en payant chaque mois `payment(solde)` : intérêts du mois ajoutés au solde, puis paiement.
 * months = null si le paiement ne couvre même pas les intérêts (ou plus de 50 ans).
 */
export function simulateRepayment(balance: number, ratePct: number, payment: (bal: number) => number) {
  let b = balance;
  let interest = 0;
  let total = 0;
  const payments: number[] = [];
  for (let m = 1; m <= 600; m++) {
    const i = (b * ratePct) / 100 / 12;
    b += i;
    interest += i;
    const p = Math.min(b, payment(b));
    if (p <= i + 1e-9 && b > 0.01) return { months: null as number | null, interest, total, payments };
    b -= p;
    total += p;
    payments.push(p);
    if (b <= 0.01) return { months: m as number | null, interest, total, payments };
  }
  return { months: null as number | null, interest, total, payments };
}

/** Fonction « combien je paie ce mois-ci » d'une carte payée au minimum (devise de la carte). */
function cardPayment(d: Debt): { fn: (bal: number) => number; assumedFloor: boolean } | null {
  if (d.min_payment_pct || d.min_payment_floor) {
    const assumedFloor = !!d.min_payment_pct && !d.min_payment_floor;
    const rule = { min_payment_pct: d.min_payment_pct, min_payment_floor: d.min_payment_floor ?? (assumedFloor ? ASSUMED_FLOOR : null) };
    return { fn: (bal) => minPaymentFor(rule, bal) ?? 0, assumedFloor };
  }
  if (d.installment) return { fn: () => d.installment!, assumedFloor: false };
  return null;
}

export type FeeKind = "interet" | "annuel" | "change" | "retrait" | "rappel" | "autre";
export const FEE_LABELS: Record<FeeKind, string> = {
  interet: "Intérêts",
  annuel: "Cotisation annuelle",
  change: "Frais de change / étranger",
  retrait: "Retraits",
  rappel: "Rappels / retard",
  autre: "Autres frais",
};

export function feeKind(description: string): FeeKind | null {
  if (!FEE_PATTERN.test(description)) return null;
  const d = description.toLowerCase();
  if (/int[ée]r[êe]t|zins|interest|finance charge/.test(d)) return "interet";
  if (/annuel|jahresgeb|annual|cotisation/.test(d)) return "annuel";
  if (/change|fremdw|ausland|[ée]trang|foreign|fx|traitement|bearbeitung/.test(d)) return "change";
  if (/retrait|bezug|atm/.test(d)) return "retrait";
  if (/rappel|mahn|retard/.test(d)) return "rappel";
  return "autre";
}

export type AccountCost = {
  accountId: string;
  name: string;
  kind: string;
  isCard: boolean;
  spend12m: number;
  foreignCount: number;
  fees: Record<FeeKind, number>;
  feesTotal: number;
  estimatedExtra: number; // cotisation ou intérêts connus via la fiche crédit mais absents des relevés
  rewards: number; // cashback / points estimés par an
  netCost: number;
  costPct: number | null;
  feeTx: Transaction[];
  debt: Debt | null;
};

/** Combien coûte chaque compte et chaque carte sur 12 mois (frais, intérêts), moins les avantages liés. */
export function analyzeAccountCosts(s: Snapshot): AccountCost[] {
  const catKind = new Map(s.categories.map((c) => [c.id, c.kind]));
  const out: AccountCost[] = [];
  for (const a of s.accounts) {
    const txs = s.transactions.filter((t) => t.account_id === a.id);
    const debt = s.debts.find((d) => d.account_id === a.id) ?? null;
    const isCard = a.kind === "carte" || debt?.kind === "carte_credit";
    const fees: Record<FeeKind, number> = { interet: 0, annuel: 0, change: 0, retrait: 0, rappel: 0, autre: 0 };
    const feeTx: Transaction[] = [];
    let spend = 0;
    let foreign = 0;
    for (const t of txs) {
      if (t.amount >= 0) continue;
      const k = feeKind(t.description);
      if (k) {
        fees[k] += -t.amount;
        feeTx.push(t);
        continue;
      }
      if (t.category_id && catKind.get(t.category_id) === "transfert") continue;
      spend += -t.amount;
      if (t.currency && t.currency !== a.currency) foreign++;
    }
    const feesTotal = Object.values(fees).reduce((x, y) => x + y, 0);
    let estimatedExtra = 0;
    if (debt) {
      const r = fxRate(s, debt.currency);
      if (debt.annual_fee && fees.annuel === 0) estimatedExtra += debt.annual_fee * r;
      if (fees.interet === 0 && debt.interest_rate && debt.payment_mode && debt.payment_mode !== "total") {
        const bal = debt.balance ?? Math.max(0, -a.balance);
        estimatedExtra += (bal * debt.interest_rate * r) / 100;
      }
    }
    const rewards = s.benefits
      .filter((b) => b.linked_account_id === a.id)
      .reduce((t, b) => t + (b.estimated_yearly_saving ?? 0), 0);
    if (!isCard && feesTotal === 0 && estimatedExtra === 0 && rewards === 0) {
      out.push({ accountId: a.id, name: a.name, kind: a.kind, isCard, spend12m: spend, foreignCount: foreign, fees, feesTotal, estimatedExtra, rewards, netCost: 0, costPct: null, feeTx, debt });
      continue;
    }
    const netCost = feesTotal + estimatedExtra - rewards;
    out.push({
      accountId: a.id,
      name: a.name,
      kind: a.kind,
      isCard,
      spend12m: spend,
      foreignCount: foreign,
      fees,
      feesTotal,
      estimatedExtra,
      rewards,
      netCost,
      costPct: spend > 0 ? (netCost / spend) * 100 : null,
      feeTx,
      debt,
    });
  }
  return out.sort((x, y) => Number(y.isCard) - Number(x.isCard) || y.netCost - x.netCost);
}

export type DebtView = Debt & {
  remainingInstallments: number | null;
  payoffDate: string | null;
  remainingCost: number | null; // CHF : ce qu'il reste à payer au total
  remainingInterest: number | null; // CHF
  monthly: number; // CHF par mois (cartes : paiement minimum, sauf si remboursées en totalité)
  overCap: boolean;
  progress: number | null;
  effectiveBalance: number; // CHF
  /** Valeur d'une unité de la devise en CHF */
  rate: number;
  /** Solde dans la devise de la carte ou du crédit (null si inconnu) */
  balanceNative: number | null;
  /** Prochain paiement (devise d'origine) : montant saisi, sinon calculé avec la règle du minimum */
  nextPayment: number | null;
  nextPaymentChf: number | null;
  monthlyInterest: number; // CHF, au solde actuel
  /** Cartes : rembourser en payant le minimum (montants en devise d'origine) */
  minimumPlan: { months: number | null; interest: number; total: number; assumedFloor: boolean } | null;
  overLimit: number | null; // dépassement de la limite (devise d'origine)
  utilization: number | null; // solde / limite
  overdue: boolean;
  missing: string[]; // infos à compléter
};

const addMonths = (iso: string, m: number) => {
  const d = new Date(iso + "T00:00:00");
  const day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + m, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return isoDate(new Date(t.getFullYear(), t.getMonth(), Math.min(day, last)));
};
export const nextDueAfter = (d: Debt) => (d.next_due_date && d.frequency && d.frequency !== "unique" ? addMonths(d.next_due_date, 12 / (FREQUENCY_PER_YEAR[d.frequency] ?? 12)) : null);

export function debtViews(s: Snapshot): DebtView[] {
  const accById = new Map(s.accounts.map((a) => [a.id, a]));
  const today = isoDate(new Date());
  return s.debts.map((d) => {
    const isCard = d.kind === "carte_credit";
    const rate = fxRate(s, d.currency);
    const accBal = d.account_id ? accById.get(d.account_id)?.balance : undefined;
    const remainingCount = d.installments_total ? Math.max(0, d.installments_total - d.installments_paid) : null;
    const balanceNative =
      d.balance ?? (accBal != null ? Math.max(0, -accBal) : d.installment && remainingCount != null ? d.installment * remainingCount : null);
    const bal = balanceNative ?? 0;
    const perYear = d.frequency ? FREQUENCY_PER_YEAR[d.frequency] ?? 12 : 12;

    const nextPayment = isCard ? d.installment ?? (balanceNative != null ? minPaymentFor(d, balanceNative) : null) : d.installment;
    let monthlyNative = d.installment && d.frequency !== "unique" ? (d.installment * perYear) / 12 : 0;
    if (isCard) monthlyNative = d.payment_mode === "total" ? 0 : nextPayment ?? 0;

    let remaining: number | null = null;
    let remainingCost: number | null = null;
    let minimumPlan: DebtView["minimumPlan"] = null;
    if (isCard) {
      const pay = d.payment_mode === "total" ? null : cardPayment(d);
      if (pay && bal > 0) {
        const sim = simulateRepayment(bal, d.interest_rate ?? 0, pay.fn);
        minimumPlan = { months: sim.months, interest: sim.interest, total: sim.total, assumedFloor: pay.assumedFloor };
        remaining = sim.months;
        remainingCost = sim.months != null ? sim.total : null;
      }
    } else {
      if (d.installments_total) remaining = Math.max(0, d.installments_total - d.installments_paid);
      else if (d.installment && bal > 0) {
        const r = (d.interest_rate ?? 0) / 100 / perYear;
        remaining =
          r > 0 && d.installment > bal * r
            ? Math.ceil(-Math.log(1 - (bal * r) / d.installment) / Math.log(1 + r))
            : r > 0
              ? null
              : Math.ceil(bal / d.installment);
      }
      remainingCost = remaining != null && d.installment ? remaining * d.installment : null;
    }
    const stepMonths = isCard ? 1 : 12 / perYear;
    const payoffDate =
      d.end_date ??
      (remaining != null && (isCard || (d.frequency && d.frequency !== "unique"))
        ? addMonths(d.next_due_date ?? today, (Math.max(remaining, 1) - 1) * stepMonths)
        : null);
    const remainingInterest = remainingCost != null ? Math.max(0, remainingCost - bal) : null;

    const cap = isCard ? SWISS_MAX_RATE.overdraft : SWISS_MAX_RATE.cash;
    // Plafonds suisses : seulement pour les crédits en CHF (une carte portugaise suit le droit portugais)
    const overCap = d.currency === "CHF" && (isCard || d.kind === "credit_prive") && (d.interest_rate ?? 0) > cap;
    const progress =
      d.installments_total ? d.installments_paid / d.installments_total : d.original_amount && d.original_amount > 0 ? 1 - bal / d.original_amount : null;
    const overLimit = isCard && d.credit_limit && balanceNative != null && balanceNative > d.credit_limit ? balanceNative - d.credit_limit : null;
    const missing: string[] = [];
    if (isCard) {
      if (balanceNative == null) missing.push("solde");
      if (d.interest_rate == null) missing.push("taux");
      if (d.payment_mode !== "total" && !d.next_due_date) missing.push("date du prochain paiement");
      if (d.payment_mode !== "total" && nextPayment == null) missing.push("montant à payer");
    }
    return {
      ...d,
      rate,
      balanceNative,
      nextPayment,
      nextPaymentChf: nextPayment == null ? null : nextPayment * rate,
      monthlyInterest: (bal * (d.interest_rate ?? 0) * rate) / 100 / 12,
      minimumPlan,
      overLimit,
      utilization: isCard && d.credit_limit && balanceNative != null ? balanceNative / d.credit_limit : null,
      overdue: !!d.next_due_date && d.next_due_date < today,
      missing,
      remainingInstallments: remaining,
      payoffDate,
      remainingCost: remainingCost == null ? null : remainingCost * rate,
      remainingInterest: remainingInterest == null ? null : remainingInterest * rate,
      monthly: monthlyNative * rate,
      overCap,
      progress,
      effectiveBalance: bal * rate,
    };
  });
}

/** Paiements des prochains mois (devise d'origine), pour la trésorerie prévisionnelle. */
export function upcomingPayments(v: DebtView, count: number): number[] {
  if (v.kind !== "carte_credit") {
    if (!v.installment) return [];
    const left = v.installments_total ? Math.max(0, v.installments_total - v.installments_paid) : count;
    return Array.from({ length: Math.min(count, left) }, () => v.installment!);
  }
  if (v.payment_mode === "total" || v.nextPayment == null) return [];
  // Solde inconnu : on suppose au plus la limite (sinon, même montant chaque mois)
  const start = v.balanceNative ?? v.credit_limit;
  if (start == null) return Array.from({ length: count }, () => v.nextPayment!);
  const pay = cardPayment(v);
  const first = Math.min(v.nextPayment, start);
  const out = [first];
  let b = start - first;
  while (out.length < count && b > 0.01) {
    b += (b * (v.interest_rate ?? 0)) / 100 / 12;
    const p = Math.min(b, pay ? pay.fn(b) : first);
    if (p <= 0) break;
    out.push(p);
    b -= p;
  }
  return out;
}

export function debtTotals(views: DebtView[]) {
  return {
    balance: views.reduce((t, v) => t + v.effectiveBalance, 0),
    monthly: views.reduce((t, v) => t + v.monthly, 0), // crédits + minimum des cartes
    cardsMonthly: views.filter((v) => v.kind === "carte_credit").reduce((t, v) => t + v.monthly, 0),
    annualInterest: views.reduce((t, v) => t + (v.effectiveBalance * (v.interest_rate ?? 0)) / 100, 0),
  };
}
