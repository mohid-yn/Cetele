import { Screen } from "@/components/ui";
import { PageHeader } from "@/components/app/page-header";
import { KhatmStartForm } from "@/components/app/khatm-start-form";

/** Start a shared khatm as a member (D89). The proxy gates this route. */
export default function NewKhatmPage() {
  return (
    <Screen>
      <PageHeader
        eyebrow="Shared khatms"
        title="Start a khatm"
        subtitle="You'll get a link to send round. Each person picks a juz."
      />
      <KhatmStartForm signedIn cancelHref="/khatms" />
    </Screen>
  );
}
