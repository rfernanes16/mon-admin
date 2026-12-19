import { createClient } from "@/lib/supabase/server";
import type { Insight } from "@/lib/types";
import { copilotConfigured } from "@/lib/copilot/model";
import { PageHeader } from "@/components/ui";
import { Chat } from "./chat";
import { InsightFeed } from "./insight-feed";
import { deleteMemory } from "../actions";
import { Playbooks } from "./playbooks";

export const metadata = { title: "Copilote" };

export default async function CopilotPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const supabase = await createClient();
  const [{ data: ins }, { data: mem }, { data: profile }] = await Promise.all([
    supabase.from("insights").select("*").eq("dismissed", false).order("created_at", { ascending: false }).limit(40),
    supabase.from("copilot_memory").select("id,fact,created_at").order("created_at", { ascending: false }),
    supabase.from("profiles").select("display_name,monthly_income,goals,canton").maybeSingle(),
  ]);
  const insights = (ins ?? []) as Insight[];
  const memory = mem ?? [];
  const profileIncomplete = !profile?.monthly_income || !profile?.goals || !profile?.canton;

  const starters = [
    profileIncomplete ? "Pose-moi les questions dont tu as besoin pour bien me conseiller." : "Fais-moi un point rapide sur ce mois.",
    "Combien je peux épargner par mois sans me serrer la ceinture ?",
    "Quels abonnements ou contrats pourrais-je réduire ?",
    "Est-ce que je devrais verser dans mon 3e pilier avant le 31 décembre ?",
  ];

  return (
    <div>
      <PageHeader eyebrow="Ton copilote" title="Copilote" />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Chat enabled={copilotConfigured()} starters={starters} initialPrompt={q} />
        <aside className="space-y-6">
          <Playbooks enabled={copilotConfigured()} />
          <InsightFeed insights={insights} />
          <div className="card card-pad">
            <p className="eyebrow mb-3">Ce que le copilote sait de toi</p>
            {memory.length ? (
              <ul className="space-y-2">
                {memory.map((m) => (
                  <li key={m.id} className="group flex items-start gap-2 text-sm text-ink-soft">
                    <span className="mt-2 size-1 shrink-0 rounded-full bg-sage" />
                    <span className="flex-1">{m.fact}</span>
                    <form action={deleteMemory}>
                      <input type="hidden" name="id" value={m.id} />
                      <button className="text-xs text-ink-mute opacity-0 hover:text-coral group-hover:opacity-100" title="Oublier">
                        ✕
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-mute">Rien pour l&apos;instant. Parle-lui de tes objectifs et projets : il s&apos;en souviendra.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
