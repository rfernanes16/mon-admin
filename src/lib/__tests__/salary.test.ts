import { describe, expect, it } from "vitest";
import { buildForecast, detectRecurring } from "../forecast";
import type { ExpectedIncome } from "../types";
import { isoDate } from "../format";
import { inDays, makeSnapshot, tx } from "./fixtures";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** Salaire le 25 des 4 derniers mois complets (le plus ancien d'abord). */
function salaries(amounts: number[], label = (m: Date) => `Crédit ETAT DE VAUD Salaire ${MONTHS[m.getMonth()]}`) {
  const now = new Date();
  return amounts.map((a, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (amounts.length - i), 25);
    return tx(isoDate(d), a, label(d));
  });
}
const income = (over: Partial<ExpectedIncome>): ExpectedIncome => ({
  id: "e1",
  label: "Prime",
  amount: 1000,
  expected_date: inDays(10),
  recurrence: "unique",
  until_date: null,
  account_id: null,
  certainty: "sur",
  notes: null,
  ...over,
});

describe("détection du salaire", () => {
  it("reconnaît un salaire dont le libellé change chaque mois", () => {
    const r = detectRecurring(makeSnapshot({ transactions: salaries([4900, 4900, 4900, 4900], (m) => `SALAIRE ${MONTHS[m.getMonth()].toUpperCase()}`) }));
    expect(r.filter((x) => x.amount > 0)).toHaveLength(1);
    expect(r[0].amount).toBe(4900);
  });

  it("un mois plus gros (13e) n'empêche pas la détection et ne gonfle pas le montant", () => {
    const r = detectRecurring(makeSnapshot({ transactions: salaries([4900, 4900, 9800, 4900]) }));
    expect(r.find((x) => x.amount > 0)?.amount).toBe(4900);
  });

  it("un revenu déclaré sans rapport n'efface pas le salaire détecté", () => {
    const s = makeSnapshot({ transactions: salaries([4900, 4900, 4900, 4900]), expectedIncomes: [income({})] });
    const fc = buildForecast(s, 60);
    expect(fc.flows.filter((f) => f.amount === 4900).length).toBeGreaterThanOrEqual(1);
    expect(fc.detectedIncomes).toHaveLength(1);
  });

  it("un salaire déclaré remplace le détecté (pas de double compte)", () => {
    const s = makeSnapshot({
      transactions: salaries([4900, 4900, 4900, 4900]),
      expectedIncomes: [income({ label: "Salaire", amount: 4900, recurrence: "mensuel", expected_date: inDays(5) })],
    });
    const fc = buildForecast(s, 60);
    expect(fc.flows.filter((f) => f.source === "recurrent" && f.amount > 0)).toHaveLength(0);
    expect(fc.detectedIncomes).toHaveLength(0);
    expect(fc.incomeSource).toBe("declare");
  });
});

describe("correctifs de la revue (salaire)", () => {
  it("un ancien salaire terminé ou incertain n'efface pas le salaire détecté", () => {
    const s = makeSnapshot({
      transactions: salaries([4900, 4900, 4900, 4900]),
      expectedIncomes: [
        income({ id: "old", label: "Ancien employeur", amount: 4500, recurrence: "mensuel", expected_date: "2025-01-25", until_date: "2026-06-30" }),
        income({ id: "unc", label: "Mandat", amount: 4800, recurrence: "mensuel", certainty: "incertain" }),
      ],
    });
    expect(buildForecast(s, 60).detectedIncomes).toHaveLength(1);
  });
  it("le libellé d'un mois en NFD est aussi reconnu", () => {
    const r = detectRecurring(makeSnapshot({ transactions: salaries([4900, 4900, 4900, 4900], (m) => `SALAIRE ${MONTHS[m.getMonth()].normalize("NFD")}`) }));
    expect(r.filter((x) => x.amount > 0)).toHaveLength(1);
  });
});
