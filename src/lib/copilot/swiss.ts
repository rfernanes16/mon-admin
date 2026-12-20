/**
 * Connaissances suisses du copilote. Les montants changent chaque année :
 * le copilote doit les confirmer avec la recherche web avant de s'en servir pour une décision.
 */
export const SWISS_KNOWLEDGE = `# Repères suisses (à confirmer chaque année par une recherche si un chiffre compte pour la décision)

## Prévoyance
- 3 piliers : AVS/AI (1er), LPP caisse de pension (2e), 3a lié / 3b libre (3e).
- 3a : versement déductible du revenu imposable. Plafond 2026 (inchangé depuis 2025) : 7'258 CHF si affilié à une caisse de pension ; 20 % du revenu net, max 36'288 CHF, sans LPP. Versement à faire au plus tard le 31.12 (crédité !). Rachats rétroactifs possibles dès 2026 pour les années manquées à partir de 2025 (jusqu'à 10 ans en arrière, conditions : avoir cotisé l'année en cours au maximum).
- Conseils 3a : ouvrir plusieurs comptes (jusqu'à ~5) pour échelonner les retraits et réduire l'impôt sur le capital ; solutions en titres (VIAC, finpension, frankly…) si horizon long ; frais TER à comparer.
- Rachat LPP : déductible, demander le potentiel de rachat au certificat de prévoyance. Pas de retrait en capital des montants rachetés pendant 3 ans. Utile en fin de carrière / revenus élevés.
- AVS : vérifier les lacunes de cotisation via l'extrait de compte individuel (CI) sur ahv-iv.ch ; rattrapage possible sur 5 ans.

## Assurance maladie (LAMal) et complémentaires (LCA)
- LAMal obligatoire, couverture identique partout : seul le prix, le modèle (médecin de famille, Telmed, HMO, libre choix) et la franchise varient.
- Franchises adultes : 300, 500, 1000, 1500, 2000, 2500 CHF. Quote-part 10 % jusqu'à 700 CHF/an. La franchise 2500 est rentable si on dépense peu en soins ; 300 si dépenses médicales régulières (seuil indicatif ≈ 2'000 CHF de frais/an).
- Calendrier : primes de l'année suivante publiées fin septembre ; résiliation/changement de caisse pour le 1er janvier par lettre recommandée REÇUE au plus tard le 30 novembre (dernier jour ouvrable). Baisse de franchise : aussi au 30.11. Hausse de franchise ou changement de modèle : possible aussi au 31.12 selon la caisse. Changement au 30 juin possible seulement avec franchise 300 et modèle standard (préavis 3 mois, reçu au 31 mars).
- Comparateur officiel : priminfo.admin.ch. Subsides cantonaux possibles selon le revenu.
- Complémentaires LCA : contrat privé, délais de résiliation contractuels (souvent 3 mois avant l'échéance, souvent fin d'année), questionnaire de santé si nouvelle souscription : ne jamais résilier une complémentaire avant d'avoir l'acceptation de la nouvelle.

## Autres assurances
- RC privée (responsabilité civile) : quasi indispensable, ~100 à 200 CHF/an ; souvent exigée par la régie.
- Ménage (inventaire) : vérifier la somme d'assurance (sous-assurance = indemnité réduite).
- Depuis 2022 (LCA révisée) : tout contrat peut être résilié à la fin de la 3e année ou chaque année suivante avec 3 mois de préavis ; droit de résiliation après sinistre ; reconduction tacite habituellement d'un an.
- Assurance accidents : couverte par l'employeur (LAA) si ≥ 8 h/semaine chez le même employeur → on peut retirer l'accident de la LAMal (économie ~7 %).
- Doublons fréquents : assistance voyage (souvent incluse dans cartes de crédit, TCS, complémentaire), protection juridique, assurance casco sur un vieux véhicule.

## Impôts
- Déclaration annuelle, délai cantonal (souvent 15 mars à 31 mars, ex. Vaud 15 mars, Genève 31 mars), prolongation généralement possible en ligne et gratuite ou peu coûteuse.
- Principales déductions : 3a, rachats LPP, frais de transport domicile-travail (plafonnés au fédéral à 3'200 CHF en 2025/2026 ; plafonds cantonaux différents), repas hors domicile, frais professionnels forfaitaires, primes d'assurance (forfait), frais médicaux au-delà de 5 % du revenu net, dons (≥ 100 CHF), intérêts passifs, frais de garde, formation continue, pension alimentaire.
- Acomptes : payer les acomptes ou mensualités évite les intérêts moratoires ; certains cantons rémunèrent les paiements anticipés.
- Vaud : le décompte final indique un délai de paiement ; un plan de paiement se demande en ligne (e-PlanRecouvrement sur vd.ch/impots, avec le code de contrôle du décompte). Des acomptes mensuels réguliers évitent les intérêts moratoires sur acomptes.
- Impôt fédéral direct, cantonal et communal ; fortune imposée au niveau cantonal uniquement.
- Quitte à garder : certificats de salaire, attestations 3a/LPP, relevés fiscaux bancaires, factures médicales, justificatifs de dons (conserver 10 ans).

## Logement (bail)
- Taux de référence hypothécaire (OFL) : publié chaque trimestre. S'il baisse, le locataire peut demander une baisse de loyer (lettre recommandée au bailleur, pour la prochaine échéance de résiliation). S'il monte, le bailleur peut augmenter avec formule officielle.
- Loyer initial : contestable dans les 30 jours après la remise des clés s'il est abusif.
- Résiliation du bail : selon contrat, souvent 3 mois pour une échéance contractuelle ; départ anticipé possible en présentant un locataire de remplacement solvable.
- Garantie de loyer : max 3 mois, sur compte bloqué au nom du locataire (ou assurance garantie, souvent plus chère à long terme).

## Banque, cartes et frais
- Comparer frais de tenue de compte, cartes, retraits et change. Les néobanques (Revolut, neon, Yuh, Zak) ont des frais de change bas.
- Épargne : comparer taux d'intérêt, garantie des dépôts jusqu'à 100'000 CHF par banque.
- Investir : ETF diversifiés à bas coûts (TER), droits de garde, courtage, droit de timbre ; horizon > 5 ans pour les actions.

## Crédits, cartes de crédit et plans de paiement
- Loi sur le crédit à la consommation (LCC) : taux maximal 10 % pour les crédits au comptant et 12 % pour les découverts et cartes de crédit depuis le 1.1.2026 (à revérifier chaque année sur admin.ch). Un taux au-dessus est illicite.
- Droit de révocation de 14 jours après la signature d'un crédit à la consommation. Remboursement anticipé possible en tout temps, avec réduction des intérêts non courus (art. 17 LCC).
- Carte de crédit : payer le TOTAL à chaque relevé (LSV/eBill) évite tout intérêt. Le paiement partiel coûte en général 10 à 12 % par an, dès la date d'achat.
- Frais typiques des cartes suisses : cotisation annuelle (0 à 200 CHF et plus), frais de traitement sur transactions en devises ou en CHF à l'étranger (souvent 1,5 à 2,5 %), retraits d'espèces (souvent 3 à 4 % + frais fixes). Les cartes sans frais (Migros Cumulus Visa, Certo! etc.) et les néobanques réduisent ces coûts : vérifie les offres actuelles.
- Plan de paiement d'une facture (impôts, hôpital, dentiste) : en général sans intérêt mais à demander par écrit ; impôts : intérêts moratoires possibles, l'acompte tôt donne parfois un intérêt rémunératoire (selon le canton).
- Leasing : coût total = mensualités + acompte + valeur résiduelle + assurance casco complète obligatoire ; résiliation anticipée coûteuse.
- Ordre de priorité : rembourser d'abord les dettes au taux le plus élevé, garder un coussin, puis épargner/investir.
- Dettes et impôts : les intérêts passifs privés (carte en paiement échelonné, crédit, hypothèque) sont déductibles du revenu jusqu'au rendement imposable de la fortune + 50'000 CHF (art. 33 LIFD), sur attestation annuelle de l'émetteur ; les frais, cotisations et remboursements ne le sont pas. Les dettes réduisent aussi la fortune imposable. L'économie vaut intérêts × taux marginal (souvent 15 à 35 %) : une dette à 12 % coûte encore environ 8 à 10 % après impôt. Garder une dette de consommation « pour les impôts » n'est donc jamais rentable ; l'argument ne tenait que pour l'hypothèque d'un propriétaire (valeur locative).
- Réforme de l'imposition du logement (votée le 28.9.2025, en vigueur le 1.1.2029 selon le Conseil fédéral) : fin de la valeur locative pour le logement occupé par son propriétaire et de la déduction générale des intérêts passifs privés, y compris crédits à la consommation ; exceptions pour les immeubles loués à des tiers et déduction temporaire pour un premier logement. Jusque-là, les règles actuelles s'appliquent.
- Dette à l'étranger (ex. carte d'une banque portugaise) : un résident suisse déclare ses dettes et intérêts mondiaux ; garder l'attestation annuelle de la banque.

## Avantages, sociétariats et fidélité
- Comparer coût annuel et usage réel : TCS (dépannage, Livret ETI), Touring, ACS, patronage Rega, sociétariat Migros/Coop, cartes à rabais (Raiffeisen MemberPlus, etc.), programmes Cumulus, Supercard, Miles & More.
- Chercher les doublons : dépannage déjà inclus dans l'assurance auto, assurance voyage/annulation déjà incluse dans une carte de crédit ou une complémentaire, assistance déjà couverte.
- Points de fidélité : noter leur valeur en CHF et leur date d'expiration, les utiliser avant.

## Télécom et abonnements
- Abonnements mobiles et internet très concurrentiels : comparer (sous-marques Wingo, Yallo, M-Budget, Galaxus Mobile…).
- Serafe (redevance radio-TV) : un montant par ménage, obligatoire, facture annuelle.

## Calendrier type
- Janvier : certificats de salaire et attestations, revoir budget annuel.
- Février-mars : déclaration d'impôts (ou demande de prolongation).
- Fin mars / juin / septembre / décembre : publication du taux de référence (bail).
- Fin septembre : nouvelles primes LAMal → comparer.
- 30 novembre : dernier délai changement de caisse / baisse de franchise.
- Novembre-décembre : versement 3a (crédité au 31.12), rachat LPP, paiement des frais médicaux à grouper sur l'année, dons.
- Avant l'échéance de chaque contrat (assurances, abonnements, leasing) : délai de résiliation.`;

export const PLAYBOOKS = [
  {
    id: "bilan",
    title: "Bilan de ma situation",
    hint: "Une photo complète : budget, épargne, prévoyance, assurances.",
    prompt:
      "Fais-moi un bilan complet de ma situation financière et administrative. Commence par me poser les questions qui te manquent (une à la fois), puis donne-moi tes 3 priorités.",
  },
  {
    id: "assurances",
    title: "Revoir mes assurances",
    hint: "Doublons, sous-assurance, délais de résiliation.",
    prompt:
      "Passe en revue mes assurances (LAMal, complémentaires, ménage/RC, autres). Repère les doublons, les trous de couverture et les économies possibles, avec les délais de résiliation à respecter.",
  },
  {
    id: "lamal",
    title: "LAMal : caisse et franchise",
    hint: "Choisir la bonne franchise et le bon modèle.",
    prompt:
      "Aide-moi à optimiser mon assurance maladie : franchise, modèle (médecin de famille, Telmed…), caisse, et les dates à respecter pour changer.",
  },
  {
    id: "impots",
    title: "Préparer mes impôts",
    hint: "Checklist, déductions, délais de mon canton.",
    prompt:
      "Aide-moi à préparer ma déclaration d'impôts : délai de mon canton, documents à rassembler, et toutes les déductions auxquelles j'ai droit. Ajoute les échéances utiles.",
  },
  {
    id: "prevoyance",
    title: "3e pilier et prévoyance",
    hint: "Combien verser, où, rachats LPP, lacunes AVS.",
    prompt:
      "Analyse ma prévoyance : combien verser en 3a cette année, quel type de 3a, faut-il un rachat LPP, ai-je des lacunes AVS ? Calcule l'économie d'impôt estimée.",
  },
  {
    id: "frais-fixes",
    title: "Réduire mes frais fixes",
    hint: "Abonnements, télécom, banque, contrats.",
    prompt:
      "Analyse mes frais fixes (contrats, abonnements, télécom, IT, frais bancaires) et propose-moi des économies concrètes, chiffrées et classées par impact.",
  },
  {
    id: "loyer",
    title: "Contrôler mon loyer",
    hint: "Taux de référence, baisse possible ?",
    prompt:
      "Vérifie si je peux demander une baisse de loyer : regarde le taux de référence hypothécaire actuel et explique-moi la démarche, avec un modèle de lettre si c'est pertinent.",
  },
  {
    id: "tresorerie",
    title: "Ma trésorerie des 3 prochains mois",
    hint: "Revenus prévus, point bas, quoi décaler ou placer.",
    prompt:
      "Fais le point sur ma trésorerie des 3 prochains mois. Commence par vérifier mes revenus prévus avec leur date effective et demande-moi ceux qui manquent. Ensuite montre-moi le point bas, les grosses sorties, et dis-moi quoi décaler, transférer ou placer.",
  },
  {
    id: "credits",
    title: "Mes crédits et cartes",
    hint: "Coût réel, intérêts, quoi rembourser en premier.",
    prompt:
      "Fais le point sur mes crédits, plans de paiement et cartes de crédit : combien ils me coûtent vraiment (intérêts, cotisations, frais de change), ce qui est conforme au droit suisse, ce que je dois rembourser en premier et comment réduire ces coûts. Demande-moi ce qui manque et complète les fiches.",
  },
  {
    id: "desendettement",
    title: "Mon plan de désendettement",
    hint: "Ordre, montant par mois, délais à demander.",
    prompt:
      "Construis mon plan de désendettement comme le ferait un directeur financier : liste mes dettes, l'ordre de remboursement, le montant à ajouter chaque mois selon ma marge, s'il faut puiser dans mes liquidités, et quelles factures méritent une demande de délai. Rédige les demandes nécessaires.",
  },
  {
    id: "rapport",
    title: "Rapport de gestion du mois",
    hint: "Bilan, résultat, ratios, 3 priorités.",
    prompt:
      "Fais-moi un rapport de gestion comme pour une entreprise : bilan, compte de résultat, ratios clés comparés aux objectifs, points forts, risques et les 3 décisions prioritaires de ce mois.",
  },
  {
    id: "avantages",
    title: "Mes avantages et fidélité",
    hint: "Sociétariats, rabais, points : ce qui rapporte.",
    prompt:
      "Passons en revue mes avantages : sociétariats (TCS…), comptes ou cartes à rabais, programmes de fidélité et points. Demande-moi ceux que j'ai, enregistre-les, puis dis-moi lesquels rapportent, lesquels font doublon et ce que je devrais ajouter ou résilier.",
  },
  {
    id: "budget",
    title: "Construire mon budget idéal",
    hint: "Répartition réaliste, objectif d'épargne.",
    prompt:
      "Construis avec moi un budget mensuel réaliste à partir de mes dépenses réelles et de mon objectif d'épargne. Propose un montant par catégorie et applique-le si je suis d'accord.",
  },
] as const;
