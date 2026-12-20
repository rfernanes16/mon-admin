import Link from "next/link";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { BottomNav, MobileMenu, SideNav } from "@/components/nav";
import { signOut } from "../connexion/actions";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/connexion");

  const [{ count }, { data: profile }] = await Promise.all([
    supabase.from("insights").select("id", { count: "exact", head: true }).is("read_at", null).eq("dismissed", false),
    supabase.from("profiles").select("display_name").eq("user_id", user.id).maybeSingle(),
  ]);
  const unread = count ?? 0;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px]">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line/60 px-4 py-6 md:flex">
        <Link href="/" className="mb-8 flex items-center gap-2.5 px-2">
          <svg viewBox="0 0 64 64" className="size-7" aria-hidden>
            <rect width="64" height="64" rx="16" fill="#161b19" />
            <path d="M16 44V22l16 12 16-12v22" fill="none" stroke="#7dd3a8" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="48" cy="16" r="4" fill="#e3c27a" />
          </svg>
          <span className="display text-2xl">Mon Admin</span>
        </Link>
        <SideNav unread={unread} />
        <div className="mt-auto flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs text-ink-mute">
          <span className="truncate">{profile?.display_name || user.email}</span>
          <form action={signOut}>
            <button className="rounded-lg p-1.5 hover:bg-panel-2 hover:text-ink" title="Se déconnecter">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-28 pt-6 md:px-10 md:pb-12 md:pt-10">
        <MobileMenu unread={unread} />
        {children}
      </main>
      <BottomNav unread={unread} />
    </div>
  );
}
