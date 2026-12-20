import Link from "next/link";
import { FileUp, History } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Account, Category, Transaction } from "@/lib/types";
import { dateFr } from "@/lib/format";
import { Amount, Empty, PageHeader } from "@/components/ui";
import { CategorySelect } from "./category-select";
import { AddTransaction } from "./add-transaction";
import { RecategorizeButton } from "./recategorize-button";
import { deleteTransaction } from "../actions";
import { DeleteButton } from "@/components/delete-button";
import { cleanLabel, detailLabel } from "@/lib/clean";
import { copilotConfigured } from "@/lib/copilot/model";

export const metadata = { title: "Transactions" };

type Search = { q?: string; compte?: string; cat?: string; mois?: string };

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const month = sp.mois ?? new Date().toISOString().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const end = `${y}-${String(m).padStart(2, "0")}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;

  let q = supabase.from("transactions").select("*").order("date", { ascending: false }).limit(1000);
  if (sp.mois !== "tout") q = q.gte("date", from).lte("date", end);
  if (sp.q) q = q.ilike("description", `%${sp.q}%`);
  if (sp.compte) q = q.eq("account_id", sp.compte);
  if (sp.cat === "none") q = q.is("category_id", null);
  else if (sp.cat) q = q.eq("category_id", sp.cat);

  const [{ data: txData }, { data: accData }, { data: catData }, { count: uncategorized }] = await Promise.all([
    q,
    supabase.from("accounts").select("*").eq("archived", false).order("name"),
    supabase.from("categories").select("*").order("name"),
    supabase.from("transactions").select("id", { count: "exact", head: true }).is("category_id", null),
  ]);
  const txs = (txData ?? []) as Transaction[];
  const accounts = (accData ?? []) as Account[];
  const categories = (catData ?? []) as Category[];
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const totalIn = txs.filter((t) => t.amount > 0).reduce((s, t) => s + Number(t.amount), 0);
  const totalOut = txs.filter((t) => t.amount < 0).reduce((s, t) => s + Number(t.amount), 0);

  const months = Array.from({ length: 18 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    return d.toISOString().slice(0, 7);
  });

  // Regroupement par jour
  const byDay = new Map<string, Transaction[]>();
  for (const t of txs) (byDay.get(t.date) ?? byDay.set(t.date, []).get(t.date)!).push(t);

  return (
    <div>
      <PageHeader eyebrow="Argent" title="Transactions">
        {(uncategorized ?? 0) > 0 && <RecategorizeButton count={uncategorized ?? 0} ai={copilotConfigured()} />}
        <AddTransaction accounts={accounts} categories={categories} />
        <Link href="/transactions/import#imports" className="btn-ghost" title="Voir et supprimer les imports">
          <History className="size-4" /> Imports
        </Link>
        <Link href="/transactions/import" className="btn-primary">
          <FileUp className="size-4" /> Importer un relevé
        </Link>
      </PageHeader>

      <form className="card mb-6 grid gap-3 p-4 md:grid-cols-[1fr_auto_auto_auto_auto]">
        <input name="q" defaultValue={sp.q} placeholder="Rechercher (Migros, loyer…)" className="input" />
        <select name="mois" defaultValue={sp.mois ?? month} className="input md:w-40">
          <option value="tout">Toutes les dates</option>
          {months.map((mm) => (
            <option key={mm} value={mm}>
              {new Date(mm + "-01T00:00:00").toLocaleDateString("fr-CH", { month: "long", year: "numeric" })}
            </option>
          ))}
        </select>
        <select name="compte" defaultValue={sp.compte ?? ""} className="input md:w-40">
          <option value="">Tous les comptes</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select name="cat" defaultValue={sp.cat ?? ""} className="input md:w-44">
          <option value="">Toutes catégories</option>
          <option value="none">Non catégorisées</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className="btn-ghost">Filtrer</button>
      </form>

      <div className="mb-4 flex flex-wrap gap-6 px-1 text-sm">
        <span className="text-ink-mute">
          {txs.length} opération{txs.length > 1 ? "s" : ""}
        </span>
        <span>
          Entrées <Amount value={totalIn} className="text-sage" />
        </span>
        <span>
          Sorties <Amount value={totalOut} className="text-coral" />
        </span>
      </div>

      {txs.length === 0 ? (
        <Empty title="Aucune opération ici">
          {accounts.length === 0 ? (
            <>
              Commence par <Link className="text-sage underline" href="/reglages">créer un compte</Link>, puis importe un relevé.
            </>
          ) : (
            "Change les filtres ou importe un relevé."
          )}
        </Empty>
      ) : (
        <div className="card overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1fr)_13rem_9rem_2rem] items-center gap-4 border-b border-line px-5 py-2.5 text-[11px] uppercase tracking-[0.12em] text-ink-mute md:grid">
            <span>Opération</span>
            <span>Catégorie</span>
            <span className="text-right">Montant</span>
            <span />
          </div>
          {[...byDay.entries()].map(([day, list]) => {
            const dayTotal = list.reduce((s, t) => s + Number(t.amount), 0);
            return (
              <section key={day}>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line/60 bg-bg-soft/60 px-5 py-2 md:grid-cols-[minmax(0,1fr)_13rem_9rem_2rem]">
                  <p className="eyebrow">{dateFr(day, { weekday: "long", day: "numeric", month: "long" })}</p>
                  <span className="hidden md:block" />
                  <Amount value={dayTotal} sign className="text-right text-xs text-ink-mute" />
                  <span className="hidden md:block" />
                </div>
                {list.map((t) => {
                  const detail = detailLabel(t.description);
                  return (
                    <div
                      key={t.id}
                      className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-line/40 px-5 py-3 transition-colors last:border-0 hover:bg-panel-2/50 md:grid-cols-[minmax(0,1fr)_13rem_9rem_2rem]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm" title={t.description}>
                          {cleanLabel(t.description)}
                        </p>
                        <p className="truncate text-xs text-ink-mute" title={t.description}>
                          {accById.get(t.account_id)?.name ?? "—"}
                          {t.source === "manuel" && " · saisie manuelle"}
                          {detail && ` · ${detail}`}
                        </p>
                      </div>
                      <div className="order-last col-span-2 flex items-center gap-2 md:order-none md:col-span-1">
                        <div className="min-w-0 flex-1">
                          <CategorySelect id={t.id} value={t.category_id} categories={categories} />
                        </div>
                        <span className="md:hidden">
                          <DeleteButton action={deleteTransaction} id={t.id} icon />
                        </span>
                      </div>
                      <Amount value={Number(t.amount)} sign className={`text-right text-sm ${Number(t.amount) > 0 ? "text-sage" : ""}`} currency={t.currency} />
                      <div className="hidden justify-end md:flex">
                        <DeleteButton action={deleteTransaction} id={t.id} icon reveal />
                      </div>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
