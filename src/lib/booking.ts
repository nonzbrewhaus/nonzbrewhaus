// Pure booking helpers shared by the customer pages (no React, no network) so they can be unit-tested.

/** `milk`: one of the "Milk of choice" options (pick one) rather than a regular add-on. */
export type Addon = { id: string; name: string; price: number; milk?: boolean };
/** Menu sections in display order (DB enum menu_category); `cup` colours the menu icon and the drop-in-basket cup. */
export const CATEGORIES = [
  { key: "coffee", title: "Coffee", cup: "#8A5A3B" },
  { key: "hot", title: "Hot", cup: "#8A5A3B" },
  { key: "matcha", title: "Matcha", cup: "#9CC08A" },
  { key: "other", title: "Sip Something Else", cup: "#E9A93A" },
  // Desserts and bakes by the piece: no sweetness/milk/add-ons, stock counted per piece (DB trigger).
  { key: "crumbs", title: "Bakes by Oh Crumbs", cup: "#C68B4E" },
] as const;
export type Category = (typeof CATEGORIES)[number]["key"];
export const SWEETNESS = ["Not sweet", "Balanced", "Give me sugar"] as const;
export type Sweetness = (typeof SWEETNESS)[number];
export const DEFAULT_SWEETNESS: Sweetness = "Balanced";
export type CartLine = {
  key: string;
  itemId: string;
  name: string;
  category: Category;
  price: number;
  addons: Addon[];
  qty: number;
  /** Missing on baskets saved before sweetness existed: means Balanced. */
  sweetness?: Sweetness;
  /** Per-drink note ("less ice"); applies to every drink on this line. */
  note?: string;
  /** Bakes: pieces left when added. The basket won't go past it (create_order re-checks). */
  max?: number;
};

export const MAX_LINE_QTY = 10;
// The database allows 120 per drink; the rest is room for the sweetness prefix (see lineNote).
export const MAX_NOTE = 100;

/** Balanced keeps the old key shape, so baskets saved before sweetness existed still stack. */
export function lineKey(itemId: string, addonIds: string[], sweetness: Sweetness = DEFAULT_SWEETNESS): string {
  const base = `${itemId}|${[...addonIds].sort().join(",")}`;
  return sweetness === DEFAULT_SWEETNESS ? base : `${base}|${sweetness}`;
}

/**
 * The per-drink note sent with the order: "Not sweet · less ice". Balanced is the standard recipe, so it's left out.
 * shortcut: sweetness travels inside the note text (no DB column), add an order_items.sweetness column if you want sweetness stats.
 */
export function lineNote(line: Pick<CartLine, "sweetness" | "note">): string {
  const s = line.sweetness && line.sweetness !== DEFAULT_SWEETNESS ? line.sweetness : "";
  return [s, (line.note ?? "").trim()].filter(Boolean).join(" · ");
}

export function unitPrice(line: Pick<CartLine, "price" | "addons">): number {
  return line.price + line.addons.reduce((s, a) => s + a.price, 0);
}

/** Basket total per menu section ({ coffee: 250, matcha: 190 }), for section-only promo codes. Mirrors create_order. */
export function categoryTotals(lines: CartLine[]): Partial<Record<Category, number>> {
  const out: Partial<Record<Category, number>> = {};
  for (const l of lines) out[l.category] = (out[l.category] ?? 0) + unitPrice(l) * l.qty;
  return out;
}

/**
 * Coffee + bake deal: every coffee (Coffee or Hot section, with its add-ons) paired with a bake gets pct% off the pair.
 * Cheapest coffees pair with cheapest bakes. Mirrors create_order (the server decides the real discount).
 */
export function bakeDealDiscount(lines: CartLine[], pct: number): number {
  const units = (cats: Category[]) =>
    lines.filter((l) => cats.includes(l.category)).flatMap((l) => Array<number>(l.qty).fill(unitPrice(l))).sort((a, b) => a - b);
  const coffees = units(["coffee", "hot"]);
  const bakes = units(["crumbs"]);
  const pairs = Math.min(coffees.length, bakes.length);
  let sum = 0;
  for (let i = 0; i < pairs; i++) sum += coffees[i] + bakes[i];
  return pct > 0 ? Math.round((sum * pct) / 100) : 0;
}

/** Bakes aren't drinks: only drinks use a slot's drink places. */
export function cartTotals(lines: CartLine[]) {
  return lines.reduce(
    (t, l) => {
      const bake = l.category === "crumbs";
      return {
        drinks: t.drinks + (bake ? 0 : l.qty),
        bakes: t.bakes + (bake ? l.qty : 0),
        items: t.items + l.qty,
        total: t.total + unitPrice(l) * l.qty,
      };
    },
    { drinks: 0, bakes: 0, items: 0, total: 0 },
  );
}

/** "2 drinks · 1 bake" */
export function countLabel({ drinks, bakes }: { drinks: number; bakes: number }): string {
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  return [drinks ? n(drinks, "drink") : "", bakes ? n(bakes, "bake") : ""].filter(Boolean).join(" · ") || "0 drinks";
}

/** Same drink with the same add-ons and sweetness stacks into one line. */
export function addLine(lines: CartLine[], line: Omit<CartLine, "key" | "qty">): CartLine[] {
  const key = lineKey(line.itemId, line.addons.map((a) => a.id), line.sweetness);
  const existing = lines.find((l) => l.key === key);
  const cap = Math.min(MAX_LINE_QTY, line.max ?? MAX_LINE_QTY);
  if (existing) return lines.map((l) => (l.key === key ? { ...l, max: line.max, qty: Math.min(l.qty + 1, cap) } : l));
  return cap < 1 ? lines : [...lines, { ...line, key, qty: 1 }];
}

export function removeOne(lines: CartLine[], key: string): CartLine[] {
  return setQty(lines, key, (lines.find((l) => l.key === key)?.qty ?? 0) - 1);
}

/** Sets a line's quantity (clamped to 0–10); 0 removes the line. */
export function setQty(lines: CartLine[], key: string, qty: number): CartLine[] {
  return lines
    .map((l) => (l.key === key ? { ...l, qty: Math.max(0, Math.min(MAX_LINE_QTY, l.max ?? MAX_LINE_QTY, Math.floor(qty))) } : l))
    .filter((l) => l.qty > 0);
}

export function removeLine(lines: CartLine[], key: string): CartLine[] {
  return lines.filter((l) => l.key !== key);
}

export function setNote(lines: CartLine[], key: string, note: string): CartLine[] {
  return lines.map((l) => (l.key === key ? { ...l, note: note.slice(0, MAX_NOTE) } : l));
}

/** Mirrors create_order's rule: Egyptian mobile → +201xxxxxxxxx, else null. */
export function normalizeEgPhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("0020")) d = d.slice(2);
  if (/^01[0125]\d{8}$/.test(d)) return `+2${d}`;
  if (/^201[0125]\d{8}$/.test(d)) return `+${d}`;
  return null;
}

function to12h(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return { text: m ? `${hour}:${String(m).padStart(2, "0")}` : String(hour), suffix };
}

/** "08:00:00","09:00:00" → "8 – 9 AM"; "11:30","12:00" → "11:30 AM – 12 PM". */
export function formatSlotTime(start: string, end: string): string {
  const a = to12h(start);
  const b = to12h(end);
  return a.suffix === b.suffix ? `${a.text} – ${b.text} ${b.suffix}` : `${a.text} ${a.suffix} – ${b.text} ${b.suffix}`;
}

/** "2026-11-26" relative to today ("2026-11-25") → "Tomorrow"; later days → "Fri 27". */
export function dayLabel(day: string, today: string): { label: string; sub: string } {
  const d = new Date(`${day}T00:00:00Z`);
  const t = new Date(`${today}T00:00:00Z`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  const weekday = d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  const sub = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return { label: diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : weekday, sub };
}

export const ORDER_ERRORS: Record<string, string> = {
  INVALID_NAME: "Please enter your name.",
  INVALID_PHONE: "Please enter a valid Egyptian mobile number, like 01xxxxxxxxx.",
  INVALID_NOTES: "Notes are too long (500 characters max).",
  INVALID_ITEMS: "Something's off with your basket. Please review it and try again.",
  ITEM_UNAVAILABLE: "One of your drinks isn't available right now. Please update your basket.",
  NOT_ENOUGH_STOCK: "We don't have that many Oh Crumbs treats left. Please lower the amount in your basket.",
  SLOT_UNAVAILABLE: "That pickup time isn't available anymore. Please pick another.",
  SLOT_FULL: "That pickup slot just filled up. Please pick another time.",
  TOO_MANY_PENDING: "You already have 2 orders waiting for payment. Please pay or wait for them to expire.",
  PROMO_INVALID: "That promo code isn't valid.",
  PROMO_EXPIRED: "That promo code has expired.",
  PROMO_MIN_ORDER: "Your order is below this promo code's minimum.",
  PROMO_USED_UP: "That promo code has been fully used.",
  PROMO_ALREADY_USED: "You've already used this promo code.",
  PROMO_NOT_APPLICABLE: "That promo code doesn't apply to the drinks in your basket.",
};
