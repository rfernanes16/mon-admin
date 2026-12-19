import Papa from "papaparse";

export type ParsedRow = {
  date: string; // AAAA-MM-JJ
  description: string;
  amount: number; // négatif = sortie
  currency: string;
  balance: number | null;
  hash: string; // empreinte stable pour éviter les doublons
};

export type ParseResult = {
  bank: "UBS" | "Revolut" | "Inconnu";
  rows: ParsedRow[];
  skipped: number;
  warnings: string[];
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** "1'234.50", "1 234,50", "-50.00", "" → nombre */
export function parseAmount(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/[’'\s\u00a0]/g, "");
  if (!s) return null;
  // Format européen "1.234,50"
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** "05.01.2025", "2025-01-05", "2025-01-05 10:23:11", "05/01/2025" → "2025-01-05" */
export function parseDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

export function hashOf(parts: (string | number | null)[]) {
  // FNV-1a 32 bits, suffisant pour dédoublonner des lignes de relevé
  let h = 0x811c9dc5;
  const str = parts.join("|");
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0") + str.length.toString(16);
}

type Synonyms = Record<string, string[]>;

const REVOLUT: Synonyms = {
  type: ["type"],
  date: ["completeddate", "datedefin", "dateoperation", "startedd", "startedate", "startdate", "datededebut"],
  started: ["starteddate", "datededebut"],
  description: ["description"],
  amount: ["amount", "montant"],
  fee: ["fee", "frais"],
  currency: ["currency", "devise"],
  state: ["state", "etat", "statut"],
  balance: ["balance", "solde"],
};

const UBS: Synonyms = {
  date: [
    "datedetransaction", "tradedate", "abschlussdatum", "datadellatransazione",
    "datedecomptabilisation", "bookingdate", "buchungsdatum",
  ],
  booking: ["datedecomptabilisation", "bookingdate", "buchungsdatum", "datadicontabilizzazione"],
  currency: ["monnaie", "currency", "wahrung", "waehrung", "divisa", "ccy"],
  debit: ["debit", "belastung", "addebito"],
  credit: ["credit", "gutschrift", "accredito"],
  amount: ["sousmontant", "individualamount", "einzelbetrag", "importoparziale", "montant", "amount"],
  balance: ["solde", "balance", "saldo"],
  txno: ["ndetransaction", "transactionno", "transaktionsnr", "notransaction"],
  desc1: ["description1", "beschreibung1", "descrizione1"],
  desc2: ["description2", "beschreibung2", "descrizione2"],
  desc3: ["description3", "beschreibung3", "descrizione3"],
  desc: ["description", "beschreibung", "descrizione", "texte"],
};

function findCol(header: string[], keys: string[]): number {
  const h = header.map(norm);
  for (const k of keys) {
    const i = h.indexOf(k);
    if (i >= 0) return i;
  }
  for (const k of keys) {
    const i = h.findIndex((x) => x.startsWith(k));
    if (i >= 0) return i;
  }
  return -1;
}

function detectBank(text: string): ParseResult["bank"] {
  const head = norm(text.slice(0, 3000));
  if (head.includes("completeddate") || (head.includes("product") && head.includes("startedd")) ||
      (head.includes("produit") && head.includes("datededebut"))) return "Revolut";
  if (head.includes("datedetransaction") || head.includes("tradedate") || head.includes("abschlussdatum") ||
      head.includes("description1") || head.includes("beschreibung1") || head.includes("ubs") ||
      head.includes("numerodecompte") || head.includes("iban")) return "UBS";
  return "Inconnu";
}

function cleanDesc(...parts: (string | undefined)[]) {
  return parts
    .map((p) => (p ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter((p, i, arr) => arr.indexOf(p) === i)
    .join(" · ")
    .slice(0, 300);
}

function parseRevolut(rows: string[][], warnings: string[]): { rows: ParsedRow[]; skipped: number } {
  const header = rows[0];
  const c = Object.fromEntries(Object.entries(REVOLUT).map(([k, v]) => [k, findCol(header, v)]));
  const out: ParsedRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    if (r.length < 3) continue;
    const state = c.state >= 0 ? norm(r[c.state] ?? "") : "";
    if (state && !["completed", "termine", "effectue", "complete"].some((s) => state.startsWith(s))) {
      skipped++;
      continue;
    }
    const date = parseDate(r[c.date]) ?? parseDate(r[c.started]);
    const amount = parseAmount(r[c.amount]);
    const fee = parseAmount(c.fee >= 0 ? r[c.fee] : "0") ?? 0;
    if (!date || amount == null) {
      skipped++;
      continue;
    }
    const total = Math.round((amount - Math.abs(fee)) * 100) / 100;
    const description = cleanDesc(r[c.description]) || (r[c.type] ?? "Opération");
    const currency = (r[c.currency] || "CHF").trim().toUpperCase();
    const balance = c.balance >= 0 ? parseAmount(r[c.balance]) : null;
    out.push({
      date,
      description,
      amount: total,
      currency,
      balance,
      hash: hashOf(["rev", r[c.started] ?? date, description, total, currency, balance]),
    });
  }
  if (out.some((r) => r.currency !== out[0]?.currency)) {
    warnings.push("Le relevé Revolut contient plusieurs devises : importe-les dans des comptes séparés si besoin.");
  }
  return { rows: out, skipped };
}

function parseUbs(rows: string[][], warnings: string[]): { rows: ParsedRow[]; skipped: number } {
  // Les exports UBS commencent souvent par des lignes d'en-tête (compte, IBAN, période...)
  const headerIdx = rows.findIndex((r) => {
    const n = r.map(norm);
    return n.some((x) => UBS.date.includes(x)) && n.some((x) => UBS.debit.includes(x) || UBS.amount.includes(x));
  });
  if (headerIdx < 0) {
    warnings.push("Impossible de trouver la ligne d'en-tête du relevé UBS.");
    return { rows: [], skipped: rows.length };
  }
  const header = rows[headerIdx];
  const c = Object.fromEntries(Object.entries(UBS).map(([k, v]) => [k, findCol(header, v)]));
  const out: ParsedRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(headerIdx + 1)) {
    if (r.filter((x) => x && x.trim()).length < 3) continue;
    const date = parseDate(r[c.date]) ?? parseDate(r[c.booking]);
    const debit = c.debit >= 0 ? parseAmount(r[c.debit]) : null;
    const credit = c.credit >= 0 ? parseAmount(r[c.credit]) : null;
    let amount: number | null = null;
    if (debit != null || credit != null) amount = (credit ?? 0) - Math.abs(debit ?? 0);
    else if (c.amount >= 0) amount = parseAmount(r[c.amount]);
    if (!date || amount == null || amount === 0) {
      skipped++;
      continue;
    }
    const description =
      cleanDesc(r[c.desc1], r[c.desc2], r[c.desc3]) || cleanDesc(r[c.desc]) || "Opération UBS";
    const currency = ((c.currency >= 0 && r[c.currency]) || "CHF").trim().toUpperCase();
    const balance = c.balance >= 0 ? parseAmount(r[c.balance]) : null;
    amount = Math.round(amount * 100) / 100;
    out.push({
      date,
      description,
      amount,
      currency,
      balance,
      hash: hashOf(["ubs", c.txno >= 0 && r[c.txno] ? r[c.txno] : "", date, description, amount, balance]),
    });
  }
  return { rows: out, skipped };
}

/** Format générique : colonnes date / description / montant (ou débit/crédit). */
function parseGeneric(rows: string[][], warnings: string[]): { rows: ParsedRow[]; skipped: number } {
  const header = rows[0];
  const date = findCol(header, ["date", "datum", "bookingdate", "valuedate"]);
  const desc = findCol(header, ["description", "libelle", "text", "texte", "beschreibung", "details"]);
  const amountCol = findCol(header, ["amount", "montant", "betrag", "importo"]);
  const debit = findCol(header, UBS.debit);
  const credit = findCol(header, UBS.credit);
  if (date < 0 || (amountCol < 0 && debit < 0 && credit < 0)) {
    warnings.push("Format non reconnu : il faut au moins une colonne date et une colonne montant.");
    return { rows: [], skipped: rows.length - 1 };
  }
  const out: ParsedRow[] = [];
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const d = parseDate(r[date]);
    let amount: number | null =
      amountCol >= 0 ? parseAmount(r[amountCol]) : (parseAmount(r[credit]) ?? 0) - Math.abs(parseAmount(r[debit]) ?? 0);
    if (!d || amount == null) {
      skipped++;
      continue;
    }
    amount = Math.round(amount * 100) / 100;
    const description = cleanDesc(desc >= 0 ? r[desc] : "") || "Opération";
    out.push({ date: d, description, amount, currency: "CHF", balance: null, hash: hashOf(["gen", d, description, amount]) });
  }
  return { rows: out, skipped };
}

export function parseStatement(text: string): ParseResult {
  const clean = text.replace(/^\uFEFF/, "");
  const firstLines = clean.split(/\r?\n/).slice(0, 15).join("\n");
  const semi = (firstLines.match(/;/g) ?? []).length;
  const comma = (firstLines.match(/,/g) ?? []).length;
  const delimiter = semi > comma / 2 ? ";" : ",";
  const parsed = Papa.parse<string[]>(clean, { delimiter, skipEmptyLines: true });
  const rows = parsed.data.map((r) => r.map((x) => (x ?? "").trim()));
  const warnings: string[] = [];
  const bank = detectBank(clean);

  let result: { rows: ParsedRow[]; skipped: number };
  if (bank === "Revolut") result = parseRevolut(rows, warnings);
  else if (bank === "UBS") result = parseUbs(rows, warnings);
  else result = parseGeneric(rows, warnings);

  // Doublons internes au fichier (deux lignes strictement identiques) : on suffixe l'empreinte
  const seen = new Map<string, number>();
  for (const r of result.rows) {
    const n = seen.get(r.hash) ?? 0;
    seen.set(r.hash, n + 1);
    if (n > 0) r.hash = `${r.hash}-${n}`;
  }
  result.rows.sort((a, b) => a.date.localeCompare(b.date));
  return { bank, rows: result.rows, skipped: result.skipped, warnings };
}
