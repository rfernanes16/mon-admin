"use client";

import { useState, useTransition } from "react";
import ReactMarkdown from "react-markdown";
import { CheckCheck, HelpCircle, Lightbulb, RefreshCw, ScrollText, TriangleAlert, X } from "lucide-react";
import type { Insight } from "@/lib/types";
import { dateFr } from "@/lib/format";
import { markAllInsightsRead, markInsight, runReviewNow } from "../actions";

const ICONS = { bilan: ScrollText, alerte: TriangleAlert, suggestion: Lightbulb, question: HelpCircle };
const FILTERS = [
  { id: "tout", label: "Tout" },
  { id: "bilan", label: "Bilans" },
  { id: "alerte", label: "Alertes" },
  { id: "suggestion", label: "Idées" },
] as const;

export function InsightFeed({ insights }: { insights: Insight[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("tout");
  const [open, setOpen] = useState<string | null>(insights.find((i) => i.kind === "bilan")?.id ?? null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const list = insights.filter((i) => filter === "tout" || i.kind === filter || (filter === "suggestion" && i.kind === "question"));

  return (
    <div className="card card-pad">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="eyebrow">Bilans & alertes</p>
        <div className="flex gap-1">
          <button className="rounded-lg p-1.5 text-ink-mute hover:bg-panel-2 hover:text-ink" title="Tout marquer comme lu" onClick={() => start(() => markAllInsightsRead())}>
            <CheckCheck className="size-4" />
          </button>
          <button
            className="rounded-lg p-1.5 text-ink-mute hover:bg-panel-2 hover:text-ink disabled:animate-spin"
            title="Générer un bilan maintenant"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await runReviewNow();
                setMsg("skipped" in r && r.skipped ? r.skipped : "Bilan généré");
              })
            }
          >
            <RefreshCw className="size-4" />
          </button>
        </div>
      </div>
      {msg && <p className="mb-2 text-xs text-ink-mute">{msg}</p>}
      <div className="mb-4 flex gap-1 text-xs">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => setFilter(f.id)} className={`rounded-full px-3 py-1 ${filter === f.id ? "bg-panel-2 text-ink" : "text-ink-mute hover:text-ink-soft"}`}>
            {f.label}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-mute">Rien à signaler. Ton premier bilan arrive lundi matin, ou clique sur ↻ pour le générer maintenant.</p>
      ) : (
        <ul className="max-h-[560px] space-y-2 overflow-y-auto pr-1">
          {list.map((i) => {
            const Icon = ICONS[i.kind];
            const expanded = open === i.id;
            const tone = i.severity === "urgent" ? "text-coral" : i.severity === "attention" ? "text-gold" : i.kind === "bilan" ? "text-sage" : "text-sky";
            return (
              <li key={i.id} className={`group rounded-xl border p-3 transition ${i.read_at ? "border-line/60 bg-transparent" : "border-line bg-bg-soft"}`}>
                <div className="flex items-start gap-3">
                  <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} />
                  <button
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setOpen(expanded ? null : i.id);
                      if (!i.read_at) start(() => markInsight(i.id, "read"));
                      if (i.kind === "question") window.dispatchEvent(new CustomEvent("copilot:ask", { detail: `À propos de ta question « ${i.title} » : ` }));
                    }}
                  >
                    <p className={`text-sm ${i.read_at ? "text-ink-soft" : "font-medium"}`}>{i.title}</p>
                    <p className="text-[11px] text-ink-mute">{dateFr(i.created_at.slice(0, 10), { day: "numeric", month: "short" })}</p>
                  </button>
                  <button onClick={() => start(() => markInsight(i.id, "dismiss"))} className="text-ink-mute opacity-0 hover:text-ink group-hover:opacity-100" title="Masquer">
                    <X className="size-3.5" />
                  </button>
                </div>
                {expanded && i.body && (
                  <div className="prose-copilot mt-2 border-t border-line/60 pt-2 pl-7 text-sm text-ink-soft">
                    <ReactMarkdown>{i.body}</ReactMarkdown>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
