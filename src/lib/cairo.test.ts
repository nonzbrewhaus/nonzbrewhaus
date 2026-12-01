import { test } from "node:test";
import assert from "node:assert/strict";
import { clock12, cutoffMorning } from "./cairo.ts";

const c = { night_cutoff_at: "23:00:00", early_pickups_from: "10:30:00" };

// December: Cairo is UTC+2.
test("cutoffMorning: closed from the cut-off until early_pickups_from the next morning", () => {
  assert.equal(cutoffMorning(c, new Date("2026-12-01T20:59:00Z")), null); // 22:59
  assert.equal(cutoffMorning(c, new Date("2026-12-01T21:00:00Z")), "2026-12-02"); // 23:00
  assert.equal(cutoffMorning(c, new Date("2026-12-01T22:30:00Z")), "2026-12-02"); // 00:30, already the 2nd
  assert.equal(cutoffMorning(c, new Date("2026-12-02T06:00:00Z")), "2026-12-02"); // 08:00
  assert.equal(cutoffMorning(c, new Date("2026-12-02T08:29:00Z")), "2026-12-02"); // 10:29
  assert.equal(cutoffMorning(c, new Date("2026-12-02T08:30:00Z")), null); // 10:30
});

test("cutoffMorning follows the owner's settings", () => {
  const early = { night_cutoff_at: "21:30", early_pickups_from: "09:00" };
  assert.equal(cutoffMorning(early, new Date("2026-12-01T19:30:00Z")), "2026-12-02"); // 21:30
  assert.equal(cutoffMorning(early, new Date("2026-12-02T06:59:00Z")), "2026-12-02"); // 08:59
  assert.equal(cutoffMorning(early, new Date("2026-12-02T07:00:00Z")), null); // 09:00
});

test("clock12", () => {
  assert.equal(clock12("23:00:00"), "11 PM");
  assert.equal(clock12("10:30"), "10:30 AM");
  assert.equal(clock12("00:15"), "12:15 AM");
  assert.equal(clock12("12:00"), "12 PM");
});
