"use client";

import { useActionState, useState } from "react";
import { signIn, type AuthState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});
  const [mode, setMode] = useState<"login" | "signup">("login");

  return (
    <form action={action} className="card card-pad space-y-4">
      <input type="hidden" name="mode" value={mode} />
      <div>
        <label className="label" htmlFor="email">E-mail</label>
        <input className="input" id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div>
        <label className="label" htmlFor="password">Mot de passe</label>
        <input
          className="input"
          id="password"
          name="password"
          type="password"
          minLength={8}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
        />
      </div>
      {state.error && <p className="text-sm text-coral">{state.error}</p>}
      {state.info && <p className="text-sm text-sage">{state.info}</p>}
      <button className="btn-primary w-full" disabled={pending}>
        {pending ? "Un instant…" : mode === "login" ? "Se connecter" : "Créer mon compte"}
      </button>
      <button
        type="button"
        className="w-full text-center text-xs text-ink-mute hover:text-ink-soft"
        onClick={() => setMode(mode === "login" ? "signup" : "login")}
      >
        {mode === "login" ? "Première visite ? Créer le compte" : "J'ai déjà un compte"}
      </button>
    </form>
  );
}
