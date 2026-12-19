import { createAdminClient } from "@/lib/supabase/admin";
import { refreshAlerts, weeklyReview } from "@/lib/copilot/review";

export const maxDuration = 300;

/**
 * Appelé chaque matin par Vercel Schedules (voir vercel.json).
 * Tous les jours : alertes. Le lundi (ou ?weekly=1) : bilan hebdo du copilote.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const url = new URL(request.url);
  const zurichDay = new Date().toLocaleDateString("en-US", { weekday: "short", timeZone: "Europe/Zurich" });
  const weekly = url.searchParams.get("weekly") === "1" || zurichDay === "Mon";

  const supabase = createAdminClient();
  const { data: users, error } = await supabase.from("profiles").select("user_id");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const results = [];
  for (const u of users ?? []) {
    try {
      results.push(weekly ? await weeklyReview(supabase, u.user_id) : await refreshAlerts(supabase, u.user_id).then((r) => ({ alerts: r.alerts })));
    } catch (e) {
      results.push({ error: e instanceof Error ? e.message : String(e) });
    }
  }
  return Response.json({ weekly, results });
}

export const GET = handle;
export const POST = handle;
