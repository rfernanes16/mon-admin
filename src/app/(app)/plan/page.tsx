import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, Circle, CircleDot, Sparkles, XCircle } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { monthlyReview, planSteps } from "@/lib/plan";
import { PageHeader, Progress } from "@/components/ui";

export const metadata = { title: "Mon plan" };

const PRINCIPLES: { title: string; body: string; href: string }[] = [
  { title: "Se payer en premier", body: "Le jour du salaire, vire l'épargne et les enveloppes avant de dépenser : ce qui reste se dépense sans culpabilité.", href: "/budget" },
  { title: "Une enveloppe par budget", body: "Chaque poste variable a son compte ou son montant : quand l'enveloppe est vide, on attend le mois suivant.", href: "/budget" },
  { title: "Les dettes chères d'abord", body: "Une carte à 12 % coûte plus que n'importe quel placement ne rapporte : rembourse-la avant d'investir.", href: "/credits" },
  { title: "Le coussin avant d'investir", body: "Sans réserve, la moindre surprise finit sur la carte de crédit. Investis seulement l'argent dont tu n'auras pas besoin avant 5 ans.", href: "/projection" },
  { title: "Une revue par mois", body: "15 minutes : importer les relevés, cocher les virements, regarder la projection et les échéances.", href: "/plan#revue" },
];

export default async function PlanPage() {
  const { supabase, user } = await requireUser();
  const s = await loadSnapshot(supabase, user.id);
  const steps = planSteps(s);
  const review = monthlyReview(s);
  const current = steps.find((x) => x.status === "en-cours");
  const doneCount = steps.filter((x) => x.status === "fait").length;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Avenir" title="Mon plan" />

      {current ? (
        <section className="card card-pad rise border-sage/30 bg-gradient-to-br from-sage/[0.07] via-panel/80 to-panel/80">
          <p className="eyebrow">
            Étape {steps.indexOf(current) + 1} sur {steps.length} · en cours
          </p>
          <h2 className="display mt-2 text-3xl">{current.title}</h2>
          <p className="mt-2 max-w-2xl text-sm text-ink-soft">{current.detail}</p>
          <div className="mt-4 max-w-xl">
            <Progress value={current.progress} tone={current.progress >= 0.8 ? "sage" : current.progress >= 0.4 ? "gold" : "coral"} />
            <p className="num mt-1 text-xs text-ink-mute">{Math.round(current.progress * 100)} %</p>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-4 text-sm">
            <Link href={current.action.href} className="btn-primary">
              {current.action.label}
            </Link>
            <Link
              href={`/copilote?q=${encodeURIComponent(`Je suis à l'étape « ${current.title} » de mon plan financier (${current.detail}). Comment avancer plus vite, concrètement, ce mois-ci ?`)}`}
              className="inline-flex items-center gap-1 text-sage hover:underline"
            >
              <Sparkles className="size-4" /> Comment avancer plus vite ?
            </Link>
          </div>
        </section>
      ) : (
        <section className="card card-pad rise border-sage/30">
          <p className="eyebrow">Bravo</p>
          <h2 className="display mt-2 text-3xl">Toutes les étapes sont faites</h2>
          <p className="mt-2 text-sm text-ink-soft">Continue la revue mensuelle et augmente tes versements d&apos;investissement à chaque hausse de revenu.</p>
        </section>
      )}

      <section className="card rise overflow-hidden">
        <div className="flex items-center justify-between px-5 pb-3 pt-5 md:px-6">
          <p className="eyebrow">Les étapes, de A à Z</p>
          <p className="text-xs text-ink-mute">
            {doneCount} / {steps.length} faites
          </p>
        </div>
        <ol className="divide-y divide-line/60">
          {steps.map((x, i) => {
            const Icon = x.status === "fait" ? CheckCircle2 : x.status === "en-cours" ? CircleDot : Circle;
            return (
              <li key={x.key} className={clsx("flex items-start gap-4 px-5 py-4 md:px-6", x.status === "a-venir" && "opacity-60")}>
                <Icon className={clsx("mt-0.5 size-5 shrink-0", x.status === "fait" ? "text-sage" : x.status === "en-cours" ? "text-gold" : "text-ink-mute")} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {i + 1}. {x.title}
                  </p>
                  <p className="mt-0.5 text-sm text-ink-mute">{x.detail}</p>
                  {x.status !== "fait" && x.progress > 0 && (
                    <div className="mt-2 max-w-sm">
                      <Progress value={x.progress} tone="gold" />
                    </div>
                  )}
                </div>
                <Link href={x.action.href} className="shrink-0 text-xs text-sage hover:underline">
                  {x.action.label}
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section id="revue" className="card card-pad rise scroll-mt-6">
          <p className="eyebrow mb-3">Revue du mois</p>
          <ul className="space-y-2.5">
            {review.map((r) => (
              <li key={r.key} className="flex items-start gap-3 text-sm">
                {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-sage" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-gold" />}
                <Link href={r.href} className={clsx("hover:underline", r.ok ? "text-ink-soft" : "text-ink")}>
                  {r.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="card card-pad rise">
          <p className="eyebrow mb-3">Les principes</p>
          <ul className="space-y-3">
            {PRINCIPLES.map((p) => (
              <li key={p.title} className="text-sm">
                <Link href={p.href} className="font-medium hover:underline">
                  {p.title}
                </Link>
                <p className="text-ink-mute">{p.body}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
