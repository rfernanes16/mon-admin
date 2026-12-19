import { tool } from "ai";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ruleMatches } from "../clean";

/** Outils que le copilote peut utiliser pendant la conversation (avec les droits de l'utilisateur). */
export function copilotTools(supabase: SupabaseClient) {
  const findCategory = async (name: string) => {
    const { data } = await supabase.from("categories").select("id,name").ilike("name", `%${name}%`).limit(1);
    return data?.[0] ?? null;
  };

  return {
    search_transactions: tool({
      description:
        "Cherche des transactions (texte dans la description, catégorie, période). Renvoie au plus 50 lignes et le total.",
      inputSchema: z.object({
        query: z.string().optional().describe("Texte recherché, ex. 'migros'"),
        category: z.string().optional().describe("Nom de catégorie"),
        from: z.string().optional().describe("Date de début AAAA-MM-JJ"),
        to: z.string().optional().describe("Date de fin AAAA-MM-JJ"),
      }),
      execute: async ({ query, category, from, to }) => {
        let q = supabase
          .from("transactions")
          .select("date,description,amount,currency,categories(name),accounts(name)")
          .order("date", { ascending: false })
          .limit(50);
        if (query) q = q.ilike("description", `%${query}%`);
        if (from) q = q.gte("date", from);
        if (to) q = q.lte("date", to);
        if (category) {
          const c = await findCategory(category);
          if (!c) return { error: `Catégorie « ${category} » introuvable` };
          q = q.eq("category_id", c.id);
        }
        const { data, error } = await q;
        if (error) return { error: error.message };
        const total = (data ?? []).reduce((s, t) => s + Number(t.amount), 0);
        return { count: data?.length ?? 0, total: Math.round(total * 100) / 100, transactions: data };
      },
    }),

    remember: tool({
      description:
        "Enregistre un fait durable sur l'utilisateur (objectif, projet, situation, préférence) pour s'en souvenir plus tard.",
      inputSchema: z.object({ fact: z.string().min(3) }),
      execute: async ({ fact }) => {
        const { error } = await supabase.from("copilot_memory").insert({ fact });
        return error ? { error: error.message } : { ok: true };
      },
    }),

    update_profile: tool({
      description: "Met à jour le profil financier (revenu mensuel net, objectif d'épargne en %, coussin en mois, profil de risque, objectifs).",
      inputSchema: z.object({
        display_name: z.string().optional(),
        monthly_income: z.number().optional(),
        savings_rate_target: z.number().min(0).max(100).optional(),
        emergency_fund_months: z.number().min(0).max(36).optional(),
        risk_profile: z.enum(["prudent", "equilibre", "dynamique"]).optional(),
        goals: z.string().optional(),
      }),
      execute: async (fields) => {
        const { data: auth } = await supabase.auth.getUser();
        const { error } = await supabase
          .from("profiles")
          .update({ ...fields, updated_at: new Date().toISOString() })
          .eq("user_id", auth.user?.id ?? "");
        return error ? { error: error.message } : { ok: true };
      },
    }),

    set_budget: tool({
      description: "Fixe le budget mensuel d'une catégorie de dépenses.",
      inputSchema: z.object({ category: z.string(), amount: z.number().min(0) }),
      execute: async ({ category, amount }) => {
        const c = await findCategory(category);
        if (!c) return { error: `Catégorie « ${category} » introuvable` };
        const { error } = await supabase.from("categories").update({ monthly_budget: amount }).eq("id", c.id);
        return error ? { error: error.message } : { ok: true, category: c.name, amount };
      },
    }),

    add_deadline: tool({
      description: "Ajoute une échéance (facture, impôt, contrat, assurance...).",
      inputSchema: z.object({
        title: z.string(),
        due_date: z.string().describe("AAAA-MM-JJ"),
        amount: z.number().optional(),
        kind: z.enum(["facture", "impot", "contrat", "assurance", "autre"]).default("autre"),
      }),
      execute: async (d) => {
        const { error } = await supabase.from("deadlines").insert(d);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    add_category_rule: tool({
      description: "Crée une règle : toute transaction dont la description contient 'pattern' sera classée dans la catégorie. Applique aussi la règle aux transactions non catégorisées.",
      inputSchema: z.object({ pattern: z.string().min(2), category: z.string() }),
      execute: async ({ pattern, category }) => {
        const c = await findCategory(category);
        if (!c) return { error: `Catégorie « ${category} » introuvable` };
        const { error } = await supabase
          .from("category_rules")
          .upsert({ pattern: pattern.toLowerCase(), category_id: c.id }, { onConflict: "user_id,pattern" });
        if (error) return { error: error.message };
        const { data: txs } = await supabase.from("transactions").select("id,description").is("category_id", null).limit(5000);
        const ids = (txs ?? []).filter((t) => ruleMatches(pattern, t.description)).map((t) => t.id);
        if (ids.length) await supabase.from("transactions").update({ category_id: c.id }).in("id", ids);
        return { ok: true, updated: ids.length };
      },
    }),
  };
}
