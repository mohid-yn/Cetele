import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  batches,
  formatCompact,
  formatCount,
  goalPercent,
  GOAL_ADD_MAX,
  parseAddAmount,
  parseGoal,
} from "./branch-goal.ts";

describe("goalPercent", () => {
  it("never shows 100 before the target is reached", () => {
    assert.equal(goalPercent(999_999, 1_000_000), 99);
    assert.equal(goalPercent(1_000_000, 1_000_000), 100);
    assert.equal(goalPercent(1_200, 1_000), 100);
  });
  it("floors, so a little progress reads as a little", () => {
    assert.equal(goalPercent(0, 1_000), 0);
    assert.equal(goalPercent(9, 1_000), 0);
    assert.equal(goalPercent(10, 1_000), 1);
  });
  it("treats a non-positive target as nothing to reach", () => {
    assert.equal(goalPercent(5, 0), 0);
  });
});

describe("batches", () => {
  it("splits pending taps into the server's 1000 limit", () => {
    assert.deepEqual(batches(0), []);
    assert.deepEqual(batches(7), [7]);
    assert.deepEqual(batches(1000), [1000]);
    assert.deepEqual(batches(2501), [1000, 1000, 501]);
  });
  it("ignores negatives and fractions", () => {
    assert.deepEqual(batches(-3), []);
    assert.deepEqual(batches(2.9), [2]);
  });
});

describe("formatting", () => {
  it("writes the full figure with separators", () => {
    assert.equal(formatCount(1_000_000), "1,000,000");
  });
  it("compacts for tight spaces", () => {
    assert.equal(formatCompact(1_000_000), "1M");
    assert.equal(formatCompact(12_500), "12.5K");
  });
});

describe("parseGoal", () => {
  it("reads the RPC's JSON, numbers included", () => {
    const g = parseGoal({
      id: "x",
      code: "abcd2345",
      title: "Salawat",
      details: null,
      target: 1000000,
      deadline: null,
      closed: false,
      total: "12",
      people: 2,
      mine: 5,
      branch_name: "Melbourne",
      signed_in: true,
      can_manage: false,
    });
    assert.equal(g?.total, 12);
    assert.equal(g?.branchName, "Melbourne");
    assert.equal(g?.canManage, false);
  });
  it("is null for an unknown code", () => {
    assert.equal(parseGoal(null), null);
    assert.equal(parseGoal({}), null);
  });
});

describe("parseAddAmount", () => {
  it("reads whole numbers the way people type them", () => {
    assert.equal(parseAddAmount("33"), 33);
    assert.equal(parseAddAmount(" 1,000 "), 1000);
    assert.equal(parseAddAmount("2 500"), 2500);
  });
  it("refuses nothing, zero, fractions, negatives and words", () => {
    for (const t of ["", "0", "2.5", "-3", "abc", "1e3"])
      assert.equal(parseAddAmount(t), null, t);
  });
  it("caps one entry, so a slipped zero can't flood the shared total", () => {
    assert.equal(parseAddAmount(String(GOAL_ADD_MAX)), GOAL_ADD_MAX);
    assert.equal(parseAddAmount(String(GOAL_ADD_MAX + 1)), null);
  });
});
