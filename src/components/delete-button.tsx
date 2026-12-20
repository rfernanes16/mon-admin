"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import clsx from "clsx";
import { Trash2 } from "lucide-react";

/**
 * Suppression en deux temps : un premier clic arme le bouton, le second confirme.
 * Pas de fenêtre du navigateur, et toujours visible sur mobile (pas besoin de survol).
 */
export function DeleteButton({
  action,
  id,
  label = "Supprimer",
  confirmLabel = "Confirmer",
  warning,
  icon = false,
  reveal = false,
  className,
}: {
  action: (fd: FormData) => Promise<void>;
  id: string;
  label?: ReactNode;
  confirmLabel?: string;
  /** Petit texte affiché pendant la confirmation (ex. « et ses 120 opérations ») */
  warning?: string;
  /** Icône corbeille seule */
  icon?: boolean;
  /** Sur grand écran, n'apparaît qu'au survol de la ligne (classe `group` sur le parent) */
  reveal?: boolean;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!armed || pending) return;
    const t = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(t);
  }, [armed, pending]);

  const confirm = () =>
    start(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("id", id);
      try {
        await action(fd);
        setArmed(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Suppression impossible");
      }
    });

  // Icône seule (lignes serrées) : le 2e clic sur la corbeille rouge confirme
  if (armed && icon) {
    return (
      <button
        type="button"
        disabled={pending}
        onClick={confirm}
        title={error ?? "Cliquer encore pour supprimer"}
        aria-label="Confirmer la suppression"
        className="grid size-7 place-items-center rounded-lg bg-coral/20 text-coral ring-1 ring-coral/50 transition hover:bg-coral/30 disabled:opacity-60"
      >
        <Trash2 className={clsx("size-3.5", pending && "animate-pulse")} />
      </button>
    );
  }

  if (armed) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-xs">
        {warning && <span className="text-ink-mute">{warning}</span>}
        <button
          type="button"
          disabled={pending}
          onClick={confirm}
          className="rounded-lg bg-coral/15 px-2.5 py-1 font-medium text-coral transition hover:bg-coral/25 disabled:opacity-60"
        >
          {pending ? "Suppression…" : confirmLabel}
        </button>
        {!pending && (
          <button type="button" onClick={() => setArmed(false)} className="text-ink-mute hover:text-ink">
            Annuler
          </button>
        )}
        {error && <span className="text-coral">{error}</span>}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setArmed(true)}
      title={typeof label === "string" ? label : "Supprimer"}
      aria-label={typeof label === "string" ? label : "Supprimer"}
      className={clsx(
        "text-ink-mute transition hover:text-coral focus-visible:opacity-100",
        icon ? "grid size-7 place-items-center rounded-lg hover:bg-coral/10" : "text-xs",
        reveal && "md:opacity-0 md:group-hover:opacity-100",
        className,
      )}
    >
      {icon ? <Trash2 className="size-3.5" /> : label}
    </button>
  );
}
