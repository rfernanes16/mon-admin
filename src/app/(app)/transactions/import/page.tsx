import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Account, ImportBatch } from "@/lib/types";
import { dateFr } from "@/lib/format";
import { PageHeader } from "@/components/ui";
import { DeleteButton } from "@/components/delete-button";
import { deleteImport } from "../../actions";
import { Importer } from "./importer";
import { copilotConfigured } from "@/lib/copilot/model";

export const metadata = { title: "Importer un relevé" };

export default async function ImportPage() {
  const supabase = await createClient();
  const [{ data }, { data: batchData }] = await Promise.all([
    supabase.from("accounts").select("*").eq("archived", false).order("name"),
    supabase.from("import_batches").select("*, transactions(count)").order("created_at", { ascending: false }).limit(100),
  ]);
  const accounts = (data ?? []) as Account[];
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const batches = ((batchData ?? []) as (ImportBatch & { transactions: { count: number }[] })[]).map((b) => ({ ...b, count: b.transactions?.[0]?.count ?? 0 }));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Transactions" title="Importer un relevé" />
      {accounts.length === 0 ? (
        <div className="card card-pad text-sm text-ink-soft">
          Crée d&apos;abord un compte dans les <Link href="/reglages" className="text-sage underline">réglages</Link>.
        </div>
      ) : (
        <Importer accounts={accounts} pdfEnabled={copilotConfigured()} />
      )}
      {batches.length > 0 && (
        <section id="imports" className="mt-8 scroll-mt-6">
          <p className="eyebrow mb-3">Imports déjà faits</p>
          <div className="card divide-y divide-line/70">
            {batches.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate">
                    {b.file_name ?? (b.source === "ancien import" ? "Import" : b.source ?? "Import")}
                    <span className="text-ink-mute"> · {b.account_id ? accName.get(b.account_id) ?? "compte archivé" : "—"}</span>
                  </p>
                  <p className="text-xs text-ink-mute">
                    Importé le {dateFr(b.created_at.slice(0, 10))}
                    {b.date_from && b.date_to && ` · opérations du ${dateFr(b.date_from, { day: "numeric", month: "short" })} au ${dateFr(b.date_to)}`}
                    {` · ${b.count} opération${b.count > 1 ? "s" : ""}`}
                  </p>
                </div>
                <DeleteButton
                  action={deleteImport}
                  id={b.id}
                  label="Supprimer l'import"
                  confirmLabel={b.count ? `Supprimer ${b.count} opération${b.count > 1 ? "s" : ""}` : "Supprimer"}
                />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-mute">Supprimer un import retire toutes les opérations qu&apos;il a ajoutées. Tu peux ensuite réimporter le bon fichier.</p>
        </section>
      )}
      <div className="mt-8 grid gap-4 text-sm text-ink-mute md:grid-cols-2">
        <div className="card card-pad">
          <p className="mb-2 font-medium text-ink-soft">UBS</p>
          <p>E-banking → Comptes et cartes → ton compte → <em>Transactions</em> → icône d&apos;export → <strong>CSV</strong>. Les exports en français, allemand ou anglais sont reconnus.</p>
        </div>
        <div className="card card-pad">
          <p className="mb-2 font-medium text-ink-soft">Revolut</p>
          <p>App → ton compte → <em>…</em> → <strong>Relevé</strong> → format <strong>Excel/CSV</strong> → période. Seules les opérations terminées sont importées.</p>
        </div>
      </div>
    </div>
  );
}
