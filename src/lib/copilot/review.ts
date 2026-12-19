import { generateText, Output } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeAlerts, loadSnapshot } from "../finance";
import { COPILOT_INSTRUCTIONS, snapshotToContext } from "./context";
import { copilotConfigured, copilotModel } from "./model";

const reviewSchema = z.object({
  title: z.string().describe("Titre court du bilan, ex. 'Semaine calme, épargne en avance'"),
  summary: z
    .string()
    .describe("Bilan de la semaine en Markdown : 4 à 8 puces, chiffres à l'appui, ton direct."),
  suggestions: z
    .array(z.object({ title: z.string(), body: z.string() }))
    .max(3)
    .describe("Suggestions concrètes et chiffrées, par ordre de priorité"),
  questions: z
    .array(z.string())
    .max(2)
    .describe("Questions à poser pour mieux conseiller (infos manquantes)"),
});

/** Insère les alertes calculées (sans doublons grâce à dedupe_key). */
export async function refreshAlerts(supabase: SupabaseClient, userId: string) {
  const snapshot = await loadSnapshot(supabase, userId);
  const alerts = computeAlerts(snapshot);
  if (alerts.length) {
    await supabase.from("insights").upsert(
      alerts.map((a) => ({
        user_id: userId,
        kind: "alerte",
        severity: a.severity,
        title: a.title,
        body: a.body,
        dedupe_key: a.key,
      })),
      { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
    );
  }
  return { snapshot, alerts: alerts.length };
}

/** Bilan hebdomadaire rédigé par le copilote. */
export async function weeklyReview(supabase: SupabaseClient, userId: string) {
  const { snapshot } = await refreshAlerts(supabase, userId);
  if (!copilotConfigured()) return { skipped: "Aucune clé IA configurée" };

  const { data: mem } = await supabase.from("copilot_memory").select("fact").eq("user_id", userId);
  const weekStart = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const lastWeek = snapshot.transactions.filter((t) => t.date >= weekStart);
  const weekLines = lastWeek
    .slice(0, 80)
    .map((t) => `${t.date} ${t.description} ${t.amount}`)
    .join("\n");

  const { output } = await generateText({
    model: copilotModel("batch"),
    instructions: COPILOT_INSTRUCTIONS,
    output: Output.object({ schema: reviewSchema }),
    prompt: `${snapshotToContext(snapshot, (mem ?? []).map((m) => m.fact))}

## Transactions des 7 derniers jours
${weekLines || "Aucune transaction cette semaine (pense à importer tes relevés)."}

Rédige le bilan hebdomadaire : ce qui s'est passé, où en sont les budgets et l'épargne, ce qui arrive (échéances), et ce que tu recommandes.`,
  });

  const week = weekStart;
  const rows = [
    { kind: "bilan", severity: "info", title: output.title, body: output.summary, dedupe_key: `bilan-${week}` },
    ...output.suggestions.map((s, i) => ({
      kind: "suggestion",
      severity: "info",
      title: s.title,
      body: s.body,
      dedupe_key: `sugg-${week}-${i}`,
    })),
    ...output.questions.map((q, i) => ({
      kind: "question",
      severity: "info",
      title: q,
      body: null,
      dedupe_key: `q-${week}-${i}`,
    })),
  ].map((r) => ({ ...r, user_id: userId }));

  await supabase.from("insights").upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true });
  return { ok: true, title: output.title };
}
