import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { buttonVariants, cardVariants } from "@/components/ui";
import { WebAppLogo } from "@/components/ui/logo";
import { ArrowLeftIcon, BookIcon } from "@/components/app/icons";
import { createClient } from "@/lib/supabase/server";
import {
  KHATM_EYEBROW,
  KHATM_CODE_RE,
  campaignTally,
  parseSnapshot,
} from "@/lib/khatm";
import { cn } from "@/lib/utils";
import { KhatmClient } from "./khatm-client";

/**
 * /k/[code] — a shared khatm link (D89).
 *
 * OUTSIDE the (app) layout on purpose: someone opening a funeral link from
 * WhatsApp should see the khatm and nothing else. No tab bar, no Today, no
 * sign-in wall (the proxy lists /k as public). A member who is signed in claims
 * under their own name; anyone else claims with a name and keeps a token.
 */
const load = cache(async (code: string) => {
  if (!KHATM_CODE_RE.test(code.toLowerCase())) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("khatm_campaign", { p_code: code });
  return parseSnapshot(data);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const snapshot = await load(code);
  if (!snapshot) return { title: "Khatm not found · Cetele" };
  const { campaign } = snapshot;
  const tally = campaignTally(snapshot);
  const open = tally.total - tally.claimed;
  const description =
    open > 0
      ? `${open} of ${tally.total} juz still open. Pick one to read.`
      : `Every juz is taken. ${tally.read} of ${tally.total} read.`;
  return {
    title: `${campaign.title} · Cetele`,
    description,
    openGraph: {
      title: `${KHATM_EYEBROW}: ${campaign.title}`,
      description,
    },
    // A private family link should not end up in a search index.
    robots: { index: false, follow: false },
  };
}

export default async function KhatmPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const snapshot = await load(code);

  if (!snapshot) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[28rem] flex-col justify-center gap-6 px-4 py-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
            <BookIcon className="size-7" />
          </div>
        </div>
        <div
          className={cn(
            cardVariants({ padding: "md" }),
            "flex flex-col gap-3 text-center",
          )}
        >
          <p className="text-sm font-medium text-foreground">
            This khatm link isn&rsquo;t valid
          </p>
          <p className="text-xs text-muted-foreground">
            It may have been deleted or mistyped. Ask the person who shared it
            for the link again.
          </p>
          <Link href="/" className={buttonVariants({ variant: "tonal" })}>
            Open Cetele
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[36rem] flex-col gap-6 px-4 pt-6 pb-16 lg:max-w-7xl lg:px-8 lg:pt-8">
      <div className="flex items-center justify-between gap-3">
        {/* Back to the list: the in-app tab for a member (/khatm sends them on),
            the public khatm home for a guest. */}
        <Link
          href="/khatm"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> Khatms
        </Link>
        <Link
          href="/"
          aria-label="Cetele home"
          className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <WebAppLogo className="h-6 w-auto" />
        </Link>
      </div>
      <KhatmClient code={code.toLowerCase()} initial={snapshot} />
    </main>
  );
}
