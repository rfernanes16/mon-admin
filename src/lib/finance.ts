import { isFixedCategory } from "./spending";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AccountBalance,
  Benefit,
  BudgetTransfer,
  Category,
  Contract,
  Deadline,
  Debt,
  DocumentRow,
  ExpectedIncome,
  Investment,
  Profile,
  Transaction,
} from "./types";
import { FREQUENCY_PER_YEAR, daysUntil, fmtNum, isoDate } from "./format";
import { chfRates } from "./fx";
import { minPaymentFor } from "./credit";
import { envelopePlan } from "./envelopes";

export type MonthPoint = { month: string; income: number; expense: number; net: number };
export type CategorySpend = {
  category: Category | null;
  spent: number;
  budget: number | null;
  avg3: number;
};
export type Upcoming = {
  id: string;
  source: "deadline" | "document" | "contract" | "debt" | "benefit";
  title: string;
  due_date: string;
  amount: number | null;
  days: number;
  href: string;
};

export type Snapshot = {
  profile: Profile | null;
  accounts: AccountBalance[];
  categories: Category[];
  transactions: Transaction[];
  contracts: Contract[];
  documents: DocumentRow[];
  deadlines: Deadline[];
  investments: Investment[];
  expectedIncomes: ExpectedIncome[];
  debts: Debt[];
  benefits: Benefit[];
  /** Valeur d'une unité de devise en CHF (EUR → ~0,93) */
  fx: Record<string, number>;
  /** Virements « enveloppes » déjà faits ce mois-ci */
  budgetTransfers: BudgetTransfer[];
  totals: {
    liquid: number;
    invested: number;
    investedCost: number;
    netWorth: number;
    debts: number; // dettes hors cartes déjà comptées dans les liquidités
    monthIncome: number;
    monthExpense: number;
    savingsRate: number | null;
    avgMonthlyExpense: number;
    avgMonthlyIncome: number;
    emergencyMonths: number | null;
    fixedCostsMonthly: number;
  };
  months: MonthPoint[];
  byCategory: CategorySpend[];
  upcoming: Upcoming[];
  unusual: Transaction[];
};

const ym = (d: string) => d.slice(0, 7);

export async function loadSnapshot(supabase: SupabaseClient, userId: string): Promise<Snapshot> {
  const now = new Date();
  const from = isoDate(new Date(now.getFullYear(), now.getMonth() - 11, 1));

  const thisMonth = isoDate(now).slice(0, 7);
  const [profile, accounts, categories, transactions, contracts, documents, deadlines, investments, expected, debtsRes, benefitsRes, fx, transfersRes] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("account_balances").select("*").eq("user_id", userId).eq("archived", false).order("name"),
      supabase.from("categories").select("*").eq("user_id", userId).order("name"),
      supabase
        .from("transactions")
        .select("*")
        .eq("user_id", userId)
        .gte("date", from)
        .order("date", { ascending: false })
        .limit(5000),
      supabase.from("contracts").select("*").eq("user_id", userId).eq("active", true).order("name"),
      supabase.from("documents").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(500),
      supabase.from("deadlines").select("*").eq("user_id", userId).eq("done", false).order("due_date"),
      supabase.from("investments").select("*").eq("user_id", userId).order("name"),
      supabase.from("expected_incomes").select("*").eq("user_id", userId).order("expected_date"),
      supabase.from("debts").select("*").eq("user_id", userId).eq("active", true).order("name"),
      supabase.from("benefits").select("*").eq("user_id", userId).eq("active", true).order("name"),
      chfRates(),
      supabase.from("budget_transfers").select("*").eq("user_id", userId).eq("month", thisMonth),
    ]);
  const toChf = (amount: number, currency?: string | null) => amount * (currency && currency !== "CHF" ? fx[currency] ?? 1 : 1);
  const numOrNull = (v: unknown) => (v == null ? null : Number(v));
  const debtRows = ((debtsRes.data ?? []) as Debt[]).map((d) => ({
    ...d,
    original_amount: numOrNull(d.original_amount),
    balance: numOrNull(d.balance),
    interest_rate: numOrNull(d.interest_rate),
    installment: numOrNull(d.installment),
    credit_limit: numOrNull(d.credit_limit),
    annual_fee: numOrNull(d.annual_fee),
    min_payment_pct: numOrNull(d.min_payment_pct),
    min_payment_floor: numOrNull(d.min_payment_floor),
    currency: d.currency ?? "CHF",
  }));
  const benefitRows = ((benefitsRes.data ?? []) as Benefit[]).map((b) => ({
    ...b,
    annual_cost: numOrNull(b.annual_cost),
    estimated_yearly_saving: numOrNull(b.estimated_yearly_saving),
    points_balance: numOrNull(b.points_balance),
    chf_per_point: numOrNull(b.chf_per_point),
  }));

  const cats = (categories.data ?? []) as Category[];
  const catById = new Map(cats.map((c) => [c.id, c]));
  const txs = ((transactions.data ?? []) as Transaction[]).map((t) => ({ ...t, amount: Number(t.amount) }));
  const accs = ((accounts.data ?? []) as AccountBalance[]).map((a) => ({
    ...a,
    balance: Number(a.balance),
    auto_transfer_amount: a.auto_transfer_amount == null ? null : Number(a.auto_transfer_amount),
  }));
  const invs = ((investments.data ?? []) as Investment[]).map((i) => ({
    ...i,
    current_value: i.current_value == null ? null : Number(i.current_value),
    cost_basis: i.cost_basis == null ? null : Number(i.cost_basis),
  }));

  const isTransfer = (t: Transaction) => t.category_id != null && catById.get(t.category_id)?.kind === "transfert";
  const flows = txs.filter((t) => !isTransfer(t));

  // --- Série mensuelle sur 12 mois
  const months: MonthPoint[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ month: isoDate(d).slice(0, 7), income: 0, expense: 0, net: 0 });
  }
  const mIdx = new Map(months.map((m, i) => [m.month, i]));
  for (const t of flows) {
    const i = mIdx.get(ym(t.date));
    if (i == null) continue;
    if (t.amount >= 0) months[i].income += t.amount;
    else months[i].expense += -t.amount;
  }
  for (const m of months) m.net = m.income - m.expense;

  const current = months[months.length - 1];
  const prev3 = months.slice(-4, -1).filter((m) => m.income > 0 || m.expense > 0);
  const avgMonthlyExpense = prev3.length ? prev3.reduce((s, m) => s + m.expense, 0) / prev3.length : current.expense;
  const avgMonthlyIncome = prev3.length ? prev3.reduce((s, m) => s + m.income, 0) / prev3.length : current.income;

  // --- Dépenses par catégorie (mois courant) + moyenne des 3 mois précédents
  const curMonth = current.month;
  const prevMonths = new Set(months.slice(-4, -1).map((m) => m.month));
  const spend = new Map<string, { spent: number; prev: number }>();
  for (const t of flows) {
    if (t.amount >= 0) continue;
    const key = t.category_id ?? "none";
    const e = spend.get(key) ?? { spent: 0, prev: 0 };
    if (ym(t.date) === curMonth) e.spent += -t.amount;
    else if (prevMonths.has(ym(t.date))) e.prev += -t.amount;
    spend.set(key, e);
  }
  for (const c of cats) if (c.monthly_budget && !spend.has(c.id)) spend.set(c.id, { spent: 0, prev: 0 });
  const byCategory: CategorySpend[] = [...spend.entries()]
    .map(([id, e]) => {
      const category = id === "none" ? null : catById.get(id) ?? null;
      return {
        category,
        spent: e.spent,
        budget: category?.monthly_budget ? Number(category.monthly_budget) : null,
        avg3: e.prev / Math.max(prevMonths.size, 1),
      };
    })
    .filter((c) => c.category?.kind !== "revenu")
    .sort((a, b) => b.spent - a.spent);

  // --- Échéances à venir (60 jours) : échéances, factures à payer, fins/résiliations de contrats
  const upcoming: Upcoming[] = [];
  for (const d of (deadlines.data ?? []) as Deadline[]) {
    upcoming.push({ id: d.id, source: "deadline", title: d.title, due_date: d.due_date, amount: d.amount, days: daysUntil(d.due_date), href: "/administratif?tab=echeances" });
  }
  const docs = (documents.data ?? []) as DocumentRow[];
  for (const d of docs) {
    if (d.status === "a_payer" && d.due_date) {
      upcoming.push({ id: d.id, source: "document", title: d.title, due_date: d.due_date, amount: d.amount, days: daysUntil(d.due_date), href: "/administratif?tab=documents" });
    }
  }
  const ctrs = ((contracts.data ?? []) as Contract[]).map((c) => ({ ...c, amount: c.amount == null ? null : Number(c.amount) }));
  for (const c of ctrs) {
    if (c.end_date) {
      const notice = c.notice_period_days ?? 0;
      const noticeDate = isoDate(new Date(new Date(c.end_date + "T00:00:00").getTime() - notice * 86_400_000));
      upcoming.push({
        id: c.id,
        source: "contract",
        title: notice ? `Dernier délai pour résilier : ${c.name}` : `Fin du contrat : ${c.name}`,
        due_date: noticeDate,
        amount: null,
        days: daysUntil(noticeDate),
        href: "/administratif?tab=contrats",
      });
    }
  }
  for (const d of debtRows) {
    if (!d.next_due_date) continue;
    if (d.kind === "carte_credit") {
      if (d.payment_mode === "total" && d.account_id) continue; // débit automatique du total, rien à faire
      const due = d.installment ?? (d.balance != null ? minPaymentFor(d, d.balance) : null);
      const native = d.currency !== "CHF" && due != null ? ` (${fmtNum(due, 2)} ${d.currency})` : "";
      upcoming.push({ id: d.id, source: "debt", title: `Paiement carte : ${d.name}${native}`, due_date: d.next_due_date, amount: due == null ? null : toChf(due, d.currency), days: daysUntil(d.next_due_date), href: "/credits" });
    } else {
      upcoming.push({ id: d.id, source: "debt", title: `Échéance : ${d.name}`, due_date: d.next_due_date, amount: d.installment == null ? null : toChf(d.installment, d.currency), days: daysUntil(d.next_due_date), href: "/credits" });
    }
  }
  for (const b of benefitRows) {
    if (b.renewal_date) {
      upcoming.push({ id: b.id, source: "benefit", title: `Renouvellement : ${b.name}`, due_date: b.renewal_date, amount: b.annual_cost, days: daysUntil(b.renewal_date), href: "/administratif?tab=avantages" });
    }
    if (b.points_expiry && b.points_balance) {
      upcoming.push({ id: b.id + "-pts", source: "benefit", title: `Points qui expirent : ${b.name}`, due_date: b.points_expiry, amount: null, days: daysUntil(b.points_expiry), href: "/administratif?tab=avantages" });
    }
  }
  const upcomingSorted = upcoming.filter((u) => u.days <= 60).sort((a, b) => a.days - b.days);

  // --- Coûts fixes mensuels (contrats actifs)
  const fixedCostsMonthly = ctrs.reduce(
    (s, c) => s + (c.amount ?? 0) * (FREQUENCY_PER_YEAR[c.frequency ?? "mensuel"] ?? 12) / 12,
    0,
  );

  // --- Dépenses inhabituelles des 14 derniers jours : > 2,5× la plus grosse dépense habituelle de la catégorie, ou > 500 CHF
  const cutoff = isoDate(new Date(now.getTime() - 14 * 86_400_000));
  const typical = new Map<string, number[]>();
  for (const t of flows) {
    if (t.amount >= 0 || t.date >= cutoff) continue;
    const k = t.category_id ?? "none";
    (typical.get(k) ?? typical.set(k, []).get(k)!).push(-t.amount);
  }
  const unusual = flows.filter((t) => {
    if (t.amount >= 0 || t.date < cutoff) return false;
    const hist = typical.get(t.category_id ?? "none") ?? [];
    if (hist.length < 4) return -t.amount >= 500;
    const sorted = [...hist].sort((a, b) => a - b);
    const p90 = sorted[Math.floor(sorted.length * 0.9)];
    return -t.amount > Math.max(p90 * 2.5, 150);
  });

  const liquid = accs.filter((a) => a.kind !== "investissement" && a.kind !== "3a").reduce((s, a) => s + a.balance, 0);
  const investAccounts = accs.filter((a) => a.kind === "investissement" || a.kind === "3a").reduce((s, a) => s + a.balance, 0);
  const invested = invs.reduce((s, i) => s + (i.current_value ?? 0), 0) + investAccounts;
  const investedCost = invs.reduce((s, i) => s + (i.cost_basis ?? 0), 0);

  const debtsOutside = debtRows
    .filter((d) => !d.account_id)
    .reduce((t, d) => t + toChf(d.balance ?? (d.installment && d.installments_total ? d.installment * Math.max(0, d.installments_total - d.installments_paid) : 0), d.currency), 0);

  return {
    profile: (profile.data as Profile) ?? null,
    accounts: accs,
    categories: cats,
    transactions: txs,
    contracts: ctrs,
    documents: docs,
    deadlines: (deadlines.data ?? []) as Deadline[],
    investments: invs,
    // table absente tant que la migration 0003 n'est pas passée → liste vide
    debts: debtRows,
    benefits: benefitRows,
    fx,
    // table absente tant que la migration 0005 n'est pas passée → liste vide
    budgetTransfers: ((transfersRes.data ?? []) as BudgetTransfer[]).map((b) => ({ ...b, amount: Number(b.amount) })),
    expectedIncomes: ((expected.data ?? []) as ExpectedIncome[]).map((e) => ({ ...e, amount: Number(e.amount) })),
    totals: {
      liquid,
      invested,
      investedCost,
      netWorth: liquid + invested - debtsOutside,
      debts: debtsOutside,
      monthIncome: current.income,
      monthExpense: current.expense,
      savingsRate: current.income > 0 ? (current.income - current.expense) / current.income : null,
      avgMonthlyExpense,
      avgMonthlyIncome,
      emergencyMonths: avgMonthlyExpense > 0 ? liquid / avgMonthlyExpense : null,
      fixedCostsMonthly,
    },
    months,
    byCategory,
    upcoming: upcomingSorted,
    unusual,
  };
}

/** Alertes calculées sans IA : budgets, échéances, dépenses inhabituelles, coussin de sécurité */
export type RuleAlert = { key: string; severity: "info" | "attention" | "urgent"; title: string; body: string };

export function computeAlerts(s: Snapshot): RuleAlert[] {
  const out: RuleAlert[] = [];
  const month = s.months[s.months.length - 1].month;
  const fmt = (n: number) => `${fmtNum(n, 2)} CHF`;

  const now = new Date();
  const monthProgress = now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  for (const c of s.byCategory) {
    if (!c.category || !c.budget) continue;
    const ratio = c.spent / c.budget;
    const fixed = isFixedCategory(c.category);
    if (fixed) {
      // Une dépense fixe à 80 % n'est pas une alerte ; seul un montant plus élevé que prévu en est une
      if (ratio > 1.05)
        out.push({
          key: `budget-over-${c.category.id}-${month}`,
          severity: "info",
          title: `« ${c.category.name} » plus cher que prévu`,
          body: `${fmt(c.spent)} payés pour ${fmt(c.budget)} prévus ce mois-ci. Hausse de prix à vérifier ?`,
        });
      continue;
    }
    if (ratio < 1 && monthProgress < 0.95 && c.spent > c.budget * monthProgress * 1.15 && ratio >= 0.5) {
      out.push({
        key: `budget-pace-${c.category.id}-${month}`,
        severity: "info",
        title: `« ${c.category.name} » : tu dépenses plus vite que prévu`,
        body: `${fmt(c.spent)} sur ${fmt(c.budget)} alors que ${Math.round(monthProgress * 100)} % du mois est passé. Il reste ${fmt(c.budget - c.spent)}.`,
      });
      continue;
    }
    if (ratio >= 1) {
      out.push({
        key: `budget-over-${c.category.id}-${month}`,
        severity: "attention",
        title: `Budget « ${c.category.name} » dépassé`,
        body: `${fmt(c.spent)} dépensés pour un budget de ${fmt(c.budget)} ce mois-ci.`,
      });
    } else if (ratio >= 0.8) {
      out.push({
        key: `budget-80-${c.category.id}-${month}`,
        severity: "info",
        title: `Budget « ${c.category.name} » à ${Math.round(ratio * 100)} %`,
        body: `Il reste ${fmt(c.budget - c.spent)} jusqu'à la fin du mois.`,
      });
    }
  }

  for (const u of s.upcoming) {
    if (u.days < 0) {
      out.push({
        key: `late-${u.source}-${u.id}`,
        severity: "urgent",
        title: `En retard : ${u.title}`,
        body: `L'échéance était il y a ${-u.days} jour(s)${u.amount ? ` (${fmt(u.amount)})` : ""}.`,
      });
    } else if (u.days <= 7) {
      out.push({
        key: `soon-${u.source}-${u.id}-${u.due_date}`,
        severity: u.days <= 2 ? "urgent" : "attention",
        title: `${u.title} ${u.days === 0 ? "aujourd'hui" : `dans ${u.days} jour(s)`}`,
        body: u.amount ? `Montant : ${fmt(u.amount)}.` : "Pense à t'en occuper.",
      });
    }
  }

  for (const t of s.unusual) {
    out.push({
      key: `unusual-${t.id}`,
      severity: "attention",
      title: `Dépense inhabituelle : ${fmt(-t.amount)}`,
      body: `${t.description} le ${t.date.split("-").reverse().join(".")}. Est-ce prévu ?`,
    });
  }

  const target = s.profile?.emergency_fund_months ?? 6;
  if (s.totals.emergencyMonths != null && s.totals.emergencyMonths < Math.min(3, target)) {
    out.push({
      key: `emergency-${month}`,
      severity: "attention",
      title: "Coussin de sécurité trop bas",
      body: `Tes liquidités couvrent ${s.totals.emergencyMonths.toFixed(1)} mois de dépenses (objectif : ${target}).`,
    });
  }

  // Enveloppes : virements du mois
  for (const e of envelopePlan(s).envelopes) {
    const fmtE = `${fmtNum(e.expected, 2)} CHF`;
    if (e.status.kind === "a-virer") {
      out.push({
        key: `envelope-${e.accountId}-${month}`,
        severity: "info",
        title: `Virement du mois vers ${e.accountName} : ${fmtE}`,
        body: `${e.categories.map((c) => `${c.name} ${fmtNum(c.budget)}`).join(", ")}. Coche « Virement fait » dans Budget une fois envoyé, ou passe-le en ordre permanent.`,
      });
    } else if (e.status.kind === "auto-a-verifier" && e.status.late) {
      out.push({
        key: `envelope-auto-${e.accountId}-${month}`,
        severity: "attention",
        title: `Ordre permanent vers ${e.accountName} pas visible`,
        body: `Prévu le ${e.status.date.split("-").reverse().join(".")} (${fmtE}), mais je ne le vois pas sur le relevé. Importe le relevé de ${e.accountName} ou coche « Virement fait » si c'est passé.`,
      });
    }
    if (e.autoGap != null) {
      out.push({
        key: `envelope-gap-${e.accountId}-${month}-${Math.round(e.total)}`,
        severity: "info",
        title: `Ordre permanent vers ${e.accountName} à ajuster`,
        body: `Il vire ${fmtNum(e.auto!.amount!, 2)} CHF, mais tes budgets sur ce compte font ${fmtNum(e.total, 2)} CHF. Change le montant à la banque, puis dans l'app.`,
      });
    }
  }

  for (const d of s.debts) {
    if (d.kind !== "carte_credit" || d.balance == null || !d.credit_limit || d.balance <= d.credit_limit) continue;
    out.push({
      key: `overlimit-${d.id}-${month}`,
      severity: "attention",
      title: `${d.name} : limite dépassée`,
      body: `Solde de ${fmtNum(d.balance, 2)} ${d.currency} pour une limite de ${fmtNum(d.credit_limit, 2)} ${d.currency}. Des frais de dépassement peuvent s'ajouter : ramène le solde sous la limite.`,
    });
  }
  return out;
}
