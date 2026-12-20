import type { Snapshot } from "./finance";
import type { BudgetTransfer } from "./types";
import { isoDate } from "./format";

/** Un compte « enveloppe » : les budgets qui y sont payés et le virement du mois. */
export type Envelope = {
  accountId: string;
  accountName: string;
  currency: string;
  balance: number;
  total: number; // somme des budgets attribués à ce compte
  spent: number; // dépensé ce mois dans ces catégories
  categories: { id: string; name: string; color: string; budget: number; spent: number }[];
  transfer: BudgetTransfer | null; // virement du mois coché « fait »
  topUp: number | null; // montant pour compléter le compte jusqu'au total, d'après son solde actuel
  auto: { day: number; amount: number | null } | null; // ordre permanent
  autoGap: number | null; // montant de l'ordre permanent − budgets (si différent)
  expected: number; // montant attendu ce mois
  status: EnvelopeStatus;
};

export type EnvelopeStatus =
  | { kind: "fait"; how: "coche" | "detecte"; date: string; amount: number }
  | { kind: "auto-a-venir"; date: string } // ordre permanent pas encore passé
  | { kind: "auto-a-verifier"; date: string; late: boolean } // date passée, pas encore vu sur le relevé
  | { kind: "a-virer" };

/** Dépense d'une catégorie « enveloppe » payée depuis un autre compte que prévu. */
export type Mismatch = { categoryId: string; categoryName: string; expectedAccount: string; paidFrom: string[]; count: number; amount: number };

export function envelopePlan(s: Snapshot) {
  const month = isoDate(new Date()).slice(0, 7);
  const accById = new Map(s.accounts.map((a) => [a.id, a]));
  const spentByCat = new Map(s.byCategory.filter((c) => c.category).map((c) => [c.category!.id, c.spent]));
  const budgeted = s.categories.filter((c) => c.kind === "depense" && c.monthly_budget && Number(c.monthly_budget) > 0);

  const byAccount = new Map<string, Envelope>();
  let unassigned = 0;
  for (const c of budgeted) {
    const budget = Number(c.monthly_budget);
    const acc = c.account_id ? accById.get(c.account_id) : undefined;
    if (!acc) {
      unassigned += budget;
      continue;
    }
    const e =
      byAccount.get(acc.id) ??
      ({
        accountId: acc.id,
        accountName: acc.name,
        currency: acc.currency,
        balance: acc.balance,
        total: 0,
        spent: 0,
        categories: [],
        transfer: s.budgetTransfers.find((t) => t.month === month && t.account_id === acc.id) ?? null,
        topUp: null,
        auto: acc.auto_transfer_day ? { day: acc.auto_transfer_day, amount: acc.auto_transfer_amount ?? null } : null,
        autoGap: null,
        expected: 0,
        status: { kind: "a-virer" },
      } satisfies Envelope);
    const spent = spentByCat.get(c.id) ?? 0;
    e.total += budget;
    e.spent += spent;
    e.categories.push({ id: c.id, name: c.name, color: c.color, budget, spent });
    byAccount.set(acc.id, e);
  }
  const envelopes = [...byAccount.values()].sort((a, b) => b.total - a.total);
  const today = isoDate(new Date());
  const [y, m] = month.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  for (const e of envelopes) {
    e.topUp = e.balance > 0 && e.balance < e.total ? e.total - e.balance : null;
    e.expected = e.auto?.amount ?? e.total;
    if (e.auto?.amount != null && Math.abs(e.auto.amount - e.total) >= 1) e.autoGap = e.auto.amount - e.total;
    // Validation : cochée à la main, sinon un virement reçu ce mois-ci du bon montant sur le compte
    const near = (x: number, target: number) => Math.abs(x - target) <= Math.max(1, target * 0.02);
    const received = s.transactions
      .filter((t) => t.account_id === e.accountId && t.amount > 0 && t.date.slice(0, 7) === month)
      .sort((a, b) => a.date.localeCompare(b.date))
      .find((t) => near(t.amount, e.expected) || near(t.amount, e.total));
    if (e.transfer) e.status = { kind: "fait", how: "coche", date: e.transfer.done_at.slice(0, 10), amount: e.transfer.amount };
    else if (received) e.status = { kind: "fait", how: "detecte", date: received.date, amount: received.amount };
    else if (e.auto) {
      const date = `${month}-${String(Math.min(e.auto.day, lastDay)).padStart(2, "0")}`;
      const late = new Date(today + "T00:00:00").getTime() - new Date(date + "T00:00:00").getTime() > 3 * 86_400_000;
      e.status = date > today ? { kind: "auto-a-venir", date } : { kind: "auto-a-verifier", date, late };
    }
  }

  // Dépenses du mois payées depuis le mauvais compte
  const catById = new Map(s.categories.map((c) => [c.id, c]));
  const mis = new Map<string, Mismatch>();
  for (const t of s.transactions) {
    if (t.amount >= 0 || !t.category_id || t.date.slice(0, 7) !== month) continue;
    const c = catById.get(t.category_id);
    if (!c?.account_id || c.kind !== "depense" || !accById.has(c.account_id) || t.account_id === c.account_id) continue;
    const m = mis.get(c.id) ?? { categoryId: c.id, categoryName: c.name, expectedAccount: accById.get(c.account_id)!.name, paidFrom: [], count: 0, amount: 0 };
    m.count++;
    m.amount += -t.amount;
    const from = accById.get(t.account_id)?.name ?? "autre compte";
    if (!m.paidFrom.includes(from)) m.paidFrom.push(from);
    mis.set(c.id, m);
  }

  return { month, envelopes, unassigned, mismatches: [...mis.values()].sort((a, b) => b.amount - a.amount) };
}
