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

describe("projection avec le plan des cartes", () => {
  it("une carte non liée à un compte suit les montants du plan", async () => {
    const { buildForecast } = await import("../forecast");
    const flows = (extra: number | null) =>
      buildForecast(makeSnapshot({ debts: [card()], profile: { card_extra_monthly: extra } as never, totals: { liquid: 5000 } }), 60).flows.filter((f) => f.source === "credit");
    expect(flows(null)[0].amount).toBeCloseTo(-50, 6);
    expect(flows(150)[0].amount).toBeCloseTo(-200, 6);
  });
  it("une carte liée à un compte reste hors des flux (déjà dans les liquidités)", async () => {
    const { buildForecast } = await import("../forecast");
    const fc = buildForecast(makeSnapshot({ debts: [card({ account_id: "acc-card" })], profile: { card_extra_monthly: 150 } as never }), 60);
    expect(fc.flows.filter((f) => f.source === "credit")).toHaveLength(0);
  });
});

describe("correctifs de la revue (plan des cartes)", () => {
  it("le mois 1 du plan est celui de la prochaine échéance de carte", async () => {
    const { cardPlanStart } = await import("../strategy");
    const today = new Date(2026, 11, 20);
    expect(cardPlanStart(makeSnapshot({ debts: [card({ next_due_date: "2026-12-30" })] }), today)).toBe("2026-12");
    expect(cardPlanStart(makeSnapshot({ debts: [card({ next_due_date: "2027-01-28" })] }), today)).toBe("2027-01");
    // échéance passée : le premier paiement tombe demain
    expect(cardPlanStart(makeSnapshot({ debts: [card({ next_due_date: "2026-11-30" })] }), today)).toBe("2026-12");
    expect(cardPlanStart(makeSnapshot({ debts: [card({ next_due_date: "2026-12-31" })] }), new Date(2026, 11, 31))).toBe("2027-01");
  });
  it("une échéance passée ne fait sauter aucun paiement du plan", async () => {
    const { buildForecast } = await import("../forecast");
    const s = makeSnapshot({ debts: [card({ next_due_date: inDays(-40), balance: 500 })], profile: { card_extra_monthly: 150 } as never, totals: { liquid: 5000 } });
    const plan = cardPlan(s)!.byCard.get("c1")!;
    const flows = buildForecast(s, 90).flows.filter((f) => f.source === "credit");
    expect(flows.slice(0, 3).map((f) => -f.amount)).toEqual(plan.slice(0, 3));
  });
});
