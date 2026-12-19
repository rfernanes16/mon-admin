import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Investment } from "@/lib/types";
import { dateFr, fmtNum } from "@/lib/format";
import { Amount, Empty, PageHeader } from "@/components/ui";
import { Field, FormModal } from "@/components/modal";
import { ValueBars } from "@/components/charts";
import { deleteInvestment, saveInvestment } from "../actions";

export const metadata = { title: "Investissements" };

const KINDS: Record<Investment["kind"], { label: string; color: string }> = {
  etf: { label: "ETF / fonds", color: "#7dd3a8" },
  action: { label: "Actions", color: "#8ab4f8" },
  obligation: { label: "Obligations", color: "#b8a1f0" },
  "3a": { label: "3e pilier", color: "#e3c27a" },
  crypto: { label: "Crypto", color: "#f28b7d" },
  immobilier: { label: "Immobilier", color: "#f4a261" },
  cash: { label: "Liquidités", color: "#94a3b8" },
  autre: { label: "Autre", color: "#64748b" },
};

function InvestmentFields({ i }: { i?: Investment }) {
  return (
    <>
      {i && <input type="hidden" name="id" value={i.id} />}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nom" className="col-span-2">
          <input name="name" className="input" defaultValue={i?.name} placeholder="Ex. VT Vanguard, 3a VIAC" required />
        </Field>
        <Field label="Type">
          <select name="kind" className="input" defaultValue={i?.kind ?? "etf"}>
            {Object.entries(KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Plateforme">
          <input name="platform" className="input" defaultValue={i?.platform ?? ""} placeholder="Swissquote, VIAC…" />
        </Field>
        <Field label="Montant investi (CHF)">
          <input name="cost_basis" className="input num" inputMode="decimal" defaultValue={i?.cost_basis ?? ""} />
        </Field>
        <Field label="Valeur actuelle (CHF)">
          <input name="current_value" className="input num" inputMode="decimal" defaultValue={i?.current_value ?? ""} />
        </Field>
        <Field label="Quantité">
          <input name="quantity" className="input num" inputMode="decimal" defaultValue={i?.quantity ?? ""} />
        </Field>
      </div>
      <Field label="Notes">
        <textarea name="notes" className="input" rows={2} defaultValue={i?.notes ?? ""} />
      </Field>
    </>
  );
}

export default async function InvestmentsPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("investments").select("*").order("current_value", { ascending: false });
  const list = ((data ?? []) as Investment[]).map((i) => ({ ...i, current_value: Number(i.current_value ?? 0), cost_basis: Number(i.cost_basis ?? 0) }));
  const total = list.reduce((s, i) => s + i.current_value, 0);
  const cost = list.reduce((s, i) => s + i.cost_basis, 0);
  const perf = total - cost;

  const byKind = Object.entries(
    list.reduce<Record<string, number>>((acc, i) => ((acc[i.kind] = (acc[i.kind] ?? 0) + i.current_value), acc), {}),
  )
    .map(([k, v]) => ({ name: KINDS[k as Investment["kind"]].label, value: Math.round(v), color: KINDS[k as Investment["kind"]].color }))
    .sort((a, b) => b.value - a.value);

  return (
    <div>
      <PageHeader eyebrow="Patrimoine" title="Investissements">
        <FormModal
          title="Nouveau placement"
          action={saveInvestment}
          triggerClassName="btn-primary"
          trigger={
            <>
              <Plus className="size-4" /> Ajouter
            </>
          }
        >
          <InvestmentFields />
        </FormModal>
      </PageHeader>

      {list.length === 0 ? (
        <Empty title="Aucun placement">Ajoute tes ETF, actions, 3e pilier… Mets à jour la valeur de temps en temps : le copilote suivra l&apos;évolution et la répartition.</Empty>
      ) : (
        <>
          <section className="mb-6 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <div className="card card-pad">
              <p className="eyebrow">Valeur totale</p>
              <p className="display num mt-2 text-5xl">
                {fmtNum(total)}
                <span className="ml-2 text-xl text-ink-mute">CHF</span>
              </p>
              <p className="mt-3 text-sm">
                <Amount value={perf} sign className={perf >= 0 ? "text-sage" : "text-coral"} />
                <span className="ml-2 text-ink-mute">{cost > 0 ? `${perf >= 0 ? "+" : ""}${((perf / cost) * 100).toFixed(1)} % sur ${fmtNum(cost)} investis` : ""}</span>
              </p>
            </div>
            <div className="card card-pad">
              <p className="eyebrow mb-2">Répartition</p>
              <ValueBars data={byKind} />
            </div>
          </section>

          <div className="card divide-y divide-line/70">
            {list.map((i) => {
              const p = i.current_value - i.cost_basis;
              return (
                <div key={i.id} className="group flex flex-wrap items-center gap-4 px-5 py-4 md:flex-nowrap">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: KINDS[i.kind].color }} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">{i.name}</p>
                    <p className="text-xs text-ink-mute">
                      {KINDS[i.kind].label}
                      {i.platform && ` · ${i.platform}`} · maj {dateFr(i.updated_at.slice(0, 10))}
                    </p>
                  </div>
                  <div className="text-right">
                    <Amount value={i.current_value} />
                    {i.cost_basis > 0 && (
                      <p className={`num text-xs ${p >= 0 ? "text-sage" : "text-coral"}`}>
                        {p >= 0 ? "+" : ""}
                        {((p / i.cost_basis) * 100).toFixed(1)} %
                      </p>
                    )}
                  </div>
                  <span className="num w-14 text-right text-xs text-ink-mute">{total ? Math.round((i.current_value / total) * 100) : 0} %</span>
                  <FormModal title="Mettre à jour" action={saveInvestment} triggerClassName="text-xs text-ink-mute hover:text-ink" trigger="Mettre à jour">
                    <InvestmentFields i={i} />
                  </FormModal>
                  <form action={deleteInvestment}>
                    <input type="hidden" name="id" value={i.id} />
                    <button className="text-xs text-ink-mute opacity-0 hover:text-coral group-hover:opacity-100">Supprimer</button>
                  </form>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
