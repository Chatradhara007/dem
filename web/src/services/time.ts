// Small date helpers. All shared times carry an explicit IANA zone.

export const DEFAULT_ZONE = "Asia/Kolkata";

export function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_ZONE;
  } catch {
    return DEFAULT_ZONE;
  }
}

/** YYYY-MM-DD for "today" in the given zone. */
export function todayInZone(zone: string, base = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(base);
  return parts; // en-CA formats as YYYY-MM-DD
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** If the phrase names a weekday, return the next such date (YYYY-MM-DD) after today. Otherwise null. */
export function suggestDateFromPhrase(phrase: string, zone: string): string | null {
  const p = phrase.toLowerCase();
  const today = todayInZone(zone);
  const [y, m, d] = today.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  if (/\btomorrow\b/.test(p)) return addDays(base, 1);
  if (/\btoday\b/.test(p)) return today;
  const idx = WEEKDAYS.findIndex((w) => p.includes(w));
  if (idx < 0) return null;
  const diff = (idx - base.getUTCDay() + 7) % 7 || 7;
  return addDays(base, diff);
}

function addDays(base: Date, n: number): string {
  const d = new Date(base.getTime() + n * 86400000);
  return d.toISOString().slice(0, 10);
}

export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export function formatTime12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatDateTime(iso: string, zone?: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  });
}

export function newId(prefix: string): string {
  const uuid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${uuid}`;
}
