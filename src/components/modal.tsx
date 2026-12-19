"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/** Bouton + fenêtre contenant un formulaire branché sur une server action. */
export function FormModal({
  trigger,
  title,
  action,
  children,
  triggerClassName = "btn-ghost",
  submitLabel = "Enregistrer",
  encType,
}: {
  trigger: ReactNode;
  title: string;
  action: (fd: FormData) => Promise<void>;
  children: ReactNode;
  triggerClassName?: string;
  submitLabel?: string;
  encType?: "multipart/form-data";
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <>
      <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
        {trigger}
      </button>
      {open &&
        createPortal(
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <form
            encType={encType}
            action={async (fd) => {
              setPending(true);
              setError(null);
              try {
                await action(fd);
                setOpen(false);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Erreur");
              } finally {
                setPending(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="card card-pad rise my-8 w-full max-w-lg space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="display text-2xl">{title}</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-ink-mute hover:text-ink" aria-label="Fermer">
                <X className="size-5" />
              </button>
            </div>
            {children}
            {error && <p className="text-sm text-coral">{error}</p>}
            <button className="btn-primary w-full" disabled={pending}>
              {pending ? "Enregistrement…" : submitLabel}
            </button>
          </form>
        </div>,
        document.body,
      )}
    </>
  );
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
    </div>
  );
}
