"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, getToolName } from "ai";
import ReactMarkdown from "react-markdown";
import { ArrowUp, Sparkles, Square } from "lucide-react";

const TOOL_LABELS: Record<string, string> = {
  search_transactions: "Recherche dans tes transactions",
  remember: "Je retiens ça",
  update_profile: "Profil mis à jour",
  set_budget: "Budget mis à jour",
  add_deadline: "Échéance ajoutée",
  add_category_rule: "Règle de catégorie créée",
};

export function Chat({ enabled, starters }: { enabled: boolean; starters: string[] }) {
  const { messages, sendMessage, status, stop, error } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => {
    const handler = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (text) setInput(text);
    };
    window.addEventListener("copilot:ask", handler);
    return () => window.removeEventListener("copilot:ask", handler);
  }, []);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    sendMessage({ text });
    setInput("");
  };

  return (
    <section className="card flex h-[calc(100vh-14rem)] min-h-[520px] flex-col overflow-hidden">
      <div className="flex-1 space-y-5 overflow-y-auto p-5 md:p-6">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-sage/15">
              <Sparkles className="size-5 text-sage" />
            </span>
            <p className="display text-3xl">De quoi veux-tu parler ?</p>
            <p className="mt-2 max-w-md text-sm text-ink-mute">Je connais tes comptes, budgets, échéances et placements. Je peux chercher dans tes opérations, fixer des budgets ou ajouter des échéances.</p>
            {!enabled && (
              <p className="mt-4 rounded-xl border border-gold/30 bg-gold/5 px-4 py-2 text-sm text-gold">
                Ajoute la clé <code>ANTHROPIC_API_KEY</code> pour activer le copilote.
              </p>
            )}
            <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
              {starters.map((s) => (
                <button key={s} disabled={!enabled} onClick={() => send(s)} className="rounded-xl border border-line bg-bg-soft px-4 py-3 text-left text-sm text-ink-soft transition hover:border-sage/40 hover:text-ink disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex gap-3"}>
            {m.role !== "user" && (
              <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-lg bg-sage/15">
                <Sparkles className="size-3.5 text-sage" />
              </span>
            )}
            <div className={m.role === "user" ? "max-w-[80%] rounded-2xl rounded-br-md bg-panel-2 px-4 py-2.5 text-sm" : "min-w-0 max-w-[90%] text-sm leading-relaxed text-ink-soft"}>
              {m.parts.map((part, i) => {
                if (part.type === "text") {
                  return m.role === "user" ? (
                    <p key={i} className="whitespace-pre-wrap">
                      {part.text}
                    </p>
                  ) : (
                    <div key={i} className="prose-copilot">
                      <ReactMarkdown>{part.text}</ReactMarkdown>
                    </div>
                  );
                }
                if (isToolUIPart(part)) {
                  const name = getToolName(part);
                  const doneState = part.state === "output-available";
                  return (
                    <p key={i} className="my-1.5 inline-flex items-center gap-2 rounded-full border border-line bg-bg-soft px-3 py-1 text-xs text-ink-mute">
                      <span className={`size-1.5 rounded-full ${doneState ? "bg-sage" : "animate-pulse bg-gold"}`} />
                      {TOOL_LABELS[name] ?? name}
                    </p>
                  );
                }
                return null;
              })}
            </div>
          </div>
        ))}
        {status === "submitted" && (
          <div className="flex gap-3">
            <span className="grid size-7 place-items-center rounded-lg bg-sage/15">
              <Sparkles className="size-3.5 animate-pulse text-sage" />
            </span>
            <span className="text-sm text-ink-mute">Je regarde tes chiffres…</span>
          </div>
        )}
        {error && <p className="text-sm text-coral">Oups : {error.message}</p>}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-t border-line bg-bg-soft/60 p-3"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-panel px-3 py-2 focus-within:border-sage/50">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={1}
            disabled={!enabled}
            placeholder={enabled ? "Pose ta question… (Entrée pour envoyer)" : "Copilote non configuré"}
            className="max-h-40 flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-ink-mute"
          />
          {busy ? (
            <button type="button" onClick={() => stop()} className="grid size-8 place-items-center rounded-xl bg-panel-2 text-ink-soft" title="Arrêter">
              <Square className="size-3.5" />
            </button>
          ) : (
            <button disabled={!input.trim() || !enabled} className="grid size-8 place-items-center rounded-xl bg-sage text-[#08110d] disabled:opacity-40" title="Envoyer">
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
