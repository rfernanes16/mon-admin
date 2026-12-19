"use client";

import { ArrowRight } from "lucide-react";
import { PLAYBOOKS } from "@/lib/copilot/swiss";

export function Playbooks({ enabled }: { enabled: boolean }) {
  return (
    <div className="card card-pad">
      <p className="eyebrow mb-1">Parcours guidés</p>
      <p className="mb-4 text-xs text-ink-mute">Le copilote te pose les bonnes questions, vérifie les règles suisses en vigueur et t&apos;aide à décider.</p>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
        {PLAYBOOKS.map((p) => (
          <button
            key={p.id}
            disabled={!enabled}
            onClick={() => {
              window.dispatchEvent(new CustomEvent("copilot:send", { detail: p.prompt }));
              document.getElementById("chat")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="group flex items-start gap-3 rounded-xl border border-line bg-bg-soft/60 p-3 text-left transition hover:border-sage/40 disabled:opacity-50"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{p.title}</p>
              <p className="text-xs text-ink-mute">{p.hint}</p>
            </div>
            <ArrowRight className="mt-0.5 size-4 shrink-0 text-ink-mute transition group-hover:translate-x-0.5 group-hover:text-sage" />
          </button>
        ))}
      </div>
    </div>
  );
}
