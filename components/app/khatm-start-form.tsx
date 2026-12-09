"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, Field, Input } from "@/components/ui";
import { MinusIcon, PlusIcon } from "@/components/app/icons";
import { InlineAlert } from "@/components/app/inline-alert";
import {
  GUEST_NAME_KEY,
  JUZ_PER_KHATM,
  browserStorage,
  rememberOnDevice,
  writeOwnerToken,
} from "@/lib/khatm";
import { startKhatm } from "@/app/khatm/actions";

const MAX_START = 30;

/**
 * Start a shared khatm (D89). The same form inside the app (a member) and on
 * the public /khatm/new (a guest, who also gives a nickname).
 *
 * A guest's owner token is stored BEFORE navigating: it is returned once, and
 * it is the only way that browser can run the khatm afterwards.
 */
export function KhatmStartForm({
  signedIn,
  cancelHref,
  branchId,
}: {
  signedIn: boolean;
  cancelHref: string;
  /** Post it to a branch (D91). Only an admin of the branch reaches this. */
  branchId?: string;
}) {
  const router = useRouter();
  const [title, setTitle] = React.useState("");
  const [dedication, setDedication] = React.useState("");
  const [deadline, setDeadline] = React.useState("");
  const [khatms, setKhatms] = React.useState(1);
  const [name, setName] = React.useState("");
  const [website, setWebsite] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (signedIn) return;
    try {
      const saved = browserStorage()?.getItem(GUEST_NAME_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- prefill from browser-only storage after hydration
      if (saved) setName(saved);
    } catch {
      // nothing remembered
    }
  }, [signedIn]);

  const ready = title.trim().length > 0 && (signedIn || name.trim().length > 0);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await startKhatm({
        title,
        dedication,
        deadline,
        khatms,
        name: name.trim(),
        website,
        branchId,
      });
      if (res.error || !res.code) {
        setError(res.error ?? "Couldn't start it.");
        setPending(false);
        return;
      }
      if (res.token) writeOwnerToken(res.code, res.token);
      rememberOnDevice(res.code);
      if (!signedIn) {
        try {
          browserStorage()?.setItem(GUEST_NAME_KEY, name.trim());
        } catch {
          // not remembered
        }
      }
      router.push(`/k/${res.code}`);
    } catch {
      setError("Something went wrong. Check your connection and try again.");
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Field label="Title" htmlFor="khatm-title" required>
        <Input
          id="khatm-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="For Ahmed Yılmaz"
          maxLength={80}
          required
        />
      </Field>

      <Field
        label="Dedication or dua"
        htmlFor="khatm-dedication"
        hint="Optional. Shown at the top of the page."
      >
        <textarea
          id="khatm-dedication"
          rows={3}
          maxLength={500}
          value={dedication}
          onChange={(e) => setDedication(e.target.value)}
          className="w-full rounded-lg border border-input bg-background px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none md:text-sm"
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <span id="khatm-count-label" className="text-sm font-medium">
          How many khatms?
        </span>
        <Card
          padding="compact"
          role="group"
          aria-labelledby="khatm-count-label"
          className="flex items-center justify-between gap-3"
        >
          <Button
            type="button"
            variant="tonal"
            size="icon"
            aria-label="One fewer khatm"
            disabled={khatms <= 1}
            onClick={() => setKhatms((n) => Math.max(1, n - 1))}
          >
            <MinusIcon aria-hidden className="size-5" />
          </Button>
          <p className="text-center" aria-live="polite">
            <span className="font-display text-2xl font-bold tabular-nums">
              {khatms}
            </span>
            <span className="block text-xs text-muted-foreground tabular-nums">
              {khatms * JUZ_PER_KHATM} juz to share
            </span>
          </p>
          <Button
            type="button"
            variant="tonal"
            size="icon"
            aria-label="One more khatm"
            disabled={khatms >= MAX_START}
            onClick={() => setKhatms((n) => Math.min(MAX_START, n + 1))}
          >
            <PlusIcon aria-hidden className="size-5" />
          </Button>
        </Card>
        <p className="text-xs text-muted-foreground">
          You can add more later, as more people join.
        </p>
      </div>

      <Field
        label="Aim to finish by"
        htmlFor="khatm-deadline"
        hint="Optional. Shown on the page as a target, not enforced."
      >
        <Input
          id="khatm-deadline"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
        />
      </Field>

      {!signedIn && (
        <Field
          label="Your name"
          htmlFor="khatm-creator-name"
          hint="Shown as who started it. A nickname is fine."
          required
        >
          <Input
            id="khatm-creator-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoComplete="nickname"
            required
          />
        </Field>
      )}

      {/* Spam trap: off-screen and out of the tab order, so only a bot fills it. */}
      <div
        aria-hidden
        className="absolute -left-[9999px] h-px w-px overflow-hidden"
      >
        <label htmlFor="khatm-website">Website</label>
        <input
          id="khatm-website"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
        />
      </div>

      <InlineAlert>{error}</InlineAlert>

      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          variant="accent"
          loading={pending}
          disabled={!ready}
        >
          Create and get the link
        </Button>
        {!signedIn && (
          <p className="text-center text-xs text-muted-foreground">
            Without an account, only this device can manage it.
          </p>
        )}
        <Link
          href={cancelHref}
          className="self-center py-3 text-sm text-muted-foreground hover:text-foreground"
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
