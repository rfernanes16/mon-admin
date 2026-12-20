import Link from "next/link";
import clsx from "clsx";
import { Sparkles } from "lucide-react";
import { requireUser } from "@/lib/supabase/server";
import { loadSnapshot } from "@/lib/finance";
import { listSubscriptions, type Subscription, type SubscriptionFlag } from "@/lib/subscriptions";
import { dateFr, daysUntil, fmtNum } from "@/lib/format";
import { Amount, Empty, PageHeader } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { saveContract } from "../actions";

export const metadata = { title: "Abonnements" };

const FLAGS: Record<SubscriptionFlag, { label: string; cls: string; title: string }> = {
  doublon: { label: "Doublon ?", cls: "bg-coral/15 text-coral", title: "Un service du même type, ou le même payé depuis deux comptes" },
  hausse: { label: "En hausse", cls: "bg-gold/15 text-gold", title: "Le dernier débit est plus élevé que les précédents" },
  "non-suivi": { label: "Pas suivi", cls: "bg-panel-2 text-ink-mute", title: "Repéré sur tes relevés, mais pas encore enregistré comme contrat" },
};

const GROUPS: { id: Subscription["group"]; title: string }[] = [
  { id: "abonnement", title: "Abonnements" },
  { id: "assurance", title: "Assurances" },
  { id: "autre", title: "Autres débits récurrents" },
];

export default async function SubscriptionsPage() {
  const { supabase, user } = await requireUser();
  const s = await loadSnapshot(supabase, user.id);
  const list = listSubscriptions(s);
  const monthly = list.reduce((t, x) => t + x.monthly, 0);
  const flagged = list.filter((x) => x.flags.some((f) => f !== "non-suivi"));
  const question = `Voici mes abonnements et débits récurrents : ${list
    .map((x) => `${x.label} ${fmtNum(x.monthly, 2)} CHF/mois${x.flags.length ? ` (${x.flags.join(", ")})` : ""}`)
    .join(" ; ")}. Qu'est-ce que je peux couper, regrouper ou renégocier ? Classe par économie annuelle et dis-moi les délais de résiliation à respecter.`;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Argent" title="Abonnements">
        {list.length > 0 && (
          <Link href={`/copilote?q=${encodeURIComponent(question)}`} className="btn-ghost">
            <Sparkles className="size-4" /> Qu&apos;est-ce que je peux couper ?
          </Link>
        )}
      </PageHeader>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Kpi label="Par mois" value={fmtNum(monthly)} hint="CHF, tout compris" />
        <Kpi label="Par an" value={fmtNum(monthly * 12)} hint="CHF" />
        <Kpi label="Lignes" value={String(list.length)} hint={`${list.filter((x) => x.source === "contrat").length} suivies comme contrat`} />
        <Kpi label="À regarder" value={String(flagged.length)} hint="doublons ou hausses" tone={flagged.length ? "gold" : undefined} />
      </section>

      {list.length === 0 ? (
        <Empty title="Aucun abonnement repéré">
          Importe au moins trois mois de relevés : je repère les débits qui reviennent chaque mois. Tu peux aussi ajouter tes contrats (type « Abonnement » ou « Assurance ») dans Administratif.
        </Empty>
      ) : (
        GROUPS.map((g) => {
          const items = list.filter((x) => x.group === g.id);
          if (!items.length) return null;
          return (
            <section key={g.id} className="card rise overflow-hidden">
              <div className="flex items-center justify-between px-5 pb-3 pt-5 md:px-6">
                <p className="eyebrow">{g.title}</p>
                <p className="num text-xs text-ink-mute">{fmtNum(items.reduce((t, x) => t + x.monthly, 0))} CHF / mois</p>
              </div>
              <ul className="divide-y divide-line/60">
                {items.map((x) => (
                  <Row key={x.key} x={x} />
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}

function Row({ x }: { x: Subscription }) {
  const noticeSoon = x.noticeDate != null && daysUntil(x.noticeDate) <= 60;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3 text-sm md:px-6">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="truncate">{x.label}</span>
          {x.flags.map((f) => (
            <span key={f} title={FLAGS[f].title} className={clsx("rounded-full px-2 py-0.5 text-[10px]", FLAGS[f].cls)}>
              {FLAGS[f].label}
            </span>
          ))}
        </p>
        <p className="text-xs text-ink-mute">
          {x.nextDate ? `Prochain débit ≈ ${dateFr(x.nextDate, { day: "numeric", month: "short" })}` : "Date de débit inconnue"}
          {x.noticeDate && (
            <span className={noticeSoon ? "text-gold" : ""}> · résilier avant le {dateFr(x.noticeDate)}</span>
          )}
        </p>
      </div>
      {x.source === "releve" && (
        <FormModal title="Suivre comme contrat" action={saveContract} triggerClassName="text-xs text-sage hover:underline" trigger="Suivre comme contrat">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nom" className="col-span-2">
              <input name="name" className="input" defaultValue={x.label} required />
            </Field>
            <Field label="Type">
              <select name="kind" className="input" defaultValue={x.group === "autre" ? "autre" : "abonnement"}>
                <option value="abonnement">Abonnement</option>
                <option value="assurance">Assurance</option>
                <option value="bail">Bail</option>
                <option value="leasing">Leasing</option>
                <option value="credit">Crédit</option>
                <option value="autre">Autre</option>
              </select>
            </Field>
            <Field label="Fournisseur">
              <input name="provider" className="input" defaultValue={x.label} />
            </Field>
            <Field label="Montant">
              <input name="amount" className="input num" inputMode="decimal" defaultValue={x.monthly.toFixed(2)} />
            </Field>
            <Field label="Fréquence">
              <select name="frequency" className="input" defaultValue="mensuel">
                <option value="mensuel">Mensuel</option>
                <option value="trimestriel">Trimestriel</option>
                <option value="semestriel">Semestriel</option>
                <option value="annuel">Annuel</option>
              </select>
            </Field>
            <Field label="Fin / renouvellement">
              <input name="end_date" type="date" className="input" />
            </Field>
            <Field label="Préavis (jours)">
              <input name="notice_period_days" className="input num" inputMode="numeric" placeholder="Ex. 30" />
            </Field>
          </div>
        </FormModal>
      )}
      <div className="w-32 text-right">
        <Amount value={x.monthly} className="text-sm" />
        <p className="num text-[11px] text-ink-mute">{fmtNum(x.yearly)} / an</p>
      </div>
    </li>
  );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "gold" }) {
  return (
    <div className="card card-pad rise">
      <p className="eyebrow">{label}</p>
      <p className={clsx("display num mt-2 text-3xl", tone === "gold" && "text-gold")}>{value}</p>
      {hint && <p className="text-xs text-ink-mute">{hint}</p>}
    </div>
  );
}
