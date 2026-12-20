"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Sparkles } from "lucide-react";
import { simulatePayoff, type PayoffDebt } from "@/lib/strategy";
import { fmtNum } from "@/lib/format";

const monthLabel = (m: number) => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth() + m, 1).toLocaleDateString("fr-CH", { month: "short", year: "numeric" });
};

export function DebtPlanner({ debts, suggestedExtra, freeCashFlow }: { debts: PayoffDebt[]; suggestedExtra: number; freeCashFlow: number }) {
  const cards = debts.filter((d) => d.prepayable);
  const [extra, setExtra] = useState(cards.length ? suggestedExtra : 0);
  const max = Math.max(500, Math.ceil(Math.max(freeCashFlow, suggestedExtra * 2) / 50) * 50);
  const base = useMemo(() => simulatePayoff(debts, 0, "avalanche"), [debts]);
  const ava = useMemo(() => simulatePayoff(debts, extra, "avalanche"), [debts, extra]);
  const snow = useMemo(() => simulatePayoff(debts, extra, "boule-de-neige"), [debts, extra]);
  const best = ava.totalInterest <= snow.totalInterest + 0.5 ? "avalanche" : "boule-de-neige";
  const chosen = best === "avalanche" ? ava : snow;
  const saved = base.totalInterest - chosen.totalInterest;
  const cardMin = cards.reduce((t, d) => t + d.minPayment, 0);
  const loanMonthly = debts.filter((d) => !d.prepayable).reduce((t, d) => t + d.minPayment, 0);
  const when = (m: number) => (m >= 600 ? "jamais à ce rythme" : monthLabel(m));
  const gained = base.cardsMonths - chosen.cardsMonths;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-sage/40 bg-sage/5 p-3">
            <p className="eyebrow">Cartes à zéro</p>
            <p className="display num mt-1 text-2xl">{cards.length ? when(chosen.cardsMonths) : "Aucune carte"}</p>
            <p className="text-xs text-ink-mute">{cards.length ? "Ce que tu peux avancer" : "Rien à accélérer"}</p>
          </div>
          <div className="rounded-xl border border-line p-3">
            <p className="eyebrow">Toutes les dettes terminées</p>
            <p className="display num mt-1 text-2xl">{when(chosen.months)}</p>
            <p className="text-xs text-ink-mute">Crédits selon leur contrat ({fmtNum(loanMonthly)} CHF/mois)</p>
          </div>
        </div>

        {cards.length > 0 ? (
          <>
            <div>
              <div className="mb-2 flex items-end justify-between">
                <label className="label mb-0">En plus chaque mois, sur les cartes</label>
                <span className="display num text-2xl text-sage">+{fmtNum(extra)} CHF</span>
              </div>
              <input type="range" min={0} max={max} step={25} value={extra} onChange={(e) => setExtra(Number(e.target.value))} className="w-full accent-[#7dd3a8]" />
              <p className="mt-1 text-xs text-ink-mute">
                Minimum des cartes {fmtNum(cardMin)} CHF. Marge mensuelle moyenne {fmtNum(freeCashFlow)} CHF. Suggestion : {fmtNum(suggestedExtra)} CHF.
              </p>
            </div>
            {cards.length > 1 && (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: "avalanche", title: "Avalanche", sub: "Taux le plus élevé d'abord", r: ava },
                  { id: "boule-de-neige", title: "Boule de neige", sub: "Plus petit solde d'abord", r: snow },
                ].map((m) => (
                  <div key={m.id} className={`rounded-xl border p-3 ${best === m.id ? "border-sage/50 bg-sage/5" : "border-line"}`}>
                    <p className="text-sm font-medium">
                      {m.title} {best === m.id && <span className="ml-1 text-xs text-sage">recommandé</span>}
                    </p>
                    <p className="text-xs text-ink-mute">{m.sub}</p>
                    <p className="num mt-2 text-sm">Cartes à zéro : {when(m.r.cardsMonths)}</p>
                    <p className="num text-xs text-ink-mute">Intérêts : {fmtNum(m.r.totalInterest)} CHF</p>
                  </div>
                ))}
              </div>
            )}
            <p className="text-sm text-ink-soft">
              {extra > 0 ? (
                <>
                  Avec <strong>+{fmtNum(extra)} CHF/mois</strong> sur les cartes, elles sont à zéro {gained > 0 ? <strong>{gained} mois plus tôt</strong> : "au même moment"} et tu économises{" "}
                  <strong>{fmtNum(saved)} CHF</strong> d&apos;intérêts.
                </>
              ) : (
                <>En payant le minimum, tes cartes sont à zéro en {when(base.cardsMonths)}, avec {fmtNum(base.totalInterest)} CHF d&apos;intérêts au total.</>
              )}
            </p>
          </>
        ) : (
          <p className="text-sm text-ink-soft">Tes dettes sont des crédits ou des plans de paiement : ils suivent leur contrat, il n&apos;y a rien à accélérer ici.</p>
        )}

        <div>
          <p className="eyebrow mb-2">Calendrier</p>
          <ol className="space-y-1 text-sm">
            {chosen.order.map((o) => {
              const f = chosen.freed.find((x) => x.name === o.name && x.month === o.paidOffMonth);
              return (
                <li key={o.id} className="flex justify-between gap-3">
                  <span className="truncate">
                    {o.name}
                    {f && <span className="text-sage"> · +{fmtNum(f.amount)} CHF/mois libérés</span>}
                  </span>
                  <span className="num whitespace-nowrap text-ink-mute">{monthLabel(o.paidOffMonth)}</span>
                </li>
              );
            })}
          </ol>
        </div>
        <Link
          href={`/copilote?q=${encodeURIComponent(
            `Construis avec moi mon plan de désendettement : mes crédits suivent leur contrat, je mets +${extra} CHF par mois sur les cartes (méthode ${best}). Vérifie si je devrais utiliser une partie de mes liquidités, renégocier un taux ou demander des délais, et dis-moi quoi faire de la marge libérée à la fin de chaque crédit.`,
          )}`}
          className="inline-flex items-center gap-1 text-sm text-sage hover:underline"
        >
          <Sparkles className="size-4" /> Valider ce plan avec le copilote
        </Link>
      </div>
      <div className="h-64">
        <ResponsiveContainer>
          <AreaChart data={chosen.timeline} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
            <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} minTickGap={40} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
            <Tooltip
              formatter={(v, n) => [`${fmtNum(Number(v))} CHF`, n === "cards" ? "Cartes" : "Toutes les dettes"]}
              labelFormatter={(m) => monthLabel(Number(m))}
              contentStyle={{ background: "#1a201d", border: "1px solid #333d38", borderRadius: 12, fontSize: 12 }}
            />
            <Area dataKey="total" stroke="#7c8780" fill="#7c8780" fillOpacity={0.12} isAnimationActive={false} />
            {cards.length > 0 && <Area dataKey="cards" stroke="#7dd3a8" strokeWidth={2} fill="#7dd3a8" fillOpacity={0.2} isAnimationActive={false} />}
          </AreaChart>
        </ResponsiveContainer>
        <p className="mt-1 text-[11px] text-ink-mute">Restant dû mois par mois. Gris : toutes les dettes ; vert : les cartes.</p>
      </div>
    </div>
  );
}
