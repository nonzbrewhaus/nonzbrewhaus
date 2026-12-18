import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_NOTE, addLine, bakeDealDiscount, countLabel, cartTotals, categoryTotals, dayLabel, formatSlotTime, lineKey, lineNote, normalizeEgPhone, removeLine, removeOne, setNote, setQty, type CartLine } from "./booking.ts";

const latte = { itemId: "latte", name: "Iced Latte", category: "coffee" as const, price: 125 };
const oat = { id: "oat", name: "Oat Milk", price: 40 };
const foam = { id: "foam", name: "Cold Foam", price: 50 };

test("same drink + same add-ons stacks; add-on order doesn't matter", () => {
  let lines: CartLine[] = [];
  lines = addLine(lines, { ...latte, addons: [oat, foam] });
  lines = addLine(lines, { ...latte, addons: [foam, oat] });
  lines = addLine(lines, { ...latte, addons: [] });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].qty, 2);
  assert.equal(lineKey("latte", ["oat", "foam"]), lineKey("latte", ["foam", "oat"]));
});

test("totals include add-ons per drink", () => {
  let lines: CartLine[] = [];
  lines = addLine(lines, { ...latte, addons: [oat] });
  lines = addLine(lines, { ...latte, addons: [oat] });
  lines = addLine(lines, { ...latte, addons: [] });
  assert.deepEqual(cartTotals(lines), { drinks: 3, bakes: 0, items: 3, total: 165 * 2 + 125 });
});

test("removeOne drops the line at zero", () => {
  let lines = addLine([], { ...latte, addons: [] });
  lines = removeOne(lines, lines[0].key);
  assert.equal(lines.length, 0);
});

test("setQty clamps to 0–10 and removes at 0; removeLine; setNote keeps the line and trims length", () => {
  let lines = addLine([], { ...latte, addons: [] });
  const key = lines[0].key;
  lines = setQty(lines, key, 25);
  assert.equal(lines[0].qty, 10);
  lines = setNote(lines, key, "less ice " + "x".repeat(200));
  assert.equal(lines[0].note?.length, MAX_NOTE);
  assert.ok(lines[0].note?.startsWith("less ice"));
  lines = addLine(lines, { ...latte, addons: [] }); // stays at max, note kept
  assert.equal(lines[0].qty, 10);
  assert.ok(lines[0].note);
  assert.equal(setQty(lines, key, 0).length, 0);
  assert.equal(removeLine(lines, key).length, 0);
});

test("normalizeEgPhone matches the database rule", () => {
  assert.equal(normalizeEgPhone("0100 123 4567"), "+201001234567");
  assert.equal(normalizeEgPhone("+20 112 345 6789"), "+201123456789");
  assert.equal(normalizeEgPhone("00201551234567"), "+201551234567");
  assert.equal(normalizeEgPhone("0131234567"), null);
  assert.equal(normalizeEgPhone("12345"), null);
});

test("formatSlotTime", () => {
  assert.equal(formatSlotTime("08:00:00", "09:00:00"), "8 – 9 AM");
  assert.equal(formatSlotTime("11:00:00", "12:00:00"), "11 AM – 12 PM");
  assert.equal(formatSlotTime("08:30:00", "09:00:00"), "8:30 – 9 AM");
  assert.equal(formatSlotTime("21:30:00", "22:00:00"), "9:30 – 10 PM");
});

test("dayLabel", () => {
  assert.equal(dayLabel("2026-11-25", "2026-11-25").label, "Today");
  assert.equal(dayLabel("2026-11-26", "2026-11-25").label, "Tomorrow");
  assert.deepEqual(dayLabel("2026-11-27", "2026-11-25"), { label: "Fri", sub: "27 Nov" });
});

test("sweetness: separate lines per level; Balanced keeps the old key; note prefix", () => {
  let lines = addLine([], { ...latte, addons: [] });
  assert.equal(lines[0].key, lineKey("latte", [])); // old saved baskets still stack
  lines = addLine(lines, { ...latte, addons: [], sweetness: "Balanced" });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].qty, 2);
  lines = addLine(lines, { ...latte, addons: [], sweetness: "Not sweet" });
  assert.equal(lines.length, 2);

  assert.equal(lineNote({ sweetness: "Not sweet", note: " less ice " }), "Not sweet · less ice");
  assert.equal(lineNote({ sweetness: "Give me sugar" }), "Give me sugar");
  assert.equal(lineNote({ sweetness: "Balanced", note: "less ice" }), "less ice");
  assert.equal(lineNote({ note: "" }), "");
  // Longest prefix + longest note still fits the database's 120 per drink.
  assert.ok(lineNote({ sweetness: "Give me sugar", note: "x".repeat(MAX_NOTE) }).length <= 120);
});

test("categoryTotals: per-section totals include add-ons and quantity", () => {
  let lines = addLine([], { ...latte, addons: [] });
  lines = addLine(lines, { itemId: "matcha", name: "Iced Matcha", category: "matcha", price: 150, addons: [oat] });
  lines = setQty(lines, lines[0].key, 2);
  assert.deepEqual(categoryTotals(lines), { coffee: 250, matcha: 190 });
  assert.deepEqual(categoryTotals([]), {});
});

test("bakeDealDiscount: 10% off each coffee + bake pair, cheapest first, add-ons count", () => {
  const bake = { itemId: "velvet", name: "Oh So Velvet", category: "crumbs" as const, price: 75, addons: [] };
  const caramel = { itemId: "caramel", name: "Iced Salted Caramel Latte", category: "coffee" as const, price: 135, addons: [] };
  const matcha = { itemId: "matcha", name: "Iced Matcha", category: "matcha" as const, price: 150, addons: [] };
  assert.equal(bakeDealDiscount(addLine(addLine([], { ...latte, addons: [] }), bake), 10), 20); // (125 + 75) * 10%
  // 2 coffees + 1 bake: only the cheaper coffee pairs
  assert.equal(bakeDealDiscount(addLine(addLine(addLine([], { ...latte, addons: [] }), { ...caramel }), bake), 10), 20);
  // 2 oat lattes (165) + 2 bakes: two pairs
  let two = addLine(addLine([], { ...latte, addons: [oat] }), bake);
  two = setQty(setQty(two, two[0].key, 2), two[1].key, 2);
  assert.equal(bakeDealDiscount(two, 10), 48);
  assert.equal(bakeDealDiscount(addLine(addLine([], matcha), bake), 10), 0); // matcha isn't coffee
  assert.equal(bakeDealDiscount(addLine(addLine([], { ...latte, addons: [] }), bake), 0), 0); // deal off
});

test("bakes: not drinks, and capped at pieces left", () => {
  const cheese = { itemId: "cheese", name: "Say Cheese", category: "crumbs" as const, price: 60, addons: [], max: 1 };
  let lines = addLine(addLine([], { ...latte, addons: [] }), cheese);
  lines = addLine(lines, cheese); // only 1 left: stays 1
  assert.equal(lines[1].qty, 1);
  assert.equal(setQty(lines, lines[1].key, 3)[1].qty, 1);
  assert.equal(addLine([], { ...cheese, max: 0 }).length, 0);
  const t = cartTotals(lines);
  assert.deepEqual([t.drinks, t.bakes, t.items], [1, 1, 2]);
  assert.equal(countLabel(t), "1 drink · 1 bake");
  assert.equal(countLabel({ drinks: 0, bakes: 3 }), "3 bakes");
});
