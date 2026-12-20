import { describe, expect, it } from "vitest";
import { extraForTarget, simulatePayoff, type PayoffDebt } from "../strategy";

const loan: PayoffDebt = { id: "l", name: "Crédit privé", balance: 2400, rate: 0, minPayment: 200, prepayable: false };
const taxes: PayoffDebt = { id: "t", name: "Impôts 2025", balance: 1000, rate: 0, minPayment: 200, prepayable: false };
const card: PayoffDebt = { id: "c", name: "Swisscard", balance: 1000, rate: 12, minPayment: 50, prepayable: true };

describe("simulatePayoff", () => {
  it("un crédit suit son contrat, même sans carte ni montant en plus", () => {
    const r = simulatePayoff([loan], 0, "avalanche");
    expect(r.months).toBe(12);
    expect(r.cardsMonths).toBe(0);
  });

  it("le montant en plus n'avance jamais un crédit", () => {
    expect(simulatePayoff([loan], 500, "avalanche").months).toBe(12);
  });

  it("la mensualité libérée d'un crédit n'est pas réinjectée ailleurs", () => {
    const r = simulatePayoff([taxes, loan], 0, "avalanche");
    expect(r.order.find((o) => o.id === "t")?.paidOffMonth).toBe(5);
    expect(r.order.find((o) => o.id === "l")?.paidOffMonth).toBe(12);
  });

  it("le montant en plus va aux cartes et les termine plus tôt", () => {
    const base = simulatePayoff([loan, card], 0, "avalanche");
    const plus = simulatePayoff([loan, card], 150, "avalanche");
    expect(plus.cardsMonths).toBeLessThan(base.cardsMonths);
    expect(plus.cardsMonths).toBe(6);
    expect(plus.order.find((o) => o.id === "l")?.paidOffMonth).toBe(12);
    expect(plus.totalInterest).toBeLessThan(base.totalInterest);
  });

  it("annonce la marge libérée à la fin de chaque crédit", () => {
    const r = simulatePayoff([taxes, loan, card], 0, "avalanche");
    expect(r.freed).toEqual([
      { month: 5, name: "Impôts 2025", amount: 200 },
      { month: 12, name: "Crédit privé", amount: 200 },
    ]);
  });
});

describe("correctifs de la revue", () => {
  it("une facture payée en une fois ne libère pas de marge mensuelle", () => {
    const bill: PayoffDebt = { id: "f", name: "Facture impôt", balance: 3000, rate: 0, minPayment: 3000, prepayable: false, oneOff: true };
    expect(simulatePayoff([bill, loan], 0, "avalanche").freed).toEqual([{ month: 12, name: "Crédit privé", amount: 200 }]);
  });
});

describe("plan de paiement par carte", () => {
  const card2: PayoffDebt = { id: "c2", name: "ONE Cumulus", balance: 400, rate: 9.9, minPayment: 40, prepayable: true };

  it("donne le montant à virer sur chaque carte chaque mois, jusqu'à zéro", () => {
    const r = simulatePayoff([card, card2, loan], 150, "avalanche");
    const m1 = r.schedule[0];
    expect(m1.month).toBe(1);
    // la plus chère (12 %) reçoit son minimum + tout le montant en plus, l'autre son minimum
    expect(m1.payments).toEqual([
      { id: "c", amount: 200 },
      { id: "c2", amount: 40 },
    ]);
    // chaque mois, le total viré sur les cartes reste le même tant qu'il reste une carte à payer
    for (const m of r.schedule.slice(0, -1)) expect(m.payments.reduce((t, p) => t + p.amount, 0)).toBeCloseTo(240, 6);
    expect(r.schedule.length).toBe(r.cardsMonths);
    // le crédit n'apparaît jamais dans le plan des cartes
    expect(r.schedule.every((m) => m.payments.every((p) => p.id !== "l"))).toBe(true);
  });

  it("une carte soldée n'apparaît plus et son montant passe à la suivante", () => {
    const r = simulatePayoff([card, card2], 150, "avalanche");
    const after = r.schedule.find((m) => m.month > r.order.find((o) => o.id === "c")!.paidOffMonth)!;
    expect(after.payments.map((p) => p.id)).toEqual(["c2"]);
  });
});

describe("extraForTarget", () => {
  it("trouve le plus petit montant en plus pour finir à la date voulue", () => {
    const x = extraForTarget([card], 6, "avalanche")!;
    expect(simulatePayoff([card], x, "avalanche").cardsMonths).toBeLessThanOrEqual(6);
    expect(simulatePayoff([card], x - 5, "avalanche").cardsMonths).toBeGreaterThan(6);
    expect(x % 5).toBe(0);
  });
  it("0 si le minimum suffit déjà, null sans carte", () => {
    expect(extraForTarget([card], 600, "avalanche")).toBe(0);
    expect(extraForTarget([loan], 6, "avalanche")).toBeNull();
  });
});
