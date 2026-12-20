import { describe, expect, it } from "vitest";
import { cardPlan } from "../strategy";
import type { Debt } from "../types";
import { inDays, makeSnapshot } from "./fixtures";

const card = (over: Partial<Debt> = {}): Debt =>
  ({
    id: "c1",
    name: "Swisscard",
    kind: "carte_credit",
    lender: null,
    account_id: null,
    document_id: null,
    original_amount: null,
    balance: 1000,
    interest_rate: 12,
    installment: 50,
    frequency: "mensuel",
    next_due_date: inDays(10),
    installments_total: null,
    installments_paid: 0,
    end_date: null,
    credit_limit: 3000,
    annual_fee: 0,
    payment_mode: "minimum",
    currency: "CHF",
    min_payment_pct: null,
    min_payment_floor: null,
    active: true,
    notes: null,
    ...over,
  }) as Debt;

describe("cardPlan", () => {
  it("rien sans plan enregistré", () => {
    expect(cardPlan(makeSnapshot({ debts: [card()] }))).toBeNull();
  });
  it("donne les montants du plan pour chaque carte", () => {
    const s = makeSnapshot({ debts: [card()], profile: { card_extra_monthly: 150 } as never });
    const plan = cardPlan(s)!;
    expect(plan.extra).toBe(150);
    expect(plan.byCard.get("c1")![0]).toBe(200);
    expect(plan.byCard.get("c1")!.reduce((t, x) => t + x, 0)).toBeGreaterThan(1000);
  });
  it("une carte payée en totalité n'est pas dans le plan", () => {
    const s = makeSnapshot({ debts: [card({ payment_mode: "total" })], profile: { card_extra_monthly: 150 } as never });
    expect(cardPlan(s)?.byCard.has("c1") ?? false).toBe(false);
  });
});
