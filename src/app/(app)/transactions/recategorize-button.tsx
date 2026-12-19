"use client";

import { useState, useTransition } from "react";
import { Wand2 } from "lucide-react";
import { recategorizeAll } from "../actions";

export function RecategorizeButton({ count }: { count: number }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<number | null>(null);
  return (
    <button className="btn-ghost" disabled={pending} onClick={() => start(async () => setDone(await recategorizeAll()))}>
      <Wand2 className="size-4 text-gold" />
      {pending ? "Classement…" : done != null ? `${done} classée(s)` : `${count} à catégoriser`}
    </button>
  );
}
