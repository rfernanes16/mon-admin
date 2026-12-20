import type { Snapshot } from "./finance";
import type { Contract } from "./types";
import { detectRecurring, recurringKey } from "./forecast";
import { merchantKey } from "./clean";
import { FREQUENCY_PER_YEAR, isoDate } from "./format";

export type SubscriptionFlag = "doublon" | "hausse" | "non-suivi";

export type Subscription = {
  key: string;
  label: string;
  source: "contrat" | "releve";
  group: "abonnement" | "assurance" | "autre";
  monthly: number; // CHF, > 0
  yearly: number;
  nextDate: string | null;
  contract: Contract | null;
  noticeDate: string | null; // dernier jour pour résilier
  flags: SubscriptionFlag[];
};

// Familles de services : deux abonnements de la même famille sont probablement un doublon
const FAMILIES: [string, RegExp][] = [
  // Seulement des services à produit unique : Swisscom, Salt, Sunrise… vendent mobile, internet et TV
  ["video", /netflix|disney|amazon prime|prime video|dazn|teleboy|canal\+|youtube premium|apple tv/i],
  ["musique", /spotify|apple music|deezer|tidal/i],
  ["mobile", /yallo|wingo|lebara|m-budget mobile|aldi suisse mobile|coop mobile/i],
];
const SUBSCRIPTION_HINT = /abo|apple|google|microsoft|icloud|adobe|openai|claude|chatgpt|fitness|gym|journal|zeitung|serafe/i;

const family = (label: string) => FAMILIES.find(([, re]) => re.test(label))?.[0] ?? null;

/** Même règle que la projection : un mot du marchand en commun avec le fournisseur ou le nom du contrat. */
function matchesContract(key: string, c: Contract) {
  return [c.provider, c.name]
    .filter(Boolean)
    .map((x) => merchantKey(x!))
    .some((n) => n && (key.includes(n.split(" ")[0]) || n.includes(key.split(" ")[0])));
}

const addDays = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return isoDate(d);
};

function nextContractDate(c: Contract, today: string): string | null {
  const anchor = c.end_date ?? c.start_date;
  if (!anchor || !c.frequency || c.frequency === "unique") return null;
  const step = 12 / (FREQUENCY_PER_YEAR[c.frequency] ?? 12);
  const a = new Date(anchor + "T00:00:00");
  for (let k = -240; k <= 240; k++) {
    const d = isoDate(new Date(a.getFullYear(), a.getMonth() + k * step, a.getDate()));
    if (d > today) return d;
  }
  return null;
}

/** Abonnements, assurances et débits récurrents, du plus cher au moins cher. */
export function listSubscriptions(s: Snapshot): Subscription[] {
  const today = isoDate(new Date());
  const contracts = s.contracts.filter((c) => c.active && c.amount && c.frequency && c.frequency !== "unique");
  const out: Subscription[] = contracts.map((c) => {
    const yearly = Number(c.amount) * (FREQUENCY_PER_YEAR[c.frequency!] ?? 12);
    return {
      key: `contrat:${c.id}`,
      label: c.name,
      source: "contrat",
      group: c.kind === "assurance" ? "assurance" : c.kind === "abonnement" ? "abonnement" : "autre",
      monthly: yearly / 12,
      yearly,
      nextDate: nextContractDate(c, today),
      contract: c,
      noticeDate: c.end_date && c.notice_period_days != null ? addDays(c.end_date, -c.notice_period_days) : null,
      flags: [],
    };
  });

  // Débits par marchand (pour les hausses et les comptes multiples)
  const debits = new Map<string, { date: string; amount: number; account: string }[]>();
  for (const t of s.transactions) {
    if (t.amount >= 0) continue;
    const k = recurringKey(t.description);
    const list = debits.get(k) ?? [];
    list.push({ date: t.date, amount: -t.amount, account: t.account_id });
    debits.set(k, list);
  }

  for (const r of detectRecurring(s)) {
    if (r.amount >= 0) continue;
    const key = r.key.split("|")[0];
    if (contracts.some((c) => matchesContract(key, c))) continue;
    const monthly = -r.amount;
    const flags: SubscriptionFlag[] = ["non-suivi"];
    const hist = (debits.get(key) ?? []).sort((a, b) => a.date.localeCompare(b.date));
    // Hausse : total du dernier mois complet contre la moyenne des mois précédents (plusieurs factures par mois possibles)
    const currentMonth = today.slice(0, 7);
    const byMonth = new Map<string, number>();
    for (const x of hist) if (x.date.slice(0, 7) < currentMonth) byMonth.set(x.date.slice(0, 7), (byMonth.get(x.date.slice(0, 7)) ?? 0) + x.amount);
    const totals = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
    if (totals.length >= 2) {
      const last = totals[totals.length - 1];
      const prev = totals.slice(-4, -1);
      const avg = prev.reduce((t, v) => t + v, 0) / prev.length;
      if (last > avg * 1.05 && last - avg >= 1) flags.push("hausse");
    }
    const monthAgo = addDays(today, -45);
    if (new Set(hist.filter((x) => x.date >= monthAgo).map((x) => x.account)).size > 1) flags.push("doublon");
    const lastDay = (m: number) => new Date(new Date().getFullYear(), new Date().getMonth() + m + 1, 0).getDate();
    const now = new Date();
    let next = isoDate(new Date(now.getFullYear(), now.getMonth(), Math.min(r.day, lastDay(0))));
    if (next <= today) next = isoDate(new Date(now.getFullYear(), now.getMonth() + 1, Math.min(r.day, lastDay(1))));
    out.push({
      key: `releve:${key}`,
      label: r.label,
      source: "releve",
      group: family(r.label) || SUBSCRIPTION_HINT.test(r.label) ? "abonnement" : "autre",
      monthly,
      yearly: monthly * 12,
      nextDate: next,
      contract: null,
      noticeDate: null,
      flags,
    });
  }

  // Doublons : deux lignes de la même famille (ex. deux services de vidéo)
  const byFamily = new Map<string, Subscription[]>();
  for (const x of out) {
    const f = family(`${x.label} ${x.contract?.provider ?? ""}`);
    if (f) byFamily.set(f, [...(byFamily.get(f) ?? []), x]);
  }
  for (const list of byFamily.values()) if (list.length > 1) for (const x of list) if (!x.flags.includes("doublon")) x.flags.push("doublon");

  return out.sort((a, b) => b.monthly - a.monthly);
}
