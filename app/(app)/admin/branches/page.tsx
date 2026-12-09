import { redirect } from "next/navigation";

/**
 * Branches have no list screen of their own any more (D90): Groups lists the
 * branches someone runs above their circles. Old links land there.
 */
export default function BranchesPage() {
  redirect("/groups");
}
