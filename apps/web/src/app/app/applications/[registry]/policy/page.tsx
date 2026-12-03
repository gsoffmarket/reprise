import Link from "next/link";
import { notFound } from "next/navigation";
import { type Address, type Hex, isAddress } from "viem";
import { OwnerNote } from "@/components/action";
import { PageIntro } from "@/components/page-intro";
import { PolicyEditor } from "@/components/policy-editor";
import { SiteFooter, SiteHeader } from "@/components/ui";
import { WalletButton } from "@/components/wallet-button";
import { findApplication } from "@/lib/applications";
import { db } from "@/lib/db";
import { readPolicy } from "@/lib/instance";

export const dynamic = "force-dynamic";
export const metadata = { title: "Recovery policy" };

export default async function PolicyPage({ params }: { params: Promise<{ registry: string }> }) {
  const { registry } = await params;
  if (!isAddress(registry, { strict: false })) notFound();
  const application = await findApplication(db(), registry);
  if (application === null) notFound();
  const current = await readPolicy(application);
  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow="Applications · Policy"
          title="Recovery policy"
          intro={
            <>
              <Link href={`/app/applications/${application.registry}`} className="text-periwinkle underline-offset-4 hover:underline">
                ← Back to the application
              </Link>
              {current ? <div className="mt-3"><OwnerNote owner={current.admin} /></div> : null}
            </>
          }
          aside={<WalletButton />}
        />
        <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6">
          {current ? (
            // A new version remounts the editor, so its draft always starts from what is published.
            <PolicyEditor
              key={current.policy.version.toString()}
              owner={current.admin}
              registry={application.registry as Address}
              laneId={application.laneId as Hex}
              policy={current.policy}
            />
          ) : (
            <p>Base Sepolia could not be read just now, so the current policy is unknown. Reload to try again.</p>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
