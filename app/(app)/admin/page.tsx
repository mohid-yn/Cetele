import { redirect } from "next/navigation";

/**
 * `/admin` has no screen of its own. Branches live on Groups (D90); Roadmaps
 * and Organisers are reached from the workspace's own bar.
 */
export default function AdminPage() {
  redirect("/groups");
}
