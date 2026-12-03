import { PageIntro } from "@/components/page-intro";
import { ButtonLink, SiteFooter, SiteHeader } from "@/components/ui";

export default function ApplicationNotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow="Applications"
          title="Not found yet"
          intro="No Reprise application is registered at this address. If you have just finished setup, the indexer needs about a minute to find it. Reload this page then."
        >
          <div className="mt-8">
            <ButtonLink href="/app/applications" variant="ghost">
              All applications
            </ButtonLink>
          </div>
        </PageIntro>
      </main>
      <SiteFooter />
    </>
  );
}
