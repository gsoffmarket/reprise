import Link from "next/link";
import type { ReactNode } from "react";
import { copy } from "@/copy";
import { short, txUrl } from "@/lib/chains";
import type { Tone } from "@/lib/timeline";
import { CopyButton } from "./copy-button";
import { NavLinks } from "./nav-links";

const toneStyle: Record<Tone, { className: string; glyph: string }> = {
  neutral: { className: "border-line text-body", glyph: "○" },
  info: { className: "border-periwinkle/50 text-periwinkle", glyph: "◇" },
  wait: { className: "border-amber/50 text-amber", glyph: "◐" },
  ok: { className: "border-lime/50 text-lime", glyph: "✓" },
  fail: { className: "border-red/50 text-red", glyph: "✕" },
};

/** Badge shows a state with colour, a glyph and text, so colour is never the only signal. */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const style = toneStyle[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-xs border px-2 py-0.5 font-mono text-[11px] uppercase ${style.className}`}>
      <span aria-hidden="true">{style.glyph}</span>
      {children}
    </span>
  );
}

/** Tx links a transaction to its explorer, abbreviated, with the full hash one click away. */
export function Tx({ chainId, hash }: { chainId: string; hash: string }) {
  return (
    <span className="inline-flex items-center gap-1 font-mono text-[13px]">
      <a href={txUrl(chainId, hash)} target="_blank" rel="noreferrer" className="text-periwinkle underline-offset-2 hover:underline" title={hash}>
        {short(hash)}
      </a>
      <CopyButton value={hash} label="transaction hash" />
    </span>
  );
}

/** ButtonLink is a navigation link styled as the style's primary or ghost button. */
export function ButtonLink({ href, variant, children }: { href: string; variant: "primary" | "ghost"; children: ReactNode }) {
  const base = "inline-flex min-h-11 items-center gap-2 rounded-xs px-5 text-[13px] font-bold uppercase tracking-[-0.02em]";
  const style = variant === "primary" ? "bg-indigo text-ink hover:bg-cobalt" : "border border-periwinkle text-ink hover:bg-raised";
  return (
    <Link href={href} className={`${base} ${style}`}>
      {children}
    </Link>
  );
}

/** SiteHeader is the top bar on every page. */
export function SiteHeader() {
  const links = [
    { href: "/app", label: copy.nav.overview },
    { href: "/app/messages", label: copy.nav.messages },
    { href: "/app/evidence", label: copy.nav.evidence },
    { href: "/app/diagnostics", label: copy.nav.diagnostics },
    { href: "/guide", label: copy.nav.guide },
  ];
  return (
    <header className="border-b border-line">
      <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-base font-bold text-ink">
          <Mark />
          {copy.site.name}
        </Link>
        <NavLinks links={links} />
      </nav>
    </header>
  );
}

/** Mark is the product glyph: a message path that loops back to its destination. */
export function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none">
      <rect width="24" height="24" rx="2" fill="#0000ff" />
      <path d="M6 16V9.5a3.5 3.5 0 0 1 7 0V14a3 3 0 0 0 6 0V8" stroke="#fff" strokeWidth="2" strokeLinecap="square" />
      <path d="M16.5 10.5 19 8l2.5 2.5" stroke="#fff" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

/** SiteFooter repeats what the product is and its honest scope on every page. */
export function SiteFooter() {
  const columns = [
    {
      title: "Product",
      links: [
        { href: "/app", label: copy.nav.overview },
        { href: "/app/messages", label: copy.nav.messages },
        { href: "/app/evidence", label: copy.nav.evidence },
        { href: "/app/diagnostics", label: copy.nav.diagnostics },
      ],
    },
    {
      title: "Operators",
      links: [
        { href: "/guide", label: copy.nav.guide },
        { href: "/security", label: copy.nav.security },
        { href: "/status", label: copy.nav.status },
      ],
    },
    {
      title: "Source",
      links: [
        { href: "https://github.com/gsoffmarket/reprise", label: copy.nav.repository },
        { href: "https://github.com/gsoffmarket/reprise/tree/main/evidence/runs", label: "Run records" },
        { href: "https://github.com/gsoffmarket/reprise/blob/main/deployments/testnet/manifest.json", label: "Deployment" },
      ],
    },
  ];
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <p className="flex items-center gap-2 font-bold text-ink">
            <Mark />
            {copy.site.name}
          </p>
          <p className="mt-3 max-w-[36ch] text-sm leading-relaxed text-muted">{copy.footer.blurb}</p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <p className="label">{column.title}</p>
            <ul className="mt-3 space-y-2 text-sm">
              {column.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="text-body hover:text-ink">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <p className="mx-auto max-w-[1200px] px-4 py-5 font-mono text-[11px] uppercase text-muted sm:px-6">{copy.footer.legal}</p>
      </div>
    </footer>
  );
}
