"use client";

import * as React from "react";
import Link from "next/link";
import { buttonVariants, cardVariants, Skeleton } from "@/components/ui";
import { BookIcon, ChevronRightIcon } from "@/components/app/icons";
import { JUZ_PER_KHATM, readDeviceCodes } from "@/lib/khatm";
import { cn } from "@/lib/utils";
import { khatmSummaries, type KhatmSummary } from "@/app/khatm/actions";

export type AccountKhatm = {
  code: string;
  title: string;
  closed: boolean;
  is_owner: boolean;
  khatm_count: number;
  juz_read: number;
  my_unread: number;
};

type Row = {
  code: string;
  title: string;
  detail: string;
  tag: string | null;
};

/**
 * The khatm home's list (D89). A member's khatms come from their account. Any
 * others this browser started or claimed in come from the device list, which
 * is the only list a guest has.
 */
export function KhatmList({
  account,
  startHref,
}: {
  /** Null for a guest. */
  account: AccountKhatm[] | null;
  startHref: string;
}) {
  const [device, setDevice] = React.useState<KhatmSummary[] | null>(null);

  React.useEffect(() => {
    const known = new Set((account ?? []).map((k) => k.code));
    const codes = readDeviceCodes().filter((c) => !known.has(c));
    let live = true;
    if (codes.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read once after hydration
      setDevice([]);
      return;
    }
    khatmSummaries(codes)
      .then((rows) => {
        if (!live) return;
        // Keep the device's order (newest first), not the server's.
        const byCode = new Map(rows.map((r) => [r.code, r]));
        setDevice(codes.flatMap((c) => byCode.get(c) ?? []));
      })
      .catch(() => live && setDevice([]));
    return () => {
      live = false;
    };
  }, [account]);

  const accountRows: Row[] = (account ?? []).map((k) => ({
    code: k.code,
    title: k.title,
    detail: [
      `${k.juz_read}/${k.khatm_count * JUZ_PER_KHATM} read`,
      k.my_unread > 0 ? `${k.my_unread} yours to read` : null,
      k.closed ? "Closed" : null,
    ]
      .filter(Boolean)
      .join(" · "),
    tag: k.is_owner ? "Started by you" : null,
  }));

  const deviceRows: Row[] = (device ?? []).map((k) => ({
    code: k.code,
    title: k.title,
    detail: [
      `${k.juz_read}/${k.khatm_count * JUZ_PER_KHATM} read`,
      k.closed ? "Closed" : null,
    ]
      .filter(Boolean)
      .join(" · "),
    tag: null,
  }));

  if (device === null && accountRows.length === 0) {
    return <Skeleton className="h-32 w-full rounded-xl" />;
  }

  if (accountRows.length === 0 && deviceRows.length === 0) {
    return (
      <div
        className={cn(
          cardVariants({ padding: "md" }),
          "flex flex-col items-center gap-3 text-center",
        )}
      >
        <div className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
          <BookIcon aria-hidden className="size-6" />
        </div>
        <p className="text-sm font-medium text-foreground">No khatms yet</p>
        <p className="max-w-[22rem] text-xs text-muted-foreground">
          Start one for someone who passed away, for Ramadan, or for anything
          else. Send the link round and each person picks a juz to read.
        </p>
        <Link href={startHref} className={buttonVariants({ variant: "tonal" })}>
          Start a khatm
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {accountRows.length > 0 && (
        <RowList
          heading={account ? "Yours" : "On this device"}
          rows={accountRows}
        />
      )}
      {deviceRows.length > 0 && (
        <RowList
          heading="On this device"
          hint={
            account
              ? "Opened here before you signed in."
              : "Remembered by this browser only."
          }
          rows={deviceRows}
        />
      )}
    </div>
  );
}

function RowList({
  heading,
  hint,
  rows,
}: {
  heading: string;
  hint?: string;
  rows: Row[];
}) {
  const id = React.useId();
  return (
    <section aria-labelledby={id}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id={id} className="text-sm font-semibold text-foreground">
          {heading}
        </h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <ul
        className={cn(cardVariants(), "divide-y divide-border overflow-hidden")}
      >
        {rows.map((r) => (
          <li key={r.code}>
            <Link
              href={`/k/${r.code}`}
              className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-hover active:bg-surface-active"
            >
              <span className="min-w-0 flex-1">
                {r.tag && (
                  <span className="block text-xs text-primary">{r.tag}</span>
                )}
                <span className="block truncate text-sm font-semibold text-foreground">
                  {r.title}
                </span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {r.detail}
                </span>
              </span>
              <ChevronRightIcon
                aria-hidden
                className="size-5 shrink-0 text-muted-foreground"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
