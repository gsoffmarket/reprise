import type { ReactNode } from "react";
import { SignalField } from "./signal-field";

/** PageIntro is the header of every inner page: an eyebrow, the title, a sentence of context and
 * optional actions, over a quieter version of the landing page's signal field. */
export function PageIntro({
  eyebrow,
  title,
  intro,
  aside,
  children,
}: {
  eyebrow?: string;
  title: string;
  intro?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="relative overflow-hidden border-b border-line">
      <SignalField className="pointer-events-none absolute inset-0 h-full w-full opacity-35" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent to-canvas" />
      <div className="relative mx-auto max-w-[1200px] px-4 pb-10 pt-12 sm:px-6 sm:pt-14">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[72ch]">
            {eyebrow ? <p className="label">{eyebrow}</p> : null}
            <h1 className="mt-3 break-words text-[32px] leading-tight tracking-[-0.02em] sm:text-[40px]">{title}</h1>
            {intro ? <div className="mt-3 text-sm leading-relaxed text-muted sm:text-base">{intro}</div> : null}
          </div>
          {aside ? <div className="shrink-0">{aside}</div> : null}
        </div>
        {children}
      </div>
    </div>
  );
}
