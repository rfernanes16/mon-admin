import Link from "next/link";
import type { ReactNode } from "react";
import clsx from "clsx";
import { AlertTriangle, CalendarClock, CreditCard, FileUp, HandCoins, Sparkles } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { cardPlan } from "@/lib/strategy";
import { analyzeAccountCosts, ASSUMED_FLOOR, CURRENCIES, debtTotals, debtViews, DEBT_KINDS, FEE_LABELS, SWISS_MAX_RATE, type AccountCost, type DebtView, type FeeKind } from "@/lib/credit";
import { cleanLabel } from "@/lib/clean";
import { dateFr, fmtNum } from "@/lib/format";
import type { AccountBalance, Debt, DocumentRow } from "@/lib/types";
import { Amount, Empty, PageHeader, Progress } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { DeleteButton } from "@/components/delete-button";
import { closeDebt, deleteAccount, deleteDebt, linkCardAccount, payInstallment, saveDebt } from "../actions";

export const metadata = { title: "Crédits & cartes" };

const FREQ: Record<string, string> = { mensuel: "/ mois", trimestriel: "/ trimestre", semestriel: "/ semestre", annuel: "/ an", unique: "une fois" };
const ask = (q: string) => `/copilote?q=${encodeURIComponent(q)}`;

type FormProps = { accounts: AccountBalance[]; documents: DocumentRow[] };

function CurrencySelect({ value }: { value?: string | null }) {
  return (
    <select name="currency" className="input" defaultValue={value ?? "CHF"}>
      {CURRENCIES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

/** Crédit, plan de paiement, leasing… (les cartes ont leur propre fiche) */
function DebtForm({ d, documents }: { d?: Debt } & FormProps) {
  return (
    <>
      {d?.id && <input type="hidden" name="id" value={d.id} />}
      {/* conservés tels quels */}
      <input type="hidden" name="account_id" value={d?.account_id ?? ""} />
      <input type="hidden" name="credit_limit" value={d?.credit_limit ?? ""} />
      <input type="hidden" name="payment_mode" value={d?.payment_mode ?? ""} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input name="name" className="input" defaultValue={d?.name} placeholder="Ex. Plan de paiement impôts 2026, Leasing Golf" required />
        </Field>
        <Field label="Type">
          <select name="kind" className="input" defaultValue={d?.kind ?? "plan_paiement"}>
            {Object.entries(DEBT_KINDS)
              .filter(([k]) => k !== "carte_credit")
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Créancier">
          <input name="lender" className="input" defaultValue={d?.lender ?? ""} placeholder="Ex. AFC, Cembra" />
        </Field>
        <Field label="Montant initial">
          <input name="original_amount" className="input num" inputMode="decimal" defaultValue={d?.original_amount ?? ""} />
        </Field>
        <Field label="Solde restant dû">
          <input name="balance" className="input num" inputMode="decimal" defaultValue={d?.balance ?? ""} />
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
        <Field label="Devise">
          <CurrencySelect value={d?.currency} />
        </Field>
        <Field label="Frais annuels">
          <input name="annual_fee" className="input num" inputMode="decimal" defaultValue={d?.annual_fee ?? ""} />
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
      <Field label="Notes">
        <textarea name="notes" className="input" rows={2} defaultValue={d?.notes ?? ""} />
      </Field>
    </>
  );
}

/** Fiche d'une carte de crédit */
function CardForm({ d, accounts }: { d?: Partial<Debt> } & FormProps) {
  return (
    <>
      {d?.id && <input type="hidden" name="id" value={d.id} />}
      <input type="hidden" name="kind" value="carte_credit" />
      <input type="hidden" name="frequency" value="mensuel" />
      <input type="hidden" name="installments_paid" value={d?.installments_paid ?? 0} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom de la carte" className="col-span-2">
          <input name="name" className="input" defaultValue={d?.name} placeholder="Ex. Swisscard, ONE Cumulus, CA Twist" required />
        </Field>
        <Field label="Émetteur">
          <input name="lender" className="input" defaultValue={d?.lender ?? ""} placeholder="Ex. Swisscard, Cembra, Crédito Agrícola" />
        </Field>
        <Field label="Devise">
          <CurrencySelect value={d?.currency} />
        </Field>
        <Field label="Solde dû">
          <input name="balance" className="input num" inputMode="decimal" defaultValue={d?.balance ?? ""} placeholder="Dernière facture" />
        </Field>
        <Field label="Limite">
          <input name="credit_limit" className="input num" inputMode="decimal" defaultValue={d?.credit_limit ?? ""} />
        </Field>
        <Field label="Taux annuel (%)">
          <input name="interest_rate" className="input num" inputMode="decimal" defaultValue={d?.interest_rate ?? ""} />
        </Field>
        <Field label="Cotisation annuelle">
          <input name="annual_fee" className="input num" inputMode="decimal" defaultValue={d?.annual_fee ?? ""} placeholder="0 si gratuite" />
        </Field>
        <Field label="Je rembourse" className="col-span-2">
          <select name="payment_mode" className="input" defaultValue={d?.payment_mode ?? "minimum"}>
            <option value="minimum">Le minimum</option>
            <option value="partiel">Une partie (plus que le minimum)</option>
            <option value="total">Le total chaque mois (pas d&apos;intérêts)</option>
          </select>
        </Field>
        <Field label="Minimum exigé (% du solde)">
          <input name="min_payment_pct" className="input num" inputMode="decimal" defaultValue={d?.min_payment_pct ?? ""} placeholder="Ex. 10" />
        </Field>
        <Field label="Minimum fixe">
          <input name="min_payment_floor" className="input num" inputMode="decimal" defaultValue={d?.min_payment_floor ?? ""} placeholder="Ex. 50" />
        </Field>
        <p className="col-span-2 -mt-1 text-xs text-ink-mute">
          Les deux se combinent : « 10 % du solde, au moins 50 ». Laisse vide si tu préfères saisir le montant de chaque facture ci-dessous.
        </p>
        <Field label="Prochain paiement (montant)">
          <input name="installment" className="input num" inputMode="decimal" defaultValue={d?.installment ?? ""} placeholder="Vide = calculé" />
        </Field>
        <Field label="À payer avant le">
          <input name="next_due_date" type="date" className="input" defaultValue={d?.next_due_date ?? ""} />
        </Field>
        <Field label="Compte lié (relevés importés, facultatif)" className="col-span-2">
          <select name="account_id" className="input" defaultValue={d?.account_id ?? ""}>
            <option value="">—</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.institution})
              </option>
            ))}
          </select>
        </Field>
      </div>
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
  const plan = cardPlan(s);
  const totals = debtTotals(views);
  const costs = analyzeAccountCosts(s);
  const cardViews = views.filter((v) => v.kind === "carte_credit");
  const costByAccount = new Map(costs.map((c) => [c.accountId, c]));
  // Comptes « carte » sans fiche : on propose de la compléter
  const cardAccountsWithoutDebt = costs.filter((c) => c.isCard && !c.debt);
  // Fiches de cartes sans compte : on peut les lier à un de ces comptes
  const unlinkedCards = cardViews.filter((v) => !v.account_id);
  const loans = views.filter((v) => v.kind !== "carte_credit");
  const fees12 = costs.reduce((t, c) => t + c.feesTotal, 0);
  const allFees = costs.flatMap((c) => c.feeTx.map((t) => ({ t, account: c.name }))).sort((a, b) => b.t.date.localeCompare(a.t.date));
  const docsToPay = s.documents.filter((d) => d.status === "a_payer" || s.debts.some((x) => x.document_id === d.id));
  const formProps: FormProps = { accounts: s.accounts, documents: docsToPay };
  const foreign = [...new Set(views.map((v) => v.currency).filter((c) => c && c !== "CHF"))];
  const cardsBalance = cardViews.reduce((t, v) => t + v.effectiveBalance, 0);
  const cardsInterest = cardViews.reduce((t, v) => t + v.monthlyInterest, 0);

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
          <CardForm {...formProps} />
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
        <Kpi label="Total dû" value={totals.balance} hint={foreign.length ? "converti en CHF au cours du jour" : undefined} />
        <Kpi label="Remboursements" value={totals.monthly} hint={totals.cardsMonthly > 0 ? `par mois, dont ${fmtNum(totals.cardsMonthly)} CHF de minimum cartes` : "par mois"} />
        <Kpi label="Intérêts estimés" value={totals.annualInterest} hint="par an, au solde actuel" tone={totals.annualInterest > 0 ? "coral" : undefined} />
        <Kpi label="Frais bancaires & cartes" value={fees12} hint="payés sur 12 mois (relevés importés)" tone={fees12 > 0 ? "gold" : undefined} />
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <p className="eyebrow">Cartes de crédit</p>
          {cardViews.length > 0 && (
            <p className="text-xs text-ink-mute">
              {fmtNum(cardsBalance)} CHF dus sur {cardViews.length} carte{cardViews.length > 1 ? "s" : ""} · ≈ {fmtNum(cardsInterest)} CHF d&apos;intérêts par mois ·{" "}
              <Link href="/pilotage" className="text-sage hover:underline">
                Simuler un remboursement plus rapide
              </Link>
            </p>
          )}
        </div>
        {cardViews.length || cardAccountsWithoutDebt.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {cardViews.map((v) => (
              <CardPanel key={v.id} v={v} cost={v.account_id ? costByAccount.get(v.account_id) : undefined} formProps={formProps} planned={plan ? (plan.byCard.get(v.id) ?? []) : undefined} />
            ))}
            {cardAccountsWithoutDebt.map((c) => (
              <CardCost key={c.accountId} c={c} account={s.accounts.find((a) => a.id === c.accountId)!} fiches={unlinkedCards} formProps={formProps} />
            ))}
          </div>
        ) : (
          <Empty title="Aucune carte suivie">
            Ajoute chaque carte (bouton « Carte ») avec son solde, sa limite, son taux et la règle du minimum : je calcule le prochain paiement, le coût des intérêts et le temps pour la rembourser. Tu peux aussi la lier à un compte « Carte » pour analyser ses frais à partir des relevés.
          </Empty>
        )}
        {foreign.length > 0 && (
          <p className="mt-3 text-xs text-ink-mute">
            Cours utilisés : {foreign.map((c) => `1 ${c} = ${fmtNum(s.fx[c] ?? 1, 4)} CHF`).join(" · ")} (BCE).
          </p>
        )}
        {totals.annualInterest > 0 && (
          <div className="mt-4 rounded-xl border border-line bg-bg-soft/60 p-4 text-xs text-ink-soft">
            <p className="mb-1 font-medium text-ink">Et les impôts ?</p>
            <p>
              Les intérêts de tes cartes et crédits (≈ {fmtNum(totals.annualInterest)} CHF par an) sont déductibles de ta déclaration, avec l&apos;attestation annuelle de chaque émetteur, et les soldes au 31 décembre réduisent ta fortune imposable. Mais la déduction ne te rend que ton taux marginal, souvent 15 à 30 % : à 12 %, une carte coûte encore 8 à 10 % après impôts. Rembourser reste toujours plus rentable. Dès 2029, la déduction générale des intérêts privés disparaît.{" "}
              <Link
                href={ask("Estime ce que la déduction des intérêts de mes cartes et crédits me fait vraiment économiser d'impôts avec mon canton et mon revenu, et ce qu'ils me coûtent net. Dis-moi quelles attestations demander pour ma prochaine déclaration.")}
                className="text-sage hover:underline"
              >
                Calculer pour moi
              </Link>
            </p>
          </div>
        )}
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

function Row({ label, children, tone }: { label: string; children: ReactNode; tone?: "coral" | "gold" | "sage" }) {
  return (
    <>
      <dt className="text-ink-mute">{label}</dt>
      <dd className={clsx("num text-right", tone === "coral" && "text-coral", tone === "gold" && "text-gold", tone === "sage" && "text-sage")}>{children}</dd>
    </>
  );
}

const ruleLabel = (v: Debt) =>
  [v.min_payment_pct ? `${v.min_payment_pct} % du solde` : "", v.min_payment_floor ? `${v.min_payment_pct ? "au moins " : ""}${fmtNum(v.min_payment_floor, 2)} ${v.currency}` : ""]
    .filter(Boolean)
    .join(", ");

/** Une carte de crédit : solde, limite, prochain paiement, coût en ne payant que le minimum */
function CardPanel({ v, cost, formProps, planned }: { v: DebtView; cost?: AccountCost; formProps: FormProps; planned?: number[] }) {
  const cur = v.currency;
  const n = (x: number) => `${fmtNum(x, 2)} ${cur}`;
  const used = v.balanceNative;
  const limit = v.credit_limit;
  const feeEntries = cost ? (Object.entries(cost.fees) as [FeeKind, number][]).filter(([, x]) => x > 0) : [];
  const plan = v.minimumPlan;
  const rule = ruleLabel(v);
  const modeLabel = v.payment_mode === "total" ? "Remboursée en totalité" : v.payment_mode === "partiel" ? "Paiement partiel" : v.payment_mode === "minimum" ? "Paiement du minimum" : "Mode de remboursement inconnu";
  return (
    <div className="card card-pad flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet/15">
            <CreditCard className="size-5 text-violet" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{v.name}</p>
            <p className="truncate text-xs text-ink-mute">
              {[v.lender, modeLabel, cur !== "CHF" ? cur : null].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="eyebrow">Solde dû</p>
          {used != null ? (
            <>
              <Amount value={used} currency={cur} className="display text-2xl" />
              {cur !== "CHF" && <p className="num text-xs text-ink-mute">≈ {fmtNum(v.effectiveBalance, 2)} CHF</p>}
            </>
          ) : (
            <p className="text-sm text-gold">à compléter</p>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-2 empty:hidden">
        {v.overLimit != null && (
          <p className="flex items-center gap-2 rounded-lg border border-coral/40 bg-coral/5 px-3 py-2 text-xs text-coral">
            <AlertTriangle className="size-3.5 shrink-0" /> Limite dépassée de {n(v.overLimit)} : des frais de dépassement peuvent s&apos;ajouter.
          </p>
        )}
        {v.overCap && (
          <p className="flex items-center gap-2 rounded-lg border border-coral/40 bg-coral/5 px-3 py-2 text-xs text-coral">
            <AlertTriangle className="size-3.5 shrink-0" /> Taux de {v.interest_rate} % au-dessus du plafond légal suisse de {SWISS_MAX_RATE.overdraft} %.
          </p>
        )}
        {v.overdue && v.payment_mode !== "total" && (
          <p className="flex items-center gap-2 rounded-lg border border-gold/40 bg-gold/5 px-3 py-2 text-xs text-gold">
            <CalendarClock className="size-3.5 shrink-0" /> Échéance du {dateFr(v.next_due_date)} passée : si c&apos;est payé, clique « Paiement fait » pour passer au mois suivant.
          </p>
        )}
        {v.missing.length > 0 && <p className="text-xs text-gold">À compléter : {v.missing.join(", ")}.</p>}
      </div>

      {limit ? (
        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs">
            <span className="text-ink-mute">Utilisé</span>
            <span className="num text-ink-soft">
              {used != null ? fmtNum(used) : "?"} / {fmtNum(limit)} {cur}
            </span>
          </div>
          {v.utilization != null && <Progress value={v.utilization} tone={v.utilization > 0.8 ? "coral" : v.utilization > 0.5 ? "gold" : "sage"} />}
        </div>
      ) : null}

      <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-xs">
        {v.payment_mode !== "total" && (
          <Row label="Prochain paiement" tone={v.overdue ? "gold" : undefined}>
            {v.nextPayment != null ? n(v.nextPayment) : "—"}
            {v.next_due_date ? ` · ${dateFr(v.next_due_date, { day: "numeric", month: "short" })}` : ""}
          </Row>
        )}
        {planned && planned.length > 0 && (
          <Row label="À payer pour ton plan" tone="sage">
            {/* Le plan est calculé en CHF : on l'affiche dans la monnaie de la carte */}
            {n(planned[0] / v.rate)}
            {planned.length > 1 ? ` · puis ${n(planned[1] / v.rate)}` : " · dernier paiement"}
            {cur !== "CHF" && <span className="block text-[10px] text-ink-mute">≈ {fmtNum(planned[0], 2)} CHF au cours actuel</span>}
            {planned.length > 1 && (
              <span className="block text-[10px] text-ink-mute">{planned.length >= 600 ? "jamais soldée à ce rythme" : `soldée dans ${planned.length} paiements`}</span>
            )}
          </Row>
        )}
        {rule && <Row label="Minimum exigé">{rule}</Row>}
        <Row label="Taux annuel">{v.interest_rate != null ? `${v.interest_rate} %` : "—"}</Row>
        {v.monthlyInterest > 0.005 && (
          <Row label="Intérêts" tone="coral">
            ≈ {fmtNum(v.monthlyInterest, 2)} CHF / mois
          </Row>
        )}
        <Row label="Cotisation">{v.annual_fee != null ? (v.annual_fee > 0 ? `${n(v.annual_fee)} / an` : "gratuite") : "—"}</Row>
        {plan && (
          <>
            <Row label="Au minimum, remboursée" tone={plan.months == null ? "coral" : undefined}>
              {plan.months == null ? "jamais" : `en ${plan.months} mois${v.payoffDate ? ` (${dateFr(v.payoffDate, { month: "short", year: "numeric" })})` : ""}`}
            </Row>
            <Row label="Intérêts d'ici là" tone="coral">
              {plan.months == null ? "le paiement ne couvre pas les intérêts" : n(plan.interest)}
            </Row>
          </>
        )}
        {cost && (
          <>
            <Row label="Dépenses sur 12 mois">{fmtNum(cost.spend12m)} CHF</Row>
            {feeEntries.map(([k, x]) => (
              <Row key={k} label={FEE_LABELS[k]} tone={k === "interet" ? "coral" : "gold"}>
                {fmtNum(x, 2)} CHF
              </Row>
            ))}
            {cost.rewards > 0 && (
              <Row label="Cashback / points" tone="sage">
                −{fmtNum(cost.rewards)} CHF
              </Row>
            )}
          </>
        )}
      </dl>
      {plan?.assumedFloor && plan.months != null && (
        <p className="mt-2 text-[11px] text-ink-mute">
          Estimation avec un minimum de {ASSUMED_FLOOR} {cur} quand le solde devient petit : indique le vrai « minimum fixe » dans la fiche.
        </p>
      )}
      {v.notes && <p className="mt-2 text-xs text-ink-mute">{v.notes}</p>}

      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs">
        {v.next_due_date && v.payment_mode !== "total" && (
          <form action={payInstallment}>
            <input type="hidden" name="id" value={v.id} />
            <button
              className="rounded-lg border border-sage/40 px-2.5 py-1 text-sage hover:bg-sage/10"
              title={`Enregistre le paiement de ${v.nextPayment != null ? n(v.nextPayment) : "l'échéance"} : solde mis à jour et échéance au mois suivant`}
            >
              Paiement fait
            </button>
          </form>
        )}
        <FormModal title="Modifier la carte" action={saveDebt} triggerClassName="text-ink-mute hover:text-ink" trigger="Modifier">
          <CardForm d={v} {...formProps} />
        </FormModal>
        <DeleteButton action={deleteDebt} id={v.id} confirmLabel="Supprimer la carte" />
        <Link
          href={ask(
            `Analyse ma carte ${v.name}${v.lender ? ` (${v.lender})` : ""} : solde ${used != null ? n(used) : "inconnu"}${limit ? ` pour une limite de ${n(limit)}` : ""}, taux ${v.interest_rate ?? "?"} %, je paie ${v.payment_mode === "minimum" ? "le minimum" : v.payment_mode ?? "?"}${rule ? ` (${rule})` : ""}${v.annual_fee ? `, cotisation ${n(v.annual_fee)}` : ""}. Combien elle me coûte vraiment, et quel est le plus rapide pour m'en sortir : payer plus, regrouper, la résilier ?`,
          )}
          className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
        >
          <Sparkles className="size-3.5" /> Analyser
        </Link>
      </div>
    </div>
  );
}

function LoanCard({ v, formProps }: { v: DebtView; formProps: FormProps }) {
  const cur = v.currency;
  return (
    <div className="card card-pad flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="chip mb-2">{DEBT_KINDS[v.kind]}</span>
          <p className="truncate font-medium">{v.name}</p>
          <p className="text-sm text-ink-mute">{v.lender ?? "—"}</p>
        </div>
        <div className="text-right">
          <Amount value={v.balanceNative ?? 0} currency={cur} className="text-lg" />
          <p className="text-xs text-ink-mute">restant dû{cur !== "CHF" ? ` · ≈ ${fmtNum(v.effectiveBalance)} CHF` : ""}</p>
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
          <Row label="Échéance">
            {fmtNum(v.installment, 2)} {cur !== "CHF" ? `${cur} ` : ""}
            {FREQ[v.frequency ?? "mensuel"]}
          </Row>
        )}
        {v.next_due_date && <Row label="Prochaine" tone={v.overdue ? "gold" : undefined}>{dateFr(v.next_due_date)}</Row>}
        <Row label="Taux" tone={v.overCap ? "coral" : undefined}>
          {v.interest_rate != null ? `${v.interest_rate} %` : "—"}
          {v.overCap && <AlertTriangle className="ml-1 inline size-3" />}
        </Row>
        {v.payoffDate && <Row label="Fin prévue">{dateFr(v.payoffDate, { month: "short", year: "numeric" })}</Row>}
        {v.remainingInterest != null && v.remainingInterest > 1 && (
          <Row label="Intérêts restants" tone="coral">
            {fmtNum(v.remainingInterest)} CHF
          </Row>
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
          <button className="text-ink-mute hover:text-ink" title="Le crédit est remboursé : il sort des listes mais reste en mémoire">
            Clôturer
          </button>
        </form>
        <DeleteButton action={deleteDebt} id={v.id} />
        <Link
          href={ask(
            `Analyse mon ${DEBT_KINDS[v.kind].toLowerCase()} « ${v.name} »${v.lender ? ` (${v.lender})` : ""} : ${fmtNum(v.balanceNative ?? 0)} ${cur} restants, taux ${v.interest_rate ?? "?"} %, échéance ${v.installment ?? "?"} ${cur} ${FREQ[v.frequency ?? "mensuel"]}. Est-ce que je dois rembourser plus vite, renégocier ou regrouper ? Vérifie aussi que c'est conforme au droit suisse.`,
          )}
          className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
        >
          <Sparkles className="size-3.5" /> Analyser
        </Link>
      </div>
    </div>
  );
}

/** Compte « carte » avec relevés importés mais sans fiche : frais détectés et invitation à compléter */
function CardCost({ c, account, fiches, formProps }: { c: AccountCost; account: AccountBalance; fiches: DebtView[]; formProps: FormProps }) {
  const used = Math.max(0, -account.balance);
  // Fiche du même nom en premier (ex. compte « ONE Cumulus » ↔ fiche « One Cumulus »)
  const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const sorted = [...fiches].sort((a, b) => Number(key(b.name) === key(account.name)) - Number(key(a.name) === key(account.name)));
  const match = sorted.find((f) => key(f.name) === key(account.name));
  const feeEntries = (Object.entries(c.fees) as [FeeKind, number][]).filter(([, v]) => v > 0);
  return (
    <div className="card card-pad flex flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-violet/15">
            <CreditCard className="size-5 text-violet" />
          </span>
          <div>
            <p className="font-medium">{c.name}</p>
            <p className="text-xs text-gold">
              {match ? `La fiche « ${match.name} » existe : lie-la à ce compte` : "Fiche à compléter (limite, taux, minimum)"}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="eyebrow">Coût net / an</p>
          <p className={clsx("display num text-2xl", c.netCost > 0 ? "text-gold" : "text-sage")}>{fmtNum(c.netCost)}</p>
          {c.costPct != null && <p className="text-xs text-ink-mute">{c.costPct.toFixed(1)} % des dépenses</p>}
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-y-1.5 text-xs">
        <Row label="Solde du compte">{fmtNum(used, 2)} {account.currency}</Row>
        <Row label="Dépenses sur 12 mois">{fmtNum(c.spend12m)} CHF</Row>
        {feeEntries.map(([k, v]) => (
          <Row key={k} label={FEE_LABELS[k]} tone={k === "interet" ? "coral" : "gold"}>
            {fmtNum(v, 2)} CHF
          </Row>
        ))}
        {c.rewards > 0 && (
          <Row label="Cashback / points" tone="sage">
            −{fmtNum(c.rewards)} CHF
          </Row>
        )}
        {c.foreignCount > 0 && <Row label="Paiements en devises">{c.foreignCount}</Row>}
      </dl>
      <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs">
        {sorted.length > 0 && (
          <form action={linkCardAccount} className="flex items-center gap-2">
            <input type="hidden" name="account_id" value={account.id} />
            {sorted.length === 1 ? (
              <input type="hidden" name="debt_id" value={sorted[0].id} />
            ) : (
              <select name="debt_id" defaultValue={sorted[0].id} aria-label="Fiche à lier" className="rounded-md border border-line bg-bg-soft px-1.5 py-0.5 text-xs text-ink-soft">
                {sorted.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            )}
            <button className="rounded-lg border border-sage/40 px-2.5 py-1 text-sage hover:bg-sage/10" title="La fiche garde son solde et sa règle du minimum ; les frais des relevés de ce compte s'y ajoutent">
              {sorted.length === 1 ? `Lier à la fiche ${sorted[0].name}` : "Lier à la fiche"}
            </button>
          </form>
        )}
        <FormModal title="Fiche de la carte" action={saveDebt} triggerClassName={sorted.length ? "text-ink-mute hover:text-ink" : "text-sage hover:underline"} trigger={sorted.length ? "Nouvelle fiche" : "Compléter la fiche"}>
          <CardForm d={{ name: account.name, lender: account.institution, account_id: account.id, currency: account.currency, installments_paid: 0 }} {...formProps} />
        </FormModal>
        <Link
          href={ask(
            `Analyse ma carte ${c.name} : ${fmtNum(c.spend12m)} CHF de dépenses sur 12 mois, frais ${feeEntries.map(([k, v]) => `${FEE_LABELS[k]} ${fmtNum(v)} CHF`).join(", ") || "aucun détecté"}. Combien elle me coûte vraiment, est-ce qu'une autre carte suisse serait plus avantageuse pour mon usage (devises, cashback, points) ?`,
          )}
          className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
        >
          <Sparkles className="size-3.5" /> Comparer les cartes
        </Link>
        <DeleteButton action={deleteAccount} id={account.id} label="Supprimer le compte" warning={`Le compte ${account.name} et toutes ses opérations ?`} confirmLabel="Tout supprimer" />
      </div>
    </div>
  );
}
