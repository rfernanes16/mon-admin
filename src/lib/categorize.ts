import type { Category } from "./types";

export type Rule = { pattern: string; category_id: string };

/** Mots-clés suisses courants → nom de catégorie par défaut */
const DEFAULT_KEYWORDS: [RegExp, string][] = [
  [/salaire|lohn|salary|payroll/i, "Salaire"],
  [/migros|coop|denner|aldi|lidl|manor food|spar|volg|farmy/i, "Alimentation"],
  [/restaurant|cafe|café|starbucks|mcdonald|burger|pizza|uber ?eats|smood|just ?eat|eat\.ch/i, "Restaurants"],
  [/sbb|cff|ffs|tpg|tl lausanne|zvv|bls|uber(?! ?eats)|mobility|parking|shell|bp |avia|tamoil|socar|easyjet|swiss intl/i, "Transport"],
  [/swisscom|sunrise|salt|yallo|wingo|netflix|spotify|disney|apple\.com|google|youtube|amazon prime|serafe|billag/i, "Télécom & abonnements"],
  [/assura|axa|allianz|helvetia|mobilière|mobiliere|generali|zurich ins|baloise|css|helsana|swica|sanitas|visana|groupe mutuel|concordia|kpt|sympany/i, "Assurances"],
  [/pharma|pharmacie|apotheke|amavita|sun ?store|médecin|medecin|dentist|hôpital|hopital|clinique|laboratoire/i, "Santé"],
  [/loyer|miete|régie|regie|immobili|charges|romande energie|sig |ewz|services industriels/i, "Logement"],
  [/impôt|impot|steuer|administration fiscale|afc|estv|icc|ifd/i, "Impôts"],
  [/zalando|galaxus|digitec|ikea|manor|h&m|zara|fnac|interdiscount|media ?markt|amazon|aliexpress/i, "Shopping"],
  [/booking\.com|airbnb|hotel|hôtel|ski|cinema|cinéma|pathé|ticketcorner|fitness|gym/i, "Loisirs & voyages"],
  [/3a|pilier|viac|frankly|finpension|selma|truewealth|true wealth|swissquote|interactive brokers|degiro|yuh invest/i, "Épargne & investissement"],
  [/top-?up|virement interne|transfer to|transfert|exchanged to|exchange to/i, "Virement interne"],
];

export function categorize(description: string, rules: Rule[], categories: Category[]): string | null {
  const d = description.toLowerCase();
  // Les règles de l'utilisateur priment, la plus longue d'abord
  const sorted = [...rules].sort((a, b) => b.pattern.length - a.pattern.length);
  for (const r of sorted) if (d.includes(r.pattern.toLowerCase())) return r.category_id;
  for (const [re, name] of DEFAULT_KEYWORDS) {
    if (re.test(description)) {
      const c = categories.find((c) => c.name === name);
      if (c) return c.id;
    }
  }
  return null;
}

/** Extrait un « marchand » d'une description pour créer une règle (« Migros · Lausanne » → « migros ») */
export function merchantKey(description: string) {
  return description
    .split("·")[0]
    .replace(/\d{2,}[\w*]*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .slice(0, 40);
}
