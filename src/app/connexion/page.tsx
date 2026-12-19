import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export default function ConnexionPage() {
  return (
    <main className="grid min-h-screen place-items-center px-5">
      <div className="w-full max-w-sm rise">
        <div className="mb-10 text-center">
          <div className="mx-auto mb-5 grid size-12 place-items-center rounded-2xl border border-line bg-panel">
            <svg viewBox="0 0 64 64" className="size-7" aria-hidden>
              <path d="M16 44V22l16 12 16-12v22" fill="none" stroke="#7dd3a8" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="48" cy="16" r="4" fill="#e3c27a" />
            </svg>
          </div>
          <h1 className="display text-4xl">Mon Admin</h1>
          <p className="mt-2 text-sm text-ink-mute">Tes finances et ton administratif, avec un copilote.</p>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
