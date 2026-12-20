import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, CheckCircle2, Clock, HandCoins, Sparkles, TriangleAlert } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { buildForecast } from "@/lib/forecast";
import { debtViews, DEBT_KINDS } from "@/lib/credit";
import { cardPlanStart, computeRatios, paymentAdvice, payoffDebts } from "@/lib/strategy";
import { dateFr, fmtNum } from "@/lib/format";
import { Amount, Empty, PageHeader } from "@/components/ui";
import { DebtPlanner } from "./debt-planner";

export const metadata = { title: "Pilotage" };

const STATUS = {
  ok: { cls: "text-sage", dot: "bg-sage", label: "Sain" },
  attention: { cls: "text-gold", dot: "bg-gold", label: "À surveiller" },
  alerte: { cls: "text-coral", dot: "bg-coral", label: "À corriger" },
  inconnu: { cls: "text-ink-mute", dot: "bg-ink-mute", label: "Données manquantes" },
};
const ADVICE_STYLE = {
  "payer-echeance": { icon: CheckCircle2, cls: "text-sage" },
  "payer-tot": { icon: HandCoins, cls: "text-sky" },
  "demander-delai": { icon: Clock, cls: "text-gold" },
  "en-retard": { icon: TriangleAlert, cls: "text-coral" },
};

export default async function PilotagePage() {
  const { supabase, user } = await requireUser();
  const s = await loadSnapshot(supabase, user.id);
  const views = debtViews(s);
  const { ratios, freeCashFlow, debtService } = computeRatios(s);
  const fc = buildForecast(s, 90);
  const advice = paymentAdvice(s, fc);
  const pDebts = payoffDebts(views);
  const target = (s.profile?.emergency_fund_months ?? 6) * s.totals.avgMonthlyExpense;
  // On propose la moitié de la marge, arrondie, tant que la réserve n'est pas en danger
  const suggestedExtra = Math.max(0, Math.floor((freeCashFlow * (s.totals.liquid >= target ? 0.6 : 0.4)) / 50) * 50);

  const t = s.totals;
  // Cartes liées à un compte : leur solde négatif est déjà retiré des liquidités, on le remet côté actifs
  const cardDebt = views.filter((v) => v.kind === "carte_credit" && v.account_id).reduce((x, v) => x + v.effectiveBalance, 0);
  const assets = [
    { label: "Liquidités (comptes courants et épargne)", value: t.liquid + cardDebt },
    { label: "Investissements et 3e pilier", value: t.invested },
  ];
  const liabilities = views.map((v) => ({ label: `${v.name} · ${DEBT_KINDS[v.kind]}`, value: v.effectiveBalance }));
  const totalAssets = assets.reduce((x, a) => x + a.value, 0);
  const totalLiab = liabilities.reduce((x, l) => x + l.value, 0);
  const months = s.months.filter((m) => m.income > 0 || m.expense > 0).slice(-6);
  const ytd = s.months.filter((m) => m.month.startsWith(String(new Date().getFullYear())));
  const ytdIn = ytd.reduce((x, m) => x + m.income, 0);
  const ytdOut = ytd.reduce((x, m) => x + m.expense, 0);

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Comme une entreprise" title="Pilotage">
        <Link
          href={`/copilote?q=${encodeURIComponent("Fais-moi un rapport de gestion comme pour une entreprise : bilan, compte de résultat, ratios, points forts, risques et les 3 décisions prioritaires de ce mois.")}`}
          className="btn-primary"
        >
          <Sparkles className="size-4" /> Rapport de gestion
        </Link>
      </PageHeader>

      {/* Ratios */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {ratios.map((r) => (
          <div key={r.key} className="card card-pad rise flex flex-col" title={r.help}>
            <p className="eyebrow">{r.label}</p>
            <p className={clsx("display num mt-3 text-3xl", STATUS[r.status].cls)}>{r.display}</p>
            <p className="mt-1 text-xs text-ink-mute">Objectif {r.target}</p>
            <p className="mt-auto flex items-center gap-1.5 pt-3 text-xs text-ink-soft">
              <span className={clsx("size-1.5 rounded-full", STATUS[r.status].dot)} /> {STATUS[r.status].label}
            </p>
          </div>
        ))}
      </section>

      {/* Bilan + compte de résultat */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="card card-pad rise">
          <p className="eyebrow mb-4">Bilan</p>
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium text-sage">Actifs</p>
              {assets.map((a) => (
                <Line key={a.label} label={a.label} value={a.value} />
              ))}
              <Line label="Total actifs" value={totalAssets} strong />
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-coral">Dettes</p>
              {liabilities.length ? liabilities.map((l) => <Line key={l.label} label={l.label} value={l.value} />) : <p className="py-1 text-sm text-ink-mute">Aucune dette enregistrée</p>}
              <Line label="Total dettes" value={totalLiab} strong />
            </div>
          </div>
          <div className="mt-5 flex items-end justify-between border-t border-line pt-4">
            <p className="text-sm text-ink-soft">Fonds propres (patrimoine net)</p>
            <p className={clsx("display num text-3xl", totalAssets - totalLiab >= 0 ? "text-ink" : "text-coral")}>
              {fmtNum(totalAssets - totalLiab)} <span className="text-base text-ink-mute">CHF</span>
            </p>
          </div>
        </div>

        <div className="card rise overflow-hidden">
          <div className="flex items-end justify-between px-5 pb-3 pt-5 md:px-6">
            <p className="eyebrow">Compte de résultat</p>
            <p className="text-xs text-ink-mute">
              Depuis janvier : <Amount value={ytdIn - ytdOut} sign className={ytdIn - ytdOut >= 0 ? "text-sage" : "text-coral"} />
            </p>
          </div>
          <div className="grid grid-cols-[1fr_repeat(4,minmax(0,auto))] gap-x-5 border-y border-line px-5 py-2 text-[11px] uppercase tracking-[0.12em] text-ink-mute md:px-6">
            <span>Mois</span>
            <span className="text-right">Revenus</span>
            <span className="text-right">Dépenses</span>
            <span className="text-right">Résultat</span>
            <span className="text-right">Marge</span>
          </div>
          {months.length ? (
            months
              .slice()
              .reverse()
              .map((m) => (
                <div key={m.month} className="grid grid-cols-[1fr_repeat(4,minmax(0,auto))] gap-x-5 border-b border-line/50 px-5 py-2.5 text-sm last:border-0 md:px-6">
                  <span className="capitalize">{dateFr(m.month + "-01", { month: "long", year: "numeric" })}</span>
                  <span className="num text-right text-sage">{fmtNum(m.income)}</span>
                  <span className="num text-right">{fmtNum(m.expense)}</span>
                  <span className={clsx("num text-right", m.net >= 0 ? "text-sage" : "text-coral")}>{fmtNum(m.net)}</span>
                  <span className="num text-right text-ink-mute">{m.income > 0 ? `${Math.round((m.net / m.income) * 100)} %` : "–"}</span>
                </div>
              ))
          ) : (
            <p className="px-6 py-6 text-sm text-ink-mute">Importe des relevés pour voir tes résultats mensuels.</p>
          )}
          <p className="px-5 py-3 text-xs text-ink-mute md:px-6">
            Remboursements de dettes : {fmtNum(debtService)} CHF/mois · Marge moyenne : {fmtNum(freeCashFlow)} CHF/mois
          </p>
        </div>
      </section>

      {/* Désendettement */}
      <section className="card card-pad rise">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Stratégie de désendettement</p>
            <p className="mt-1 text-sm text-ink-mute">Combien mettre en plus chaque mois, dans quel ordre, et ce que ça t&apos;économise.</p>
          </div>
          <Link href="/credits" className="text-xs text-ink-mute hover:text-ink">
            Gérer les crédits <ArrowRight className="inline size-3" />
          </Link>
        </div>
        {pDebts.length ? (
          <DebtPlanner debts={pDebts} suggestedExtra={suggestedExtra} freeCashFlow={freeCashFlow} saved={s.profile?.card_extra_monthly != null ? Number(s.profile.card_extra_monthly) : null} start={cardPlanStart(s)} />
        ) : (
          <Empty title="Aucune dette à rembourser">
            Parfait. Garde ce cap : pas de crédit de consommation ni de leasing, cartes payées en totalité. Une dette ne se justifie que si elle finance un actif durable (logement) à un taux bas.
          </Empty>
        )}
      </section>

      {/* Payer ou demander un délai */}
      <section className="card rise overflow-hidden">
        <div className="px-5 pb-3 pt-5 md:px-6">
          <p className="eyebrow">Payer maintenant ou demander un délai ?</p>
          <p className="mt-1 text-sm text-ink-mute">Pour chaque facture à venir, selon ta trésorerie prévue et le type de créancier.</p>
        </div>
        {advice.length ? (
          advice.map((a) => {
            const st = ADVICE_STYLE[a.action];
            return (
              <div key={a.id} className="grid gap-x-4 gap-y-1 border-t border-line/60 px-5 py-3.5 md:grid-cols-[minmax(0,1.2fr)_8rem_minmax(0,2fr)_auto] md:items-center md:px-6">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{a.title}</p>
                  <p className="text-xs text-ink-mute">Échéance {dateFr(a.due)}</p>
                </div>
                <Amount value={a.amount} className="text-sm md:text-right" />
                <div className="min-w-0">
                  <p className={clsx("flex items-center gap-1.5 text-sm", st.cls)}>
                    <st.icon className="size-4 shrink-0" /> {a.label}
                  </p>
                  <p className="text-xs text-ink-mute">{a.why}</p>
                </div>
                <Link href={`/copilote?q=${encodeURIComponent(a.ask)}`} className="whitespace-nowrap text-xs text-sage hover:underline">
                  {a.action === "demander-delai" || a.action === "en-retard" ? "Rédiger la demande" : "En parler"} <ArrowRight className="inline size-3" />
                </Link>
              </div>
            );
          })
        ) : (
          <p className="px-6 pb-6 text-sm text-ink-mute">Aucune facture à payer enregistrée. Ajoute-les dans Administratif (avec montant et échéance) pour recevoir un conseil.</p>
        )}
      </section>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={clsx("flex items-baseline justify-between gap-3 py-1 text-sm", strong && "mt-1 border-t border-line pt-2 font-medium")}>
      <span className={clsx("min-w-0 truncate", strong ? "text-ink" : "text-ink-soft")}>{label}</span>
      <span className="num whitespace-nowrap">{fmtNum(value)}</span>
    </div>
  );
}
