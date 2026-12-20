import Link from "next/link";
import { ArrowRight, CalendarClock, FileUp, Map as MapIcon, Sparkles, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { planSteps } from "@/lib/plan";
import { cleanLabel } from "@/lib/clean";
import { dateFr, fmtNum } from "@/lib/format";
import type { Insight } from "@/lib/types";
import { Amount, Dot, Empty, Progress, SeverityDot } from "@/components/ui";
import { CashflowChart, DonutChart } from "@/components/charts";
import { TresorerieSection } from "./tresorerie-section";

function greeting() {
  const h = Number(new Date().toLocaleString("fr-CH", { hour: "numeric", hour12: false, timeZone: "Europe/Zurich" }));
  return h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
}

export default async function Dashboard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const s = await loadSnapshot(supabase, user!.id);
  const { data: insightsData } = await supabase
    .from("insights")
    .select("*")
    .eq("dismissed", false)
    .order("created_at", { ascending: false })
    .limit(12);
  const insights = (insightsData ?? []) as Insight[];
  const bilan = insights.find((i) => i.kind === "bilan");
  // D'abord un mois de côté, puis l'objectif long terme du profil
  const longGoal = s.profile?.emergency_fund_months ?? 6;
  const goalMonths = (s.totals.emergencyMonths ?? 0) >= 1 ? longGoal : 1;
  const alerts = insights.filter((i) => i.kind !== "bilan" && !i.read_at).slice(0, 4);

  const name = s.profile?.display_name;
  const t = s.totals;
  const savingsTarget = (s.profile?.savings_rate_target ?? 20) / 100;
  const donut = s.byCategory
    .filter((c) => c.spent > 0)
    .slice(0, 7)
    .map((c) => ({ name: c.category?.name ?? "Non catégorisé", value: Math.round(c.spent), color: c.category?.color ?? "#64748b" }));
  const budgets = s.byCategory.filter((c) => c.budget).slice(0, 6);
  const recent = s.transactions.slice(0, 7);
  const catById = new Map(s.categories.map((c) => [c.id, c]));
  const accById = new Map(s.accounts.map((a) => [a.id, a]));

  if (!s.accounts.length) {
    return (
      <div className="mx-auto max-w-3xl">
        <p className="eyebrow mb-2">Bienvenue</p>
        <h1 className="display mb-6 text-5xl">{greeting()}{name ? `, ${name}` : ""}.</h1>
        <div className="card card-pad space-y-5 rise">
          <p className="text-ink-soft">On démarre en trois étapes. Ensuite, ton copilote prend le relais.</p>
          {[
            { n: 1, t: "Crée tes comptes", d: "UBS, Revolut… avec leur solde de départ.", href: "/reglages", cta: "Ajouter un compte" },
            { n: 2, t: "Importe un relevé", d: "Export CSV depuis l'e-banking UBS ou l'app Revolut.", href: "/transactions/import", cta: "Importer" },
            { n: 3, t: "Présente-toi au copilote", d: "Revenu, objectifs, projets : il te posera les bonnes questions.", href: "/copilote", cta: "Discuter" },
          ].map((step) => (
            <div key={step.n} className="flex items-center gap-4 rounded-xl border border-line bg-bg-soft p-4">
              <span className="display grid size-10 place-items-center rounded-full border border-line-strong text-xl text-sage">{step.n}</span>
              <div className="flex-1">
                <p className="font-medium">{step.t}</p>
                <p className="text-sm text-ink-mute">{step.d}</p>
              </div>
              <Link href={step.href} className="btn-ghost">
                {step.cta} <ArrowRight className="size-4" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 rise">
        <div>
          <p className="eyebrow mb-2">{dateFr(new Date(), { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="display text-4xl md:text-5xl">
            {greeting()}
            {name ? `, ${name}` : ""}.
          </h1>
        </div>
        <div className="flex gap-2">
          <Link href="/transactions/import" className="btn-ghost">
            <FileUp className="size-4" /> Importer un relevé
          </Link>
          <Link href="/copilote" className="btn-primary">
            <Sparkles className="size-4" /> Demander au copilote
          </Link>
        </div>
      </header>

      {/* Chiffres clés */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="card card-pad rise relative col-span-2 overflow-hidden md:col-span-1">
          <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-sage/10 blur-3xl" />
          <p className="eyebrow">Patrimoine net</p>
          <p className="display num mt-3 text-5xl">
            {fmtNum(t.netWorth)}
            <span className="ml-2 text-xl text-ink-mute">CHF</span>
          </p>
          <p className="mt-2 text-sm text-ink-mute">
            Ce mois : <Amount value={t.monthIncome - t.monthExpense} sign className={t.monthIncome - t.monthExpense >= 0 ? "text-sage" : "text-coral"} />
          </p>
        </div>
        <Kpi label="Liquidités" value={t.liquid} hint={`${s.accounts.filter((a) => a.kind !== "investissement" && a.kind !== "3a").length} compte(s)`} />
        <Kpi
          label="Investissements"
          value={t.invested}
          hint={t.investedCost > 0 ? `${t.invested - t.investedCost >= 0 ? "+" : ""}${Math.round(((t.invested - t.investedCost) / t.investedCost) * 100)} % sur l'investi` : "À compléter"}
        />
        <div className="card card-pad rise">
          <p className="eyebrow">Coussin de sécurité</p>
          <p className="display num mt-3 text-3xl">
            {t.emergencyMonths != null ? t.emergencyMonths.toFixed(1) : "–"}
            <span className="ml-1.5 text-base text-ink-mute">mois</span>
          </p>
          <div className="mt-3">
            <Progress value={(t.emergencyMonths ?? 0) / goalMonths} tone={(t.emergencyMonths ?? 0) >= goalMonths ? "sage" : "gold"} />
          </div>
          <p className="mt-2 text-xs text-ink-mute">
            {goalMonths === 1 ? `Premier objectif : 1 mois de dépenses, puis ${longGoal} mois` : `Premier mois atteint · objectif ${longGoal} mois`}
          </p>
        </div>
      </section>

      <TresorerieSection s={s} />

      <PlanCard s={s} />

      {/* Copilote */}
      <section className="card card-pad rise border-sage/20 bg-gradient-to-br from-sage/[0.06] via-panel/80 to-panel/80">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-sage/15">
              <Sparkles className="size-4 text-sage" />
            </span>
            <div>
              <p className="eyebrow">Ton copilote</p>
              <p className="font-medium">{bilan ? bilan.title : "Premier bilan lundi matin"}</p>
            </div>
          </div>
          <Link href="/copilote" className="text-sm text-sage hover:underline">
            Ouvrir <ArrowRight className="inline size-3.5" />
          </Link>
        </div>
        {alerts.length > 0 ? (
          <ul className="mt-4 grid gap-2 md:grid-cols-2">
            {alerts.map((a) => (
              <li key={a.id} className="flex gap-3 rounded-xl border border-line bg-bg-soft/70 p-3">
                <SeverityDot severity={a.severity} />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{a.title}</p>
                  {a.body && <p className="line-clamp-2 text-xs text-ink-mute">{a.body}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-sm text-ink-mute">Rien d&apos;urgent. Je te préviens dès qu&apos;un budget dérape ou qu&apos;une échéance approche.</p>
        )}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="card card-pad rise">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Flux sur 12 mois</p>
              <p className="mt-1 text-sm text-ink-mute">Revenus, dépenses et solde mensuel (hors virements internes)</p>
            </div>
            <div className="flex gap-6 text-right">
              <div>
                <p className="eyebrow">Revenus ce mois</p>
                <Amount value={t.monthIncome} className="text-sage" />
              </div>
              <div>
                <p className="eyebrow">Dépenses</p>
                <Amount value={t.monthExpense} className="text-coral" />
              </div>
              <div>
                <p className="eyebrow">Taux d&apos;épargne</p>
                <p className={`num ${t.savingsRate != null && t.savingsRate >= savingsTarget ? "text-sage" : "text-gold"}`}>
                  {t.savingsRate != null ? `${Math.round(t.savingsRate * 100)} %` : "–"}
                  <span className="ml-1 text-xs text-ink-mute">/ {Math.round(savingsTarget * 100)} %</span>
                </p>
              </div>
            </div>
          </div>
          <CashflowChart data={s.months.slice(Math.max(0, Math.min(s.months.findIndex((m) => m.income > 0 || m.expense > 0), s.months.length - 3)))} />
        </div>

        <div className="card card-pad rise">
          <div className="mb-4 flex items-center justify-between">
            <p className="eyebrow">Échéances</p>
            <Link href="/administratif" className="text-xs text-ink-mute hover:text-ink">
              Tout voir
            </Link>
          </div>
          {s.upcoming.length ? (
            <ul className="space-y-1">
              {s.upcoming.slice(0, 6).map((u) => (
                <li key={u.source + u.id}>
                  <Link href={u.href} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-panel-2">
                    <span
                      className={`num grid size-11 shrink-0 place-items-center rounded-xl border text-center text-[11px] leading-tight ${
                        u.days < 0 ? "border-coral/40 text-coral" : u.days <= 7 ? "border-gold/40 text-gold" : "border-line text-ink-soft"
                      }`}
                    >
                      {u.days < 0 ? "retard" : u.days === 0 ? "auj." : `J-${u.days}`}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{u.title}</p>
                      <p className="text-xs text-ink-mute">{dateFr(u.due_date)}</p>
                    </div>
                    {u.amount != null && <Amount value={u.amount} className="text-sm text-ink-soft" />}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-ink-mute">
              <CalendarClock className="size-6" />
              Aucune échéance dans les 60 prochains jours.
            </div>
          )}
        </div>
      </section>

      <section className="grid items-stretch gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="card card-pad rise h-full">
          <div className="mb-4 flex items-center justify-between">
            <p className="eyebrow">Dépenses du mois</p>
            <Link href="/budget" className="text-xs text-ink-mute hover:text-ink">
              Budget
            </Link>
          </div>
          {donut.length ? (
            <div className="flex flex-col items-center gap-6 sm:flex-row">
              <DonutChart data={donut} />
              <ul className="w-full space-y-2 text-sm">
                {donut.map((d) => (
                  <li key={d.name} className="flex items-center gap-2">
                    <Dot color={d.color} />
                    <span className="flex-1 truncate text-ink-soft">{d.name}</span>
                    <Amount value={d.value} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty title="Pas encore de dépenses ce mois-ci" />
          )}
          {budgets.length > 0 && (
            <div className="mt-6 space-y-3 border-t border-line pt-5">
              {budgets.map((b) => {
                const ratio = b.spent / (b.budget ?? 1);
                return (
                  <div key={b.category!.id}>
                    <div className="mb-1.5 flex justify-between text-xs">
                      <span className="text-ink-soft">{b.category!.name}</span>
                      <span className="num text-ink-mute">
                        {fmtNum(b.spent)} / {fmtNum(b.budget!)}
                      </span>
                    </div>
                    <Progress value={ratio} tone={ratio >= 1 ? "coral" : ratio >= 0.8 ? "gold" : "sage"} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
          <div className="card card-pad rise flex h-full flex-col">
            <div className="mb-3 flex items-center justify-between">
              <p className="eyebrow">Comptes</p>
              <span className="flex gap-3">
                <Link href="/credits" className="text-xs text-ink-mute hover:text-ink">
                  Crédits & cartes
                </Link>
                <Link href="/reglages" className="text-xs text-ink-mute hover:text-ink">
                  Gérer
                </Link>
              </span>
            </div>
            <ul className="divide-y divide-line/70">
              {s.accounts.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-8 place-items-center rounded-lg" style={{ background: `${a.color ?? "#7dd3a8"}22` }}>
                    <Wallet className="size-4" style={{ color: a.color ?? "#7dd3a8" }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{a.name}</p>
                    <p className="text-xs text-ink-mute">
                      {a.institution} · {a.last_transaction ? `maj ${dateFr(a.last_transaction, { day: "numeric", month: "short" })}` : "aucune opération"}
                    </p>
                  </div>
                  <Amount value={a.balance} currency={a.currency} />
                </li>
              ))}
            </ul>
            <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-sm">
              <span className="text-ink-mute">Total</span>
              <Amount value={s.accounts.reduce((sum, a) => sum + a.balance, 0)} />
            </div>
          </div>
      </section>

      <section className="card rise overflow-hidden">
        <div className="flex items-center justify-between px-5 pb-3 pt-5 md:px-6">
          <p className="eyebrow">Dernières opérations</p>
          <Link href="/transactions" className="text-xs text-ink-mute hover:text-ink">
            Tout voir
          </Link>
        </div>
        {recent.length ? (
          <div>
            <div className="hidden grid-cols-[5.5rem_minmax(0,1fr)_12rem_10rem_8.5rem] gap-4 border-y border-line px-6 py-2 text-[11px] uppercase tracking-[0.12em] text-ink-mute md:grid">
              <span>Date</span>
              <span>Opération</span>
              <span>Catégorie</span>
              <span>Compte</span>
              <span className="text-right">Montant</span>
            </div>
            {recent.map((tx) => {
              const c = tx.category_id ? catById.get(tx.category_id) : null;
              return (
                <Link
                  href="/transactions"
                  key={tx.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 border-b border-line/50 px-5 py-2.5 transition-colors last:border-0 hover:bg-panel-2/50 md:grid-cols-[5.5rem_minmax(0,1fr)_12rem_10rem_8.5rem] md:px-6"
                >
                  <span className="num hidden text-xs text-ink-mute md:block">{dateFr(tx.date, { day: "numeric", month: "short" })}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm" title={tx.description}>
                      {cleanLabel(tx.description)}
                    </span>
                    <span className="block truncate text-xs text-ink-mute md:hidden">
                      {dateFr(tx.date, { day: "numeric", month: "short" })} · {c?.name ?? "À catégoriser"}
                    </span>
                  </span>
                  <span className="hidden items-center gap-2 truncate text-xs text-ink-soft md:flex">
                    <Dot color={c?.color} /> <span className={c ? "" : "text-gold"}>{c?.name ?? "À catégoriser"}</span>
                  </span>
                  <span className="hidden truncate text-xs text-ink-mute md:block">{accById.get(tx.account_id)?.name}</span>
                  <Amount value={tx.amount} sign className={`text-right text-sm ${tx.amount > 0 ? "text-sage" : ""}`} />
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="px-6 pb-6">
            <Empty title="Aucune opération">Importe ton premier relevé pour démarrer.</Empty>
          </div>
        )}
      </section>
    </div>
  );
}

function Kpi({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="card card-pad rise">
      <p className="eyebrow">{label}</p>
      <p className="display num mt-3 text-3xl">
        {fmtNum(value)}
        <span className="ml-1.5 text-base text-ink-mute">CHF</span>
      </p>
      {hint && <p className="mt-2 text-xs text-ink-mute">{hint}</p>}
    </div>
  );
}

/** Étape en cours de « Mon plan », avec sa progression. */
function PlanCard({ s }: { s: Parameters<typeof planSteps>[0] }) {
  const steps = planSteps(s);
  const i = steps.findIndex((x) => x.status === "en-cours");
  const step = steps[i];
  return (
    <Link href="/plan" className="card card-pad rise flex flex-wrap items-center gap-4 transition hover:border-line-strong">
      <span className="grid size-9 place-items-center rounded-xl bg-gold/15">
        <MapIcon className="size-4 text-gold" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="eyebrow">Mon plan · {step ? `étape ${i + 1} sur ${steps.length}` : "tout est fait"}</p>
        <p className="font-medium">{step ? step.title : "Toutes les étapes sont faites"}</p>
        {step && <p className="truncate text-xs text-ink-mute">{step.detail}</p>}
      </div>
      {step && (
        <div className="w-full sm:w-40">
          <Progress value={step.progress} tone={step.progress >= 0.8 ? "sage" : step.progress >= 0.4 ? "gold" : "coral"} />
        </div>
      )}
      <ArrowRight className="size-4 text-ink-mute" />
    </Link>
  );
}
