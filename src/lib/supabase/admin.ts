import "server-only";
import { createClient } from "@supabase/supabase-js";

/** Client avec la clé secrète : uniquement pour les tâches planifiées côté serveur. */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
