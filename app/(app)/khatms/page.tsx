import Link from "next/link";
import { redirect } from "next/navigation";
import { Screen, buttonVariants } from "@/components/ui";
import { PageHeader } from "@/components/app/page-header";
import { PlusIcon } from "@/components/app/icons";
import { KhatmList } from "@/components/app/khatm-list";
import { createClient } from "@/lib/supabase/server";
import { q } from "@/lib/db-log";

/**
 * The Khatms tab (D89): khatms I started or hold a juz in, plus any this device
 * opened before I signed in. Each khatm itself lives at /k/<code>, outside the
 * app, so the same link works for people with no account.
 */
export default async function KhatmsPage() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) redirect("/khatm");

  const { data } = await q("khatms.mine", supabase.rpc("my_khatm_campaigns"));

  return (
    <Screen>
      <PageHeader
        title="Shared khatms"
        subtitle="Split a khatm by juz and share the link. No account needed to join."
        action={
          <Link
            href="/khatms/new"
            className={buttonVariants({ variant: "accent", size: "sm" })}
          >
            <PlusIcon aria-hidden className="size-4" /> Start
          </Link>
        }
      />
      <KhatmList account={data ?? []} startHref="/khatms/new" />
    </Screen>
  );
}
