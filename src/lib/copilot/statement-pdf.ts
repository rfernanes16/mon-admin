import { generateText, Output } from "ai";
import { z } from "zod";
import { hashOf, type ParsedRow } from "../csv/parse";
import { copilotModel } from "./model";

export const cardSummarySchema = z.object({
  issuer: z.string().nullable().describe("Émetteur : UBS, Viseca, Cembra, Swisscard, PostFinance, Revolut…"),
  card_name: z.string().nullable().describe("Nom de la carte, ex. Visa Platinum, Mastercard Gold"),
  statement_date: z.string().nullable().describe("AAAA-MM-JJ"),
  balance_due: z.number().nullable().describe("Solde total dû à la date du relevé, positif"),
  minimum_due: z.number().nullable(),
  due_date: z.string().nullable().describe("Date limite de paiement AAAA-MM-JJ"),
  credit_limit: z.number().nullable(),
  interest_rate: z.number().nullable().describe("Taux annuel effectif en %, si indiqué"),
  annual_fee: z.number().nullable().describe("Cotisation annuelle si mentionnée"),
  points_balance: z.number().nullable().describe("Solde de points/bonus si indiqué"),
});
export type CardSummary = z.infer<typeof cardSummarySchema>;

/** Lit un relevé PDF (carte de crédit ou compte) et en extrait les opérations et le résumé. */
export async function extractStatementPdf(bytes: Uint8Array, filename: string) {
  const { output } = await generateText({
    model: copilotModel("chat"),
    output: Output.object({
      schema: z.object({
        kind: z.enum(["carte_credit", "compte", "autre"]),
        summary: cardSummarySchema,
        transactions: z.array(
          z.object({
            date: z.string().describe("Date de l'opération AAAA-MM-JJ"),
            description: z.string().describe("Libellé tel qu'imprimé, avec le pays/la devise d'origine si présents"),
            amount: z.number().describe("Négatif pour un achat, un frais ou un intérêt ; positif pour un paiement reçu, un remboursement ou un crédit"),
            currency: z.string().describe("Devise du montant comptabilisé, ex. CHF"),
            original: z.string().nullable().describe("Montant et devise d'origine si achat en devise, ex. '45.00 EUR'"),
          }),
        ),
      }),
    }),
    instructions:
      "Tu extrais fidèlement les données d'un relevé bancaire ou de carte de crédit suisse (UBS, Viseca, Cembra, Swisscard, PostFinance, Revolut…). Ne recopie ni le report du solde précédent ni les totaux : seulement les opérations. Inclus les frais (frais de traitement en devises, cotisation annuelle, intérêts, frais de retrait, rappels) comme opérations négatives avec leur libellé exact. Un paiement de la facture précédente est positif. N'invente rien : null si une information est absente.",
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: `Relevé « ${filename} ». Extrais toutes les opérations et le résumé.` },
          { type: "file", mediaType: "application/pdf", data: bytes, filename },
        ],
      },
    ],
  });
  const rows: ParsedRow[] = output.transactions
    .filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number.isFinite(t.amount) && t.amount !== 0)
    .map((t) => {
      const description = t.original ? `${t.description} (${t.original})` : t.description;
      return { date: t.date, description, amount: Math.round(t.amount * 100) / 100, currency: t.currency || "CHF", balance: null, hash: hashOf(["pdf", t.date, description, t.amount]) };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  return { kind: output.kind, summary: output.summary, rows };
}
