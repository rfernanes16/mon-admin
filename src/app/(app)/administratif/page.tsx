import Link from "next/link";
import clsx from "clsx";
import { CalendarPlus, FilePlus2, Link2, Paperclip, ShieldPlus, Sparkles, Gift } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Account, Benefit, Category, Contract, Deadline, DocumentRow } from "@/lib/types";
import { BenefitForm, BenefitsTab } from "./avantages";
import { FREQUENCY_PER_YEAR, dateFr, daysUntil, fmtNum } from "@/lib/format";
import { Amount, Empty, PageHeader } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { OpenFile } from "./open-file";
import { DeleteButton } from "@/components/delete-button";
import {
  deleteContract,
  deleteDeadline,
  deleteDocument,
  endContract,
  saveBenefit,
  saveContract,
  saveDeadline,
  saveDocument,
  setDocumentStatus,
  toggleDeadline,
} from "../actions";

export const metadata = { title: "Administratif" };

const TABS = [
  { id: "echeances", label: "Échéances" },
  { id: "documents", label: "Factures & documents" },
  { id: "contrats", label: "Contrats & assurances" },
  { id: "avantages", label: "Avantages & fidélité" },
] as const;

const DOC_KINDS: Record<DocumentRow["kind"], string> = {
  facture: "Facture",
  impot: "Impôts",
  assurance: "Assurance",
  contrat: "Contrat",
  releve: "Relevé",
  fiche_salaire: "Fiche de salaire",
  autre: "Autre",
};
const CONTRACT_KINDS: Record<Contract["kind"], string> = {
  assurance: "Assurance",
  abonnement: "Abonnement",
  bail: "Bail",
  leasing: "Leasing",
  credit: "Crédit",
  autre: "Autre",
};
const STATUS: Record<DocumentRow["status"], { label: string; cls: string }> = {
  a_payer: { label: "À payer", cls: "border-gold/40 text-gold" },
  paye: { label: "Payé", cls: "border-sage/40 text-sage" },
  archive: { label: "Archivé", cls: "border-line text-ink-mute" },
  info: { label: "Info", cls: "border-sky/40 text-sky" },
};

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "echeances" } = await searchParams;
  const supabase = await createClient();
  const [{ data: d1 }, { data: d2 }, { data: d3 }, { data: d4 }, { data: d5 }, { data: d6 }] = await Promise.all([
    supabase.from("deadlines").select("*").order("done").order("due_date"),
    supabase.from("documents").select("*").order("created_at", { ascending: false }),
    supabase.from("contracts").select("*").eq("active", true).order("kind").order("name"),
    supabase.from("categories").select("*").eq("kind", "depense").order("name"),
    supabase.from("benefits").select("*").eq("active", true).order("kind").order("name"),
    supabase.from("accounts").select("*").eq("archived", false).order("name"),
  ]);
  const benefits = (d5 ?? []) as Benefit[];
  const accounts = (d6 ?? []) as Account[];
  const deadlines = (d1 ?? []) as Deadline[];
  const documents = (d2 ?? []) as DocumentRow[];
  const contracts = (d3 ?? []) as Contract[];
  const categories = (d4 ?? []) as Category[];
  const contractById = new Map(contracts.map((c) => [c.id, c]));

  const toPay = documents.filter((d) => d.status === "a_payer");
  const yearlyFixed = contracts.reduce((s, c) => s + Number(c.amount ?? 0) * (FREQUENCY_PER_YEAR[c.frequency ?? "mensuel"] ?? 12), 0);

  const contractSelect = (name = "contract_id", value?: string | null) => (
    <select name={name} defaultValue={value ?? ""} className="input">
      <option value="">— Aucun —</option>
      {contracts.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );

  const documentForm = (d?: DocumentRow) => (
    <>
      {d && <input type="hidden" name="id" value={d.id} />}
      {d?.file_path && <input type="hidden" name="existing_path" value={d.file_path} />}
      <Field label="Titre">
        <input name="title" className="input" defaultValue={d?.title} placeholder="Ex. Facture Swisscom décembre" required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select name="kind" className="input" defaultValue={d?.kind ?? "facture"}>
            {Object.entries(DOC_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Statut">
          <select name="status" className="input" defaultValue={d?.status ?? "a_payer"}>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Émetteur">
          <input name="issuer" className="input" defaultValue={d?.issuer ?? ""} />
        </Field>
        <Field label="Montant (CHF)">
          <input name="amount" className="input num" inputMode="decimal" defaultValue={d?.amount ?? ""} />
        </Field>
        <Field label="Date du document">
          <input name="issue_date" type="date" className="input" defaultValue={d?.issue_date ?? ""} />
        </Field>
        <Field label="À payer avant le">
          <input name="due_date" type="date" className="input" defaultValue={d?.due_date ?? ""} />
        </Field>
        <Field label="Lié au contrat">{contractSelect("contract_id", d?.contract_id)}</Field>
        <Field label="Année fiscale">
          <input name="tax_year" className="input num" inputMode="numeric" defaultValue={d?.tax_year ?? ""} placeholder="2026" />
        </Field>
      </div>
      <Field label={d?.file_path ? "Remplacer le fichier (PDF, image)" : "Fichier (PDF, image)"}>
        <input name="file" type="file" accept="application/pdf,image/*" className="input file:mr-3 file:rounded-lg file:border-0 file:bg-panel-2 file:px-3 file:py-1 file:text-ink-soft" />
      </Field>
      <Field label="Notes">
        <textarea name="notes" className="input" rows={2} defaultValue={d?.notes ?? ""} />
      </Field>
    </>
  );

  const contractForm = (c?: Contract) => (
    <>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input name="name" className="input" defaultValue={c?.name} placeholder="Ex. Assurance ménage" required />
        </Field>
        <Field label="Type">
          <select name="kind" className="input" defaultValue={c?.kind ?? "assurance"}>
            {Object.entries(CONTRACT_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Prestataire">
          <input name="provider" className="input" defaultValue={c?.provider ?? ""} placeholder="AXA, Swisscom…" />
        </Field>
        <Field label="Montant (CHF)">
          <input name="amount" className="input num" inputMode="decimal" defaultValue={c?.amount ?? ""} />
        </Field>
        <Field label="Fréquence">
          <select name="frequency" className="input" defaultValue={c?.frequency ?? "mensuel"}>
            {["mensuel", "trimestriel", "semestriel", "annuel", "unique"].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Début">
          <input name="start_date" type="date" className="input" defaultValue={c?.start_date ?? ""} />
        </Field>
        <Field label="Échéance / fin">
          <input name="end_date" type="date" className="input" defaultValue={c?.end_date ?? ""} />
        </Field>
        <Field label="Préavis (jours)">
          <input name="notice_period_days" className="input num" inputMode="numeric" defaultValue={c?.notice_period_days ?? ""} placeholder="90" />
        </Field>
        <Field label="Catégorie de dépense">
          <select name="category_id" className="input" defaultValue={c?.category_id ?? ""}>
            <option value="">—</option>
            {categories.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Notes (couverture, franchise, n° de police…)">
        <textarea name="notes" className="input" rows={2} defaultValue={c?.notes ?? ""} />
      </Field>
    </>
  );

  return (
    <div>
      <PageHeader eyebrow="Papiers" title="Administratif">
        <FormModal
          title="Nouvelle échéance"
          action={saveDeadline}
          trigger={
            <>
              <CalendarPlus className="size-4" /> Échéance
            </>
          }
        >
          <Field label="Titre">
            <input name="title" className="input" placeholder="Ex. Déclaration d'impôts 2026" required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <input name="due_date" type="date" className="input" required />
            </Field>
            <Field label="Montant (CHF)">
              <input name="amount" className="input num" inputMode="decimal" />
            </Field>
            <Field label="Type">
              <select name="kind" className="input" defaultValue="autre">
                <option value="facture">Facture</option>
                <option value="impot">Impôts</option>
                <option value="contrat">Contrat</option>
                <option value="assurance">Assurance</option>
                <option value="autre">Autre</option>
              </select>
            </Field>
            <Field label="Lié au contrat">{contractSelect()}</Field>
          </div>
        </FormModal>
        <FormModal
          title="Nouvel avantage"
          action={saveBenefit}
          trigger={
            <>
              <Gift className="size-4" /> Avantage
            </>
          }
        >
          <BenefitForm accounts={accounts} />
        </FormModal>
        <FormModal
          title="Nouveau contrat"
          action={saveContract}
          trigger={
            <>
              <ShieldPlus className="size-4" /> Contrat
            </>
          }
        >
          {contractForm()}
        </FormModal>
        <FormModal
          title="Nouveau document"
          action={saveDocument}
          encType="multipart/form-data"
          triggerClassName="btn-primary"
          trigger={
            <>
              <FilePlus2 className="size-4" /> Document
            </>
          }
        >
          {documentForm()}
        </FormModal>
      </PageHeader>

      <section className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="card card-pad">
          <p className="eyebrow">À payer</p>
          <p className="display num mt-2 text-3xl">{toPay.length}</p>
          <p className="text-sm text-ink-mute">
            <Amount value={toPay.reduce((s, d) => s + Number(d.amount ?? 0), 0)} />
          </p>
        </div>
        <div className="card card-pad">
          <p className="eyebrow">Échéances ouvertes</p>
          <p className="display num mt-2 text-3xl">{deadlines.filter((d) => !d.done).length}</p>
          <p className="text-sm text-ink-mute">{deadlines.filter((d) => !d.done && daysUntil(d.due_date) <= 30).length} dans les 30 jours</p>
        </div>
        <div className="card card-pad">
          <p className="eyebrow">Coûts fixes (contrats)</p>
          <p className="mt-2">
            <Amount value={yearlyFixed / 12} className="display text-3xl" />
            <span className="text-sm text-ink-mute"> / mois</span>
          </p>
          <p className="text-sm text-ink-mute">
            soit <Amount value={yearlyFixed} /> par an
          </p>
        </div>
      </section>

      <nav className="mb-5 flex gap-1 overflow-x-auto rounded-xl border border-line bg-panel/60 p-1 text-sm">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/administratif?tab=${t.id}`}
            className={clsx("flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-center transition", tab === t.id ? "bg-panel-2 text-ink" : "text-ink-mute hover:text-ink-soft")}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "echeances" &&
        (deadlines.length ? (
          <div className="card divide-y divide-line/70">
            {deadlines.map((d) => {
              const days = daysUntil(d.due_date);
              const contract = d.contract_id ? contractById.get(d.contract_id) : null;
              return (
                <div key={d.id} className={clsx("flex items-center gap-4 px-5 py-3.5", d.done && "opacity-50")}>
                  <form action={toggleDeadline}>
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="done" value={String(!d.done)} />
                    <button
                      className={clsx("grid size-5 place-items-center rounded-md border transition", d.done ? "border-sage bg-sage text-[#08110d]" : "border-line-strong hover:border-sage")}
                      title={d.done ? "Rouvrir" : "Marquer comme fait"}
                    >
                      {d.done && "✓"}
                    </button>
                  </form>
                  <div className="min-w-0 flex-1">
                    <p className={clsx("text-sm", d.done && "line-through")}>{d.title}</p>
                    <p className="text-xs text-ink-mute">
                      {dateFr(d.due_date, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}
                      {contract && (
                        <>
                          {" · "}
                          <Link2 className="inline size-3" /> {contract.name}
                        </>
                      )}
                    </p>
                  </div>
                  {!d.done && (
                    <span className={clsx("chip num", days < 0 ? "border-coral/40 text-coral" : days <= 7 ? "border-gold/40 text-gold" : "")}>
                      {days < 0 ? `${-days} j de retard` : days === 0 ? "aujourd'hui" : `dans ${days} j`}
                    </span>
                  )}
                  {d.amount != null && <Amount value={Number(d.amount)} className="w-28 text-right text-sm" />}
                  <DeleteButton action={deleteDeadline} id={d.id} icon reveal />
                </div>
              );
            })}
          </div>
        ) : (
          <Empty title="Aucune échéance">Ajoute tes dates importantes : impôts, renouvellements, résiliations… Le copilote te préviendra à temps.</Empty>
        ))}

      {tab === "documents" &&
        (documents.length ? (
          <div className="card divide-y divide-line/70">
            {documents.map((d) => {
              const contract = d.contract_id ? contractById.get(d.contract_id) : null;
              return (
                <div key={d.id} className="group flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 md:flex-nowrap">
                  <span className="chip shrink-0">{DOC_KINDS[d.kind]}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{d.title}</p>
                    <p className="text-xs text-ink-mute">
                      {[d.issuer, d.issue_date && dateFr(d.issue_date), d.due_date && `échéance ${dateFr(d.due_date)}`, d.tax_year && `fiscal ${d.tax_year}`]
                        .filter(Boolean)
                        .join(" · ")}
                      {contract && (
                        <>
                          {" · "}
                          <Link href="/administratif?tab=contrats" className="hover:text-ink-soft">
                            <Link2 className="inline size-3" /> {contract.name}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                  {d.file_path && <OpenFile path={d.file_path} />}
                  {d.amount != null && <Amount value={Number(d.amount)} className="text-sm" />}
                  <form action={setDocumentStatus} className="flex">
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="status" value={d.status === "a_payer" ? "paye" : d.status === "paye" ? "archive" : "a_payer"} />
                    <button className={clsx("chip", STATUS[d.status].cls)} title="Changer le statut">
                      {STATUS[d.status].label}
                    </button>
                  </form>
                  <FormModal title="Modifier le document" action={saveDocument} encType="multipart/form-data" triggerClassName="text-xs text-ink-mute hover:text-ink" trigger="Modifier">
                    {documentForm(d)}
                  </FormModal>
                  <DeleteButton action={deleteDocument} id={d.id} reveal warning={d.file_path ? "Le PDF sera aussi effacé." : undefined} />
                </div>
              );
            })}
          </div>
        ) : (
          <Empty title="Aucun document">
            Ajoute tes factures, avis d&apos;impôts, polices d&apos;assurance… avec le PDF. Ils seront rangés et reliés à leurs contrats.
          </Empty>
        ))}

      {tab === "avantages" && <BenefitsTab benefits={benefits} accounts={accounts} />}

      {tab === "contrats" &&
        (contracts.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {contracts.map((c) => {
              const docs = documents.filter((d) => d.contract_id === c.id);
              const yearly = Number(c.amount ?? 0) * (FREQUENCY_PER_YEAR[c.frequency ?? "mensuel"] ?? 12);
              const noticeDate = c.end_date && c.notice_period_days ? new Date(new Date(c.end_date).getTime() - c.notice_period_days * 86_400_000).toISOString().slice(0, 10) : null;
              return (
                <div key={c.id} className="card card-pad flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="chip mb-2">{CONTRACT_KINDS[c.kind]}</span>
                      <p className="font-medium">{c.name}</p>
                      <p className="text-sm text-ink-mute">{c.provider ?? "—"}</p>
                    </div>
                    <div className="text-right">
                      <Amount value={c.amount != null ? Number(c.amount) : null} className="text-lg" />
                      <p className="text-xs text-ink-mute">{c.frequency}</p>
                    </div>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <dt className="text-ink-mute">Par an</dt>
                    <dd className="num text-right">{fmtNum(yearly)} CHF</dd>
                    {c.end_date && (
                      <>
                        <dt className="text-ink-mute">Échéance</dt>
                        <dd className="text-right">{dateFr(c.end_date)}</dd>
                      </>
                    )}
                    {noticeDate && (
                      <>
                        <dt className="text-ink-mute">Résilier avant</dt>
                        <dd className={clsx("text-right", daysUntil(noticeDate) <= 30 && "text-gold")}>{dateFr(noticeDate)}</dd>
                      </>
                    )}
                  </dl>
                  {c.notes && <p className="mt-3 text-xs text-ink-mute">{c.notes}</p>}
                  {docs.length > 0 && (
                    <div className="mt-3 border-t border-line pt-3">
                      {docs.slice(0, 3).map((d) => (
                        <p key={d.id} className="flex items-center gap-1.5 truncate text-xs text-ink-soft">
                          <Paperclip className="size-3" /> {d.title}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="mt-auto flex gap-3 pt-4 text-xs">
                    <FormModal title="Modifier le contrat" action={saveContract} triggerClassName="text-ink-mute hover:text-ink" trigger="Modifier">
                      {contractForm(c)}
                    </FormModal>
                    <form action={endContract}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="text-ink-mute hover:text-ink" title="Le contrat est fini : il sort de la liste mais reste en mémoire">
                        Terminer
                      </button>
                    </form>
                    <DeleteButton action={deleteContract} id={c.id} />
                    <Link
                      href={`/copilote?q=${encodeURIComponent(`Revois avec moi le contrat « ${c.name} »${c.provider ? ` (${c.provider})` : ""} : prix par rapport au marché suisse, couverture utile ou en doublon, conditions et délai de résiliation. Recommande garder, renégocier ou résilier, et prépare la lettre si besoin.`)}`}
                      className="ml-auto inline-flex items-center gap-1 text-sage hover:underline"
                    >
                      <Sparkles className="size-3.5" /> Revoir avec le copilote
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty title="Aucun contrat">Ajoute tes assurances (LAMal, ménage, RC…), abonnements, bail… Le copilote repérera les doublons et les dates de résiliation.</Empty>
        ))}
    </div>
  );
}
