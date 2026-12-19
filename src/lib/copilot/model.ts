import { anthropic } from "@ai-sdk/anthropic";

/**
 * Modèle du copilote. Avec ANTHROPIC_API_KEY on appelle Claude directement ;
 * sinon on passe par Vercel AI Gateway (chaîne "provider/modèle").
 */
export function copilotModel(kind: "chat" | "batch" = "chat") {
  const id = kind === "chat" ? process.env.COPILOT_MODEL ?? "claude-sonnet-5-5" : process.env.COPILOT_BATCH_MODEL ?? "claude-haiku-5-5";
  if (process.env.ANTHROPIC_API_KEY) return anthropic(id);
  return `anthropic/${id}`;
}

export function copilotConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
}
