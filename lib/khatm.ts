/**
 * Shared khatm links (D89, migration 0048).
 *
 * A CAMPAIGN holds one or more KHATMS of 30 juz each, and is reached by an
 * 8-character code at `/k/<code>`. Everything here is pure, so the unit suite
 * pins it without a database: the snapshot's shape, the figures the page shows,
 * and the guest-token store.
 *
 * The page's figures exist only on the client (the database stores claims, not
 * percentages), so `lib/khatm.test.ts` is their only check.
 */
import { z } from "zod";

export const JUZ_PER_KHATM = 30;
/** Matches the CHECK on `khatm_campaigns.code`. */
export const KHATM_CODE_RE = /^[a-z0-9]{8}$/;

/** The short line above a campaign's title. */
export const KHATM_EYEBROW = "Shared khatm";

const claimSchema = z.object({
  id: z.string(),
  juz: z.number().int().min(1).max(JUZ_PER_KHATM),
  name: z.string().nullable(),
  read: z.boolean(),
  mine: z.boolean(),
});

const khatmSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  claims: z.array(claimSchema),
});

const snapshotSchema = z.object({
  campaign: z.object({
    id: z.string(),
    code: z.string(),
    title: z.string(),
    dedication: z.string().nullable(),
    deadline: z.string().nullable(),
    closed: z.boolean(),
    is_owner: z.boolean(),
    created_by_name: z.string().nullable(),
  }),
  signed_in: z.boolean(),
  khatms: z.array(khatmSchema),
});

export type KhatmClaim = z.infer<typeof claimSchema>;
export type Khatm = z.infer<typeof khatmSchema>;
export type KhatmSnapshot = z.infer<typeof snapshotSchema>;

/** The RPC's jsonb, checked. Anything malformed reads as "not found". */
export function parseSnapshot(raw: unknown): KhatmSnapshot | null {
  if (raw == null) return null;
  const parsed = snapshotSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export type Tally = { total: number; claimed: number; read: number };

export function khatmTally(khatm: Khatm): Tally {
  return {
    total: JUZ_PER_KHATM,
    claimed: khatm.claims.length,
    read: khatm.claims.filter((c) => c.read).length,
  };
}

export function campaignTally(snapshot: KhatmSnapshot): Tally {
  return snapshot.khatms.reduce<Tally>(
    (acc, k) => {
      const t = khatmTally(k);
      return {
        total: acc.total + t.total,
        claimed: acc.claimed + t.claimed,
        read: acc.read + t.read,
      };
    },
    { total: 0, claimed: 0, read: 0 },
  );
}

/** Khatms where every juz has been read. */
export function completedKhatms(snapshot: KhatmSnapshot): number {
  return snapshot.khatms.filter((k) => khatmTally(k).read === JUZ_PER_KHATM)
    .length;
}

/** The 30 cells of a khatm, in order, each with its claim if there is one. */
export function juzCells(
  khatm: Khatm,
): { juz: number; claim: KhatmClaim | null }[] {
  const byJuz = new Map(khatm.claims.map((c) => [c.juz, c]));
  return Array.from({ length: JUZ_PER_KHATM }, (_, i) => ({
    juz: i + 1,
    claim: byJuz.get(i + 1) ?? null,
  }));
}

/**
 * Is this claim the viewer's? A member is told by the server (`mine`). A guest
 * has no account, so it is theirs if this browser holds its token.
 */
export function isMine(
  claim: KhatmClaim,
  tokens: Record<string, string>,
): boolean {
  return claim.mine || claim.id in tokens;
}

/**
 * "5 Dec" or "5 Dec 2027". The deadline is a calendar date with no time, so it
 * is read as one: parsing "2026-12-05" with `new Date()` makes it UTC midnight,
 * which is the 4th anywhere west of Greenwich.
 */
export function formatDeadline(iso: string, today = new Date()): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(y !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}

// ---------------------------------------------------------------------------
// The guest-token store. A guest's claims are theirs only while this browser
// remembers the token the server handed back, so it is kept per browser, keyed
// by claim id. Storage can be missing or throw (private mode, blocked site
// data), so every access is guarded and an empty store is a valid answer.
// ---------------------------------------------------------------------------

export const TOKENS_KEY = "cetele.khatm.tokens";
export const GUEST_NAME_KEY = "cetele.khatm.name";
/**
 * Tokens for juz this browser ALLOCATED to someone else (D93): same shape as
 * TOKENS_KEY, kept apart so an allocation never reads as "yours". They only
 * let this browser take the allocation back.
 */
export const ALLOCATED_KEY = "cetele.khatm.allocated";

type StorageLike = Pick<Storage, "getItem" | "setItem">;
/** campaign id -> claim id -> token. Namespaced by campaign so tidying one
 *  campaign's tokens can never forget another's. */
type TokenBook = Record<string, Record<string, string>>;

export function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readBook(store: StorageLike | null, key = TOKENS_KEY): TokenBook {
  try {
    const raw = store?.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const book: TokenBook = {};
    for (const [campaign, claims] of Object.entries(parsed)) {
      if (!isRecord(claims)) continue;
      book[campaign] = Object.fromEntries(
        Object.entries(claims).filter(
          (e): e is [string, string] => typeof e[1] === "string",
        ),
      );
    }
    return book;
  } catch {
    return {};
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** This campaign's guest tokens on this browser, by claim id. */
export function readTokens(
  campaignId: string,
  store: StorageLike | null = browserStorage(),
  key = TOKENS_KEY,
): Record<string, string> {
  return readBook(store, key)[campaignId] ?? {};
}

export function writeTokens(
  campaignId: string,
  tokens: Record<string, string>,
  store: StorageLike | null = browserStorage(),
  key = TOKENS_KEY,
): void {
  try {
    const book = readBook(store, key);
    if (Object.keys(tokens).length === 0) delete book[campaignId];
    else book[campaignId] = tokens;
    store?.setItem(key, JSON.stringify(book));
  } catch {
    // Not remembered on this browser. The claim still stands on the page.
  }
}

/** Forget tokens for claims that no longer exist (given back, freed). */
export function pruneTokens(
  tokens: Record<string, string>,
  snapshot: KhatmSnapshot,
): Record<string, string> {
  const live = new Set(
    snapshot.khatms.flatMap((k) => k.claims.map((c) => c.id)),
  );
  return Object.fromEntries(
    Object.entries(tokens).filter(([id]) => live.has(id)),
  );
}

// ---------------------------------------------------------------------------
// Owner tokens: a guest who STARTS a khatm runs it with this token, kept by
// code. A member runs theirs by account and never needs one.
// ---------------------------------------------------------------------------

export const OWNER_KEY = "cetele.khatm.owner";

function readStringMap(
  key: string,
  store: StorageLike | null,
): Record<string, string> {
  try {
    const raw = store?.getItem(key);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (e): e is [string, string] => typeof e[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

export function readOwnerToken(
  code: string,
  store: StorageLike | null = browserStorage(),
): string | null {
  return readStringMap(OWNER_KEY, store)[code] ?? null;
}

export function writeOwnerToken(
  code: string,
  token: string | null,
  store: StorageLike | null = browserStorage(),
): void {
  try {
    const map = readStringMap(OWNER_KEY, store);
    if (token) map[code] = token;
    else delete map[code];
    store?.setItem(OWNER_KEY, JSON.stringify(map));
  } catch {
    // Not remembered on this browser.
  }
}

// ---------------------------------------------------------------------------
// The device list: codes of khatms this browser started or claimed in, newest
// first. It is how a guest, who has no account, finds their khatms again.
// ---------------------------------------------------------------------------

export const DEVICE_KEY = "cetele.khatm.device";
export const DEVICE_MAX = 50;

export function readDeviceCodes(
  store: StorageLike | null = browserStorage(),
): string[] {
  try {
    const raw = store?.getItem(DEVICE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is string => typeof c === "string")
      .filter((c) => KHATM_CODE_RE.test(c))
      .slice(0, DEVICE_MAX);
  } catch {
    return [];
  }
}

/** Put `code` at the front, without duplicates, capped at DEVICE_MAX. */
export function rememberCode(codes: string[], code: string): string[] {
  return [code, ...codes.filter((c) => c !== code)].slice(0, DEVICE_MAX);
}

export function writeDeviceCodes(
  codes: string[],
  store: StorageLike | null = browserStorage(),
): void {
  try {
    store?.setItem(DEVICE_KEY, JSON.stringify(codes.slice(0, DEVICE_MAX)));
  } catch {
    // Not remembered on this browser.
  }
}

export function rememberOnDevice(
  code: string,
  store: StorageLike | null = browserStorage(),
): void {
  writeDeviceCodes(rememberCode(readDeviceCodes(store), code), store);
}

export function forgetOnDevice(
  code: string,
  store: StorageLike | null = browserStorage(),
): void {
  writeDeviceCodes(
    readDeviceCodes(store).filter((c) => c !== code),
    store,
  );
  writeOwnerToken(code, null, store);
}

// ---------------------------------------------------------------------------
// Today's khatm line (D89). Like the events card, it shows only when there is
// something to do, and is absent on most days rather than a permanent block.
// ---------------------------------------------------------------------------

export type MyKhatmRow = {
  code: string;
  title: string;
  closed: boolean;
  is_owner: boolean;
  khatm_count: number;
  juz_read: number;
  my_unread: number;
};

export type KhatmNudge =
  | { kind: "read"; code: string; title: string; unread: number }
  | {
      kind: "running";
      code: string;
      title: string;
      read: number;
      total: number;
    };

/**
 * What Today should say, or null. A juz I promised to read comes first: it is
 * the thing only I can do. Otherwise a khatm I started that is still open and
 * unfinished, so I can share it again. Rows arrive newest first, and the first
 * match wins.
 */
export function khatmNudge(rows: readonly MyKhatmRow[]): KhatmNudge | null {
  const toRead = rows.find((r) => r.my_unread > 0);
  if (toRead) {
    return {
      kind: "read",
      code: toRead.code,
      title: toRead.title,
      unread: toRead.my_unread,
    };
  }
  const running = rows.find(
    (r) =>
      r.is_owner && !r.closed && r.juz_read < r.khatm_count * JUZ_PER_KHATM,
  );
  if (running) {
    return {
      kind: "running",
      code: running.code,
      title: running.title,
      read: running.juz_read,
      total: running.khatm_count * JUZ_PER_KHATM,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// "Who's reading": a khatm's claims grouped by person, so everyone can see who
// holds what at a glance instead of tapping each juz. Grouped by the display
// name, so two people who share a name show as one row; the grid still tells
// their juz apart.
// ---------------------------------------------------------------------------

export type Reader = {
  name: string;
  juz: number[];
  read: number;
  mine: boolean;
};

export function readersOf(
  khatm: Khatm,
  tokens: Record<string, string> = {},
): Reader[] {
  const byName = new Map<string, Reader>();
  for (const c of [...khatm.claims].sort((a, b) => a.juz - b.juz)) {
    const name = c.name?.trim() || "Someone";
    const r = byName.get(name) ?? { name, juz: [], read: 0, mine: false };
    r.juz.push(c.juz);
    if (c.read) r.read += 1;
    if (isMine(c, tokens)) r.mine = true;
    byName.set(name, r);
  }
  // In the order of each person's first juz, so the list reads like the grid.
  return [...byName.values()];
}
