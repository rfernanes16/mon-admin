import { describe, expect, it } from "vitest";
import { monthlyReview, planSteps, PILLAR3A_CAP_LPP } from "../plan";
import type { AccountBalance, Debt, Deadline } from "../types";
import { inDays, makeSnapshot, tx } from "./fixtures";

const card = (balance: number): Debt =>
  ({
    id: "card1",
    name: "Swisscard",
    kind: "carte_credit",
    lender: null,
    account_id: null,
    document_id: null,
    original_amount: null,
    balance,
    interest_rate: 12,
    installment: null,
    frequency: "mensuel",
    next_due_date: inDays(20),
    installments_total: null,
    installments_paid: 0,
    end_date: null,
    credit_limit: 3000,
    annual_fee: 0,
    payment_mode: "minimum",
    currency: "CHF",
    min_payment_pct: 10,
    min_payment_floor: 50,
    active: true,
    notes: null,
  }) as Debt;
const taxDue = (days: number): Deadline => ({ id: "t1", title: "Impôts", due_date: inDays(days), kind: "impot", amount: 246.95, done: false, document_id: null, contract_id: null, notes: null });
const account = (last: string | null): AccountBalance => ({ id: "acc1", name: "UBS", institution: "UBS", kind: "courant", currency: "CHF", color: null, archived: false, balance: 1000, last_transaction: last });

describe("planSteps", () => {
  it("donne 6 étapes dans l'ordre, la première en cours, sans NaN, sur un snapshot vide", () => {
    const steps = planSteps(makeSnapshot());
    expect(steps.map((x) => x.key)).toEqual(["coussin", "cartes", "impots", "reserve", "3a", "investir"]);
    expect(steps[0].status).toBe("en-cours");
    expect(steps[0].action.href).toBe("/transactions/import");
    expect(steps.slice(1).every((x) => x.status !== "en-cours")).toBe(true);
    for (const x of steps) expect(Number.isNaN(x.progress)).toBe(false);
  });

  it("passe aux cartes quand le coussin est là", () => {
    const steps = planSteps(makeSnapshot({ debts: [card(1312.5)], totals: { liquid: 4000, avgMonthlyExpense: 3000 } }));
    expect(steps[0].status).toBe("fait");
    expect(steps[1].status).toBe("en-cours");
    expect(steps[1].detail).toContain("1'312");
  });

  it("bloque sur les impôts quand une échéance est en retard", () => {
    const steps = planSteps(makeSnapshot({ debts: [card(0)], deadlines: [taxDue(-5)], totals: { liquid: 4000, avgMonthlyExpense: 3000 } }));
    expect(steps[1].status).toBe("fait");
    expect(steps[2].status).toBe("en-cours");
  });

  it("compte les versements 3a de l'année", () => {
    const year = new Date().getFullYear();
    const s = makeSnapshot({
      transactions: [tx(`${year}-01-10`, -3629, "VIAC 3a versement")],
      totals: { liquid: 20000, avgMonthlyExpense: 3000 },
    });
    const step = planSteps(s).find((x) => x.key === "3a")!;
    expect(step.progress).toBeCloseTo(3629 / PILLAR3A_CAP_LPP, 6);
    expect(step.status).toBe("en-cours");
  });
});

describe("monthlyReview", () => {
  it("signale un compte sans relevé depuis plus de 35 jours", () => {
    const items = monthlyReview(makeSnapshot({ accounts: [account(inDays(-40))] }));
    expect(items.find((x) => x.key === "releves")?.ok).toBe(false);
  });
  it("accepte des relevés récents", () => {
    const items = monthlyReview(makeSnapshot({ accounts: [account(inDays(-3))] }));
    expect(items.find((x) => x.key === "releves")?.ok).toBe(true);
  });
  it("liste les échéances des 14 prochains jours", () => {
    const item = monthlyReview(makeSnapshot({ deadlines: [taxDue(5)] })).find((x) => x.key === "echeances")!;
    expect(item.label).toContain("1");
  });
});

describe("correctifs de la revue", () => {
  it("un rachat LPP n'est pas compté comme versement 3a", () => {
    const year = new Date().getFullYear();
    const s = makeSnapshot({ transactions: [tx(`${year}-02-10`, -7258, "Rachat prévoyance 2e pilier CPEV")], totals: { liquid: 20000, avgMonthlyExpense: 3000 } });
    expect(planSteps(s).find((x) => x.key === "3a")!.progress).toBe(0);
  });
});
