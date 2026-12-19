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
  const [extra, setExtra] = useState(suggestedExtra);
  const max = Math.max(500, Math.ceil(Math.max(freeCashFlow, suggestedExtra * 2) / 50) * 50);
  const base = useMemo(() => simulatePayoff(debts, 0, "avalanche"), [debts]);
  const ava = useMemo(() => simulatePayoff(debts, extra, "avalanche"), [debts, extra]);
  const snow = useMemo(() => simulatePayoff(debts, extra, "boule-de-neige"), [debts, extra]);
  const best = ava.totalInterest <= snow.totalInterest + 0.5 ? "avalanche" : "boule-de-neige";
  const chosen = best === "avalanche" ? ava : snow;
  const saved = base.totalInterest - chosen.totalInterest;
  const minTotal = debts.reduce((t, d) => t + d.minPayment, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="space-y-5">
        <div>
          <div className="mb-2 flex items-end justify-between">
            <label className="label mb-0">Montant en plus chaque mois</label>
            <span className="display num text-2xl text-sage">+{fmtNum(extra)} CHF</span>
          </div>
          <input type="range" min={0} max={max} step={25} value={extra} onChange={(e) => setExtra(Number(e.target.value))} className="w-full accent-[#7dd3a8]" />
          <p className="mt-1 text-xs text-ink-mute">
            Mensualités actuelles {fmtNum(minTotal)} CHF. Marge mensuelle moyenne {fmtNum(freeCashFlow)} CHF. Suggestion : {fmtNum(suggestedExtra)} CHF.
          </p>
        </div>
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
              <p className="num mt-2 text-sm">Libre le {m.r.months >= 600 ? "jamais" : monthLabel(m.r.months)}</p>
              <p className="num text-xs text-ink-mute">Intérêts : {fmtNum(m.r.totalInterest)} CHF</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-ink-soft">
          {extra > 0 ? (
            <>
              Avec <strong>+{fmtNum(extra)} CHF/mois</strong>, tu es libre de dettes {base.months - chosen.months > 0 ? <strong>{base.months - chosen.months} mois plus tôt</strong> : "au même moment"} et tu économises{" "}
              <strong>{fmtNum(saved)} CHF</strong> d&apos;intérêts.
            </>
          ) : (
            <>Sans effort supplémentaire, tu es libre de dettes en {monthLabel(base.months)}, avec {fmtNum(base.totalInterest)} CHF d&apos;intérêts.</>
          )}
        </p>
        <div>
          <p className="eyebrow mb-2">Ordre de remboursement</p>
          <ol className="space-y-1 text-sm">
            {chosen.order.map((o, i) => (
              <li key={o.id} className="flex justify-between gap-3">
                <span className="truncate">
                  <span className="mr-2 text-ink-mute">{i + 1}.</span>
                  {o.name}
                </span>
                <span className="num whitespace-nowrap text-ink-mute">{monthLabel(o.paidOffMonth)}</span>
              </li>
            ))}
          </ol>
        </div>
        <Link
          href={`/copilote?q=${encodeURIComponent(
            `Construis avec moi mon plan de désendettement : méthode ${best}, +${extra} CHF par mois. Vérifie si je devrais plutôt utiliser une partie de mes liquidités, renégocier un taux, regrouper des crédits ou demander des délais, et crée les échéances de suivi.`,
          )}`}
          className="inline-flex items-center gap-1 text-sm text-sage hover:underline"
        >
          <Sparkles className="size-4" /> Valider ce plan avec le copilote
        </Link>
      </div>
      <div className="h-64">
        <ResponsiveContainer>
          <AreaChart data={(base.timeline.length >= chosen.timeline.length ? base.timeline : chosen.timeline).map((p, i) => ({ month: p.month, base: base.timeline[i]?.total ?? 0, total: chosen.timeline[i]?.total ?? 0 }))} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
            <XAxis dataKey="month" tickFormatter={(m) => monthLabel(m)} minTickGap={40} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
            <Tooltip
              formatter={(v, n) => [`${fmtNum(Number(v))} CHF`, n === "base" ? "Sans effort" : "Avec le plan"]}
              labelFormatter={(m) => monthLabel(Number(m))}
              contentStyle={{ background: "#1a201d", border: "1px solid #333d38", borderRadius: 12, fontSize: 12 }}
            />
            <Area dataKey="base" stroke="#7c8780" strokeDasharray="4 4" fill="transparent" isAnimationActive={false} />
            <Area dataKey="total" stroke="#7dd3a8" strokeWidth={2} fill="#7dd3a8" fillOpacity={0.15} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
        <p className="mt-1 text-[11px] text-ink-mute">Total des dettes restant dû, mois par mois. Pointillés : sans montant supplémentaire.</p>
      </div>
    </div>
  );
}
