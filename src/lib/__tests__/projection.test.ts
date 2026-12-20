import { describe, expect, it } from "vitest";
import { buildForecast, type Flow } from "../forecast";
import { applyWhatIf, groupByWeek, monthlyBreakdown, parseHorizon, parseWhatIf } from "../projection";
import type { Debt, Deadline, ExpectedIncome } from "../types";
import { inDays, makeSnapshot } from "./fixtures";

const income = (over: Partial<ExpectedIncome> = {}): ExpectedIncome => ({
  id: "inc1",
  label: "Salaire",
  amount: 5000,
  expected_date: inDays(5),
  recurrence: "mensuel",
  until_date: null,
  account_id: null,
  certainty: "sur",
  notes: null,
  ...over,
});
const deadline = (over: Partial<Deadline> = {}): Deadline => ({
  id: "dl1",
  title: "Impôts 2026 · acomptes (solde)",
  due_date: inDays(11),
  kind: "impot",
  amount: 246.95,
  done: false,
  document_id: null,
  contract_id: null,
  notes: null,
  ...over,
});
const debt = (over: Partial<Debt> = {}): Debt =>
  ({
    id: "debt1",
    name: "Swisscard",
    kind: "carte_credit",
    lender: "Swisscard",
    account_id: null,
    document_id: null,
    original_amount: null,
    balance: 1312.5,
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
    ...over,
  }) as Debt;

describe("parseHorizon", () => {
  it("garde les horizons autorisés", () => {
    expect(parseHorizon("60")).toBe(60);
    expect(parseHorizon(["30"])).toBe(30);
    expect(parseHorizon("120")).toBe(120);
  });
  it("revient à 90 pour toute autre valeur", () => {
    expect(parseHorizon("365")).toBe(90);
    expect(parseHorizon("abc")).toBe(90);
    expect(parseHorizon("")).toBe(90);
    expect(parseHorizon(undefined)).toBe(90);
  });
});

describe("monthlyBreakdown", () => {
  const s = makeSnapshot({ expectedIncomes: [income()], deadlines: [deadline()], totals: { liquid: 4000, avgMonthlyExpense: 3000 } });
  const fc = buildForecast(s, 60);
  const rows = monthlyBreakdown(fc);
  const sum = (r: (typeof rows)[number]) => r.income + r.fixed + r.taxes + r.debts + r.other + r.variable;

  it("la somme des lignes vaut la variation du solde", () => {
    expect(rows.reduce((t, r) => t + sum(r), 0)).toBeCloseTo(fc.end - fc.start, 6);
  });
  it("range l'échéance d'impôts dans la colonne Impôts", () => {
    const row = rows.find((r) => r.month === inDays(11).slice(0, 7))!;
    expect(row.taxes).toBeCloseTo(-246.95, 6);
    expect(row.other).toBe(0);
  });
  it("ne compte les dépenses courantes que pour les jours couverts du mois partiel", () => {
    const today = new Date();
    const daysLeft = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate();
    const first = rows[0];
    if (daysLeft > 0) expect(first.variable).toBeCloseTo(-100 * daysLeft, 6);
    const covered = rows.reduce((t, r) => t - r.variable, 0);
    expect(covered).toBeCloseTo(100 * 60, 6);
  });
  it("donne le solde du dernier jour de chaque mois", () => {
    const last = rows[rows.length - 1];
    expect(last.endBalance).toBe(fc.points[fc.points.length - 1].balance);
  });
  it("ne produit aucun NaN sur un snapshot vide", () => {
    const empty = monthlyBreakdown(buildForecast(makeSnapshot(), 30));
    expect(empty.length).toBeGreaterThan(0);
    for (const r of empty) for (const v of Object.values(r)) if (typeof v === "number") expect(Number.isNaN(v)).toBe(false);
  });
});

describe("groupByWeek", () => {
  const f = (date: string, amount: number): Flow => ({ date, label: date, amount, source: "echeance" });
  it("regroupe du lundi au dimanche, dans l'ordre", () => {
    // 2027-01-04 est un lundi, 2027-01-10 un dimanche, 2027-01-11 le lundi suivant
    const groups = groupByWeek([f("2027-01-11", -5), f("2027-01-10", -2), f("2027-01-04", -1)]);
    expect(groups.map((g) => g.weekStart)).toEqual(["2027-01-04", "2027-01-11"]);
    expect(groups[0].flows.map((x) => x.date)).toEqual(["2027-01-04", "2027-01-10"]);
    expect(groups[0].total).toBe(-3);
  });
});

describe("parseWhatIf", () => {
  it("lit les paramètres de l'URL", () => {
    expect(parseWhatIf({ si_libelle: "Pneus", si_montant: "1'200,50", si_date: "2027-01-15", si_dette: "d1", si_extra: "300" })).toEqual({
      label: "Pneus",
      amount: 1200.5,
      date: "2027-01-15",
      debtId: "d1",
      extra: 300,
    });
  });
  it("ignore les montants et dates invalides", () => {
    expect(parseWhatIf({ si_montant: "abc", si_date: "demain", si_extra: "-5" })).toEqual({});
  });
});

describe("applyWhatIf", () => {
  const base = makeSnapshot({ debts: [debt()], totals: { liquid: 4000 } });
  const end = (s: typeof base) => buildForecast(s, 60).end;

  it("ajoute une dépense ponctuelle", () => {
    expect(end(applyWhatIf(base, { amount: 500, date: inDays(10) }))).toBeCloseTo(end(base) - 500, 6);
  });
  it("met une date passée à demain", () => {
    const fc = buildForecast(applyWhatIf(base, { amount: 500, date: inDays(-3), label: "Pneus" }), 60);
    expect(fc.flows.find((x) => x.label === "Pneus")?.date).toBe(inDays(1));
  });
  it("ignore une date au-delà de l'horizon", () => {
    expect(end(applyWhatIf(base, { amount: 500, date: inDays(200) }))).toBeCloseTo(end(base), 6);
  });
  it("ignore un montant invalide", () => {
    expect(applyWhatIf(base, { amount: -5, date: inDays(10) })).toEqual(base);
    expect(applyWhatIf(base, { amount: Number.NaN, date: inDays(10) })).toEqual(base);
  });
  it("simule un remboursement anticipé d'une dette", () => {
    const s = applyWhatIf(base, { debtId: "debt1", extra: 300 });
    expect(s.debts[0].balance).toBeCloseTo(1012.5, 6);
    expect(buildForecast(s, 60).flows.some((x) => x.amount === -300 && x.label.includes("Swisscard"))).toBe(true);
    expect(base.debts[0].balance).toBe(1312.5);
  });
});

describe("correctifs de la revue", () => {
  it("une dépense datée d'aujourd'hui compte dans le solde (reportée à demain)", () => {
    const s = makeSnapshot({ totals: { liquid: 2000 } });
    const fc = buildForecast(applyWhatIf(s, { amount: 800, date: inDays(0), label: "Pneus" }), 30);
    expect(fc.flows.find((x) => x.label === "Pneus")?.date).toBe(inDays(1));
    expect(fc.end).toBeCloseTo(1200, 6);
    const rows = monthlyBreakdown(fc);
    const sum = rows.reduce((t, r) => t + r.income + r.fixed + r.taxes + r.debts + r.other + r.variable, 0);
    expect(sum).toBeCloseTo(fc.end - fc.start, 6);
  });
  it("une échéance réelle due aujourd'hui compte aussi dans le solde", () => {
    const s = makeSnapshot({ deadlines: [deadline({ due_date: inDays(0) })], totals: { liquid: 2000 } });
    expect(buildForecast(s, 30).end).toBeCloseTo(2000 - 246.95, 6);
  });
  it("une dépense le dernier jour de l'horizon est comptée", () => {
    const s = makeSnapshot({ totals: { liquid: 2000 } });
    expect(buildForecast(applyWhatIf(s, { amount: 100, date: inDays(30) }), 30).end).toBeCloseTo(1900, 6);
  });
  it("rembourser une carte liée à un compte ne change pas les liquidités", () => {
    const s = makeSnapshot({ debts: [debt({ account_id: "acc-card" })], totals: { liquid: 4000 } });
    const w = applyWhatIf(s, { debtId: "debt1", extra: 300 });
    expect(w.deadlines).toHaveLength(0);
    expect(w.debts[0].balance).toBeCloseTo(1012.5, 6);
  });
  it("le remboursement anticipé est plafonné au solde de la dette", () => {
    const s = makeSnapshot({ debts: [debt({ balance: 500 })], totals: { liquid: 4000 } });
    const w = applyWhatIf(s, { debtId: "debt1", extra: 5000 });
    expect(w.deadlines[0].amount).toBe(500);
    expect(w.debts[0].balance).toBe(0);
  });
  it("lit 1,200.50 comme 1200.50", () => {
    expect(parseWhatIf({ si_montant: "1,200.50" }).amount).toBe(1200.5);
  });
});

describe("mois coupés par l'horizon", () => {
  it("indique jusqu'à quel jour le dernier mois est compté", () => {
    const fc = buildForecast(makeSnapshot(), 90);
    const last = monthlyBreakdown(fc).at(-1)!;
    const lastDate = fc.points.at(-1)!.date;
    const monthEnd = new Date(Number(lastDate.slice(0, 4)), Number(lastDate.slice(5, 7)), 0).getDate();
    expect(last.until).toBe(Number(lastDate.slice(8, 10)) < monthEnd ? lastDate : undefined);
  });
  it("un mois complet n'a pas de limite", () => {
    const rows = monthlyBreakdown(buildForecast(makeSnapshot(), 120));
    expect(rows.slice(1, -1).every((r) => r.until === undefined)).toBe(true);
  });
});
