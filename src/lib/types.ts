export type Account = {
  id: string;
  name: string;
  institution: string;
  kind: "courant" | "epargne" | "carte" | "investissement" | "3a" | "autre";
  currency: string;
  opening_balance: number;
  opening_date: string;
  color: string | null;
  archived: boolean;
  auto_transfer_day: number | null; // ordre permanent vers ce compte (enveloppe)
  auto_transfer_amount: number | null;
};

export type AccountBalance = {
  id: string;
  name: string;
  institution: string;
  kind: Account["kind"];
  currency: string;
  color: string | null;
  archived: boolean;
  balance: number;
  last_transaction: string | null;
  auto_transfer_day?: number | null; // ordre permanent vers ce compte (enveloppe)
  auto_transfer_amount?: number | null;
};

export type Category = {
  id: string;
  name: string;
  kind: "depense" | "revenu" | "transfert";
  color: string;
  icon: string | null;
  monthly_budget: number | null;
  account_id: string | null; // compte depuis lequel ce budget est payé (enveloppe)
  is_fixed?: boolean | null; // dépense fixe (prévue d'avance) ; vide = deviné d'après le nom
};

export type BudgetTransfer = {
  id: string;
  month: string; // AAAA-MM
  account_id: string;
  amount: number;
  done_at: string;
};

export type Transaction = {
  id: string;
  account_id: string;
  date: string;
  description: string;
  amount: number;
  currency: string;
  category_id: string | null;
  notes: string | null;
  source: "manuel" | "import";
};

export type Contract = {
  id: string;
  name: string;
  kind: "assurance" | "abonnement" | "bail" | "leasing" | "credit" | "autre";
  provider: string | null;
  amount: number | null;
  frequency: "mensuel" | "trimestriel" | "semestriel" | "annuel" | "unique" | null;
  start_date: string | null;
  end_date: string | null;
  notice_period_days: number | null;
  category_id: string | null;
  notes: string | null;
  active: boolean;
};

export type DocumentRow = {
  id: string;
  title: string;
  kind: "facture" | "impot" | "assurance" | "contrat" | "releve" | "fiche_salaire" | "autre";
  issuer: string | null;
  amount: number | null;
  issue_date: string | null;
  due_date: string | null;
  status: "a_payer" | "paye" | "archive" | "info";
  file_path: string | null;
  contract_id: string | null;
  transaction_id: string | null;
  tax_year: number | null;
  notes: string | null;
  created_at: string;
};

export type Deadline = {
  id: string;
  title: string;
  due_date: string;
  kind: "facture" | "impot" | "contrat" | "assurance" | "autre";
  amount: number | null;
  done: boolean;
  document_id: string | null;
  contract_id: string | null;
  notes: string | null;
};

export type ExpectedIncome = {
  id: string;
  label: string;
  amount: number;
  expected_date: string;
  recurrence: "unique" | "mensuel" | "trimestriel" | "annuel";
  until_date: string | null;
  account_id: string | null;
  certainty: "sur" | "probable" | "incertain";
  notes: string | null;
};

export type Investment = {
  id: string;
  name: string;
  kind: "action" | "etf" | "obligation" | "crypto" | "3a" | "immobilier" | "cash" | "autre";
  platform: string | null;
  quantity: number | null;
  cost_basis: number | null;
  current_value: number | null;
  currency: string;
  notes: string | null;
  updated_at: string;
};

export type Insight = {
  id: string;
  kind: "bilan" | "alerte" | "suggestion" | "question";
  severity: "info" | "attention" | "urgent";
  title: string;
  body: string | null;
  read_at: string | null;
  dismissed: boolean;
  created_at: string;
};

export type Profile = {
  user_id: string;
  display_name: string | null;
  currency: string;
  monthly_income: number | null;
  savings_rate_target: number | null;
  emergency_fund_months: number | null;
  risk_profile: "prudent" | "equilibre" | "dynamique" | null;
  goals: string | null;
  canton: string | null;
  birth_year: number | null;
  civil_status: "celibataire" | "marie" | "partenariat" | "divorce" | "veuf" | "concubinage" | null;
  children: number | null;
  employment: "salarie" | "independant" | "mixte" | "sans_activite" | "retraite" | null;
  lpp_affiliated: boolean | null;
  housing: "locataire" | "proprietaire" | "autre" | null;
  lamal_franchise: number | null;
  card_extra_monthly?: number | null; // plan des cartes : montant en plus chaque mois (migration 0007)
};

export type Debt = {
  id: string;
  name: string;
  kind: "plan_paiement" | "credit_prive" | "leasing" | "hypotheque" | "carte_credit" | "pret_personnel" | "autre";
  lender: string | null;
  account_id: string | null;
  document_id: string | null;
  original_amount: number | null;
  balance: number | null;
  interest_rate: number | null;
  installment: number | null;
  frequency: "mensuel" | "trimestriel" | "semestriel" | "annuel" | "unique" | null;
  next_due_date: string | null;
  end_date: string | null;
  installments_total: number | null;
  installments_paid: number;
  credit_limit: number | null;
  annual_fee: number | null;
  payment_mode: "total" | "partiel" | "minimum" | null;
  currency: string;
  min_payment_pct: number | null; // % du solde exigé chaque mois
  min_payment_floor: number | null; // minimum fixe
  active: boolean;
  notes: string | null;
};

export type ImportBatch = {
  id: string;
  account_id: string | null;
  file_name: string | null;
  source: string | null;
  rows_total: number | null;
  rows_inserted: number;
  date_from: string | null;
  date_to: string | null;
  created_at: string;
};

export type Benefit = {
  id: string;
  name: string;
  kind: "membre" | "compte_rabais" | "fidelite" | "cashback" | "assurance_incluse" | "autre";
  provider: string | null;
  perks: string | null;
  annual_cost: number | null;
  renewal_date: string | null;
  estimated_yearly_saving: number | null;
  points_balance: number | null;
  points_unit: string | null;
  chf_per_point: number | null;
  points_expiry: string | null;
  linked_account_id: string | null;
  member_number: string | null;
  active: boolean;
  notes: string | null;
};
