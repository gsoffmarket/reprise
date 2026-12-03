import { SignalField } from "@/components/signal-field";
import { ButtonLink, SiteFooter, SiteHeader } from "@/components/ui";

export const metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="relative overflow-hidden">
        <SignalField className="pointer-events-none absolute inset-0 h-full w-full opacity-40" />
        <div className="relative mx-auto max-w-[760px] px-4 py-24 sm:px-6">
        <p className="label">404</p>
        <h1 className="mt-4 text-[40px] leading-tight tracking-[-0.02em]">Nothing is recorded at this address.</h1>
        <p className="mt-4 max-w-[56ch] leading-relaxed text-muted">
          If you followed a message link, check that the id is the full 66-character Reprise message id. Every enrolled message is listed under Messages.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/app/messages" variant="primary">Browse messages</ButtonLink>
          <ButtonLink href="/" variant="ghost">Home</ButtonLink>
        </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
