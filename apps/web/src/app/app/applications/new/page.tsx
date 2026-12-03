import { PageIntro } from "@/components/page-intro";
import { SetupWizard } from "@/components/setup-wizard";
import { SiteFooter, SiteHeader } from "@/components/ui";

export const metadata = { title: "Set up recovery" };

export default function NewApplication() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow="Applications · New"
          title="Set up recovery"
          intro="Deploy your own Reprise instance from your wallet: a registry and an executor on Base Sepolia, and a scheduler on Reactive Lasna that watches your messages."
        />
        <div className="mx-auto max-w-[960px] px-4 py-10 sm:px-6">
          <SetupWizard />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
