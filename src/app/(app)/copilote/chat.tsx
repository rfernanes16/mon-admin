"use client";

import { useEffect, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isToolUIPart, getToolName } from "ai";
import ReactMarkdown from "react-markdown";
import { ArrowUp, RotateCcw, Sparkles, Square } from "lucide-react";

const TOOL_LABELS: Record<string, string> = {
  search_transactions: "Recherche dans tes transactions",
  remember: "Je retiens ça",
  update_profile: "Profil mis à jour",
  set_budget: "Budget mis à jour",
  add_deadline: "Échéance ajoutée",
  add_category_rule: "Règle de catégorie créée",
  add_contract: "Contrat ajouté",
  add_expected_income: "Revenu prévu enregistré",
  add_debt: "Crédit ajouté",
  update_debt: "Crédit mis à jour",
  add_benefit: "Avantage ajouté",
  update_benefit: "Avantage mis à jour",
  remove_expected_income: "Revenu prévu supprimé",
  update_contract: "Contrat mis à jour",
  save_decision: "Décision enregistrée",
  web_search: "Recherche de sources officielles",
};

const STORAGE_KEY = "mon-admin:chat";

export function Chat({ enabled, starters, initialPrompt }: { enabled: boolean; starters: string[]; initialPrompt?: string }) {
  const { messages, sendMessage, status, stop, error, setMessages } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  // Conversation conservée dans le navigateur
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) setMessages(JSON.parse(saved));
    } catch {}
  }, [setMessages]);
  useEffect(() => {
    if (!restored.current || status === "streaming") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-60)));
    } catch {}
  }, [messages, status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  // Démarrage d'un parcours depuis un lien (?q=...)
  const autoSent = useRef(false);
  useEffect(() => {
    if (!initialPrompt || !enabled || autoSent.current) return;
    autoSent.current = true;
    sendMessage({ text: initialPrompt });
  }, [initialPrompt, enabled, sendMessage]);

  useEffect(() => {
    const handler = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (text) setInput(text);
    };
    const sender = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (text && enabled) sendMessage({ text });
    };
    window.addEventListener("copilot:ask", handler);
    window.addEventListener("copilot:send", sender);
    return () => {
      window.removeEventListener("copilot:ask", handler);
      window.removeEventListener("copilot:send", sender);
    };
  }, [enabled, sendMessage]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    sendMessage({ text });
    setInput("");
  };

  return (
    <section id="chat" className="card flex h-[calc(100vh-12rem)] min-h-[560px] flex-col overflow-hidden">
      {messages.length > 0 && (
        <div className="flex items-center justify-between border-b border-line px-5 py-2.5">
          <p className="eyebrow">Conversation</p>
          <button
            onClick={() => {
              stop();
              setMessages([]);
              localStorage.removeItem(STORAGE_KEY);
            }}
            className="flex items-center gap-1.5 text-xs text-ink-mute hover:text-ink"
          >
            <RotateCcw className="size-3.5" /> Nouvelle conversation
          </button>
        </div>
      )}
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
