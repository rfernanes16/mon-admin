import { describe, expect, it } from "vitest";
import { isFixedCategory, spendingSplit } from "../spending";
import { computeAlerts } from "../finance";
import { buildForecast } from "../forecast";
import type { Category } from "../types";
import { makeSnapshot } from "./fixtures";

const cat = (name: string, over: Partial<Category> = {}): Category => ({
  id: name,
  name,
  kind: "depense",
  color: "#999",
  icon: null,
  monthly_budget: null,
  account_id: null,
  ...over,
});
const spend = (c: Category, spent: number, avg3: number) => ({ category: c, spent, budget: c.monthly_budget, avg3 });
const month = { month: "2027-01", income: 0, expense: 0, net: 0 };

describe("isFixedCategory", () => {
  it("devine d'après le nom", () => {
    expect(isFixedCategory(cat("Loyer"))).toBe(true);
    expect(isFixedCategory(cat("Assurance maladie (LAMal)"))).toBe(true);
    expect(isFixedCategory(cat("Téléphone & internet"))).toBe(true);
    expect(isFixedCategory(cat("Courses"))).toBe(false);
    expect(isFixedCategory(cat("Restaurants"))).toBe(false);
  });
  it("pas de faux fixes", () => {
    for (const n of ["Automobile", "Garde-robe", "Sauvegarde cloud", "Prêt-à-porter"]) expect(isFixedCategory(cat(n))).toBe(false);
    for (const n of ["Électricité", "Garde des enfants", "Prêt auto", "Mobile"]) expect(isFixedCategory(cat(n))).toBe(true);
  });
    it("le choix de l'utilisateur l'emporte", () => {
    expect(isFixedCategory(cat("Courses", { is_fixed: true }))).toBe(true);
    expect(isFixedCategory(cat("Loyer", { is_fixed: false }))).toBe(false);
  });
});

describe("spendingSplit", () => {
  const loyer = cat("Loyer", { monthly_budget: 1650 });
  const courses = cat("Courses", { monthly_budget: 600 });
  const sorties = cat("Sorties", { monthly_budget: 200 });
  const s = makeSnapshot({ categories: [loyer, courses, sorties], byCategory: [spend(loyer, 1650, 1650), spend(courses, 450, 580), spend(sorties, 260, 150)] });
  const today = new Date(2027, 0, 11); // 11 janvier : 21 jours restants

  it("fixes : prévu, payé, à venir", () => {
    const { fixed } = spendingSplit(s, today);
    expect(fixed.planned).toBe(1650);
    expect(fixed.paid).toBe(1650);
    expect(fixed.toCome).toBe(0);
  });
  it("variables : reste à dépenser et par jour, dépassement signalé", () => {
    const { variable } = spendingSplit(s, today);
    expect(variable.budget).toBe(800);
    expect(variable.spent).toBe(710);
    expect(variable.left).toBe(90);
    expect(variable.perDay).toBeCloseTo(90 / 21, 6);
    expect(variable.rows.find((r) => r.id === "Sorties")?.status).toBe("depasse");
  });
  it("rythme trop rapide avant d'avoir dépassé", () => {
    // 11/31 du mois écoulé, 450 sur 600 = 75 % > 115 % du rythme
    expect(spendingSplit(s, today).variable.rows.find((r) => r.id === "Courses")?.status).toBe("rythme");
  });
  it("pas de « rythme » sur un tout petit montant en début de mois", () => {
    const c = cat("Courses", { monthly_budget: 600 });
    const r = spendingSplit(makeSnapshot({ categories: [c], byCategory: [spend(c, 30, 600)] }), new Date(2027, 0, 1));
    expect(r.variable.rows[0].status).toBe("ok");
  });
  it("ne produit pas de NaN sans données", () => {
    const v = spendingSplit(makeSnapshot(), today).variable;
    expect(v.perDay).toBe(0);
    expect(v.left).toBe(0);
  });
});

describe("alertes", () => {
  it("pas d'alerte « 80 % » sur une dépense fixe", () => {
    const loyer = cat("Loyer", { monthly_budget: 1650 });
    const s = makeSnapshot({ months: [month], categories: [loyer], byCategory: [spend(loyer, 1500, 1650)] });
    expect(computeAlerts(s).filter((a) => a.key.startsWith("budget-"))).toHaveLength(0);
  });
});

describe("projection et budgets variables", () => {
  it("les dépenses courantes remplacent la moyenne des variables par leur budget, le reste inchangé", () => {
    const courses = cat("Courses", { monthly_budget: 600 });
    const sorties = cat("Sorties", { monthly_budget: 300 });
    const s = makeSnapshot({ categories: [courses, sorties], byCategory: [spend(courses, 0, 700), spend(sorties, 0, 100)], totals: { avgMonthlyExpense: 5000 } });
    const fc = buildForecast(s, 30);
    // 5000 de dépenses moyennes (fixes non récurrents compris), courses −100, sorties +200
    expect(fc.dailyVariable).toBeCloseTo(5100 / 30, 6);
    expect(fc.variableSource).toBe("budgets");
  });
});
