import type { Snapshot } from "./finance";
import type { Category } from "./types";

// Ce qui est prévu d'avance chaque mois : on le paie, on ne le « dépense » pas
const FIXED_NAMES =
  /loyer|logement|hypoth|charges|assurance|lamal|caisse.maladie|t[ée]l[ée]phon|(?<!auto)mobile\b|internet|abonnement|imp[oô]t|cr[ée]dit|leasing|\bpr[êe]t\b(?!-)|serafe|transports? publics?|\bcff\b|[ée]lectricit[ée]|[ée]nergie|chauffage|\bgarde (?:d|des)\b|cr[èe]che|pension|[ée]colage|frais bancaires|parking/i;

/** Dépense trop rapide : au-delà de 115 % du rythme du mois et déjà la moitié du budget (même règle que les alertes). */
export function tooFast(spent: number, budget: number, monthProgress: number) {
  return spent < budget && monthProgress < 0.95 && spent > budget * monthProgress * 1.15 && spent >= budget * 0.5;
}

/** Fixe si l'utilisateur l'a dit, sinon deviné d'après le nom. */
export function isFixedCategory(c: Pick<Category, "name"> & { is_fixed?: boolean | null }): boolean {
  return c.is_fixed ?? FIXED_NAMES.test(c.name);
}

export type VariableRow = { id: string; name: string; color: string; budget: number | null; spent: number; left: number | null; status: "ok" | "rythme" | "depasse" | "sans-budget" };

/** Découpage du mois en cours : fixes (prévu, payé, à venir) et variables (reste à dépenser). */
export function spendingSplit(s: Pick<Snapshot, "categories" | "byCategory">, today = new Date()) {
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthProgress = today.getDate() / daysInMonth;
  const daysLeft = daysInMonth - today.getDate() + 1; // aujourd'hui compris
  const byId = new Map(s.byCategory.filter((c) => c.category).map((c) => [c.category!.id, c]));

  const fixed = { planned: 0, paid: 0, toCome: 0, rows: [] as { id: string; name: string; planned: number; paid: number }[] };
  const rows: VariableRow[] = [];
  for (const c of s.categories.filter((x) => x.kind === "depense")) {
    const sp = byId.get(c.id);
    const spent = sp?.spent ?? 0;
    const budget = c.monthly_budget ? Number(c.monthly_budget) : null;
    if (isFixedCategory(c)) {
      const planned = budget ?? sp?.avg3 ?? 0;
      if (!planned && !spent) continue;
      fixed.planned += planned;
      fixed.paid += spent;
      fixed.toCome += Math.max(0, planned - spent);
      fixed.rows.push({ id: c.id, name: c.name, planned, paid: spent });
      continue;
    }
    if (budget == null) {
      if (spent) rows.push({ id: c.id, name: c.name, color: c.color, budget: null, spent, left: null, status: "sans-budget" });
      continue;
    }
    const status = spent >= budget ? "depasse" : tooFast(spent, budget, monthProgress) ? "rythme" : "ok";
    rows.push({ id: c.id, name: c.name, color: c.color, budget, spent, left: budget - spent, status });
  }
  const budgeted = rows.filter((r) => r.budget != null);
  const budget = budgeted.reduce((t, r) => t + r.budget!, 0);
  const spent = budgeted.reduce((t, r) => t + r.spent, 0);
  const left = budget - spent;
  return {
    monthProgress,
    daysLeft,
    fixed,
    variable: {
      budget,
      spent,
      left,
      perDay: budget ? Math.max(0, left) / daysLeft : 0,
      unbudgetedSpent: rows.filter((r) => r.budget == null).reduce((t, r) => t + r.spent, 0),
      rows: rows.sort((a, b) => (b.budget ? b.spent / b.budget : 0) - (a.budget ? a.spent / a.budget : 0)),
    },
  };
}

/**
 * Écart à appliquer aux dépenses courantes : Σ (budget − moyenne 3 mois) des catégories variables budgétées.
 * null si aucune catégorie variable n'a de budget.
 */
export function variableBudgetShift(s: Pick<Snapshot, "categories" | "byCategory">): number | null {
  const vars = s.categories.filter((c) => c.kind === "depense" && !isFixedCategory(c) && c.monthly_budget);
  if (!vars.length) return null;
  const avg = new Map(s.byCategory.filter((c) => c.category).map((c) => [c.category!.id, c.avg3]));
  return vars.reduce((t, c) => t + Number(c.monthly_budget) - (avg.get(c.id) ?? 0), 0);
}
