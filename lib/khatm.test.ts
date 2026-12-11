import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALLOCATED_KEY,
  campaignTally,
  completedKhatms,
  formatDeadline,
  isMine,
  juzCells,
  khatmNudge,
  readersOf,
  khatmTally,
  parseSnapshot,
  pruneTokens,
  readDeviceCodes,
  readOwnerToken,
  readTokens,
  rememberCode,
  rememberOnDevice,
  forgetOnDevice,
  writeOwnerToken,
  DEVICE_KEY,
  DEVICE_MAX,
  TOKENS_KEY,
  writeTokens,
  type KhatmSnapshot,
} from "./khatm.ts";

function claim(id: string, juz: number, read = false, mine = false) {
  return { id, juz, name: "Zara" as string | null, read, mine };
}

const snapshot: KhatmSnapshot = {
  campaign: {
    id: "camp",
    code: "abcd2345",
    title: "For Ahmed",
    dedication: null,
    deadline: null,
    closed: false,
    is_owner: false,
    created_by_name: "Aisha",
  },
  signed_in: false,
  khatms: [
    {
      id: "k1",
      number: 1,
      claims: [claim("a", 1, true), claim("b", 2), claim("c", 30, true, true)],
    },
    {
      id: "k2",
      number: 2,
      claims: Array.from({ length: 30 }, (_, i) =>
        claim(`full${i}`, i + 1, true),
      ),
    },
  ],
};

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
}

describe("parseSnapshot", () => {
  it("accepts the RPC's shape", () => {
    assert.deepEqual(parseSnapshot(snapshot), snapshot);
  });
  it("reads null as not found", () => {
    assert.equal(parseSnapshot(null), null);
  });
  it("refuses a malformed payload rather than rendering half of it", () => {
    assert.equal(
      parseSnapshot({ ...snapshot, campaign: { title: "x" } }),
      null,
    );
  });
  it("refuses a juz outside 1–30", () => {
    const bad = structuredClone(snapshot);
    bad.khatms[0].claims[0].juz = 31;
    assert.equal(parseSnapshot(bad), null);
  });
});

describe("tallies", () => {
  it("counts one khatm", () => {
    assert.deepEqual(khatmTally(snapshot.khatms[0]), {
      total: 30,
      claimed: 3,
      read: 2,
    });
  });
  it("adds up every khatm in the campaign", () => {
    assert.deepEqual(campaignTally(snapshot), {
      total: 60,
      claimed: 33,
      read: 32,
    });
  });
  it("counts a khatm complete only when all 30 are read", () => {
    assert.equal(completedKhatms(snapshot), 1);
  });
});

describe("juzCells", () => {
  it("lays out 30 cells in order with their claims", () => {
    const cells = juzCells(snapshot.khatms[0]);
    assert.equal(cells.length, 30);
    assert.equal(cells[0].claim?.id, "a");
    assert.equal(cells[2].claim, null);
    assert.equal(cells[29].juz, 30);
    assert.equal(cells[29].claim?.id, "c");
  });
});

describe("isMine", () => {
  it("trusts the server for a member", () => {
    assert.equal(isMine(claim("x", 1, false, true), {}), true);
  });
  it("knows a guest's claim by the token this browser holds", () => {
    assert.equal(isMine(claim("x", 1), { x: "tok" }), true);
    assert.equal(isMine(claim("y", 1), { x: "tok" }), false);
  });
});

describe("guest tokens", () => {
  it("keeps each campaign's tokens apart", () => {
    const store = memoryStore();
    writeTokens("one", { a: "1" }, store);
    writeTokens("two", { b: "2" }, store);
    assert.deepEqual(readTokens("one", store), { a: "1" });
    assert.deepEqual(readTokens("two", store), { b: "2" });
  });
  it("keeps allocation tokens apart from a person's own (D93)", () => {
    const store = memoryStore();
    writeTokens("one", { mine: "1" }, store);
    writeTokens("one", { theirs: "2" }, store, ALLOCATED_KEY);
    assert.deepEqual(readTokens("one", store), { mine: "1" });
    assert.deepEqual(readTokens("one", store, ALLOCATED_KEY), { theirs: "2" });
  });
  it("drops a campaign when it has no tokens left", () => {
    const store = memoryStore();
    writeTokens("one", { a: "1" }, store);
    writeTokens("one", {}, store);
    assert.deepEqual(JSON.parse(store.data[TOKENS_KEY]), {});
  });
  it("reads garbage as empty instead of throwing", () => {
    assert.deepEqual(
      readTokens("one", memoryStore({ [TOKENS_KEY]: "{not json" })),
      {},
    );
    assert.deepEqual(
      readTokens("one", memoryStore({ [TOKENS_KEY]: '{"one":{"a":5}}' })),
      {},
    );
  });
  it("survives storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    assert.deepEqual(readTokens("one", broken), {});
    assert.doesNotThrow(() => writeTokens("one", { a: "1" }, broken));
  });
  it("forgets tokens for claims that are gone", () => {
    assert.deepEqual(pruneTokens({ a: "1", gone: "2" }, snapshot), { a: "1" });
  });
});

describe("formatDeadline", () => {
  const today = new Date(2026, 10, 28);
  it("reads the date as a calendar date, not UTC midnight", () => {
    assert.equal(formatDeadline("2026-12-05", today), "5 Dec");
  });
  it("adds the year when it is not this year", () => {
    assert.equal(formatDeadline("2027-03-01", today), "1 Mar 2027");
  });
});

describe("owner tokens", () => {
  it("are kept by code and can be forgotten", () => {
    const store = memoryStore();
    writeOwnerToken("abcd2345", "tok", store);
    assert.equal(readOwnerToken("abcd2345", store), "tok");
    assert.equal(readOwnerToken("zzzz2345", store), null);
    writeOwnerToken("abcd2345", null, store);
    assert.equal(readOwnerToken("abcd2345", store), null);
  });
});

describe("device list", () => {
  it("puts the newest first without duplicates", () => {
    assert.deepEqual(rememberCode(["aaaa2222", "bbbb3333"], "bbbb3333"), [
      "bbbb3333",
      "aaaa2222",
    ]);
  });
  it("is capped", () => {
    const many = Array.from(
      { length: DEVICE_MAX },
      (_, i) => `c${String(i).padStart(7, "0")}`,
    );
    const next = rememberCode(many, "newcode2");
    assert.equal(next.length, DEVICE_MAX);
    assert.equal(next[0], "newcode2");
  });
  it("drops anything that is not a code", () => {
    const store = memoryStore({
      [DEVICE_KEY]: JSON.stringify(["abcd2345", "../evil", 7, "ABCD2345"]),
    });
    assert.deepEqual(readDeviceCodes(store), ["abcd2345"]);
  });
  it("forgetting a khatm also forgets its owner token", () => {
    const store = memoryStore();
    rememberOnDevice("abcd2345", store);
    writeOwnerToken("abcd2345", "tok", store);
    forgetOnDevice("abcd2345", store);
    assert.deepEqual(readDeviceCodes(store), []);
    assert.equal(readOwnerToken("abcd2345", store), null);
  });
});

describe("khatmNudge", () => {
  const row = (over: Partial<Parameters<typeof khatmNudge>[0][number]>) => ({
    code: "abcd2345",
    title: "For Ahmed",
    closed: false,
    is_owner: false,
    khatm_count: 1,
    juz_read: 0,
    my_unread: 0,
    ...over,
  });
  it("says nothing when there is nothing to do", () => {
    assert.equal(khatmNudge([]), null);
    assert.equal(khatmNudge([row({})]), null);
  });
  it("puts a juz I owe first, ahead of a khatm I run", () => {
    const n = khatmNudge([
      row({ code: "own00000", is_owner: true }),
      row({ code: "owe00000", my_unread: 2 }),
    ]);
    assert.deepEqual(n, {
      kind: "read",
      code: "owe00000",
      title: "For Ahmed",
      unread: 2,
    });
  });
  it("shows a khatm I started while it is open and unfinished", () => {
    assert.deepEqual(
      khatmNudge([row({ is_owner: true, khatm_count: 2, juz_read: 12 })]),
      {
        kind: "running",
        code: "abcd2345",
        title: "For Ahmed",
        read: 12,
        total: 60,
      },
    );
  });
  it("drops a khatm I started once it is closed or complete", () => {
    assert.equal(khatmNudge([row({ is_owner: true, closed: true })]), null);
    assert.equal(khatmNudge([row({ is_owner: true, juz_read: 30 })]), null);
  });
});

describe("readersOf", () => {
  const k = (claims: ReturnType<typeof claim>[]) => ({
    id: "k",
    number: 1,
    claims,
  });
  it("groups a person's juz in juz order, counting reads", () => {
    const readers = readersOf(
      k([
        { ...claim("c", 11), name: "Zara" },
        { ...claim("a", 1, true), name: "Zara" },
        { ...claim("b", 2, true), name: "Yusuf" },
      ]),
    );
    assert.deepEqual(readers, [
      { name: "Zara", juz: [1, 11], read: 1, mine: false },
      { name: "Yusuf", juz: [2], read: 1, mine: false },
    ]);
  });
  it("marks the viewer's own row, by account or by token", () => {
    const readers = readersOf(
      k([
        { ...claim("a", 1, false, true), name: "Me" },
        { ...claim("g", 2), name: "Guest" },
      ]),
      { g: "tok" },
    );
    assert.equal(readers[0].mine, true);
    assert.equal(readers[1].mine, true);
  });
  it("names a nameless claim 'Someone'", () => {
    assert.equal(
      readersOf(k([{ ...claim("a", 1), name: null }]))[0].name,
      "Someone",
    );
  });
  it("is empty for an untouched khatm", () => {
    assert.deepEqual(readersOf(k([])), []);
  });
});
