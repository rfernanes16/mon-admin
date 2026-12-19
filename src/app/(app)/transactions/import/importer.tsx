"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, UploadCloud } from "lucide-react";
import { parseStatement, type ParseResult } from "@/lib/csv/parse";
import type { Account } from "@/lib/types";
import { dateFr } from "@/lib/format";
import { cleanLabel } from "@/lib/clean";
import { Amount } from "@/components/ui";
import { importTransactions } from "../../actions";

async function readText(file: File) {
  const buf = await file.arrayBuffer();
  // UBS exporte parfois en Windows-1252 : on retombe dessus si l'UTF-8 est invalide
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

export function Importer({ accounts }: { accounts: Account[] }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [drag, setDrag] = useState(false);
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<{ inserted: number; duplicates?: number; error?: string } | null>(null);

  async function handle(f: File) {
    setFile(f);
    setOutcome(null);
    const r = parseStatement(await readText(f));
    setResult(r);
    const guess = accounts.find((a) => a.institution.toLowerCase() === r.bank.toLowerCase());
    if (guess) setAccountId(guess.id);
  }

  const stats = useMemo(() => {
    if (!result?.rows.length) return null;
    const inflow = result.rows.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0);
    const outflow = result.rows.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0);
    return { inflow, outflow, from: result.rows[0].date, to: result.rows[result.rows.length - 1].date };
  }, [result]);

  return (
    <div className="space-y-6">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f) handle(f);
        }}
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
          drag ? "border-sage bg-sage/5" : "border-line-strong hover:border-sage/50"
        }`}
      >
        {file ? <FileSpreadsheet className="size-8 text-sage" /> : <UploadCloud className="size-8 text-ink-mute" />}
        <p className="text-ink-soft">{file ? file.name : "Dépose ton relevé CSV ici, ou clique pour le choisir"}</p>
        <p className="text-xs text-ink-mute">UBS, Revolut, ou tout CSV avec date / description / montant</p>
        <input type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => e.target.files?.[0] && handle(e.target.files[0])} />
      </label>

      {result && (
        <div className="card card-pad rise space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="eyebrow">Relevé détecté</p>
              <p className="display text-3xl">
                {result.bank === "Inconnu" ? "Format générique" : result.bank} · {result.rows.length} opérations
              </p>
              {stats && (
                <p className="mt-1 text-sm text-ink-mute">
                  Du {dateFr(stats.from)} au {dateFr(stats.to)} · <Amount value={stats.inflow} className="text-sage" sign /> ·{" "}
                  <Amount value={stats.outflow} className="text-coral" />
                </p>
              )}
              {result.skipped > 0 && <p className="mt-1 text-xs text-ink-mute">{result.skipped} ligne(s) ignorée(s) (en attente, annulées ou vides).</p>}
              {result.warnings.map((w) => (
                <p key={w} className="mt-1 text-xs text-gold">
                  {w}
                </p>
              ))}
            </div>
            <div className="flex items-end gap-3">
              <div>
                <label className="label">Importer dans</label>
                <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="input w-52">
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.institution})
                    </option>
                  ))}
                </select>
              </div>
              <button
                className="btn-primary"
                disabled={pending || !result.rows.length || !accountId}
                onClick={() =>
                  start(async () => {
                    const res = await importTransactions(
                      accountId,
                      result.rows.map(({ date, description, amount, currency, hash }) => ({ date, description, amount, currency, hash })),
                    );
                    setOutcome(res);
                    router.refresh();
                  })
                }
              >
                {pending ? "Import…" : "Importer"}
              </button>
            </div>
          </div>

          {outcome && (
            <div className={`flex items-center gap-3 rounded-xl border p-4 text-sm ${outcome.error ? "border-coral/40 text-coral" : "border-sage/30 bg-sage/5"}`}>
              {outcome.error ? (
                outcome.error
              ) : (
                <>
                  <CheckCircle2 className="size-5 text-sage" />
                  <span>
                    <strong>{outcome.inserted}</strong> opération(s) ajoutée(s)
                    {outcome.duplicates ? `, ${outcome.duplicates} déjà présente(s) ignorée(s)` : ""}.{outcome.inserted > 0 && " Elles ont été catégorisées automatiquement quand c'était possible."}
                  </span>
                  <a href="/transactions?cat=none" className="ml-auto whitespace-nowrap text-sage underline">
                    Voir les non classées
                  </a>
                </>
              )}
            </div>
          )}

          <div className="max-h-[420px] overflow-auto rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-panel-2 text-left text-xs text-ink-mute">
                <tr>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Description</th>
                  <th className="px-3 py-2 text-right font-medium">Montant</th>
                </tr>
              </thead>
              <tbody>
                {result.rows
                  .slice()
                  .reverse()
                  .slice(0, 300)
                  .map((r) => (
                    <tr key={r.hash} className="table-row">
                      <td className="num whitespace-nowrap px-3 py-2 text-ink-mute">{dateFr(r.date, { day: "2-digit", month: "2-digit", year: "2-digit" })}</td>
                      <td className="max-w-md truncate px-3 py-2" title={r.description}>{cleanLabel(r.description)}</td>
                      <td className="px-3 py-2 text-right">
                        <Amount value={r.amount} sign currency={r.currency} className={r.amount > 0 ? "text-sage" : ""} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
