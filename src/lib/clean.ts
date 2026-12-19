/**
 * Nettoyage des libellés bancaires (UBS surtout) : on retire le bruit
 * (« Paiement carte de débit », n° de carte, références…) pour garder le marchand.
 */

const NOISE: RegExp[] = [
  /paiement carte de d[ée]bit/gi,
  /achat carte de d[ée]bit/gi,
  /paiement par carte/gi,
  /card payment|debit card payment|kartenzahlung|zahlung debitkarte/gi,
  /ordre e-?banking|e-?banking order|e-?banking auftrag/gi,
  /ordre permanent|standing order|dauerauftrag/gi,
  /d[ée]bit lsv\+?|lsv\+? debit|lastschrift/gi,
  /e-?facture|ebill|e-?rechnung/gi,
  /paiement twint|twint payment|zahlung twint/gi,
  /virement (?:sepa|postal|bancaire)?/gi,
  /cr[ée]dit|gutschrift/gi,
  /n[°o]\.?\s*de transaction:?\s*[\w-]+/gi,
  /num[ée]ro de (?:carte|transaction|r[ée]f[ée]rence):?\s*[\w* -]+/gi,
  /transaction no\.?:?\s*[\w-]+/gi,
  /r[ée]f[ée]rence:?\s*[\w-]+/gi,
  /motif du paiement:?/gi,
  /\b\d{4}\s?\d{2}[X*]{2}\s?[X*]{4}\s?\d{4}\b/gi, // n° de carte masqué
  /\b[X*]{4,}\s?\d{4}\b/gi,
  /\b\d{2}\.\d{2}\.\d{2,4}\b/g, // dates
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/g, // heures
  /\bCH\d{2}[\d ]{10,}\b/gi, // IBAN
];

const STOP = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "et", "the", "of", "by", "sa", "ag", "gmbh", "sàrl", "sarl", "und", "der", "die"]);

/** Partie la plus parlante d'un libellé, pour l'affichage et les règles. */
export function cleanLabel(description: string): string {
  const parts = description
    .split(/[·;|]/)
    .map((p) => {
      let s = p;
      for (const re of NOISE) s = s.replace(re, " ");
      return s.replace(/\s{2,}/g, " ").replace(/^[\s,:-]+|[\s,:-]+$/g, "").trim();
    })
    .filter((p) => p.length >= 2 && /[a-zA-ZÀ-ÿ]{2}/.test(p));
  return parts[0] ?? description.trim();
}

/** Clé de marchand stable : « COOP-4569 LAUSANNE GARE » → « coop » ; « Migros Lausanne » → « migros lausanne ». */
export function merchantKey(description: string): string {
  return cleanLabel(description)
    .toLowerCase()
    .replace(/[-_/]?\d[\d\s]*/g, " ") // numéros de magasin
    .replace(/[^a-zà-ÿ&' ]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .split(" ")
    .filter((w, i, arr) => !STOP.has(w) || arr.length === 1)
    .slice(0, 2)
    .join(" ")
    .slice(0, 40);
}

/** Texte secondaire : ce qui reste du libellé une fois le marchand retiré. */
export function detailLabel(description: string): string | null {
  const main = cleanLabel(description);
  const rest = description
    .split(/[·;|]/)
    .map((p) => p.trim())
    .filter((p) => p && !p.includes(main))
    .join(" · ");
  return rest || null;
}

/** Une règle (motif) s'applique-t-elle à ce libellé ? */
export function ruleMatches(pattern: string, description: string): boolean {
  const p = pattern.toLowerCase().trim();
  if (!p) return false;
  const key = merchantKey(description);
  return key === p || key.startsWith(p + " ") || description.toLowerCase().includes(p);
}
