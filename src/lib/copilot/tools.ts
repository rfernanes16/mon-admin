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
        canton: z.string().optional().describe("Abréviation du canton, ex. VD, GE, FR"),
        birth_year: z.number().int().optional(),
        civil_status: z.enum(["celibataire", "marie", "partenariat", "divorce", "veuf", "concubinage"]).optional(),
        children: z.number().int().min(0).optional(),
        employment: z.enum(["salarie", "independant", "mixte", "sans_activite", "retraite"]).optional(),
        lpp_affiliated: z.boolean().optional(),
        housing: z.enum(["locataire", "proprietaire", "autre"]).optional(),
        lamal_franchise: z.number().int().optional(),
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

    add_expected_income: tool({
      description:
        "Enregistre un revenu attendu avec sa date effective (salaire, 13e, bonus, remboursement, loyer perçu...). Pour un salaire, mets la prochaine date de versement et recurrence=mensuel.",
      inputSchema: z.object({
        label: z.string(),
        amount: z.number().positive().describe("Montant net en CHF"),
        expected_date: z.string().describe("Date effective du (prochain) versement, AAAA-MM-JJ"),
        recurrence: z.enum(["unique", "mensuel", "trimestriel", "annuel"]).default("unique"),
        until_date: z.string().optional().describe("Dernière date si le revenu s'arrête, AAAA-MM-JJ"),
        certainty: z.enum(["sur", "probable", "incertain"]).default("sur"),
        notes: z.string().optional(),
      }),
      execute: async (d) => {
        const { error } = await supabase.from("expected_incomes").insert(d);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    remove_expected_income: tool({
      description: "Supprime un revenu prévu (par son libellé) s'il n'est plus d'actualité.",
      inputSchema: z.object({ label: z.string() }),
      execute: async ({ label }) => {
        const { data } = await supabase.from("expected_incomes").select("id,label").ilike("label", `%${label}%`);
        if (!data?.length) return { error: "Aucun revenu prévu trouvé" };
        if (data.length > 1) return { error: `Plusieurs correspondances : ${data.map((x) => x.label).join(", ")}` };
        const { error } = await supabase.from("expected_incomes").delete().eq("id", data[0].id);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    add_contract: tool({
      description: "Ajoute un contrat (assurance, abonnement, bail, leasing, crédit).",
      inputSchema: z.object({
        name: z.string(),
        kind: z.enum(["assurance", "abonnement", "bail", "leasing", "credit", "autre"]),
        provider: z.string().optional(),
        amount: z.number().optional(),
        frequency: z.enum(["mensuel", "trimestriel", "semestriel", "annuel", "unique"]).optional(),
        end_date: z.string().optional().describe("Prochaine échéance AAAA-MM-JJ"),
        notice_period_days: z.number().int().optional(),
        notes: z.string().optional(),
      }),
      execute: async (c) => {
        const { error } = await supabase.from("contracts").insert(c);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    update_contract: tool({
      description: "Met à jour un contrat existant (trouvé par son nom) : montant, échéance, préavis, notes, ou le désactive s'il est résilié.",
      inputSchema: z.object({
        name: z.string().describe("Nom (ou partie du nom) du contrat"),
        amount: z.number().optional(),
        frequency: z.enum(["mensuel", "trimestriel", "semestriel", "annuel", "unique"]).optional(),
        end_date: z.string().optional(),
        notice_period_days: z.number().int().optional(),
        notes: z.string().optional(),
        active: z.boolean().optional(),
      }),
      execute: async ({ name, ...fields }) => {
        const { data } = await supabase.from("contracts").select("id,name").ilike("name", `%${name}%`).limit(2);
        if (!data?.length) return { error: `Contrat « ${name} » introuvable` };
        if (data.length > 1) return { error: `Plusieurs contrats correspondent : ${data.map((d) => d.name).join(", ")}` };
        const { error } = await supabase.from("contracts").update(fields).eq("id", data[0].id);
        return error ? { error: error.message } : { ok: true, contract: data[0].name };
      },
    }),

    add_debt: tool({
      description: "Ajoute un crédit, un plan de paiement d'une facture, un leasing, une hypothèque ou une carte de crédit.",
      inputSchema: z.object({
        name: z.string(),
        kind: z.enum(["plan_paiement", "credit_prive", "leasing", "hypotheque", "carte_credit", "pret_personnel", "autre"]),
        lender: z.string().optional(),
        original_amount: z.number().optional(),
        balance: z.number().optional().describe("Solde restant dû"),
        interest_rate: z.number().optional().describe("Taux annuel effectif en %"),
        installment: z.number().optional().describe("Montant d'une échéance"),
        frequency: z.enum(["mensuel", "trimestriel", "semestriel", "annuel", "unique"]).optional(),
        next_due_date: z.string().optional().describe("AAAA-MM-JJ"),
        end_date: z.string().optional(),
        installments_total: z.number().int().optional(),
        installments_paid: z.number().int().optional(),
        credit_limit: z.number().optional(),
        annual_fee: z.number().optional(),
        payment_mode: z.enum(["total", "partiel", "minimum"]).optional(),
        currency: z.enum(["CHF", "EUR", "USD", "GBP"]).optional().describe("Devise de la carte ou du crédit (CHF par défaut)"),
        min_payment_pct: z.number().optional().describe("Cartes : minimum exigé en % du solde (ex. 10)"),
        min_payment_floor: z.number().optional().describe("Cartes : minimum fixe (ex. 50)"),
        notes: z.string().optional(),
      }),
      execute: async (d) => {
        const { error } = await supabase.from("debts").insert({ ...d, frequency: d.frequency ?? "mensuel" });
        return error ? { error: error.message } : { ok: true };
      },
    }),

    update_debt: tool({
      description: "Met à jour un crédit, plan de paiement ou carte (trouvé par son nom), ou le clôture (active=false).",
      inputSchema: z.object({
        name: z.string().describe("Nom (ou partie du nom)"),
        kind: z.enum(["plan_paiement", "credit_prive", "leasing", "hypotheque", "carte_credit", "pret_personnel", "autre"]).optional(),
        lender: z.string().optional(),
        original_amount: z.number().optional(),
        balance: z.number().optional().describe("Solde restant dû"),
        interest_rate: z.number().optional().describe("Taux annuel effectif en %"),
        installment: z.number().optional().describe("Montant d'une échéance"),
        frequency: z.enum(["mensuel", "trimestriel", "semestriel", "annuel", "unique"]).optional(),
        next_due_date: z.string().optional().describe("AAAA-MM-JJ"),
        end_date: z.string().optional(),
        installments_total: z.number().int().optional(),
        installments_paid: z.number().int().optional(),
        credit_limit: z.number().optional(),
        annual_fee: z.number().optional(),
        payment_mode: z.enum(["total", "partiel", "minimum"]).optional(),
        currency: z.enum(["CHF", "EUR", "USD", "GBP"]).optional().describe("Devise de la carte ou du crédit (CHF par défaut)"),
        min_payment_pct: z.number().optional().describe("Cartes : minimum exigé en % du solde (ex. 10)"),
        min_payment_floor: z.number().optional().describe("Cartes : minimum fixe (ex. 50)"),
        notes: z.string().optional(),
        active: z.boolean().optional(),
      }),
      execute: async ({ name, ...fields }) => {
        const { data } = await supabase.from("debts").select("id,name").eq("active", true).ilike("name", `%${name}%`).limit(2);
        if (!data?.length) return { error: `« ${name} » introuvable` };
        if (data.length > 1) return { error: `Plusieurs correspondances : ${data.map((d) => d.name).join(", ")}` };
        const { error } = await supabase.from("debts").update(fields).eq("id", data[0].id);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    add_benefit: tool({
      description: "Ajoute un avantage : sociétariat (TCS…), compte ou carte à rabais, programme de fidélité, cashback, assurance incluse.",
      inputSchema: z.object({
        name: z.string(),
        kind: z.enum(["membre", "compte_rabais", "fidelite", "cashback", "assurance_incluse", "autre"]),
        provider: z.string().optional(),
        perks: z.string().optional().describe("Ce que ça apporte"),
        annual_cost: z.number().optional(),
        renewal_date: z.string().optional(),
        estimated_yearly_saving: z.number().optional(),
        points_balance: z.number().optional(),
        points_unit: z.string().optional(),
        chf_per_point: z.number().optional(),
        points_expiry: z.string().optional(),
        member_number: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: async (d) => {
        const { error } = await supabase.from("benefits").insert(d);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    update_benefit: tool({
      description: "Met à jour un avantage (trouvé par son nom) : points, coût, renouvellement, ou le termine (active=false).",
      inputSchema: z.object({
        name: z.string(),
        kind: z.enum(["membre", "compte_rabais", "fidelite", "cashback", "assurance_incluse", "autre"]).optional(),
        provider: z.string().optional(),
        perks: z.string().optional().describe("Ce que ça apporte"),
        annual_cost: z.number().optional(),
        renewal_date: z.string().optional(),
        estimated_yearly_saving: z.number().optional(),
        points_balance: z.number().optional(),
        points_unit: z.string().optional(),
        chf_per_point: z.number().optional(),
        points_expiry: z.string().optional(),
        member_number: z.string().optional(),
        notes: z.string().optional(),
        active: z.boolean().optional(),
      }),
      execute: async ({ name, ...fields }) => {
        const { data } = await supabase.from("benefits").select("id,name").eq("active", true).ilike("name", `%${name}%`).limit(2);
        if (!data?.length) return { error: `« ${name} » introuvable` };
        if (data.length > 1) return { error: `Plusieurs correspondances : ${data.map((d) => d.name).join(", ")}` };
        const { error } = await supabase.from("benefits").update(fields).eq("id", data[0].id);
        return error ? { error: error.message } : { ok: true };
      },
    }),

    save_decision: tool({
      description:
        "Enregistre une décision ou une recommandation validée avec l'utilisateur (visible dans Bilans & alertes), avec une échéance de suivi optionnelle.",
      inputSchema: z.object({
        title: z.string().describe("Décision en une phrase, ex. 'Passer à la franchise 2500 chez X au 1er janvier'"),
        details: z.string().describe("Pourquoi, gain estimé, étapes (Markdown court)"),
        follow_up_date: z.string().optional().describe("Date AAAA-MM-JJ pour l'action à faire"),
        follow_up_title: z.string().optional(),
      }),
      execute: async ({ title, details, follow_up_date, follow_up_title }) => {
        const { error } = await supabase.from("insights").insert({ kind: "suggestion", severity: "info", title: `Décision : ${title}`, body: details });
        if (error) return { error: error.message };
        if (follow_up_date) {
          await supabase.from("deadlines").insert({ title: follow_up_title ?? title, due_date: follow_up_date, kind: "autre" });
        }
        return { ok: true };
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
