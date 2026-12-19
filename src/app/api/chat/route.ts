import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { createClient } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { COPILOT_INSTRUCTIONS, snapshotToContext } from "@/lib/copilot/context";
import { copilotConfigured, copilotModel } from "@/lib/copilot/model";
import { copilotTools } from "@/lib/copilot/tools";
import { anthropic } from "@ai-sdk/anthropic";

export const maxDuration = 120;

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Non connecté", { status: 401 });
  if (!copilotConfigured()) {
    return new Response("Le copilote n'a pas encore de clé IA (ANTHROPIC_API_KEY).", { status: 503 });
  }

  const { messages }: { messages: UIMessage[] } = await req.json();
  const [snapshot, mem] = await Promise.all([
    loadSnapshot(supabase, user.id),
    supabase.from("copilot_memory").select("fact").order("created_at"),
  ]);

  const result = streamText({
    model: copilotModel("chat"),
    instructions: `${COPILOT_INSTRUCTIONS}\n\n# Données actuelles\n${snapshotToContext(
      snapshot,
      (mem.data ?? []).map((m) => m.fact),
    )}`,
    messages: await convertToModelMessages(messages.slice(-30)),
    tools: {
      ...copilotTools(supabase),
      // Recherche web (chiffres légaux de l'année, primes, taux de référence…) : seulement avec une clé Anthropic directe
      ...(process.env.ANTHROPIC_API_KEY
        ? {
            web_search: anthropic.tools.webSearch_20250305({
              maxUses: 4,
              userLocation: { type: "approximate", country: "CH", timezone: "Europe/Zurich" },
            }),
          }
        : {}),
    },
    stopWhen: isStepCount(10),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
