import type { Snapshot } from "./finance";
import { debtViews } from "./credit";
import { envelopePlan } from "./envelopes";
import { fmtNum, isoDate } from "./format";

/** Plafonds 3a 2026 (voir copilot/swiss.ts) */
export const PILLAR3A_CAP_LPP = 7258;
export const PILLAR3A_CAP_NO_LPP = 36288;

export type PlanStep = {
  key: "coussin" | "cartes" | "impots" | "reserve" | "3a" | "investir";
  title: string;
  status: "fait" | "en-cours" | "a-venir";
  progress: number; // 0..1
  detail: string;
  action: { label: string; href: string };
};

const ask = (q: string) => `/copilote?q=${encodeURIComponent(q)}`;
const clamp = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
// Seulement le 3e pilier : « prévoyance » ou « Vorsorge » seuls attrapent aussi les rachats LPP et le libre passage
const PILLAR3A = /\b3a\b|s[aä]ule ?3|3e pilier|pilier ?3|3[eè]me pilier|viac|frankly|finpension/i;

/** Versements 3a de l'année repérés sur les relevés (CHF). */
export function pillar3aPaidThisYear(s: Snapshot): number {
  const year = String(new Date().getFullYear());
  return s.transactions.filter((t) => t.amount < 0 && t.date.startsWith(year) && PILLAR3A.test(t.description)).reduce((x, t) => x - t.amount, 0);
}

/** Les 6 étapes, dans l'ordre : la première non faite est « en cours ». */
export function planSteps(s: Snapshot): PlanStep[] {
  const t = s.totals;
  const today = isoDate(new Date());
  const avg = t.avgMonthlyExpense;
  const views = debtViews(s);
  type Draft = Omit<PlanStep, "status"> & { done: boolean };

  const coussin: Draft =
    avg > 0
      ? {
          key: "coussin",
          title: "Un mois de dépenses de côté",
          done: t.liquid >= avg,
          progress: clamp(t.liquid / avg),
          detail: `${fmtNum(t.liquid)} CHF de liquidités pour ${fmtNum(avg)} CHF de dépenses par mois.`,
          action: { label: "Voir mon budget", href: "/budget" },
        }
      : {
          key: "coussin",
          title: "Un mois de dépenses de côté",
          done: false,
          progress: 0,
          detail: "Importe au moins trois mois de relevés : je calcule tes dépenses moyennes et ton coussin.",
          action: { label: "Importer un relevé", href: "/transactions/import" },
        };

  const cards = views.filter((v) => v.kind === "carte_credit" && v.payment_mode !== "total" && v.effectiveBalance > 0.5);
  const cardDebt = cards.reduce((x, v) => x + v.effectiveBalance, 0);
  const cardInterest = cards.reduce((x, v) => x + v.monthlyInterest, 0);
  const cartes: Draft = {
    key: "cartes",
    title: "Cartes de crédit à zéro",
    done: cards.length === 0,
    progress: cards.length ? 0 : 1,
    detail: cards.length
      ? `${fmtNum(cardDebt, 2)} CHF dus sur ${cards.length} carte${cards.length > 1 ? "s" : ""}, ≈ ${fmtNum(cardInterest)} CHF d'intérêts par mois. Rembourse d'abord la plus chère.`
      : "Aucune carte en paiement échelonné : pas d'intérêts de carte.",
    action: { label: "Plan de désendettement", href: "/pilotage" },
  };

  const lateTaxes = s.deadlines.filter((d) => d.kind === "impot" && !d.done && d.due_date < today);
  const lateTaxDebts = views.filter((v) => /imp[oô]t/i.test(v.name) && v.overdue);
  const nextTax = s.deadlines.filter((d) => d.kind === "impot" && !d.done && d.due_date >= today).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  const impots: Draft = {
    key: "impots",
    title: "Impôts à jour",
    done: lateTaxes.length === 0 && lateTaxDebts.length === 0,
    progress: lateTaxes.length || lateTaxDebts.length ? 0 : 1,
    detail:
      lateTaxes.length || lateTaxDebts.length
        ? `${lateTaxes.length + lateTaxDebts.length} paiement${lateTaxes.length + lateTaxDebts.length > 1 ? "s" : ""} d'impôts en retard : règle-les ou demande un plan de paiement.`
        : nextTax
          ? `Rien en retard. Prochain paiement : ${fmtNum(Number(nextTax.amount ?? 0), 2)} CHF le ${nextTax.due_date.split("-").reverse().join(".")}.`
          : "Rien en retard. Pense aux acomptes de l'année pour éviter les intérêts moratoires.",
    action: { label: "Voir les échéances", href: "/administratif" },
  };

  const months = s.profile?.emergency_fund_months ?? 3;
  const reserveTarget = months * avg;
  const reserve: Draft = {
    key: "reserve",
    title: `Réserve de ${months} mois`,
    done: avg > 0 && t.liquid >= reserveTarget,
    progress: avg > 0 ? clamp(t.liquid / reserveTarget) : 0,
    detail: avg > 0 ? `${fmtNum(t.liquid)} / ${fmtNum(reserveTarget)} CHF. Mets l'épargne de côté le jour du salaire, sur un compte à part.` : "Dépenses moyennes inconnues pour l'instant.",
    action: { label: "Voir la projection", href: "/projection" },
  };

  const income = s.profile?.monthly_income ?? t.avgMonthlyIncome;
  const cap = s.profile?.lpp_affiliated === false ? Math.min(PILLAR3A_CAP_NO_LPP, income * 12 * 0.2) || PILLAR3A_CAP_NO_LPP : PILLAR3A_CAP_LPP;
  const paid3a = pillar3aPaidThisYear(s);
  const p3a: Draft = {
    key: "3a",
    title: "3e pilier versé cette année",
    done: paid3a >= cap - 1,
    progress: clamp(paid3a / cap),
    detail: `${fmtNum(paid3a)} / ${fmtNum(cap)} CHF versés en ${new Date().getFullYear()} (déductibles des impôts, à créditer avant le 31.12).`,
    action: { label: "Combien verser ?", href: ask("Combien devrais-je verser en 3a cette année, sur quel type de 3a, et combien d'impôts j'économise ?") },
  };

  const invested = s.investments.filter((i) => i.kind !== "3a").reduce((x, i) => x + Number(i.current_value ?? 0), 0);
  const investir: Draft = {
    key: "investir",
    title: "Investir sur le long terme",
    done: invested > 0,
    progress: invested > 0 ? 1 : 0,
    detail: invested > 0 ? `${fmtNum(invested)} CHF investis hors 3a.` : "Une fois le reste en place : un ETF mondial à faibles frais, en versements réguliers.",
    action: { label: "Mes investissements", href: "/investissements" },
  };

  let current = false;
  return [coussin, cartes, impots, reserve, p3a, investir].map(({ done, ...x }) => {
    if (done) return { ...x, status: "fait" as const };
    if (!current) {
      current = true;
      return { ...x, status: "en-cours" as const };
    }
    return { ...x, status: "a-venir" as const };
  });
}

export type ReviewItem = { key: "releves" | "enveloppes" | "echeances" | "budgets"; label: string; ok: boolean; href: string };

/** Contrôles de la revue du mois. */
export function monthlyReview(s: Snapshot): ReviewItem[] {
  const today = isoDate(new Date());
  const limit = isoDate(new Date(Date.now() - 35 * 86_400_000));
  const in14 = isoDate(new Date(Date.now() + 14 * 86_400_000));

  const accounts = s.accounts.filter((a) => a.kind !== "investissement" && a.kind !== "3a");
  const stale = accounts.filter((a) => !a.last_transaction || a.last_transaction < limit);

  const env = envelopePlan(s).envelopes;
  const envTodo = env.filter((e) => e.status.kind === "a-virer" || e.status.kind === "auto-a-verifier");

  const due = s.deadlines.filter((d) => !d.done && d.due_date <= in14);
  const late = due.filter((d) => d.due_date < today);

  const over = s.byCategory.filter((c) => c.budget && c.spent > c.budget);

  return [
    {
      key: "releves",
      label: accounts.length ? (stale.length ? `Relevés à importer : ${stale.map((a) => a.name).join(", ")}` : "Relevés à jour") : "Aucun compte : ajoute-en un dans Réglages",
      ok: accounts.length > 0 && stale.length === 0,
      href: "/transactions/import",
    },
    {
      key: "enveloppes",
      label: env.length ? (envTodo.length ? `Virements d'enveloppes à faire : ${envTodo.map((e) => e.accountName).join(", ")}` : "Virements d'enveloppes faits") : "Pas d'enveloppes configurées",
      ok: envTodo.length === 0,
      href: "/budget",
    },
    {
      key: "echeances",
      label: `${due.length} échéance${due.length > 1 ? "s" : ""} dans les 14 prochains jours${late.length ? `, dont ${late.length} en retard` : ""}`,
      ok: late.length === 0,
      href: "/administratif",
    },
    {
      key: "budgets",
      label: over.length ? `Budgets dépassés : ${over.map((c) => c.category?.name ?? "?").join(", ")}` : "Aucun budget dépassé",
      ok: over.length === 0,
      href: "/budget",
    },
  ];
}
