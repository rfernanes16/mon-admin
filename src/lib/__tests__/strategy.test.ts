import { describe, expect, it } from "vitest";
import { simulatePayoff, type PayoffDebt } from "../strategy";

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
