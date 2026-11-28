import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui";
import { WebAppLogo } from "@/components/ui/logo";
import { PlusIcon } from "@/components/app/icons";
import { KhatmList } from "@/components/app/khatm-list";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Shared khatms · Cetele",
  description:
    "Split a khatm by juz and share the link. Anyone can join with a name, no account needed.",
};

/**
 * /khatm — the khatm home for people with no account (D89). A member is sent to
 * the in-app /khatms instead, so they stay inside the app with its tab bar.
 */
export default async function PublicKhatmHome() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (claims?.claims?.sub) redirect("/khatms");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[36rem] flex-col gap-6 px-4 pt-6 pb-16 lg:max-w-3xl lg:gap-8 lg:px-8 lg:pt-8">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          aria-label="Cetele home"
          className="rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <WebAppLogo className="h-7 w-auto" />
        </Link>
        <Link
          href={`/?next=${encodeURIComponent("/khatms")}`}
          className="py-3 text-sm font-medium text-primary"
        >
          Sign in
        </Link>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
        <header className="flex flex-col gap-2">
          <h1 className="font-display text-3xl leading-tight font-bold text-foreground lg:text-4xl">
            Shared khatms
          </h1>
          <p className="max-w-[34rem] text-sm text-muted-foreground lg:text-base">
            Split a khatm by juz and send the link round. Everyone picks a juz
            and marks it read. Nobody needs an account.
          </p>
        </header>

        <Link
          href="/khatm/new"
          className={cn(buttonVariants({ variant: "accent" }), "lg:shrink-0")}
        >
          <PlusIcon aria-hidden className="size-5" /> Start a khatm
        </Link>
      </div>

      <KhatmList account={null} startHref="/khatm/new" />
    </main>
  );
}
