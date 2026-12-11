"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  Field,
  Input,
  ProgressBar,
} from "@/components/ui";
import {
  CheckIcon,
  LinkIcon,
  LockIcon,
  PlusIcon,
} from "@/components/app/icons";
import { InlineAlert } from "@/components/app/inline-alert";
import { Segmented } from "@/components/app/segmented";
import {
  ALLOCATED_KEY,
  KHATM_EYEBROW,
  GUEST_NAME_KEY,
  JUZ_PER_KHATM,
  browserStorage,
  campaignTally,
  completedKhatms,
  formatDeadline,
  isMine,
  juzCells,
  khatmTally,
  pruneTokens,
  readersOf,
  forgetOnDevice,
  readOwnerToken,
  readTokens,
  rememberOnDevice,
  writeTokens,
  type Khatm,
  type KhatmClaim,
  type KhatmSnapshot,
} from "@/lib/khatm";
import { cn } from "@/lib/utils";
import {
  addKhatm,
  allocateJuz,
  claimJuz,
  deleteCampaign,
  releaseJuz,
  removeKhatm,
  setCampaignClosed,
  setJuzRead,
} from "./actions";

type Selected = { khatm: Khatm; juz: number };

/**
 * The khatm page itself (D89). State is the snapshot the server last returned;
 * every action hands back a fresh one, which replaces it whole.
 */
export function KhatmClient({
  code,
  initial,
}: {
  code: string;
  initial: KhatmSnapshot;
}) {
  const [snapshot, setSnapshot] = React.useState(initial);
  const [tokens, setTokens] = React.useState<Record<string, string>>({});
  // Juz this browser gave to someone else (D93): only for taking them back.
  const [allocTokens, setAllocTokens] = React.useState<Record<string, string>>(
    {},
  );
  const [selected, setSelected] = React.useState<Selected | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [ownerToken, setOwnerToken] = React.useState<string | null>(null);
  const { campaign } = snapshot;
  // A member runs their khatm by account; a guest creator by the token this
  // browser was handed when they started it.
  const isOwner = campaign.is_owner || ownerToken !== null;

  // Guest tokens live in this browser only, so they are read after mount: the
  // server render cannot know them, and reading during render would mismatch.
  React.useEffect(() => {
    const stored = readTokens(campaign.id);
    const live = pruneTokens(stored, initial);
    if (Object.keys(live).length !== Object.keys(stored).length) {
      writeTokens(campaign.id, live);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read once after hydration
    setTokens(live);
    const storedAlloc = readTokens(campaign.id, undefined, ALLOCATED_KEY);
    const liveAlloc = pruneTokens(storedAlloc, initial);
    if (Object.keys(liveAlloc).length !== Object.keys(storedAlloc).length) {
      writeTokens(campaign.id, liveAlloc, undefined, ALLOCATED_KEY);
    }
    setAllocTokens(liveAlloc);
    setOwnerToken(readOwnerToken(code));
  }, [campaign.id, code, initial]);

  const apply = React.useCallback(
    (
      next: KhatmSnapshot | null,
      extraTokens?: Record<string, string>,
      extraAlloc?: Record<string, string>,
    ) => {
      if (!next) return;
      setSnapshot(next);
      setTokens((prev) => {
        const merged = pruneTokens({ ...prev, ...extraTokens }, next);
        writeTokens(next.campaign.id, merged);
        return merged;
      });
      setAllocTokens((prev) => {
        const merged = pruneTokens({ ...prev, ...extraAlloc }, next);
        writeTokens(next.campaign.id, merged, undefined, ALLOCATED_KEY);
        return merged;
      });
    },
    [],
  );

  /** Run one write. Returns whether it succeeded. */
  const act = async (
    fn: () => Promise<{ error: string | null; snapshot: KhatmSnapshot | null }>,
    extra?: (res: Awaited<ReturnType<typeof fn>>) => Record<string, string>,
    extraAlloc?: (
      res: Awaited<ReturnType<typeof fn>>,
    ) => Record<string, string>,
  ) => {
    setPending(true);
    setError(null);
    try {
      const res = await fn();
      apply(
        res.snapshot,
        res.error ? undefined : extra?.(res),
        res.error ? undefined : extraAlloc?.(res),
      );
      if (res.error) {
        setError(res.error);
        return false;
      }
      return true;
    } catch {
      setError("Something went wrong. Check your connection and try again.");
      return false;
    } finally {
      setPending(false);
    }
  };

  const tally = campaignTally(snapshot);
  const complete = completedKhatms(snapshot);
  const mine = snapshot.khatms.flatMap((k) =>
    k.claims
      .filter((c) => isMine(c, tokens))
      .map((c) => ({ khatm: k, claim: c })),
  );

  return (
    // Phone: one column in reading order (details, the juz, then Manage).
    // Laptop and up: details and Manage on the left, the juz filling the right,
    // so a wide screen is used instead of a narrow strip down the middle.
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-10 lg:gap-y-6 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-1">
        {/* Who it's for */}
        <header className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-primary">{KHATM_EYEBROW}</p>
          <h1 className="font-display text-3xl leading-tight font-bold text-balance text-foreground lg:text-4xl">
            {campaign.title}
          </h1>
          {campaign.dedication && (
            <p className="text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
              {campaign.dedication}
            </p>
          )}
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {campaign.created_by_name && (
              <span>Started by {campaign.created_by_name}</span>
            )}
            {campaign.deadline && (
              <>
                <span aria-hidden>·</span>
                <span>
                  Aim to finish by {formatDeadline(campaign.deadline)}
                </span>
              </>
            )}
            {campaign.closed && (
              <Badge variant="neutral" className="gap-1">
                <LockIcon aria-hidden className="size-3" /> Closed
              </Badge>
            )}
          </p>
        </header>

        {/* Where it stands */}
        <Card padding="md" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm text-foreground">
              <span className="font-display text-2xl font-bold tabular-nums">
                {tally.read}
              </span>{" "}
              <span className="text-muted-foreground">
                of {tally.total} juz read
              </span>
            </p>
            <ShareButton title={campaign.title} />
          </div>
          <ProgressBar
            value={tally.read}
            max={tally.total}
            tone={tally.read === tally.total ? "success" : "primary"}
          />
          <p className="text-xs text-muted-foreground tabular-nums">
            {tally.total - tally.claimed} open · {tally.claimed} claimed
            {snapshot.khatms.length > 1 &&
              ` · ${complete} of ${snapshot.khatms.length} khatms complete`}
          </p>
        </Card>

        {error && !selected && <InlineAlert>{error}</InlineAlert>}

        {/* What I promised to read */}
        {mine.length > 0 && (
          <section aria-labelledby="mine-heading">
            <h2
              id="mine-heading"
              className="mb-2 text-sm font-semibold text-foreground"
            >
              Your juz
            </h2>
            <Card className="divide-y divide-border overflow-hidden">
              {mine.map(({ khatm, claim }) => (
                <div
                  key={claim.id}
                  className="flex min-h-14 items-center gap-3 px-4 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">
                      Juz {claim.juz}
                    </span>
                    {snapshot.khatms.length > 1 && (
                      <span className="block text-xs text-muted-foreground">
                        Khatm {khatm.number}
                      </span>
                    )}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={`Give back juz ${claim.juz}`}
                    onClick={() =>
                      act(() =>
                        releaseJuz(
                          code,
                          claim.id,
                          tokens[claim.id] ?? null,
                          ownerToken,
                        ),
                      )
                    }
                  >
                    Give back
                  </Button>
                  <Button
                    size="sm"
                    variant={claim.read ? "tonal" : "primary"}
                    disabled={pending}
                    leadingIcon={
                      claim.read ? (
                        <CheckIcon aria-hidden className="size-4" />
                      ) : undefined
                    }
                    aria-pressed={claim.read}
                    onClick={() =>
                      act(() =>
                        setJuzRead(
                          code,
                          claim.id,
                          !claim.read,
                          tokens[claim.id] ?? null,
                        ),
                      )
                    }
                  >
                    {claim.read ? "Read" : "Mark read"}
                  </Button>
                </div>
              ))}
            </Card>
            {!snapshot.signed_in && (
              <p className="mt-2 text-xs text-muted-foreground">
                Your juz are remembered on this device only. To keep them across
                devices,{" "}
                <Link
                  href={`/?next=${encodeURIComponent(`/k/${code}`)}`}
                  className="font-medium text-primary underline underline-offset-2"
                >
                  sign in to Cetele
                </Link>{" "}
                before you claim.
              </p>
            )}
          </section>
        )}
      </div>

      {/* The khatms. Side by side once there is room for two. */}
      <div className="flex flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <Legend />
        <div
          className={cn(
            "grid gap-6",
            snapshot.khatms.length > 1 && "2xl:grid-cols-2",
          )}
        >
          {snapshot.khatms.map((k) => (
            <KhatmCard
              key={k.id}
              khatm={k}
              showNumber={snapshot.khatms.length > 1}
              closed={campaign.closed}
              tokens={tokens}
              onSelect={(juz) => {
                setError(null);
                setSelected({ khatm: k, juz });
              }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:col-start-1 lg:row-start-2">
        {isOwner && (
          <OwnerTools
            code={code}
            ownerToken={ownerToken}
            snapshot={snapshot}
            pending={pending}
            act={act}
            onError={setError}
          />
        )}

        {!snapshot.signed_in && (
          <p className="text-center text-xs text-muted-foreground">
            Made with Cetele, a group dhikr tracker.{" "}
            <Link
              href={`/?next=${encodeURIComponent(`/k/${code}`)}`}
              className="font-medium text-primary underline underline-offset-2"
            >
              Sign in
            </Link>
          </p>
        )}
      </div>

      <JuzDialog
        selected={selected}
        snapshot={snapshot}
        tokens={tokens}
        allocTokens={allocTokens}
        isOwner={isOwner}
        pending={pending}
        error={error}
        onClose={() => {
          setSelected(null);
          setError(null);
        }}
        onClaim={async (name) => {
          if (!selected) return;
          const ok = await act(
            () => claimJuz(code, selected.khatm.id, selected.juz, name),
            (res) => {
              const r = res as Awaited<ReturnType<typeof claimJuz>>;
              return r.claimId && r.token ? { [r.claimId]: r.token } : {};
            },
          );
          if (ok) {
            // So this khatm shows under "On this device" on the khatm home.
            rememberOnDevice(code);
            setSelected(null);
          }
        }}
        onAllocate={async (name) => {
          if (!selected) return;
          const ok = await act(
            () => allocateJuz(code, selected.khatm.id, selected.juz, name),
            undefined,
            (res) => {
              const r = res as Awaited<ReturnType<typeof allocateJuz>>;
              return r.claimId && r.token ? { [r.claimId]: r.token } : {};
            },
          );
          if (ok) {
            rememberOnDevice(code);
            setSelected(null);
          }
        }}
        onRead={async (claim) => {
          const ok = await act(() =>
            setJuzRead(code, claim.id, !claim.read, tokens[claim.id] ?? null),
          );
          if (ok) setSelected(null);
        }}
        onRelease={async (claim) => {
          const ok = await act(() =>
            releaseJuz(
              code,
              claim.id,
              tokens[claim.id] ?? allocTokens[claim.id] ?? null,
              ownerToken,
            ),
          );
          if (ok) setSelected(null);
        }}
      />
    </div>
  );
}

function KhatmCard({
  khatm,
  showNumber,
  closed,
  tokens,
  onSelect,
}: {
  khatm: Khatm;
  showNumber: boolean;
  closed: boolean;
  tokens: Record<string, string>;
  onSelect: (juz: number) => void;
}) {
  const t = khatmTally(khatm);
  const done = t.read === JUZ_PER_KHATM;
  const headingId = `khatm-${khatm.id}`;
  return (
    <section aria-labelledby={headingId}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 id={headingId} className="text-sm font-semibold text-foreground">
          {showNumber ? `Khatm ${khatm.number}` : "The 30 juz"}
        </h2>
        {done ? (
          <Badge variant="success" className="gap-1">
            <CheckIcon aria-hidden className="size-3" /> Complete
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground tabular-nums">
            {t.read}/{t.total} read · {t.total - t.claimed} open
          </span>
        )}
      </div>
      {/* The card's OWN width picks the grid: 10 across (three rows, like a
          mushaf's thirds) when it is wide, 6 across on a phone. A viewport
          breakpoint would get this wrong when two khatms share a row. */}
      <Card padding="compact" className="@container">
        <ol className="grid grid-cols-6 gap-1.5 @md:grid-cols-10 @md:gap-2">
          {juzCells(khatm).map(({ juz, claim }) => {
            const own = claim ? isMine(claim, tokens) : false;
            const state = !claim
              ? "open"
              : claim.read
                ? "read"
                : own
                  ? "mine"
                  : "taken";
            const label = !claim
              ? `Juz ${juz}, open`
              : `Juz ${juz}, ${own ? "yours" : `held by ${claim.name ?? "someone"}`}${claim.read ? ", read" : ""}`;
            return (
              <li key={juz}>
                <button
                  type="button"
                  aria-label={label}
                  // Hover on a laptop shows who holds it without opening it.
                  title={label}
                  disabled={state === "open" && closed}
                  onClick={() => onSelect(juz)}
                  className={cn(
                    "relative grid aspect-square min-h-11 w-full place-items-center rounded-lg text-sm font-semibold tabular-nums",
                    "transition-colors duration-[var(--duration-fast)]",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    state === "open" &&
                      "border border-outline bg-card text-foreground hover:bg-surface-hover active:bg-surface-active",
                    state === "open" &&
                      closed &&
                      "cursor-not-allowed border-border bg-disabled-fill text-disabled-foreground hover:bg-disabled-fill",
                    state === "taken" &&
                      "bg-primary-container text-on-primary-container hover:bg-primary-container-hover",
                    state === "mine" &&
                      "border-2 border-primary bg-card text-primary hover:bg-surface-hover",
                    state === "read" &&
                      "bg-primary text-primary-foreground hover:bg-primary-hover",
                    own && state === "read" && "ring-2 ring-ring ring-offset-2",
                  )}
                >
                  {juz}
                  {state === "read" && (
                    <CheckIcon
                      aria-hidden
                      className="absolute top-1 right-1 size-3"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ol>
        <Readers khatm={khatm} tokens={tokens} />
      </Card>
    </section>
  );
}

/**
 * Who holds which juz, visible without tapping (owner: "other people should be
 * able to see who claimed a juz"). One chip per person, in grid order.
 */
function Readers({
  khatm,
  tokens,
}: {
  khatm: Khatm;
  tokens: Record<string, string>;
}) {
  const readers = readersOf(khatm, tokens);
  if (readers.length === 0) return null;
  return (
    <div className="mt-4 border-t border-border pt-3">
      <h3 className="mb-2 text-xs font-semibold text-muted-foreground">
        Who&rsquo;s reading
      </h3>
      <ul className="flex flex-wrap gap-1.5">
        {readers.map((r) => (
          <li
            key={r.name}
            className={cn(
              "inline-flex max-w-full items-baseline gap-1.5 rounded-full px-2.5 py-1 text-xs",
              r.mine
                ? "bg-primary-container text-on-primary-container"
                : "bg-muted text-foreground",
            )}
          >
            <span className="truncate font-semibold">
              {r.name}
              {r.mine && <span className="font-normal"> (you)</span>}
            </span>
            <span className="shrink-0 text-muted-foreground tabular-nums">
              juz {r.juz.join(", ")}
            </span>
            {r.read > 0 && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-success tabular-nums">
                <CheckIcon aria-hidden className="size-3" />
                <span className="sr-only">read:</span>
                {r.read === r.juz.length ? "all" : r.read}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Legend() {
  const items = [
    { label: "Open", swatch: "border border-outline bg-card" },
    { label: "Claimed", swatch: "bg-primary-container" },
    { label: "Yours", swatch: "border-2 border-primary bg-card" },
    { label: "Read", swatch: "bg-primary" },
  ];
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground lg:justify-start">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-3.5 rounded", i.swatch)} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

function JuzDialog({
  selected,
  snapshot,
  tokens,
  allocTokens,
  isOwner,
  pending,
  error,
  onClose,
  onClaim,
  onAllocate,
  onRead,
  onRelease,
}: {
  selected: Selected | null;
  snapshot: KhatmSnapshot;
  tokens: Record<string, string>;
  allocTokens: Record<string, string>;
  isOwner: boolean;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onClaim: (guestName: string | null) => void;
  onAllocate: (name: string) => void;
  onRead: (claim: KhatmClaim) => void;
  onRelease: (claim: KhatmClaim) => void;
}) {
  const [name, setName] = React.useState("");
  const [forWho, setForWho] = React.useState<"me" | "other">("me");
  const [theirName, setTheirName] = React.useState("");
  const [confirmFree, setConfirmFree] = React.useState(false);

  // Each juz opens on "Me" with an empty name: whoever you gave the last one
  // to is not a sensible guess for this one.
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset per opened juz
    setForWho("me");
    setTheirName("");
  }, [selected]);

  React.useEffect(() => {
    if (!selected || snapshot.signed_in) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- prefill from browser-only storage when the dialog opens
      setName(browserStorage()?.getItem(GUEST_NAME_KEY) ?? "");
    } catch {
      // nothing remembered
    }
  }, [selected, snapshot.signed_in]);

  // Read the claim from the LIVE snapshot, so the dialog never shows a juz as
  // open after the action that took it has returned.
  const khatm = selected
    ? snapshot.khatms.find((k) => k.id === selected.khatm.id)
    : undefined;
  const claim =
    khatm && selected
      ? (khatm.claims.find((c) => c.juz === selected.juz) ?? null)
      : null;
  const own = claim ? isMine(claim, tokens) : false;
  const where =
    snapshot.khatms.length > 1 && khatm ? ` · Khatm ${khatm.number}` : "";

  const submitClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (forWho === "other") return onAllocate(theirName.trim());
    if (snapshot.signed_in) return onClaim(null);
    const trimmed = name.trim();
    try {
      browserStorage()?.setItem(GUEST_NAME_KEY, trimmed);
    } catch {
      // not remembered; the claim still goes through
    }
    onClaim(trimmed);
  };

  if (!selected) return null;

  const title = `Juz ${selected.juz}${where}`;

  if (!claim) {
    return (
      <Dialog
        open
        onClose={onClose}
        title={title}
        description={
          snapshot.campaign.closed
            ? "This khatm is closed."
            : "Take it yourself or give it to someone who'll read it. Anyone with the link can mark it read once it's finished."
        }
      >
        {!snapshot.campaign.closed && (
          <form onSubmit={submitClaim} className="flex flex-col gap-4">
            <Segmented<"me" | "other">
              label="Who will read it"
              value={forWho}
              onChange={setForWho}
              options={[
                { value: "me", label: "Me" },
                { value: "other", label: "Someone else" },
              ]}
            />
            {forWho === "other" ? (
              <Field
                label="Their name"
                htmlFor="their-name"
                hint="Shown next to the juz. It isn't linked to anyone's account."
              >
                <Input
                  id="their-name"
                  value={theirName}
                  onChange={(e) => setTheirName(e.target.value)}
                  maxLength={40}
                  autoComplete="off"
                  required
                />
              </Field>
            ) : (
              !snapshot.signed_in && (
                <Field
                  label="Your name"
                  htmlFor="guest-name"
                  hint="Shown next to the juz so the others know who's reading it."
                >
                  <Input
                    id="guest-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={40}
                    autoComplete="name"
                    required
                  />
                </Field>
              )
            )}
            {error && <InlineAlert>{error}</InlineAlert>}
            <Button
              type="submit"
              variant="accent"
              loading={pending}
              disabled={
                forWho === "other"
                  ? theirName.trim().length === 0
                  : !snapshot.signed_in && name.trim().length === 0
              }
            >
              {forWho === "other"
                ? `Give them juz ${selected.juz}`
                : `I’ll read juz ${selected.juz}`}
            </Button>
          </form>
        )}
      </Dialog>
    );
  }

  if (own) {
    return (
      <Dialog
        open
        onClose={onClose}
        title={title}
        description={
          claim.read
            ? "You've read this juz. May Allah accept it."
            : "You've claimed this juz."
        }
        footer={
          <>
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => onRelease(claim)}
            >
              Give it back
            </Button>
            <Button
              variant={claim.read ? "tonal" : "accent"}
              loading={pending}
              onClick={() => onRead(claim)}
            >
              {claim.read ? "Mark unread" : "I've read it"}
            </Button>
          </>
        }
      >
        {error && <InlineAlert>{error}</InlineAlert>}
      </Dialog>
    );
  }

  // Given away from this browser: it can take it back without a confirm, as
  // a claimer gives back their own. The creator frees anyone's, with one.
  const gaveIt = allocTokens[claim.id] !== undefined;
  const who = claim.name ?? "someone";

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={title}
        description={
          claim.read
            ? `Read by ${who}.`
            : `Being read by ${who}${gaveIt ? ", given by you" : ""}. If they've finished, you can mark it read for them.`
        }
        footer={
          <>
            {gaveIt ? (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => onRelease(claim)}
              >
                Take it back
              </Button>
            ) : isOwner ? (
              <Button
                variant="outline"
                disabled={pending}
                onClick={() => setConfirmFree(true)}
              >
                Free this juz
              </Button>
            ) : null}
            <Button
              variant={claim.read ? "tonal" : "accent"}
              loading={pending}
              onClick={() => onRead(claim)}
            >
              {claim.read ? "Mark unread" : "Mark read"}
            </Button>
          </>
        }
      >
        {error && <InlineAlert>{error}</InlineAlert>}
      </Dialog>
      <ConfirmDialog
        open={confirmFree}
        onClose={() => setConfirmFree(false)}
        onConfirm={() => onRelease(claim)}
        title={`Free juz ${selected.juz}?`}
        description={`${claim.name ?? "Their"} claim is removed and anyone can take it.`}
        confirmLabel="Free it"
      />
    </>
  );
}

function OwnerTools({
  code,
  ownerToken,
  snapshot,
  pending,
  act,
  onError,
}: {
  code: string;
  ownerToken: string | null;
  snapshot: KhatmSnapshot;
  pending: boolean;
  act: (
    fn: () => Promise<{ error: string | null; snapshot: KhatmSnapshot | null }>,
  ) => Promise<boolean>;
  onError: (e: string | null) => void;
}) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const { campaign } = snapshot;
  // The last khatm nobody has touched, the only kind that can be removed.
  const removable = [...snapshot.khatms]
    .reverse()
    .find((k) => k.claims.length === 0);

  return (
    <section aria-labelledby="owner-heading" className="flex flex-col gap-2">
      <h2 id="owner-heading" className="text-sm font-semibold text-foreground">
        Manage
      </h2>
      <Card padding="md" className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">
          Only you see this. Tap a claimed juz to free it if someone can&rsquo;t
          read it.
          {!campaign.is_owner &&
            " You started this without an account, so only this browser can manage it."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="tonal"
            size="sm"
            disabled={pending || snapshot.khatms.length >= 100}
            leadingIcon={<PlusIcon aria-hidden className="size-4" />}
            onClick={() => act(() => addKhatm(code, campaign.id, ownerToken))}
          >
            Add a khatm
          </Button>
          {removable && snapshot.khatms.length > 1 && (
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() =>
                act(() => removeKhatm(code, removable.id, ownerToken))
              }
            >
              Remove khatm {removable.number}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              act(() =>
                setCampaignClosed(
                  code,
                  campaign.id,
                  !campaign.closed,
                  ownerToken,
                ),
              )
            }
          >
            {campaign.closed ? "Reopen claims" : "Close claims"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            disabled={pending}
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </Button>
        </div>
      </Card>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const res = await deleteCampaign(campaign.id, ownerToken);
          if (res.error) {
            onError(res.error);
            return;
          }
          forgetOnDevice(code);
          router.push("/khatm");
        }}
        title="Delete this khatm?"
        description="The link stops working and every claim is lost. This can't be undone."
        confirmLabel="Delete"
      />
    </section>
  );
}

/** Native share sheet where there is one (phones), otherwise copy the link. */
function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = React.useState(false);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard refused: the address bar still has the link.
    }
  };
  return (
    <Button
      variant="tonal"
      size="sm"
      onClick={share}
      leadingIcon={
        copied ? (
          <CheckIcon aria-hidden className="size-4" />
        ) : (
          <LinkIcon aria-hidden className="size-4" />
        )
      }
    >
      <span aria-live="polite">{copied ? "Copied" : "Share"}</span>
    </Button>
  );
}
