import { redirect } from "next/navigation";
import { Screen } from "@/components/ui";
import { BackLink, FormHeader } from "../../form-header";
import { loadStewardTree, requireSteward } from "../../../steward";
import { branchOption } from "../../branch-options";
import { GoalForm } from "./goal-form";

/** A group dhikr goal posted to a branch (D91), from inside it (D85). */
export default async function NewGoalPage({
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
      <FormHeader title="Dhikr goal" branch={branch} />
      <GoalForm branchId={branch.id} />
    </Screen>
  );
}
