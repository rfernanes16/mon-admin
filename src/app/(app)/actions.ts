"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import { categorize, merchantKey, type Rule } from "@/lib/categorize";
import { ruleMatches } from "@/lib/clean";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "@/lib/types";

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
};
const num = (f: FormData, k: string) => {
  const v = str(f, k);
  if (v == null) return null;
  const n = Number(v.replace(/['’\s]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

function done(...paths: string[]) {
  for (const p of ["/", ...paths]) revalidatePath(p);
}

// ---------------------------------------------------------------------------
// Comptes
// ---------------------------------------------------------------------------
export async function saveAccount(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id");
  const row = {
    name: str(formData, "name") ?? "Compte",
    institution: str(formData, "institution") ?? "Autre",
    kind: str(formData, "kind") ?? "courant",
    currency: (str(formData, "currency") ?? "CHF").toUpperCase(),
    opening_balance: num(formData, "opening_balance") ?? 0,
    opening_date: str(formData, "opening_date") ?? new Date().toISOString().slice(0, 10),
    color: str(formData, "color") ?? "#7dd3a8",
  };
  const { error } = id
    ? await supabase.from("accounts").update(row).eq("id", id)
    : await supabase.from("accounts").insert(row);
  if (error) throw new Error(error.message);
  done("/reglages", "/transactions");
}

export async function archiveAccount(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("accounts").update({ archived: true }).eq("id", str(formData, "id")!);
  done("/reglages");
}

// ---------------------------------------------------------------------------
// Catégories & budgets
// ---------------------------------------------------------------------------
export async function saveCategory(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id");
  const row = {
    name: str(formData, "name") ?? "Catégorie",
    kind: str(formData, "kind") ?? "depense",
    color: str(formData, "color") ?? "#94a3b8",
    monthly_budget: num(formData, "monthly_budget"),
  };
  const { error } = id
    ? await supabase.from("categories").update(row).eq("id", id)
    : await supabase.from("categories").insert(row);
  if (error) throw new Error(error.message);
  done("/budget", "/reglages");
}

export async function setBudget(categoryId: string, amount: number | null) {
  const { supabase } = await requireUser();
  await supabase.from("categories").update({ monthly_budget: amount }).eq("id", categoryId);
  done("/budget");
}

export async function applyBudgetSuggestions(items: { id: string; amount: number }[]) {
  const { supabase } = await requireUser();
  for (const it of items.slice(0, 50)) {
    if (!Number.isFinite(it.amount) || it.amount < 0) continue;
    await supabase.from("categories").update({ monthly_budget: it.amount }).eq("id", it.id);
  }
  done("/budget");
}

export async function deleteCategory(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("categories").delete().eq("id", str(formData, "id")!);
  done("/budget", "/reglages");
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------
export async function addTransaction(formData: FormData) {
  const { supabase } = await requireUser();
  const kind = str(formData, "direction") ?? "out";
  const raw = Math.abs(num(formData, "amount") ?? 0);
  const { error } = await supabase.from("transactions").insert({
    account_id: str(formData, "account_id"),
    date: str(formData, "date") ?? new Date().toISOString().slice(0, 10),
    description: str(formData, "description") ?? "Opération",
    amount: kind === "in" ? raw : -raw,
    category_id: str(formData, "category_id"),
    notes: str(formData, "notes"),
    source: "manuel",
  });
  if (error) throw new Error(error.message);
  done("/transactions", "/budget");
}

export async function setTransactionCategory(id: string, categoryId: string | null, createRule: boolean) {
  const { supabase } = await requireUser();
  const { data: tx } = await supabase
    .from("transactions")
    .update({ category_id: categoryId })
    .eq("id", id)
    .select("description")
    .single();
  let applied = 0;
  if (createRule && categoryId && tx) {
    const pattern = merchantKey(tx.description);
    if (pattern.length >= 3) {
      await supabase.from("category_rules").upsert({ pattern, category_id: categoryId }, { onConflict: "user_id,pattern" });
      applied = await applyRule(supabase, pattern, categoryId);
    }
  }
  done("/transactions", "/budget");
  return { applied };
}

/** Applique une règle aux transactions encore non catégorisées. */
async function applyRule(supabase: SupabaseClient, pattern: string, categoryId: string) {
  const { data } = await supabase.from("transactions").select("id,description").is("category_id", null).limit(5000);
  const ids = (data ?? []).filter((t) => ruleMatches(pattern, t.description)).map((t) => t.id);
  if (ids.length) await supabase.from("transactions").update({ category_id: categoryId }).in("id", ids);
  return ids.length;
}

/** Classe les transactions restantes avec le copilote (une décision par marchand, puis création de règles). */
export async function categorizeWithAI() {
  const { supabase } = await requireUser();
  const { copilotConfigured } = await import("@/lib/copilot/model");
  if (!copilotConfigured()) return { error: "Copilote non configuré" };
  const { categorizeMerchants } = await import("@/lib/copilot/categorize-ai");
  const [{ data: cats }, { data: txs }] = await Promise.all([
    supabase.from("categories").select("*"),
    supabase.from("transactions").select("id,description,amount").is("category_id", null).order("date", { ascending: false }).limit(2000),
  ]);
  if (!txs?.length) return { classified: 0, rules: 0 };
  const groups = new Map<string, { sample: string; amounts: number[]; ids: string[] }>();
  for (const t of txs) {
    const key = merchantKey(t.description) || t.description.toLowerCase().slice(0, 30);
    const g = groups.get(key) ?? { sample: t.description, amounts: [] as number[], ids: [] as string[] };
    g.amounts.push(Number(t.amount));
    g.ids.push(t.id);
    groups.set(key, g);
  }
  const entries = [...groups.entries()].slice(0, 150);
  const decisions = await categorizeMerchants(
    entries.map(([key, g]) => ({ key, sample: g.sample, amount: g.amounts[0], count: g.ids.length })),
    (cats ?? []) as Category[],
  );
  const byName = new Map((cats ?? []).map((c) => [c.name.toLowerCase(), c.id]));
  let classified = 0;
  let rules = 0;
  for (const d of decisions) {
    const catId = d.category ? byName.get(d.category.toLowerCase()) : undefined;
    const g = groups.get(d.key);
    if (!catId || !g) continue;
    await supabase.from("transactions").update({ category_id: catId }).in("id", g.ids);
    classified += g.ids.length;
    if (d.key.length >= 3 && d.confident) {
      await supabase.from("category_rules").upsert({ pattern: d.key, category_id: catId }, { onConflict: "user_id,pattern" });
      rules++;
    }
  }
  done("/transactions", "/budget");
  return { classified, rules };
}

export async function deleteTransaction(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("transactions").delete().eq("id", str(formData, "id")!);
  done("/transactions", "/budget");
}

export type ImportRow = { date: string; description: string; amount: number; currency: string; hash: string };

export async function importTransactions(accountId: string, rows: ImportRow[]) {
  const { supabase } = await requireUser();
  const [{ data: cats }, { data: rules }] = await Promise.all([
    supabase.from("categories").select("*"),
    supabase.from("category_rules").select("pattern,category_id"),
  ]);
  const payload = rows.map((r) => ({
    account_id: accountId,
    date: r.date,
    description: r.description,
    amount: r.amount,
    currency: r.currency,
    category_id: categorize(r.description, (rules ?? []) as Rule[], (cats ?? []) as Category[]),
    source: "import" as const,
    import_hash: `${accountId.slice(0, 8)}:${r.hash}`,
  }));

  let inserted = 0;
  for (let i = 0; i < payload.length; i += 500) {
    const chunk = payload.slice(i, i + 500);
    const { data, error } = await supabase
      .from("transactions")
      .upsert(chunk, { onConflict: "user_id,import_hash", ignoreDuplicates: true })
      .select("id");
    if (error) return { error: error.message, inserted };
    inserted += data?.length ?? 0;
  }
  done("/transactions", "/budget");
  return { inserted, duplicates: rows.length - inserted };
}

/** Recatégorise les transactions sans catégorie avec les règles actuelles. */
export async function recategorizeAll() {
  const { supabase } = await requireUser();
  const [{ data: cats }, { data: rules }, { data: txs }] = await Promise.all([
    supabase.from("categories").select("*"),
    supabase.from("category_rules").select("pattern,category_id"),
    supabase.from("transactions").select("id,description").is("category_id", null).limit(2000),
  ]);
  let n = 0;
  for (const t of txs ?? []) {
    const c = categorize(t.description, (rules ?? []) as Rule[], (cats ?? []) as Category[]);
    if (c) {
      await supabase.from("transactions").update({ category_id: c }).eq("id", t.id);
      n++;
    }
  }
  done("/transactions", "/budget");
  return n;
}

// ---------------------------------------------------------------------------
// Administratif
// ---------------------------------------------------------------------------
export async function saveContract(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id");
  const row = {
    name: str(formData, "name") ?? "Contrat",
    kind: str(formData, "kind") ?? "assurance",
    provider: str(formData, "provider"),
    amount: num(formData, "amount"),
    frequency: str(formData, "frequency") ?? "mensuel",
    start_date: str(formData, "start_date"),
    end_date: str(formData, "end_date"),
    notice_period_days: num(formData, "notice_period_days"),
    category_id: str(formData, "category_id"),
    notes: str(formData, "notes"),
  };
  const { error } = id
    ? await supabase.from("contracts").update(row).eq("id", id)
    : await supabase.from("contracts").insert(row);
  if (error) throw new Error(error.message);
  done("/administratif");
}

export async function deleteContract(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("contracts").update({ active: false }).eq("id", str(formData, "id")!);
  done("/administratif");
}

export async function saveDocument(formData: FormData) {
  const { supabase, user } = await requireUser();
  const id = str(formData, "id");
  const file = formData.get("file");
  let file_path: string | null = str(formData, "existing_path");

  if (file instanceof File && file.size > 0) {
    const safe = file.name.normalize("NFD").replace(/[^\w.-]+/g, "_");
    file_path = `${user.id}/${Date.now()}-${safe}`;
    const { error } = await supabase.storage.from("documents").upload(file_path, file, { contentType: file.type });
    if (error) throw new Error(`Téléversement impossible : ${error.message}`);
  }

  const row = {
    title: str(formData, "title") ?? (file instanceof File ? file.name : "Document"),
    kind: str(formData, "kind") ?? "facture",
    issuer: str(formData, "issuer"),
    amount: num(formData, "amount"),
    issue_date: str(formData, "issue_date"),
    due_date: str(formData, "due_date"),
    status: str(formData, "status") ?? "a_payer",
    contract_id: str(formData, "contract_id"),
    tax_year: num(formData, "tax_year"),
    notes: str(formData, "notes"),
    file_path,
  };
  const { error } = id
    ? await supabase.from("documents").update(row).eq("id", id)
    : await supabase.from("documents").insert(row);
  if (error) throw new Error(error.message);
  done("/administratif");
}

export async function setDocumentStatus(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("documents").update({ status: str(formData, "status") }).eq("id", str(formData, "id")!);
  done("/administratif");
}

export async function deleteDocument(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id")!;
  const { data } = await supabase.from("documents").select("file_path").eq("id", id).single();
  if (data?.file_path) await supabase.storage.from("documents").remove([data.file_path]);
  await supabase.from("documents").delete().eq("id", id);
  done("/administratif");
}

export async function getDocumentUrl(path: string) {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.storage.from("documents").createSignedUrl(path, 60 * 10);
  if (error) throw new Error(error.message);
  return data.signedUrl;
}

export async function saveDeadline(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id");
  const row = {
    title: str(formData, "title") ?? "Échéance",
    due_date: str(formData, "due_date")!,
    kind: str(formData, "kind") ?? "autre",
    amount: num(formData, "amount"),
    contract_id: str(formData, "contract_id"),
    notes: str(formData, "notes"),
  };
  const { error } = id
    ? await supabase.from("deadlines").update(row).eq("id", id)
    : await supabase.from("deadlines").insert(row);
  if (error) throw new Error(error.message);
  done("/administratif");
}

export async function toggleDeadline(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase
    .from("deadlines")
    .update({ done: str(formData, "done") === "true" })
    .eq("id", str(formData, "id")!);
  done("/administratif");
}

// ---------------------------------------------------------------------------
// Investissements
// ---------------------------------------------------------------------------
export async function saveInvestment(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id");
  const current_value = num(formData, "current_value");
  const row = {
    name: str(formData, "name") ?? "Placement",
    kind: str(formData, "kind") ?? "etf",
    platform: str(formData, "platform"),
    quantity: num(formData, "quantity"),
    cost_basis: num(formData, "cost_basis"),
    current_value,
    notes: str(formData, "notes"),
    updated_at: new Date().toISOString(),
  };
  const res = id
    ? await supabase.from("investments").update(row).eq("id", id).select("id").single()
    : await supabase.from("investments").insert(row).select("id").single();
  if (res.error) throw new Error(res.error.message);
  if (current_value != null) {
    await supabase
      .from("investment_valuations")
      .upsert(
        { investment_id: res.data.id, date: new Date().toISOString().slice(0, 10), value: current_value },
        { onConflict: "investment_id,date" },
      );
  }
  done("/investissements");
}

export async function deleteInvestment(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("investments").delete().eq("id", str(formData, "id")!);
  done("/investissements");
}

// ---------------------------------------------------------------------------
// Profil & copilote
// ---------------------------------------------------------------------------
export async function saveProfile(formData: FormData) {
  const { supabase, user } = await requireUser();
  const { error } = await supabase
    .from("profiles")
    .update({
      display_name: str(formData, "display_name"),
      monthly_income: num(formData, "monthly_income"),
      savings_rate_target: num(formData, "savings_rate_target"),
      emergency_fund_months: num(formData, "emergency_fund_months"),
      risk_profile: str(formData, "risk_profile"),
      goals: str(formData, "goals"),
      canton: str(formData, "canton"),
      birth_year: num(formData, "birth_year"),
      civil_status: str(formData, "civil_status"),
      children: num(formData, "children") ?? 0,
      employment: str(formData, "employment"),
      lpp_affiliated: str(formData, "lpp_affiliated") == null ? null : str(formData, "lpp_affiliated") === "true",
      housing: str(formData, "housing"),
      lamal_franchise: num(formData, "lamal_franchise"),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", user.id);
  if (error) throw new Error(error.message);
  done("/reglages", "/copilote");
}

export async function markInsight(id: string, action: "read" | "dismiss") {
  const { supabase } = await requireUser();
  await supabase
    .from("insights")
    .update(action === "read" ? { read_at: new Date().toISOString() } : { dismissed: true, read_at: new Date().toISOString() })
    .eq("id", id);
  done("/copilote");
}

export async function markAllInsightsRead() {
  const { supabase } = await requireUser();
  await supabase.from("insights").update({ read_at: new Date().toISOString() }).is("read_at", null);
  done("/copilote");
}

export async function deleteMemory(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("copilot_memory").delete().eq("id", str(formData, "id")!);
  done("/copilote");
}

export async function runReviewNow() {
  const { supabase, user } = await requireUser();
  const { weeklyReview } = await import("@/lib/copilot/review");
  const res = await weeklyReview(supabase, user.id);
  done("/copilote");
  return res;
}

// ---------------------------------------------------------------------------
// Revenus prévus
// ---------------------------------------------------------------------------
export async function saveExpectedIncome(formData: FormData) {
  const { supabase } = await requireUser();
  const id = str(formData, "id");
  const amount = num(formData, "amount");
  const expected_date = str(formData, "expected_date");
  if (!amount || amount <= 0) throw new Error("Montant invalide");
  if (!expected_date) throw new Error("Date effective manquante");
  const row = {
    label: str(formData, "label") ?? "Revenu",
    amount,
    expected_date,
    recurrence: str(formData, "recurrence") ?? "unique",
    until_date: str(formData, "until_date"),
    certainty: str(formData, "certainty") ?? "sur",
    notes: str(formData, "notes"),
  };
  const { error } = id
    ? await supabase.from("expected_incomes").update(row).eq("id", id)
    : await supabase.from("expected_incomes").insert(row);
  if (error) throw new Error(error.message);
  done("/copilote");
}

export async function deleteExpectedIncome(formData: FormData) {
  const { supabase } = await requireUser();
  await supabase.from("expected_incomes").delete().eq("id", str(formData, "id")!);
  done("/copilote");
}
