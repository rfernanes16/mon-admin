import { describe, expect, it } from "vitest";
import { cushion } from "../cushion";
import { makeSnapshot } from "./fixtures";

describe("cushion", () => {
  it("objectif d'un mois de dépenses, seuil d'alerte bas", () => {
    const c = cushion(makeSnapshot({ totals: { liquid: 1500, avgMonthlyExpense: 3000 } }));
    expect(c.target).toBe(3000);
    expect(c.floor).toBe(750);
    expect(c.progress).toBe(0.5);
  });
  it("seuil minimal de 500 et aucune valeur absurde sans données", () => {
    const c = cushion(makeSnapshot());
    expect(c.floor).toBe(500);
    expect(c.target).toBe(500);
    expect(c.progress).toBe(0);
  });
  it("l'objectif n'est jamais sous le seuil d'alerte", () => {
    expect(cushion(makeSnapshot({ totals: { liquid: 400, avgMonthlyExpense: 300 } })).target).toBe(500);
  });
  it("la progression plafonne à 100 %", () => {
    expect(cushion(makeSnapshot({ totals: { liquid: 9000, avgMonthlyExpense: 3000 } })).progress).toBe(1);
  });
});
