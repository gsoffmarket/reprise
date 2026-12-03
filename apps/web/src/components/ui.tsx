import Link from "next/link";
import type { ReactNode } from "react";
import { copy } from "@/copy";
import { short, txUrl } from "@/lib/chains";
import type { Tone } from "@/lib/timeline";
import { CopyButton } from "./copy-button";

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
      <nav aria-label="Main" className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-5 sm:px-6">
        <Link href="/" className="text-base font-bold text-ink">
          {copy.site.name}
        </Link>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="label hover:text-ink">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

/** SiteFooter repeats the honest scope of the product on every page. */
export function SiteFooter() {
  const links = [
    { href: "https://github.com/gsoffmarket/reprise", label: copy.nav.repository },
    { href: "/guide", label: copy.nav.guide },
    { href: "/security", label: copy.nav.security },
    { href: "/status", label: copy.nav.status },
  ];
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-4 px-4 py-8 sm:px-6">
        <p className="label">Open-source · Testnet deployment · no audit</p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1">
          {links.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="label hover:text-ink">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
