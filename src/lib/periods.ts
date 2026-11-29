// Report periods on Cairo calendar days ("YYYY-MM-DD"). weekStartsOn: 0 = Sunday … 6 = Saturday.

export type PeriodKey = "this_week" | "last_week" | "this_month" | "last_month" | "custom";
export type Range = { from: string; to: string };

const d = (s: string) => new Date(`${s}T12:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);

export function shift(day: string, n: number): string {
  const x = d(day);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((d(to).getTime() - d(from).getTime()) / 86_400_000) + 1;
}

export function periodRange(key: Exclude<PeriodKey, "custom">, today: string, weekStartsOn: number): Range {
  const t = d(today);
  if (key === "this_week" || key === "last_week") {
    const back = (t.getUTCDay() - weekStartsOn + 7) % 7;
    const start = shift(today, -back - (key === "last_week" ? 7 : 0));
    return { from: start, to: key === "this_week" ? today : shift(start, 6) };
  }
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth() - (key === "last_month" ? 1 : 0);
  const first = new Date(Date.UTC(y, m, 1, 12));
  const last = new Date(Date.UTC(y, m + 1, 0, 12));
  return { from: iso(first), to: key === "this_month" ? today : iso(last) };
}

/** The same number of days immediately before. */
export function previousRange(r: Range): Range {
  const len = daysBetween(r.from, r.to);
  return { from: shift(r.from, -len), to: shift(r.from, -1) };
}

/** % change, or null when there's nothing to compare against. */
export function change(now: number, before: number): number | null {
  if (!before) return null;
  return ((now - before) / Math.abs(before)) * 100;
}
