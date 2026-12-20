import type { Snapshot } from "./finance";
import { cushion } from "./cushion";
import type { Forecast } from "./forecast";
import { debtViews, type DebtView } from "./credit";
import { isoDate } from "./format";

// ---------------------------------------------------------------------------
// Stratégie de désendettement (simulation mois par mois)
// ---------------------------------------------------------------------------
/** prepayable : seule une carte de crédit se rembourse plus vite ; crédits, leasing et plans de paiement suivent leur contrat. */
export type PayoffDebt = { id: string; name: string; balance: number; rate: number; minPayment: number; prepayable: boolean; oneOff?: boolean };
export type PayoffResult = {
  months: number; // jusqu'à zéro dette (600 = jamais)
  cardsMonths: number; // jusqu'à zéro sur les cartes (0 = aucune carte)
  totalInterest: number;
  order: { id: string; name: string; paidOffMonth: number }[];
  freed: { month: number; name: string; amount: number }[]; // mensualité qui se libère à la fin d'un crédit
  timeline: { month: number; total: number; cards: number }[];
  schedule: { month: number; payments: { id: string; amount: number }[] }[]; // montant à virer sur chaque carte, mois par mois
};

/** Dettes à rembourser : hors hypothèque, cartes payées en totalité exclues. */
export function payoffDebts(views: DebtView[]): PayoffDebt[] {
  return views
    .filter((v) => v.kind !== "hypotheque" && v.effectiveBalance > 0.5 && !(v.kind === "carte_credit" && v.payment_mode === "total"))
    .map((v) => ({
      id: v.id,
      name: v.name,
      balance: v.effectiveBalance,
      rate: v.interest_rate ?? 0,
      prepayable: v.kind === "carte_credit",
      oneOff: v.kind !== "carte_credit" && !(v.installment && v.frequency !== "unique"), // facture payée en une fois
      minPayment:
        v.kind === "carte_credit"
          ? v.nextPaymentChf || Math.max(50, v.effectiveBalance * 0.03)
          : v.installment && v.frequency !== "unique"
            ? v.monthly || v.installment * v.rate
            : v.effectiveBalance, // facture à payer en une fois
    }));
}

/**
 * Simulation mois par mois. Les crédits payent exactement leur mensualité jusqu'à zéro.
 * Les cartes reçoivent leur minimum, le montant en plus et les minimums des cartes déjà soldées.
 */
export function simulatePayoff(debts: PayoffDebt[], extra: number, method: "avalanche" | "boule-de-neige"): PayoffResult {
  const ds = debts.map((d) => ({ ...d }));
  const cards = ds.filter((d) => d.prepayable);
  const order: PayoffResult["order"] = [];
  const freed: PayoffResult["freed"] = [];
  const sum = (list: typeof ds) => Math.round(list.reduce((t, d) => t + Math.max(0, d.balance), 0));
  const timeline: PayoffResult["timeline"] = [{ month: 0, total: sum(ds), cards: sum(cards) }];
  let totalInterest = 0;
  let month = 0;
  let cardsMonths = 0;
  const schedule: PayoffResult["schedule"] = [];
  const cardBudget = cards.reduce((t, d) => t + d.minPayment, 0) + (cards.length ? extra : 0);
  while (ds.some((d) => d.balance > 0.01) && month < 600) {
    month++;
    for (const d of ds) {
      if (d.balance <= 0) continue;
      const i = (d.balance * d.rate) / 100 / 12;
      d.balance += i;
      totalInterest += i;
    }
    for (const d of ds) if (!d.prepayable && d.balance > 0) d.balance -= Math.min(d.balance, d.minPayment);
    let left = cardBudget;
    const paid = new Map<string, number>();
    const pay = (d: (typeof ds)[number], p: number) => {
      d.balance -= p;
      left -= p;
      paid.set(d.id, (paid.get(d.id) ?? 0) + p);
    };
    for (const d of cards) {
      if (d.balance <= 0) continue;
      pay(d, Math.min(d.balance, d.minPayment, left));
    }
    const targets = cards
      .filter((d) => d.balance > 0.01)
      .sort((a, b) => (method === "avalanche" ? b.rate - a.rate || a.balance - b.balance : a.balance - b.balance || b.rate - a.rate));
    for (const d of targets) {
      if (left <= 0) break;
      pay(d, Math.min(d.balance, left));
    }
    const payments = cards.filter((d) => (paid.get(d.id) ?? 0) > 0.005).map((d) => ({ id: d.id, amount: Math.round(paid.get(d.id)! * 100) / 100 }));
    if (payments.length) schedule.push({ month, payments });
    for (const d of ds) {
      if (d.balance <= 0.01 && !order.find((o) => o.id === d.id)) {
        d.balance = 0;
        order.push({ id: d.id, name: d.name, paidOffMonth: month });
        if (!d.prepayable && !d.oneOff) freed.push({ month, name: d.name, amount: Math.round(d.minPayment * 100) / 100 });
      }
    }
    if (cards.length && !cardsMonths && cards.every((d) => d.balance <= 0)) cardsMonths = month;
    timeline.push({ month, total: sum(ds), cards: sum(cards) });
  }
  if (cards.length && !cardsMonths) cardsMonths = month;
  return { months: month, cardsMonths, totalInterest, order, freed, timeline, schedule };
}

/** Plus petit montant en plus par mois (multiple de 5 CHF) pour solder les cartes en `months` mois ; null sans carte. */
export function extraForTarget(debts: PayoffDebt[], months: number, method: "avalanche" | "boule-de-neige"): number | null {
  const cards = debts.filter((d) => d.prepayable);
  if (!cards.length) return null;
  const ok = (extra: number) => simulatePayoff(cards, extra, method).cardsMonths <= months;
  if (ok(0)) return 0;
  let lo = 0;
  let hi = Math.ceil(cards.reduce((t, d) => t + d.balance * (1 + d.rate / 100), 0) / 5);
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid * 5)) hi = mid;
    else lo = mid;
  }
  return hi * 5;
}

export const addMonthsIso = (m: number) => {
  const n = new Date();
  return isoDate(new Date(n.getFullYear(), n.getMonth() + m, 1));
};

// ---------------------------------------------------------------------------
// Ratios « comme une entreprise »
// ---------------------------------------------------------------------------
export type Ratio = { key: string; label: string; value: number | null; display: string; target: string; status: "ok" | "attention" | "alerte" | "inconnu"; help: string };

export function computeRatios(s: Snapshot): { ratios: Ratio[]; freeCashFlow: number; debtService: number; consumerDebt: number } {
  const t = s.totals;
  const views = debtViews(s);
  const consumer = views.filter((v) => v.kind !== "hypotheque");
  const consumerDebt = consumer.reduce((x, v) => x + (v.kind === "carte_credit" && v.payment_mode === "total" ? 0 : v.effectiveBalance), 0);
  const debtService = views.reduce((x, v) => x + v.monthly, 0); // crédits + minimum des cartes
  const income = t.avgMonthlyIncome || s.profile?.monthly_income || 0;
  const freeCashFlow = income - t.avgMonthlyExpense;
  const pct = (v: number | null) => (v == null ? "–" : `${Math.round(v * 100)} %`);
  const savingsRate = income > 0 ? freeCashFlow / income : null;
  const dsr = income > 0 ? debtService / income : null;
  const fixed = income > 0 ? t.fixedCostsMonthly / income : null;
  const runway = t.avgMonthlyExpense > 0 ? t.liquid / t.avgMonthlyExpense : null;
  const target = (s.profile?.savings_rate_target ?? 20) / 100;
  const emergency = s.profile?.emergency_fund_months ?? 6;
  const allDebt = views.reduce((x, v) => x + v.effectiveBalance, 0);
  const grossAssets = Math.max(0, t.liquid) + t.invested + views.filter((v) => v.account_id).reduce((x, v) => x + v.effectiveBalance, 0);
  const debtToAssets = grossAssets > 0 ? allDebt / grossAssets : null;

  const ratios: Ratio[] = [
    {
      key: "epargne",
      label: "Taux d'épargne (marge)",
      value: savingsRate,
      display: pct(savingsRate),
      target: `≥ ${Math.round(target * 100)} %`,
      status: savingsRate == null ? "inconnu" : savingsRate >= target ? "ok" : savingsRate >= 0.05 ? "attention" : "alerte",
      help: "Ce qui reste des revenus après toutes les dépenses, en moyenne sur 3 mois. C'est ta marge bénéficiaire.",
    },
    {
      key: "reserve",
      label: "Réserve de liquidités",
      value: runway,
      display: runway == null ? "–" : `${runway.toFixed(1)} mois`,
      target: `≥ ${emergency} mois`,
      status: runway == null ? "inconnu" : runway >= emergency ? "ok" : runway >= 3 ? "attention" : "alerte",
      help: "Combien de mois tu tiens sans revenu avec tes liquidités. C'est ton fonds de roulement.",
    },
    {
      key: "service-dette",
      label: "Poids des remboursements",
      value: dsr,
      display: pct(dsr),
      target: "≤ 10 % (hors hypothèque)",
      status: dsr == null ? "inconnu" : dsr <= 0.1 ? "ok" : dsr <= 0.2 ? "attention" : "alerte",
      help: "Mensualités de crédits et plans de paiement divisées par le revenu. Au-delà de 20 %, la marge de manœuvre devient faible.",
    },
    {
      key: "fixes",
      label: "Charges fixes / revenu",
      value: fixed,
      display: pct(fixed),
      target: "≤ 50 %",
      status: fixed == null ? "inconnu" : fixed <= 0.5 ? "ok" : fixed <= 0.65 ? "attention" : "alerte",
      help: "Loyer, assurances, abonnements, leasing… Plus elles sont basses, plus tu es flexible.",
    },
    {
      key: "endettement",
      label: "Endettement / actifs",
      value: debtToAssets,
      display: pct(debtToAssets),
      target: consumerDebt > 0 ? "0 % de dette de consommation" : "≤ 30 %",
      status: debtToAssets == null ? "inconnu" : consumerDebt > 0 && consumer.some((v) => (v.interest_rate ?? 0) >= 4) ? "alerte" : debtToAssets <= 0.3 ? "ok" : "attention",
      help: "Part de tes actifs financée par des dettes. Une dette de consommation à intérêt (carte, crédit privé, leasing) est la première à éliminer.",
    },
  ];
  return { ratios, freeCashFlow, debtService, consumerDebt };
}

// ---------------------------------------------------------------------------
// Payer maintenant, à l'échéance ou demander un délai ?
// ---------------------------------------------------------------------------
export type PaymentAdvice = {
  id: string;
  title: string;
  amount: number;
  due: string;
  action: "payer-echeance" | "payer-tot" | "demander-delai" | "en-retard";
  label: string;
  why: string;
  ask: string;
};

export function paymentAdvice(s: Snapshot, f: Forecast): PaymentAdvice[] {
  const buffer = cushion(s).floor;
  const today = isoDate(new Date());
  const bal = new Map(f.points.map((p) => [p.date, p.balance]));
  const items: { id: string; title: string; amount: number; due: string; tax: boolean }[] = [];
  for (const d of s.deadlines) if (d.amount && !d.done) items.push({ id: d.id, title: d.title, amount: Number(d.amount), due: d.due_date, tax: d.kind === "impot" });
  for (const d of s.documents)
    if (d.status === "a_payer" && d.amount && !s.debts.some((x) => x.document_id === d.id))
      items.push({ id: d.id, title: d.title, amount: Number(d.amount), due: d.due_date ?? today, tax: d.kind === "impot" });

  const lowAfter = (date: string) => Math.min(...f.points.filter((p) => p.date >= date).map((p) => p.balance), Infinity);
  return items
    .filter((i) => i.amount >= 50)
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 10)
    .map((i) => {
      const low = lowAfter(i.due < today ? today : i.due);
      const tight = Number.isFinite(low) && low < buffer;
      const ask = `Pour « ${i.title} » (${Math.round(i.amount)} CHF, échéance ${i.due}) : dois-je payer maintenant, à l'échéance ou demander un délai / plan de paiement ? Si un délai est utile, rédige la demande.`;
      if (i.due < today) {
        return {
          ...i,
          action: "en-retard" as const,
          label: tight ? "En retard : appeler et proposer un plan" : "En retard : payer maintenant",
          why: tight
            ? "Contacte le créancier avant un rappel ou une poursuite (qui reste inscrite et gêne pour louer un logement). Propose un plan écrit."
            : "Les rappels coûtent des frais et peuvent mener à une poursuite. Tu as la trésorerie pour régler.",
          ask,
        };
      }
      if (tight) {
        return {
          ...i,
          action: "demander-delai" as const,
          label: "Demander un délai ou un plan",
          why: `Payer à l'échéance ferait descendre ta trésorerie à environ ${Math.round(low)} CHF, sous ton coussin. Un plan de paiement demandé à l'avance est souvent gratuit (impôts, hôpital, dentiste).`,
          ask,
        };
      }
      if (i.tax) {
        return {
          ...i,
          action: "payer-tot" as const,
          label: "Payer tôt si ton canton rémunère",
          why: "Beaucoup de cantons versent un intérêt rémunératoire sur les acomptes anticipés et facturent un intérêt moratoire en cas de retard. Ta trésorerie le permet.",
          ask,
        };
      }
      return {
        ...i,
        action: "payer-echeance" as const,
        label: "Payer à l'échéance",
        why: `Ta trésorerie reste au-dessus du coussin (point bas ≈ ${Math.round(Number.isFinite(low) ? low : bal.get(i.due) ?? 0)} CHF). Pas d'intérêt à payer avant, ni à demander un délai.`,
        ask,
      };
    });
}

/**
 * Plan des cartes enregistré (profil) : montants à virer, en CHF, mois par mois pour chaque carte.
 * null si aucun plan n'est enregistré ou s'il n'y a pas de carte à rembourser.
 */
export function cardPlan(s: Snapshot): { extra: number; byCard: Map<string, number[]>; cardsMonths: number } | null {
  const extra = s.profile?.card_extra_monthly;
  if (extra == null) return null;
  const debts = payoffDebts(debtViews(s));
  if (!debts.some((d) => d.prepayable)) return null;
  const ava = simulatePayoff(debts, Number(extra), "avalanche");
  const snow = simulatePayoff(debts, Number(extra), "boule-de-neige");
  const r = ava.totalInterest <= snow.totalInterest + 0.5 ? ava : snow;
  const byCard = new Map<string, number[]>();
  for (const d of debts.filter((x) => x.prepayable)) byCard.set(d.id, r.schedule.map((m) => m.payments.find((p) => p.id === d.id)?.amount ?? 0));
  for (const [id, list] of byCard) {
    while (list.length && !list[list.length - 1]) list.pop();
    byCard.set(id, list);
  }
  return { extra: Number(extra), byCard, cardsMonths: r.cardsMonths };
}

/**
 * Mois (AAAA-MM) du premier paiement du plan des cartes : la plus proche échéance de carte,
 * ou demain si elle est déjà passée (comme dans la projection). Le mois 1 du plan correspond à ce mois.
 */
export function cardPlanStart(s: Snapshot, today = new Date()): string {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const tomorrow = new Date(t.getTime() + 86_400_000);
  const dues = s.debts
    .filter((d) => d.active !== false && d.kind === "carte_credit" && d.payment_mode !== "total" && d.next_due_date)
    .map((d) => {
      const x = new Date(d.next_due_date + "T00:00:00");
      return x > t ? x : tomorrow;
    });
  const first = dues.length ? new Date(Math.min(...dues.map((x) => x.getTime()))) : new Date(t.getFullYear(), t.getMonth() + 1, 1);
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}`;
}
