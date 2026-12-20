import "server-only";

/** Valeur d'une unité de devise en CHF, utilisée si le cours du jour est indisponible. */
const FALLBACK: Record<string, number> = { CHF: 1, EUR: 0.93, USD: 0.8, GBP: 1.07 };
let cache: { at: number; rates: Record<string, number> } | null = null;

/**
 * Cours du jour (BCE, via Frankfurter) : combien vaut 1 unité de chaque devise en CHF.
 * Gardé 12 h en mémoire ; en cas de panne, on retombe sur le dernier cours connu ou une valeur par défaut.
 */
export async function chfRates(): Promise<Record<string, number>> {
  if (cache && Date.now() - cache.at < 12 * 3_600_000) return cache.rates;
  try {
    const res = await fetch("https://api.frankfurter.dev/v1/latest?base=CHF", { signal: AbortSignal.timeout(2500) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { rates?: Record<string, number> };
    const rates: Record<string, number> = { ...FALLBACK, CHF: 1 };
    for (const [code, perChf] of Object.entries(json.rates ?? {})) if (perChf > 0) rates[code] = 1 / perChf;
    cache = { at: Date.now(), rates };
    return rates;
  } catch {
    return cache?.rates ?? FALLBACK;
  }
}
