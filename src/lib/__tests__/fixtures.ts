import type { Snapshot } from "../finance";
import type { Transaction } from "../types";
import { isoDate } from "../format";

/** Snapshot vide et valide ; `over` remplace des champs (totals fusionnés). */
export function makeSnapshot(over: Partial<Omit<Snapshot, "totals">> & { totals?: Partial<Snapshot["totals"]> } = {}): Snapshot {
  const { totals, ...rest } = over;
  return {
    profile: null,
    accounts: [],
    categories: [],
    transactions: [],
    contracts: [],
    documents: [],
    deadlines: [],
    investments: [],
    expectedIncomes: [],
    debts: [],
    benefits: [],
    fx: { CHF: 1 },
    budgetTransfers: [],
    months: [],
    byCategory: [],
    upcoming: [],
    unusual: [],
    ...rest,
    totals: {
      liquid: 0,
      invested: 0,
      investedCost: 0,
      netWorth: 0,
      debts: 0,
      monthIncome: 0,
      monthExpense: 0,
      savingsRate: null,
      avgMonthlyExpense: 0,
      avgMonthlyIncome: 0,
      emergencyMonths: null,
      fixedCostsMonthly: 0,
      ...totals,
    },
  };
}

let seq = 0;
export function tx(date: string, amount: number, description: string, extra: Partial<Transaction> = {}): Transaction {
  seq++;
  return { id: `tx${seq}`, account_id: "acc1", date, description, amount, currency: "CHF", category_id: null, notes: null, source: "import", ...extra };
}

/** Date ISO à `days` jours d'aujourd'hui (minuit local). */
export function inDays(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return isoDate(new Date(d.getTime() + days * 86_400_000));
}
