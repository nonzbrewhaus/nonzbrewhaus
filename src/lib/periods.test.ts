import { test } from "node:test";
import assert from "node:assert/strict";
import { change, daysBetween, periodRange, previousRange } from "./periods.ts";

// 2026-11-29 is a Sunday.
test("weeks start on the configured day (Saturday here)", () => {
  assert.deepEqual(periodRange("this_week", "2026-11-29", 6), { from: "2026-11-28", to: "2026-11-29" });
  assert.deepEqual(periodRange("last_week", "2026-11-29", 6), { from: "2026-11-21", to: "2026-11-27" });
  assert.deepEqual(periodRange("this_week", "2026-11-28", 6), { from: "2026-11-28", to: "2026-11-28" });
  assert.deepEqual(periodRange("this_week", "2026-11-29", 0), { from: "2026-11-29", to: "2026-11-29" });
});

test("months, including year boundary", () => {
  assert.deepEqual(periodRange("this_month", "2026-11-29", 6), { from: "2026-11-01", to: "2026-11-29" });
  assert.deepEqual(periodRange("last_month", "2026-11-29", 6), { from: "2026-10-01", to: "2026-10-31" });
  assert.deepEqual(periodRange("last_month", "2027-01-15", 6), { from: "2026-12-01", to: "2026-12-31" });
});

test("previous period has the same length; change %", () => {
  assert.deepEqual(previousRange({ from: "2026-11-01", to: "2026-11-29" }), { from: "2026-10-03", to: "2026-10-31" });
  assert.equal(daysBetween("2026-11-01", "2026-11-29"), 29);
  assert.equal(change(150, 100), 50);
  assert.equal(change(5, 0), null);
});
