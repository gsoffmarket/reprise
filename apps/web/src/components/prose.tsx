import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./ui";

/** Page wraps a long-form document page: one column, readable measure, the site chrome. */
export function Page({ title, intro, toc, children }: { title: string; intro: string; toc?: string[]; children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      <div className="mx-auto grid max-w-[1200px] gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_220px]">
        <main id="main" className="min-w-0 max-w-[760px]">
          <h1 className="text-[32px] tracking-[-0.02em]">{title}</h1>
          <p className="mt-3 leading-relaxed text-muted">{intro}</p>
          <div className="mt-10 space-y-12">{children}</div>
        </main>
        {toc ? (
          <nav aria-label="On this page" className="hidden lg:block">
            <div className="sticky top-8 border-l border-line pl-5">
              <p className="label">On this page</p>
              <ul className="mt-3 space-y-2 text-sm">
                {toc.map((heading) => (
                  <li key={heading}>
                    <a href={`#${slug(heading)}`} className="text-muted hover:text-ink">
                      {heading}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        ) : null}
      </div>
      <SiteFooter />
    </>
  );
}

function slug(title: string): string {
  return title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
}

/** Section is one titled part of a document page. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = slug(title);
  return (
    <section aria-labelledby={id} className="scroll-mt-8 space-y-3 leading-relaxed">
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
