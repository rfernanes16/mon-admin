"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, PieChart, Pie } from "recharts";
import { fmtNum } from "@/lib/format";

const fmt = (v: number) => fmtNum(v);
const monthShort = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("fr-CH", { month: "short" }).replace(".", "");
};

type TooltipEntry = { name?: string; value?: number; color?: string; dataKey?: string | number };

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipEntry[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line-strong bg-panel-2/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 text-ink-mute">{label && /^\d{4}-\d{2}$/.test(label) ? monthShort(label) + " " + label.slice(0, 4) : label}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="num flex items-center gap-2 text-ink">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name} <span className="ml-auto pl-3">{fmt(p.value ?? 0)} CHF</span>
        </p>
      ))}
    </div>
  );
}

export function CashflowChart({ data }: { data: { month: string; income: number; expense: number; net: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }} barGap={3}>
          <CartesianGrid vertical={false} stroke="#262e2b" strokeDasharray="2 4" />
          <XAxis dataKey="month" tickFormatter={monthShort} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${v / 1000}k` : v)} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <Bar dataKey="income" name="Revenus" fill="#7dd3a8" radius={[4, 4, 0, 0]} maxBarSize={14} />
          <Bar dataKey="expense" name="Dépenses" fill="#f28b7d" fillOpacity={0.85} radius={[4, 4, 0, 0]} maxBarSize={14} />
          <Line dataKey="net" name="Solde du mois" stroke="#e3c27a" strokeWidth={2} dot={false} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DonutChart({ data }: { data: { name: string; value: number; color: string }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="relative h-48 w-48 shrink-0">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="70%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive>
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div>
          <p className="eyebrow">Ce mois</p>
          <p className="display num text-2xl">{fmt(total)}</p>
        </div>
      </div>
    </div>
  );
}

export function ValueBars({ data }: { data: { name: string; value: number; color: string }[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={120} tick={{ fill: "#b4bdb6", fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <Bar dataKey="value" name="Valeur" radius={[0, 6, 6, 0]} maxBarSize={18}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const dayShort = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${["janv", "févr", "mars", "avr", "mai", "juin", "juil", "août", "sept", "oct", "nov", "déc"][m - 1]}`;
};

function ForecastTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipEntry[]; label?: string }) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="rounded-xl border border-line-strong bg-panel-2/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
      <p className="mb-1 text-ink-mute">{dayShort(label)}</p>
      <p className="num text-ink">{fmt(payload[0].value ?? 0)} CHF</p>
    </div>
  );
}

/** Solde prévu des liquidités, jour par jour, avec la ligne du coussin minimal. */
export function ForecastChart({ data, buffer }: { data: { date: string; balance: number }[]; buffer: number }) {
  const min = Math.min(...data.map((d) => d.balance), buffer);
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="fc" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7dd3a8" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#7dd3a8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#262e2b" strokeDasharray="2 4" />
          <XAxis dataKey="date" tickFormatter={dayShort} minTickGap={36} tick={{ fill: "#7c8780", fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis
            domain={[Math.min(0, Math.floor(min / 1000) * 1000), "auto"]}
            tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : v)}
            tick={{ fill: "#7c8780", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={44}
          />
          <Tooltip content={<ForecastTooltip />} cursor={{ stroke: "rgba(255,255,255,0.15)" }} />
          <ReferenceLine y={buffer} stroke="#e3c27a" strokeDasharray="4 4" strokeOpacity={0.7} />
          {min < 0 && <ReferenceLine y={0} stroke="#f28b7d" strokeOpacity={0.6} />}
          <Area dataKey="balance" name="Solde prévu" stroke="#7dd3a8" strokeWidth={2} fill="url(#fc)" type="monotone" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
