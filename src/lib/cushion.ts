import type { Snapshot } from "./finance";

/**
 * Coussin de sécurité.
 * - target : l'objectif encourageant, un mois de dépenses moyennes de côté.
 * - floor : le seuil d'alerte, bien plus bas, pour ne pas crier au loup pendant qu'on construit l'objectif.
 */
export function cushion(s: Pick<Snapshot, "totals">) {
  const avg = s.totals.avgMonthlyExpense;
  const floor = Math.max(500, avg * 0.25);
  const target = avg > 0 ? avg : floor;
  const progress = avg > 0 ? Math.max(0, Math.min(1, s.totals.liquid / target)) : 0;
  return { target, floor, progress };
}
