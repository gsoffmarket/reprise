import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./ui";

/** Page wraps a long-form document page: one column, readable measure, the site chrome. */
export function Page({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto max-w-[760px] px-4 py-12 sm:px-6">
        <h1 className="text-[32px] tracking-[-0.02em]">{title}</h1>
        <p className="mt-3 leading-relaxed text-muted">{intro}</p>
        <div className="mt-10 space-y-10">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}

/** Section is one titled part of a document page. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  return (
    <section aria-labelledby={id} className="space-y-3 leading-relaxed">
      <h2 id={id} className="text-xl tracking-[-0.015em]">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Code shows a command or snippet; long lines scroll inside the block, never the page. */
export function Code({ children }: { children: string }) {
  return (
    <pre className="overflow-x-auto rounded-xs border border-line bg-panel p-4 font-mono text-[13px] leading-relaxed text-body">
      <code>{children}</code>
    </pre>
  );
}
