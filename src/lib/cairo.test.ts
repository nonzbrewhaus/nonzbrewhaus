import { test } from "node:test";
import assert from "node:assert/strict";
import { cutoffMorning } from "./cairo.ts";

// December: Cairo is UTC+2.
test("cutoffMorning: closed from 23:00 until 10:30 the next morning", () => {
  assert.equal(cutoffMorning(new Date("2026-12-01T20:59:00Z")), null); // 22:59
  assert.equal(cutoffMorning(new Date("2026-12-01T21:00:00Z")), "2026-12-02"); // 23:00
  assert.equal(cutoffMorning(new Date("2026-12-01T22:30:00Z")), "2026-12-02"); // 00:30, already the 2nd
  assert.equal(cutoffMorning(new Date("2026-12-02T06:00:00Z")), "2026-12-02"); // 08:00
  assert.equal(cutoffMorning(new Date("2026-12-02T08:29:00Z")), "2026-12-02"); // 10:29
  assert.equal(cutoffMorning(new Date("2026-12-02T08:30:00Z")), null); // 10:30
});
