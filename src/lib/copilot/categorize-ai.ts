import { generateText, Output } from "ai";
import { z } from "zod";
import type { Category } from "../types";
import { copilotModel } from "./model";

export type MerchantInput = { key: string; sample: string; amount: number; count: number };

/** Demande au modèle une catégorie par marchand (libellés bancaires suisses). */
export async function categorizeMerchants(items: MerchantInput[], categories: Category[]) {
  const names = categories.map((c) => `${c.name} (${c.kind})`).join(", ");
  const { output } = await generateText({
    model: copilotModel("batch"),
    output: Output.object({
      schema: z.object({
        decisions: z.array(
          z.object({
            key: z.string(),
            category: z.string().nullable().describe("Nom exact d'une catégorie existante, ou null si impossible à deviner"),
            confident: z.boolean().describe("true si ce marchand relève toujours de cette catégorie"),
          }),
        ),
      }),
    }),
    instructions:
      "Tu classes des opérations bancaires suisses (UBS, Revolut) dans les catégories de l'utilisateur. Montant négatif = dépense, positif = entrée. Les virements entre ses propres comptes (top-up Revolut, virement vers épargne) vont dans « Virement interne ». Les versements 3a, ETF, courtiers vont dans « Épargne & investissement ». Réponds pour chaque clé, avec le nom exact d'une catégorie existante.",
    prompt: `Catégories disponibles : ${names}

Opérations à classer (clé | exemple de libellé | montant | nombre d'opérations) :
${items.map((i) => `${i.key} | ${i.sample} | ${i.amount} | ${i.count}`).join("\n")}`,
  });
  return output.decisions;
}
