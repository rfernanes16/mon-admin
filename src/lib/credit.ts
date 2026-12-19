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
      if (debt.annual_fee && fees.annuel === 0) estimatedExtra += debt.annual_fee;
      if (fees.interet === 0 && debt.interest_rate && debt.payment_mode && debt.payment_mode !== "total") {
        const bal = debt.balance ?? Math.max(0, -a.balance);
        estimatedExtra += (bal * debt.interest_rate) / 100;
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
  remainingCost: number | null; // ce qu'il reste à payer au total
  remainingInterest: number | null;
  monthly: number;
  overCap: boolean;
  progress: number | null;
  effectiveBalance: number;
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
  return s.debts.map((d) => {
    const accBal = d.account_id ? accById.get(d.account_id)?.balance : undefined;
    const remainingCount = d.installments_total ? Math.max(0, d.installments_total - d.installments_paid) : null;
    const effectiveBalance =
      d.balance ?? (accBal != null ? Math.max(0, -accBal) : d.installment && remainingCount != null ? d.installment * remainingCount : 0);
    const perYear = d.frequency ? FREQUENCY_PER_YEAR[d.frequency] ?? 12 : 12;
    const monthly = d.installment && d.frequency !== "unique" ? (d.installment * perYear) / 12 : 0;
    let remaining: number | null = null;
    if (d.installments_total) remaining = Math.max(0, d.installments_total - d.installments_paid);
    else if (d.installment && effectiveBalance > 0) {
      const r = (d.interest_rate ?? 0) / 100 / perYear;
      remaining = r > 0 && d.installment > effectiveBalance * r
        ? Math.ceil(-Math.log(1 - (effectiveBalance * r) / d.installment) / Math.log(1 + r))
        : r > 0 ? null : Math.ceil(effectiveBalance / d.installment);
    }
    const payoffDate =
      d.end_date ?? (remaining != null && d.next_due_date && d.frequency && d.frequency !== "unique" ? addMonths(d.next_due_date, (Math.max(remaining, 1) - 1) * (12 / perYear)) : null);
    const remainingCost = remaining != null && d.installment ? remaining * d.installment : null;
    const remainingInterest = remainingCost != null ? Math.max(0, remainingCost - effectiveBalance) : null;
    const cap = d.kind === "carte_credit" ? SWISS_MAX_RATE.overdraft : SWISS_MAX_RATE.cash;
    const overCap = (d.kind === "carte_credit" || d.kind === "credit_prive") && (d.interest_rate ?? 0) > cap;
    const progress =
      d.installments_total ? d.installments_paid / d.installments_total : d.original_amount && d.original_amount > 0 ? 1 - effectiveBalance / d.original_amount : null;
    return { ...d, remainingInstallments: remaining, payoffDate, remainingCost, remainingInterest, monthly, overCap, progress, effectiveBalance };
  });
}

export function debtTotals(views: DebtView[]) {
  const nonCard = views.filter((v) => v.kind !== "carte_credit");
  return {
    balance: views.reduce((t, v) => t + v.effectiveBalance, 0),
    monthly: nonCard.reduce((t, v) => t + v.monthly, 0),
    annualInterest: views.reduce((t, v) => t + (v.effectiveBalance * (v.interest_rate ?? 0)) / 100, 0),
  };
}
