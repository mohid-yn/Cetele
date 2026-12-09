import { redirect } from "next/navigation";
import { Screen } from "@/components/ui";
import { KhatmStartForm } from "@/components/app/khatm-start-form";
import { BackLink, FormHeader } from "../../form-header";
import { loadStewardTree, requireSteward } from "../../../steward";
import { branchOption } from "../../branch-options";

/**
 * A shared khatm posted to a branch (D91), from inside it (D85). The same form
 * as a personal khatm; the branch makes its admins run it and puts it on Today
 * for every circle inside.
 */
export default async function NewBranchKhatmPage({
  searchParams,
}: {
  searchParams: Promise<{ branch?: string }>;
}) {
  const { branch: branchId } = await searchParams;
  const { supabase } = await requireSteward();
  const branch = branchOption(await loadStewardTree(supabase), branchId);
  if (!branch) redirect("/groups");

  return (
    <Screen width="form">
      <BackLink href={`/admin/branches/${branch.id}`} label={branch.name} />
      <FormHeader title="Group khatm" branch={branch} />
      <KhatmStartForm
        signedIn
        branchId={branch.id}
        cancelHref={`/admin/branches/${branch.id}`}
      />
    </Screen>
  );
}
