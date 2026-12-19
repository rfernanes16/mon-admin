import Link from "next/link";
import clsx from "clsx";
import { AlertTriangle, CreditCard, FileUp, HandCoins, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { analyzeAccountCosts, debtTotals, debtViews, DEBT_KINDS, FEE_LABELS, SWISS_MAX_RATE, type AccountCost, type DebtView, type FeeKind } from "@/lib/credit";
import { cleanLabel } from "@/lib/clean";
import { dateFr, fmtNum } from "@/lib/format";
import type { AccountBalance, Debt, DocumentRow } from "@/lib/types";
import { Amount, Empty, PageHeader, Progress } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { closeDebt, payInstallment, saveDebt } from "../actions";

export const metadata = { title: "Crédits & cartes" };

const FREQ: Record<string, string> = { mensuel: "/ mois", trimestriel: "/ trimestre", semestriel: "/ semestre", annuel: "/ an", unique: "une fois" };
const ask = (q: string) => `/copilote?q=${encodeURIComponent(q)}`;

function DebtForm({ d, accounts, documents, defaultKind }: { d?: Debt; accounts: AccountBalance[]; documents: DocumentRow[]; defaultKind?: Debt["kind"] }) {
  return (
    <>
      {d?.id && <input type="hidden" name="id" value={d.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input name="name" className="input" defaultValue={d?.name} placeholder="Ex. Plan de paiement impôts 2026, Leasing Golf, Visa UBS" required />
        </Field>
        <Field label="Type">
          <select name="kind" className="input" defaultValue={d?.kind ?? defaultKind ?? "plan_paiement"}>
            {Object.entries(DEBT_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Créancier / émetteur">
          <input name="lender" className="input" defaultValue={d?.lender ?? ""} placeholder="Ex. AFC, Cembra, Viseca" />
        </Field>
        <Field label="Montant initial">
          <input name="original_amount" className="input num" inputMode="decimal" defaultValue={d?.original_amount ?? ""} />
        </Field>
        <Field label="Solde restant dû">
          <input name="balance" className="input num" inputMode="decimal" defaultValue={d?.balance ?? ""} placeholder="Vide = solde du compte lié" />
        </Field>
        <Field label="Montant d'une échéance">
          <input name="installment" className="input num" inputMode="decimal" defaultValue={d?.installment ?? ""} />
        </Field>
        <Field label="Fréquence">
          <select name="frequency" className="input" defaultValue={d?.frequency ?? "mensuel"}>
            <option value="mensuel">Mensuelle</option>
            <option value="trimestriel">Trimestrielle</option>
            <option value="semestriel">Semestrielle</option>
            <option value="annuel">Annuelle</option>
            <option value="unique">Une fois</option>
          </select>
        </Field>
        <Field label="Prochaine échéance">
          <input name="next_due_date" type="date" className="input" defaultValue={d?.next_due_date ?? ""} />
        </Field>
        <Field label="Taux annuel effectif (%)">
          <input name="interest_rate" className="input num" inputMode="decimal" defaultValue={d?.interest_rate ?? ""} placeholder="0 si sans intérêt" />
        </Field>
        <Field label="Nombre d'échéances">
          <input name="installments_total" className="input num" inputMode="numeric" defaultValue={d?.installments_total ?? ""} />
        </Field>
        <Field label="Déjà payées">
          <input name="installments_paid" className="input num" inputMode="numeric" defaultValue={d?.installments_paid ?? 0} />
        </Field>
        <Field label="Facture d'origine">
          <select name="document_id" className="input" defaultValue={d?.document_id ?? ""}>
            <option value="">—</option>
            {documents.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Fin prévue">
          <input name="end_date" type="date" className="input" defaultValue={d?.end_date ?? ""} />
        </Field>
      </div>
      <details className="rounded-xl border border-line bg-bg-soft/60 p-3" open={d?.kind === "carte_credit" || defaultKind === "carte_credit"}>
        <summary className="cursor-pointer text-sm text-ink-soft">Carte de crédit</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Compte lié (relevés importés)" className="col-span-2">
            <select name="account_id" className="input" defaultValue={d?.account_id ?? ""}>
              <option value="">—</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.institution})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Limite">
            <input name="credit_limit" className="input num" inputMode="decimal" defaultValue={d?.credit_limit ?? ""} />
          </Field>
          <Field label="Cotisation annuelle">
            <input name="annual_fee" className="input num" inputMode="decimal" defaultValue={d?.annual_fee ?? ""} />
          </Field>
          <Field label="Je rembourse" className="col-span-2">
            <select name="payment_mode" className="input" defaultValue={d?.payment_mode ?? ""}>
              <option value="">—</option>
              <option value="total">Le total chaque mois (pas d&apos;intérêts)</option>
              <option value="partiel">Une partie (paiement échelonné)</option>
              <option value="minimum">Le minimum</option>
            </select>
          </Field>
        </div>
      </details>
      <Field label="Notes">
        <textarea name="notes" className="input" rows={2} defaultValue={d?.notes ?? ""} />
      </Field>
    </>
  );
}

export default async function CreditsPage() {
  const { supabase, user } = await requireUser();
  const s = await loadSnapshot(supabase, user.id);
  const views = debtViews(s);
  const totals = debtTotals(views);
  const costs = analyzeAccountCosts(s);
  const cards = costs.filter((c) => c.isCard);
  const cardDebtsWithoutAccount = views.filter((v) => v.kind === "carte_credit" && !v.account_id);
  const loans = views.filter((v) => v.kind !== "carte_credit");
  const fees12 = costs.reduce((t, c) => t + c.feesTotal, 0);
  const allFees = costs.flatMap((c) => c.feeTx.map((t) => ({ t, account: c.name }))).sort((a, b) => b.t.date.localeCompare(a.t.date));
  const docsToPay = s.documents.filter((d) => d.status === "a_payer" || s.debts.some((x) => x.document_id === d.id));
  const formProps = { accounts: s.accounts, documents: docsToPay };

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Pilotage" title="Crédits & cartes">
        <Link href="/transactions/import" className="btn-ghost">
          <FileUp className="size-4" /> Importer un relevé
        </Link>
        <FormModal
          title="Carte de crédit"
          action={saveDebt}
          trigger={
            <>
              <CreditCard className="size-4" /> Carte
            </>
          }
        >
          <DebtForm {...formProps} defaultKind="carte_credit" />
        </FormModal>
        <FormModal
          title="Crédit ou plan de paiement"
          action={saveDebt}
          triggerClassName="btn-primary"
          trigger={
            <>
              <HandCoins className="size-4" /> Crédit / plan de paiement
            </>
          }
        >
          <DebtForm {...formProps} />
        </FormModal>
      </PageHeader>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Total dû" value={totals.balance} />
        <Kpi label="Mensualités" value={totals.monthly} hint="par mois, hors cartes" />
        <Kpi label="Intérêts estimés" value={totals.annualInterest} hint="par an, au solde actuel" tone={totals.annualInterest > 0 ? "coral" : undefined} />
        <Kpi label="Frais bancaires & cartes" value={fees12} hint="payés sur 12 mois" tone={fees12 > 0 ? "gold" : undefined} />
      </section>

      <section>
        <div className="mb-3 flex items-end justify-between">
          <p className="eyebrow">Crédits & plans de paiement</p>
          <p className="text-xs text-ink-mute">
            Plafonds légaux 2026 : {SWISS_MAX_RATE.cash} % crédit privé, {SWISS_MAX_RATE.overdraft} % carte / découvert
          </p>
        </div>
        {loans.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {loans.map((v) => (
              <LoanCard key={v.id} v={v} formProps={formProps} />
            ))}
          </div>
        ) : (
          <Empty title="Aucun crédit en cours">
            Une facture payée en plusieurs fois (impôts, dentiste, garage…), un leasing ou un crédit privé ? Ajoute-le : il entre dans ta trésorerie prévisionnelle et le copilote surveille son coût.
          </Empty>
        )}
      </section>

      <section>
        <p className="eyebrow mb-3">Cartes de crédit : combien elles coûtent</p>
        {cards.length || cardDebtsWithoutAccount.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {cards.map((c) => (
              <CardCost key={c.accountId} c={c} account={s.accounts.find((a) => a.id === c.accountId)!} formProps={formProps} />
            ))}
            {cardDebtsWithoutAccount.map((v) => (
              <div key={v.id} className="card card-pad">
                <p className="font-medium">{v.name}</p>
                <p className="mt-1 text-sm text-ink-mute">
                  Lie cette carte à un compte de type « Carte » (Réglages) et importe ses relevés pour analyser ses frais.
                </p>
                <div className="mt-3">
                  <FormModal title="Modifier la carte" action={saveDebt} triggerClassName="text-xs text-sage hover:underline" trigger="Lier un compte">
                    <DebtForm d={v} {...formProps} />
                  </FormModal>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="Aucune carte suivie">
            1. Dans Réglages, crée un compte de type « Carte » (ex. Visa UBS). 2. Importe ses relevés (CSV ou PDF). 3. Ajoute sa fiche « Carte » ici (limite, cotisation, taux) : j&apos;analyse intérêts, frais de change et cotisation.
          </Empty>
        )}
      </section>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 pb-3 pt-5 md:px-6">
          <p className="eyebrow">Tous les frais détectés · 12 mois</p>
          <Link
            href={ask("Analyse tous mes frais bancaires et de cartes des 12 derniers mois. Lesquels puis-je supprimer ou réduire (forfait de compte, change, retraits, cotisations) ? Compare avec les offres suisses moins chères.")}
            className="inline-flex items-center gap-1 text-xs text-sage hover:underline"
          >
            <Sparkles className="size-3.5" /> Réduire mes frais
          </Link>
        </div>
        {allFees.length ? (
          <div>
            {allFees.slice(0, 15).map(({ t, account }) => (
              <div key={t.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-4 border-t border-line/50 px-5 py-2.5 text-sm md:grid-cols-[5.5rem_minmax(0,1fr)_12rem_8rem] md:px-6">
                <span className="num text-xs text-ink-mute">{dateFr(t.date, { day: "numeric", month: "short" })}</span>
                <span className="truncate" title={t.description}>
                  {cleanLabel(t.description)}
                </span>
                <span className="hidden truncate text-xs text-ink-mute md:block">{account}</span>
                <Amount value={t.amount} className="text-right" />
              </div>
            ))}
          </div>
        ) : (
          <p className="px-6 pb-6 text-sm text-ink-mute">Aucun frais repéré dans tes relevés. Je cherche les intérêts, cotisations, frais de change, de retrait et de tenue de compte.</p>
        )}
      </section>
    </div>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "coral" | "gold" }) {
  return (
    <div className="card card-pad rise">
      <p className="eyebrow">{label}</p>
      <p className={clsx("display num mt-3 text-3xl", tone === "coral" && "text-coral", tone === "gold" && "text-gold")}>
        {fmtNum(value)}
        <span className="ml-1.5 text-base text-ink-mute">CHF</span>
      </p>
      {hint && <p className="mt-2 text-xs text-ink-mute">{hint}</p>}
    </div>
  );
}

function LoanCard({ v, formProps }: { v: DebtView; formProps: { accounts: AccountBalance[]; documents: DocumentRow[] } }) {
  return (
    <div className="card card-pad flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="chip mb-2">{DEBT_KINDS[v.kind]}</span>
          <p className="truncate font-medium">{v.name}</p>
          <p className="text-sm text-ink-mute">{v.lender ?? "—"}</p>
        </div>
        <div className="text-right">
          <Amount value={v.effectiveBalance} className="text-lg" />
          <p className="text-xs text-ink-mute">restant dû</p>
        </div>
      </div>
      {v.progress != null && (
        <div className="mt-4">
          <Progress value={v.progress} />
          <p className="mt-1.5 text-xs text-ink-mute">
            {v.installments_total ? `${v.installments_paid} / ${v.installments_total} échéances payées` : `${Math.round(v.progress * 100)} % remboursé`}
          </p>
        </div>
      )}
      <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-xs">
        {v.installment != null && (
          <>
            <dt className="text-ink-mute">Échéance</dt>
            <dd className="num text-right">
              {fmtNum(v.installment, 2)} {FREQ[v.frequency ?? "mensuel"]}
            </dd>
          </>
        )}
        {v.next_due_date && (
          <>
            <dt className="text-ink-mute">Prochaine</dt>
            <dd className="text-right">{dateFr(v.next_due_date)}</dd>
          </>
        )}
        <dt className="text-ink-mute">Taux</dt>
        <dd className={clsx("num text-right", v.overCap && "text-coral")}>
          {v.interest_rate != null ? `${v.interest_rate} %` : "—"}
          {v.overCap && <AlertTriangle className="ml-1 inline size-3" />}
        </dd>
        {v.payoffDate && (
          <>
            <dt className="text-ink-mute">Fin prévue</dt>
            <dd className="text-right">{dateFr(v.payoffDate, { month: "short", year: "numeric" })}</dd>
          </>
        )}
        {v.remainingInterest != null && v.remainingInterest > 1 && (
          <>
            <dt className="text-ink-mute">Intérêts restants</dt>
            <dd className="num text-right text-coral">{fmtNum(v.remainingInterest)} CHF</dd>
          </>
        )}
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4 text-xs">
        {v.next_due_date && (
          <form action={payInstallment}>
            <input type="hidden" name="id" value={v.id} />
            <button className="rounded-lg border border-sage/40 px-2.5 py-1 text-sage hover:bg-sage/10">Échéance payée</button>
          </form>
        )}
        <FormModal title="Modifier" action={saveDebt} triggerClassName="text-ink-mute hover:text-ink" trigger="Modifier">
          <DebtForm d={v} {...formProps} />
        </FormModal>
        <form action={closeDebt}>
          <input type="hidden" name="id" value={v.id} />
          <button className="text-ink-mute hover:text-coral">Clôturer</button>
        </form>
        <Link
          href={ask(
            `Analyse mon ${DEBT_KINDS[v.kind].toLowerCase()} « ${v.name} »${v.lender ? ` (${v.lender})` : ""} : ${fmtNum(v.effectiveBalance)} CHF restants, taux ${v.interest_rate ?? "?"} %, échéance ${v.installment ?? "?"} CHF ${FREQ[v.frequency ?? "mensuel"]}. Est-ce que je dois rembourser plus vite, renégocier ou regrouper ? Vérifie aussi que c'est conforme au droit suisse.`,
          )}
          className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
        >
          <Sparkles className="size-3.5" /> Analyser
        </Link>
      </div>
    </div>
  );
}

function CardCost({ c, account, formProps }: { c: AccountCost; account: AccountBalance; formProps: { accounts: AccountBalance[]; documents: DocumentRow[] } }) {
  const used = Math.max(0, -account.balance);
  const limit = c.debt?.credit_limit;
  const feeEntries = (Object.entries(c.fees) as [FeeKind, number][]).filter(([, v]) => v > 0);
  return (
    <div className="card card-pad">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-violet/15">
            <CreditCard className="size-5 text-violet" />
          </span>
          <div>
            <p className="font-medium">{c.name}</p>
            <p className="text-xs text-ink-mute">
              {c.debt?.payment_mode === "total" ? "Remboursée en totalité" : c.debt?.payment_mode ? "Paiement échelonné" : "Mode de remboursement inconnu"}
              {c.debt?.interest_rate ? ` · ${c.debt.interest_rate} %` : ""}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="eyebrow">Coût net / an</p>
          <p className={clsx("display num text-2xl", c.netCost > 0 ? "text-gold" : "text-sage")}>{fmtNum(c.netCost)}</p>
          {c.costPct != null && <p className="text-xs text-ink-mute">{c.costPct.toFixed(1)} % des dépenses</p>}
        </div>
      </div>
      {(c.debt?.interest_rate ?? 0) > SWISS_MAX_RATE.overdraft && (
        <p className="mt-3 flex items-center gap-2 rounded-lg border border-coral/40 bg-coral/5 px-3 py-2 text-xs text-coral">
          <AlertTriangle className="size-3.5" /> Taux de {c.debt!.interest_rate} % au-dessus du plafond légal de {SWISS_MAX_RATE.overdraft} %.
        </p>
      )}
      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-xs">
          <span className="text-ink-mute">Utilisé</span>
          <span className="num text-ink-soft">
            {fmtNum(used)}
            {limit ? ` / ${fmtNum(limit)}` : ""} CHF
          </span>
        </div>
        {limit ? <Progress value={used / limit} tone={used / limit > 0.8 ? "coral" : used / limit > 0.5 ? "gold" : "sage"} /> : null}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-xs">
        <dt className="text-ink-mute">Dépenses sur 12 mois</dt>
        <dd className="num text-right">{fmtNum(c.spend12m)} CHF</dd>
        {feeEntries.map(([k, v]) => (
          <FeeRow key={k} label={FEE_LABELS[k]} value={v} tone={k === "interet" ? "coral" : undefined} />
        ))}
        {c.estimatedExtra > 0 && <FeeRow label="Cotisation / intérêts (fiche)" value={c.estimatedExtra} />}
        {c.rewards > 0 && (
          <>
            <dt className="text-ink-mute">Cashback / points</dt>
            <dd className="num text-right text-sage">−{fmtNum(c.rewards)} CHF</dd>
          </>
        )}
        {c.foreignCount > 0 && (
          <>
            <dt className="text-ink-mute">Paiements en devises</dt>
            <dd className="num text-right">{c.foreignCount}</dd>
          </>
        )}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs">
        <FormModal title={c.debt ? "Modifier la carte" : "Fiche de la carte"} action={saveDebt} triggerClassName="text-ink-mute hover:text-ink" trigger={c.debt ? "Modifier la fiche" : "Compléter la fiche"}>
          {c.debt ? <DebtForm d={c.debt} {...formProps} /> : <DebtFormForAccount account={account} formProps={formProps} />}
        </FormModal>
        <Link
          href={ask(
            `Analyse ma carte ${c.name} : ${fmtNum(c.spend12m)} CHF de dépenses sur 12 mois, frais ${feeEntries.map(([k, v]) => `${FEE_LABELS[k]} ${fmtNum(v)} CHF`).join(", ") || "aucun détecté"}${c.debt?.annual_fee ? `, cotisation ${c.debt.annual_fee} CHF` : ""}. Combien elle me coûte vraiment, est-ce qu'une autre carte suisse serait plus avantageuse pour mon usage (devises, cashback, points) ?`,
          )}
          className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
        >
          <Sparkles className="size-3.5" /> Comparer les cartes
        </Link>
      </div>
    </div>
  );
}

function FeeRow({ label, value, tone }: { label: string; value: number; tone?: "coral" }) {
  return (
    <>
      <dt className="text-ink-mute">{label}</dt>
      <dd className={clsx("num text-right", tone === "coral" ? "text-coral" : "text-gold")}>{fmtNum(value, 2)} CHF</dd>
    </>
  );
}

function DebtFormForAccount({ account, formProps }: { account: AccountBalance; formProps: { accounts: AccountBalance[]; documents: DocumentRow[] } }) {
  const d = {
    name: account.name,
    kind: "carte_credit",
    lender: account.institution,
    account_id: account.id,
    installments_paid: 0,
  } as unknown as Debt;
  return <DebtForm d={d} {...formProps} />;
}
