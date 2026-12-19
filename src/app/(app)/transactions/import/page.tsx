import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { Account } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { Importer } from "./importer";
import { copilotConfigured } from "@/lib/copilot/model";

export const metadata = { title: "Importer un relevé" };

export default async function ImportPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("accounts").select("*").eq("archived", false).order("name");
  const accounts = (data ?? []) as Account[];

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
