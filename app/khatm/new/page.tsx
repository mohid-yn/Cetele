import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "@/components/app/icons";
import { KhatmStartForm } from "@/components/app/khatm-start-form";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Start a khatm · Cetele" };

/** Start a khatm without an account (D89). A member uses the in-app form. */
export default async function PublicStartKhatm() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (claims?.claims?.sub) redirect("/khatms/new");

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[36rem] flex-col gap-6 px-4 pt-4 pb-16">
      <Link
        href="/khatm"
        className="-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-md px-2 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <ArrowLeftIcon aria-hidden className="size-4" /> Shared khatms
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-bold text-foreground">
          Start a khatm
        </h1>
        <p className="text-sm text-muted-foreground">
          You&rsquo;ll get a link to send round. Each person picks a juz.
        </p>
      </header>
      <KhatmStartForm signedIn={false} cancelHref="/khatm" />
    </main>
  );
}
