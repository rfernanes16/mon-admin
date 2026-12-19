"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, X } from "lucide-react";
import type { Account, Category } from "@/lib/types";
import { addTransaction } from "../actions";

export function AddTransaction({ accounts, categories }: { accounts: Account[]; categories: Category[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  if (!accounts.length) return null;

  return (
    <>
      <button className="btn-ghost" onClick={() => setOpen(true)}>
        <Plus className="size-4" /> Saisir
      </button>
      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <form
            ref={ref}
            action={async (fd) => {
              await addTransaction(fd);
              ref.current?.reset();
              setOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="card card-pad rise w-full max-w-md space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="display text-2xl">Nouvelle opération</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-ink-mute hover:text-ink">
                <X className="size-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-bg-soft p-1 text-sm">
              <label className="cursor-pointer rounded-lg px-3 py-1.5 text-center has-[:checked]:bg-panel-2 has-[:checked]:text-coral">
                <input type="radio" name="direction" value="out" defaultChecked className="sr-only" /> Dépense
              </label>
              <label className="cursor-pointer rounded-lg px-3 py-1.5 text-center has-[:checked]:bg-panel-2 has-[:checked]:text-sage">
                <input type="radio" name="direction" value="in" className="sr-only" /> Entrée
              </label>
            </div>
            <div>
              <label className="label">Description</label>
              <input name="description" className="input" required placeholder="Ex. Pharmacie" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Montant (CHF)</label>
                <input name="amount" className="input num" inputMode="decimal" required placeholder="0.00" />
              </div>
              <div>
                <label className="label">Date</label>
                <input name="date" type="date" className="input" defaultValue={new Date().toISOString().slice(0, 10)} required />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Compte</label>
                <select name="account_id" className="input" required>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Catégorie</label>
                <select name="category_id" className="input">
                  <option value="">—</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button className="btn-primary w-full">Ajouter</button>
          </form>
        </div>,
        document.body,
      )}
    </>
  );
}
