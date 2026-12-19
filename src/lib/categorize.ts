import type { Category } from "./types";
import { ruleMatches } from "./clean";
export { merchantKey } from "./clean";

/** Frais bancaires, de carte et intérêts débiteurs (pas les intérêts reçus). */
export const FEE_PATTERN =
  /int[ée]r[êe]ts? d[ée]biteurs?|int[ée]r[êe]ts? (de |sur )?(retard|carte|cr[ée]dit)|sollzins|zinsbelastung|interest charge|finance charge|frais de tenue|prix forfait|forfait de compte|kontof[üu]hrung|cotisation annuelle|jahresgeb[üu]hr|annual fee|frais annuels?|frais de change|frais (de )?traitement|bearbeitungsgeb[üu]hr|auslandeinsatz|fremdw[äa]hrungsgeb|frais (sur )?(op[ée]ration|transaction)s? (en )?[ée]trang|fx fee|foreign (transaction )?fee|frais (de )?carte|kartengeb[üu]hr|frais de rappel|mahngeb[üu]hr|frais de retrait|bezugsgeb[üu]hr|atm fee|frais bancaires|bank (fee|charge)|geb[üu]hr|commission/i;

export type Rule = { pattern: string; category_id: string };

/** Mots-clés suisses courants → nom de catégorie par défaut */
const DEFAULT_KEYWORDS: [RegExp, string][] = [
  [FEE_PATTERN, "Frais bancaires & intérêts"],
  [/salaire|lohn|salary|payroll/i, "Salaire"],
  [/uber ?eats|smood|just ?eat|eat\.ch|take ?away|kebab|mcdonald|burger king|kfc|domino|dominos|five guys|subway|too good to go|wolt|döner|doner/i, "Take-away & livraison"],
  [/migros(?! ?(bank|do it|electronics))|coop|denner|aldi|lidl|manor food|spar|volg|farmy|landi|globus délicatesse|boulangerie|bäckerei|primeur|boucherie/i, "Courses maison"],
  [/restaurant|brasserie|bistro|caf[ée] |café de|cafe de|trattoria|pizzeria|sushi|starbucks|bar /i, "Restaurants"],
  [/coiff|barber|salon|sourcil|brow|esth[ée]ti|institut|manucure|nail|onglerie|spa |massage|cosm[ée]ti|sephora|marionnaud|douglas|lush/i, "Soins & beauté"],
  [/css|helsana|swica|sanitas|visana|groupe mutuel|concordia|kpt|sympany|assura|atupri|egk|ökk|okk|aquilana|pharma|pharmacie|apotheke|amavita|sun ?store|benu|m[ée]decin|medecin|dentist|dentaire|h[ôo]pital|clinique|laboratoire|physio|ost[ée]o|opticien|fielmann|visilab|medbase|santémed|santemed/i, "Santé & assurance maladie"],
  [/axa|allianz|helvetia|mobili[èe]re|generali|zurich ins|zurich versich|baloise|b[âa]loise|vaudoise|smile\.direct|smile direct|tcs|elvia|emmental vers|simpego|wefox/i, "Autres assurances"],
  [/microsoft|office ?365|m365|xbox|apple\.com|icloud|itunes|adobe|dropbox|github|openai|chatgpt|anthropic|claude\.ai|notion|1password|bitwarden|hostpoint|infomaniak|ovh|godaddy|gandi|canva|jetbrains|setapp|google ?(one|workspace|storage|cloud)|figma|zoom\.us|slack|proton/i, "IT & logiciels"],
  [/sbb|cff|ffs|tpg|tl lausanne|zvv|bls|uber(?! ?eats)|mobility|parking|shell|bp |avia|tamoil|socar|easyjet|swiss intl|publibike|bolt/i, "Transport"],
  [/swisscom|sunrise|salt|yallo|wingo|netflix|spotify|disney|youtube premium|amazon prime|serafe|billag|dazn|blue tv|teleboy|canal\+/i, "Télécom & abonnements"],
  [/loyer|miete|r[ée]gie|immobili|charges|romande energie|sig |ewz|services industriels|ikea/i, "Logement"],
  [/imp[ôo]t|steuer|administration fiscale|afc|estv|icc|ifd/i, "Impôts"],
  [/zalando|galaxus|digitec|manor|h&m|zara|fnac|interdiscount|media ?markt|amazon|aliexpress|temu|uniqlo|decathlon|ochsner/i, "Shopping"],
  [/booking\.com|airbnb|hotel|h[ôo]tel|ski|cinema|cin[ée]ma|path[ée]|ticketcorner|fitness|gym|basic-fit|migros fitness|holmes place/i, "Loisirs & voyages"],
  [/3a|pilier|viac|frankly|finpension|selma|truewealth|true wealth|swissquote|interactive brokers|degiro|yuh invest|neon invest/i, "Épargne & investissement"],
  [/top-?up|virement interne|transfer to|transfert|exchanged to|exchange to/i, "Virement interne"],
];

export function categorize(description: string, rules: Rule[], categories: Category[]): string | null {
  // Les règles de l'utilisateur priment, la plus longue d'abord
  const sorted = [...rules].sort((a, b) => b.pattern.length - a.pattern.length);
  for (const r of sorted) if (ruleMatches(r.pattern, description)) return r.category_id;
  for (const [re, name] of DEFAULT_KEYWORDS) {
    if (re.test(description)) {
      const c = categories.find((c) => c.name === name);
      if (c) return c.id;
    }
  }
  return null;
}
