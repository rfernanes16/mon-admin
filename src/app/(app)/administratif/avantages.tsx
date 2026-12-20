import Link from "next/link";
import clsx from "clsx";
import { Sparkles } from "lucide-react";
import { dateFr, daysUntil, fmtNum } from "@/lib/format";
import type { Account, Benefit } from "@/lib/types";
import { Empty } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { closeBenefit, deleteBenefit, saveBenefit } from "../actions";
import { DeleteButton } from "@/components/delete-button";

export const BENEFIT_KINDS: Record<Benefit["kind"], string> = {
  membre: "Sociétariat / membre",
  compte_rabais: "Compte ou carte à rabais",
  fidelite: "Programme de fidélité",
  cashback: "Cashback",
  assurance_incluse: "Assurance incluse",
  autre: "Autre",
};

export function BenefitForm({ b, accounts }: { b?: Benefit; accounts: Account[] }) {
  return (
    <>
      {b && <input type="hidden" name="id" value={b.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input name="name" className="input" defaultValue={b?.name} placeholder="Ex. TCS sociétariat, Cumulus, Supercard, Miles & More" required />
        </Field>
        <Field label="Type">
          <select name="kind" className="input" defaultValue={b?.kind ?? "membre"}>
            {Object.entries(BENEFIT_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Organisme">
          <input name="provider" className="input" defaultValue={b?.provider ?? ""} placeholder="Ex. TCS, Migros, Coop" />
        </Field>
        <Field label="Ce que ça m'apporte" className="col-span-2">
          <textarea name="perks" className="input" rows={2} defaultValue={b?.perks ?? ""} placeholder="Ex. dépannage, rabais 10 % carburant, assurance annulation voyage…" />
        </Field>
        <Field label="Coût par an (CHF)">
          <input name="annual_cost" className="input num" inputMode="decimal" defaultValue={b?.annual_cost ?? ""} />
        </Field>
        <Field label="Économie estimée / an">
          <input name="estimated_yearly_saving" className="input num" inputMode="decimal" defaultValue={b?.estimated_yearly_saving ?? ""} />
        </Field>
        <Field label="Renouvellement">
          <input name="renewal_date" type="date" className="input" defaultValue={b?.renewal_date ?? ""} />
        </Field>
        <Field label="N° de membre">
          <input name="member_number" className="input" defaultValue={b?.member_number ?? ""} />
        </Field>
      </div>
      <details className="rounded-xl border border-line bg-bg-soft/60 p-3" open={b?.kind === "fidelite" || !!b?.points_balance}>
        <summary className="cursor-pointer text-sm text-ink-soft">Points de fidélité</summary>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Solde de points">
            <input name="points_balance" className="input num" inputMode="decimal" defaultValue={b?.points_balance ?? ""} />
          </Field>
          <Field label="Unité">
            <input name="points_unit" className="input" defaultValue={b?.points_unit ?? ""} placeholder="points, miles, superpoints" />
          </Field>
          <Field label="Valeur d'un point (CHF)">
            <input name="chf_per_point" className="input num" inputMode="decimal" defaultValue={b?.chf_per_point ?? ""} placeholder="Ex. 0.01" />
          </Field>
          <Field label="Expiration">
            <input name="points_expiry" type="date" className="input" defaultValue={b?.points_expiry ?? ""} />
          </Field>
          <Field label="Lié à la carte / au compte" className="col-span-2">
            <select name="linked_account_id" className="input" defaultValue={b?.linked_account_id ?? ""}>
              <option value="">—</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </details>
      <Field label="Notes">
        <textarea name="notes" className="input" rows={2} defaultValue={b?.notes ?? ""} />
      </Field>
    </>
  );
}

export function BenefitsTab({ benefits, accounts }: { benefits: Benefit[]; accounts: Account[] }) {
  const n = (v: unknown) => (v == null ? 0 : Number(v));
  const cost = benefits.reduce((t, b) => t + n(b.annual_cost), 0);
  const saving = benefits.reduce((t, b) => t + n(b.estimated_yearly_saving), 0);
  const pointsValue = benefits.reduce((t, b) => t + n(b.points_balance) * n(b.chf_per_point), 0);
  if (!benefits.length) {
    return (
      <Empty title="Aucun avantage enregistré">
        Sociétariats (TCS, Touring, REGA…), comptes ou cartes à rabais, programmes de fidélité (Cumulus, Supercard, miles), cashback. Le copilote vérifiera qu&apos;ils te rapportent plus qu&apos;ils ne coûtent, repérera les doublons avec tes assurances et les points qui expirent.
      </Empty>
    );
  }
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-4">
        <Mini label="Coût annuel" value={cost} />
        <Mini label="Économies estimées" value={saving} tone="sage" />
        <Mini label="Valeur des points" value={pointsValue} tone="sage" />
      </div>
      <div className="flex justify-end">
        <Link
          href={`/copilote?q=${encodeURIComponent(
            "Passe en revue tous mes avantages, sociétariats et programmes de fidélité : lesquels me rapportent vraiment, lesquels font doublon avec mes assurances ou cartes (ex. dépannage TCS vs assurance auto, assurance voyage de la carte), et lesquels je devrais ajouter ou résilier ?",
          )}`}
          className="inline-flex items-center gap-1 text-sm text-sage hover:underline"
        >
          <Sparkles className="size-4" /> Optimiser mes avantages
        </Link>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {benefits.map((b) => {
          const net = n(b.estimated_yearly_saving) - n(b.annual_cost);
          const renewalDays = b.renewal_date ? daysUntil(b.renewal_date) : null;
          const expiryDays = b.points_expiry ? daysUntil(b.points_expiry) : null;
          return (
            <div key={b.id} className="card card-pad flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="chip mb-2">{BENEFIT_KINDS[b.kind]}</span>
                  <p className="truncate font-medium">{b.name}</p>
                  <p className="text-sm text-ink-mute">{b.provider ?? "—"}</p>
                </div>
                {(b.annual_cost != null || b.estimated_yearly_saving != null) && (
                  <div className="text-right">
                    <p className={clsx("display num text-2xl", net >= 0 ? "text-sage" : "text-coral")}>
                      {net >= 0 ? "+" : "−"}
                      {fmtNum(Math.abs(net))}
                    </p>
                    <p className="text-xs text-ink-mute">bilan / an</p>
                  </div>
                )}
              </div>
              {b.perks && <p className="mt-3 text-sm text-ink-soft">{b.perks}</p>}
              <dl className="mt-3 grid grid-cols-2 gap-y-1.5 text-xs">
                {b.annual_cost != null && (
                  <>
                    <dt className="text-ink-mute">Coût</dt>
                    <dd className="num text-right">{fmtNum(n(b.annual_cost))} CHF / an</dd>
                  </>
                )}
                {b.renewal_date && (
                  <>
                    <dt className="text-ink-mute">Renouvellement</dt>
                    <dd className={clsx("text-right", renewalDays != null && renewalDays <= 30 && "text-gold")}>{dateFr(b.renewal_date)}</dd>
                  </>
                )}
                {b.points_balance != null && (
                  <>
                    <dt className="text-ink-mute">Points</dt>
                    <dd className="num text-right">
                      {fmtNum(n(b.points_balance))} {b.points_unit ?? ""}
                      {b.chf_per_point ? ` ≈ ${fmtNum(n(b.points_balance) * n(b.chf_per_point))} CHF` : ""}
                    </dd>
                  </>
                )}
                {b.points_expiry && (
                  <>
                    <dt className="text-ink-mute">Expiration</dt>
                    <dd className={clsx("text-right", expiryDays != null && expiryDays <= 60 && "text-coral")}>{dateFr(b.points_expiry)}</dd>
                  </>
                )}
                {b.member_number && (
                  <>
                    <dt className="text-ink-mute">N° membre</dt>
                    <dd className="num text-right">{b.member_number}</dd>
                  </>
                )}
              </dl>
              <div className="mt-auto flex flex-wrap items-center gap-3 pt-4 text-xs">
                <FormModal title="Modifier" action={saveBenefit} triggerClassName="text-ink-mute hover:text-ink" trigger="Modifier">
                  <BenefitForm b={b} accounts={accounts} />
                </FormModal>
                <form action={closeBenefit}>
                  <input type="hidden" name="id" value={b.id} />
                  <button className="text-ink-mute hover:text-ink" title="Fini : il sort de la liste mais reste en mémoire">
                    Terminer
                  </button>
                </form>
                <DeleteButton action={deleteBenefit} id={b.id} />
                <Link
                  href={`/copilote?q=${encodeURIComponent(
                    `Est-ce que « ${b.name} »${b.provider ? ` (${b.provider})` : ""} vaut la peine pour moi ? Coût ${b.annual_cost ?? "?"} CHF/an, avantages : ${b.perks ?? "à préciser"}. Vérifie les doublons avec mes contrats et assurances et dis-moi si je garde, change ou résilie.`,
                  )}`}
                  className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
                >
                  <Sparkles className="size-3.5" /> Ça vaut le coup ?
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone?: "sage" }) {
  return (
    <div className="card card-pad">
      <p className="eyebrow">{label}</p>
      <p className={clsx("display num mt-2 text-2xl", tone === "sage" && "text-sage")}>
        {fmtNum(value)} <span className="text-sm text-ink-mute">CHF</span>
      </p>
    </div>
  );
}
