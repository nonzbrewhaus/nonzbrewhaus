// Date/time display in the shop's timezone.
const TZ = "Africa/Cairo";

/** "YYYY-MM-DD" for today (or `offsetDays` from today) in Cairo. */
export function cairoDay(offsetDays = 0): string {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  return addDays(today, offsetDays);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The owner's night cut-off settings, as "HH:MM" or "HH:MM:SS" from the database. */
export type Cutoff = { night_cutoff_at: string; early_pickups_from: string };

/**
 * The morning ("YYYY-MM-DD") whose early pickups the night cut-off closes right now, or null outside
 * cut-off hours (e.g. 23:00–10:30 Cairo). Mirrors the filter in slot_availability().
 */
export function cutoffMorning(c: Cutoff, now = new Date()): string | null {
  const day = now.toLocaleDateString("en-CA", { timeZone: TZ });
  const hm = now.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (hm >= c.night_cutoff_at.slice(0, 5)) return addDays(day, 1);
  if (hm < c.early_pickups_from.slice(0, 5)) return day;
  return null;
}

/** "10:30:00" → "10:30 AM", "23:00" → "11 PM". */
export function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function cairoTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

export function cairoDateLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export function cairoDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
}
