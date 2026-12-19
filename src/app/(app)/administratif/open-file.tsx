"use client";

import { useTransition } from "react";
import { Paperclip } from "lucide-react";
import { getDocumentUrl } from "../actions";

export function OpenFile({ path }: { path: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      className="chip hover:border-sage/50 hover:text-sage"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const url = await getDocumentUrl(path);
          window.open(url, "_blank", "noopener");
        })
      }
    >
      <Paperclip className="size-3" /> {pending ? "…" : "Fichier"}
    </button>
  );
}
