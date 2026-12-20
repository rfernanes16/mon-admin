import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Account, Category, Profile } from "@/lib/types";
import { Amount, Dot, PageHeader } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { archiveAccount, deleteAccount, deleteCategory, saveAccount, saveCategory, saveProfile } from "../actions";
import { DeleteButton } from "@/components/delete-button";

export const metadata = { title: "Réglages" };

const CANTONS = ["AG","AI","AR","BE","BL","BS","FR","GE","GL","GR","JU","LU","NE","NW","OW","SG","SH","SO","SZ","TG","TI","UR","VD","VS","ZG","ZH"];

const ACCOUNT_KINDS: Record<Account["kind"], string> = {
  courant: "Compte courant",
  epargne: "Épargne",
  carte: "Carte",
  investissement: "Investissement",
  "3a": "3e pilier",
  autre: "Autre",
};
const COLORS = ["#7dd3a8", "#e3c27a", "#8ab4f8", "#b8a1f0", "#f28b7d", "#7cc6d6", "#f4a261", "#94a3b8"];

function AccountFields({ a }: { a?: Account }) {
  return (
    <>
      {a && <input type="hidden" name="id" value={a.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input name="name" className="input" defaultValue={a?.name} placeholder="Ex. UBS compte privé" required />
        </Field>
        <Field label="Banque">
          <select name="institution" className="input" defaultValue={a?.institution ?? "UBS"}>
            <option>UBS</option>
            <option>Revolut</option>
            <option>PostFinance</option>
            <option>Autre</option>
          </select>
        </Field>
        <Field label="Type">
          <select name="kind" className="input" defaultValue={a?.kind ?? "courant"}>
            {Object.entries(ACCOUNT_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Solde de départ">
          <input name="opening_balance" className="input num" inputMode="decimal" defaultValue={a?.opening_balance ?? 0} />
        </Field>
        <Field label="À la date du">
          <input name="opening_date" type="date" className="input" defaultValue={a?.opening_date ?? new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Devise">
          <input name="currency" className="input" defaultValue={a?.currency ?? "CHF"} maxLength={3} />
        </Field>
        <Field label="Couleur">
          <div className="flex gap-1.5 pt-1.5">
            {COLORS.map((c, i) => (
              <label key={c} className="cursor-pointer">
                <input type="radio" name="color" value={c} defaultChecked={a ? a.color === c : i === 0} className="peer sr-only" />
                <span className="block size-6 rounded-full ring-offset-2 ring-offset-panel peer-checked:ring-2 peer-checked:ring-ink" style={{ background: c }} />
              </label>
            ))}
          </div>
        </Field>
      </div>
      <p className="text-xs text-ink-mute">
        Le solde de départ est celui du compte à la date indiquée. Seules les opérations à partir de cette date le modifient : prends par exemple le solde juste avant la première opération de ton relevé.
      </p>
    </>
  );
}

export default async function SettingsPage() {
  const supabase = await createClient();
  const [{ data: p }, { data: accs }, { data: cats }, { data: balances }] = await Promise.all([
    supabase.from("profiles").select("*").maybeSingle(),
    supabase.from("accounts").select("*").eq("archived", false).order("name"),
    supabase.from("categories").select("*").order("kind").order("name"),
    supabase.from("account_balances").select("id,balance"),
  ]);
  const profile = p as Profile | null;
  const accounts = (accs ?? []) as Account[];
  const categories = (cats ?? []) as Category[];
  const balanceById = new Map((balances ?? []).map((b) => [b.id, Number(b.balance)]));

  return (
    <div className="max-w-5xl">
      <PageHeader eyebrow="Configuration" title="Réglages" />

      <section className="mb-8 grid gap-6 lg:grid-cols-2">
        <div className="card card-pad">
          <div className="mb-4 flex items-center justify-between">
            <p className="eyebrow">Comptes</p>
            <FormModal title="Nouveau compte" action={saveAccount} triggerClassName="btn-ghost py-1.5" trigger={<><Plus className="size-4" /> Compte</>}>
              <AccountFields />
            </FormModal>
          </div>
          {accounts.length ? (
            <ul className="divide-y divide-line/70">
              {accounts.map((a) => (
                <li key={a.id} className="group flex items-center gap-3 py-3">
                  <Dot color={a.color} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{a.name}</p>
                    <p className="text-xs text-ink-mute">
                      {a.institution} · {ACCOUNT_KINDS[a.kind]}
                    </p>
                  </div>
                  <Amount value={balanceById.get(a.id) ?? 0} currency={a.currency} className="text-sm" />
                  <FormModal title="Modifier le compte" action={saveAccount} triggerClassName="text-xs text-ink-mute hover:text-ink" trigger="Modifier">
                    <AccountFields a={a} />
                  </FormModal>
                  <form action={archiveAccount}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="text-xs text-ink-mute hover:text-ink md:opacity-0 md:group-hover:opacity-100" title="Le compte et ses opérations sont gardés, mais masqués">
                      Archiver
                    </button>
                  </form>
                  <DeleteButton action={deleteAccount} id={a.id} reveal warning="Le compte et toutes ses opérations ?" confirmLabel="Tout supprimer" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-mute">Ajoute ton compte UBS et ton compte Revolut pour commencer.</p>
          )}
        </div>

        <form action={saveProfile} className="card card-pad space-y-4">
          <p className="eyebrow">Profil pour le copilote</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prénom">
              <input name="display_name" className="input" defaultValue={profile?.display_name ?? ""} />
            </Field>
            <Field label="Revenu net mensuel (CHF)">
              <input name="monthly_income" className="input num" inputMode="decimal" defaultValue={profile?.monthly_income ?? ""} />
            </Field>
            <Field label="Objectif d'épargne (%)">
              <input name="savings_rate_target" className="input num" inputMode="decimal" defaultValue={profile?.savings_rate_target ?? 20} />
            </Field>
            <Field label="Coussin visé (mois)">
              <input name="emergency_fund_months" className="input num" inputMode="decimal" defaultValue={profile?.emergency_fund_months ?? 6} />
            </Field>
            <Field label="Profil de risque" className="col-span-2">
              <select name="risk_profile" className="input" defaultValue={profile?.risk_profile ?? ""}>
                <option value="">Pas encore défini</option>
                <option value="prudent">Prudent : je veux surtout éviter les pertes</option>
                <option value="equilibre">Équilibré : un peu de risque pour plus de rendement</option>
                <option value="dynamique">Dynamique : horizon long, j&apos;accepte les fortes variations</option>
              </select>
            </Field>
            <Field label="Canton">
              <select name="canton" className="input" defaultValue={profile?.canton ?? ""}>
                <option value="">—</option>
                {CANTONS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label="Année de naissance">
              <input name="birth_year" className="input num" inputMode="numeric" defaultValue={profile?.birth_year ?? ""} />
            </Field>
            <Field label="État civil">
              <select name="civil_status" className="input" defaultValue={profile?.civil_status ?? ""}>
                <option value="">—</option>
                <option value="celibataire">Célibataire</option>
                <option value="concubinage">Concubinage</option>
                <option value="marie">Marié·e</option>
                <option value="partenariat">Partenariat enregistré</option>
                <option value="divorce">Divorcé·e</option>
                <option value="veuf">Veuf·ve</option>
              </select>
            </Field>
            <Field label="Enfants à charge">
              <input name="children" className="input num" inputMode="numeric" defaultValue={profile?.children ?? 0} />
            </Field>
            <Field label="Activité">
              <select name="employment" className="input" defaultValue={profile?.employment ?? ""}>
                <option value="">—</option>
                <option value="salarie">Salarié·e</option>
                <option value="independant">Indépendant·e</option>
                <option value="mixte">Salarié·e + indépendant·e</option>
                <option value="sans_activite">Sans activité</option>
                <option value="retraite">Retraité·e</option>
              </select>
            </Field>
            <Field label="Affilié à une caisse de pension (LPP)">
              <select name="lpp_affiliated" className="input" defaultValue={profile?.lpp_affiliated == null ? "" : String(profile.lpp_affiliated)}>
                <option value="">—</option>
                <option value="true">Oui</option>
                <option value="false">Non</option>
              </select>
            </Field>
            <Field label="Logement">
              <select name="housing" className="input" defaultValue={profile?.housing ?? ""}>
                <option value="">—</option>
                <option value="locataire">Locataire</option>
                <option value="proprietaire">Propriétaire</option>
                <option value="autre">Autre</option>
              </select>
            </Field>
            <Field label="Franchise LAMal (CHF)">
              <select name="lamal_franchise" className="input" defaultValue={profile?.lamal_franchise ?? ""}>
                <option value="">—</option>
                {[300, 500, 1000, 1500, 2000, 2500].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Objectifs et projets">
            <textarea name="goals" className="input" rows={3} defaultValue={profile?.goals ?? ""} placeholder="Ex. acheter un appartement d'ici 5 ans, voyage au Japon l'été prochain, maximiser le 3a…" />
          </Field>
          <button className="btn-primary">Enregistrer</button>
        </form>
      </section>

      <section className="card card-pad">
        <div className="mb-4 flex items-center justify-between">
          <p className="eyebrow">Catégories</p>
          <FormModal
            title="Nouvelle catégorie"
            action={saveCategory}
            triggerClassName="btn-ghost py-1.5"
            trigger={
              <>
                <Plus className="size-4" /> Catégorie
              </>
            }
          >
            <Field label="Nom">
              <input name="name" className="input" required />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Type">
                <select name="kind" className="input">
                  <option value="depense">Dépense</option>
                  <option value="revenu">Revenu</option>
                  <option value="transfert">Transfert (exclu des stats)</option>
                </select>
              </Field>
              <Field label="Budget mensuel">
                <input name="monthly_budget" className="input num" inputMode="decimal" />
              </Field>
            </div>
            <Field label="Couleur">
              <input name="color" type="color" defaultValue="#94a3b8" className="h-9 w-16 rounded-lg border border-line bg-bg-soft" />
            </Field>
          </FormModal>
        </div>
        <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => (
            <div key={c.id} className="group flex items-center gap-2.5 border-b border-line/50 py-2 text-sm">
              <Dot color={c.color} />
              <span className="flex-1">{c.name}</span>
              <span className="text-[11px] text-ink-mute">{c.kind === "depense" ? "" : c.kind}</span>
              <DeleteButton action={deleteCategory} id={c.id} label="✕" reveal />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
