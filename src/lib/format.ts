const chf = new Intl.NumberFormat("fr-CH", {
  style: "currency",
  currency: "CHF",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function money(value: number | null | undefined, currency = "CHF") {
  if (value == null || Number.isNaN(value)) return "–";
  if (currency === "CHF") return chf.format(value);
  return new Intl.NumberFormat("fr-CH", { style: "currency", currency }).format(value);
}

export function moneyShort(value: number) {
  const abs = Math.abs(value);
  if (abs >= 1000) {
    return `${value < 0 ? "−" : ""}${(abs / 1000).toLocaleString("fr-CH", { maximumFractionDigits: 1 })}k`;
  }
  return value.toLocaleString("fr-CH", { maximumFractionDigits: 0 });
}

export function dateFr(value: string | Date | null | undefined, opts?: Intl.DateTimeFormatOptions) {
  if (!value) return "–";
  const d = typeof value === "string" ? new Date(value + (value.length === 10 ? "T00:00:00" : "")) : value;
  return d.toLocaleDateString("fr-CH", opts ?? { day: "numeric", month: "short", year: "numeric" });
}

export function daysUntil(date: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(date + "T00:00:00");
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

export function isoDate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthStart(d = new Date()) {
  return isoDate(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("fr-CH", { month: "short" });
}

export const FREQUENCY_PER_YEAR: Record<string, number> = {
  mensuel: 12,
  trimestriel: 4,
  semestriel: 2,
  annuel: 1,
  unique: 0,
};

/** Format suisse déterministe (1'234.50), identique côté serveur et navigateur. */
export function fmtNum(value: number, decimals = 0) {
  const neg = value < 0;
  const [int, dec] = Math.abs(value).toFixed(decimals).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  return `${neg ? "−" : ""}${grouped}${dec ? "." + dec : ""}`;
}
