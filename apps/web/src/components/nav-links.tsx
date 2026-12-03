"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type NavLink = { href: string; label: string };

function isActive(path: string, href: string): boolean {
  return href === "/app" ? path === "/app" : path.startsWith(href);
}

/** NavLinks shows the links inline from tablet width up and behind a hamburger menu on phones. The
 * current section is marked for sighted and screen-reader users alike. */
export function NavLinks({ links }: { links: NavLink[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  // A navigation closes the menu; so does Escape, returning focus to the button that opened it.
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <ul className="hidden gap-x-5 md:flex">
        {links.map((link) => {
          const active = isActive(path, link.href);
          return (
            <li key={link.href}>
              <Link href={link.href} aria-current={active ? "page" : undefined} className={`label hover:text-ink ${active ? "text-ink before:text-periwinkle" : ""}`}>
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>

      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
        className="-mr-2 inline-flex size-11 items-center justify-center rounded-xs text-ink hover:bg-raised md:hidden"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="square">
          {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>

      <div id="mobile-menu" hidden={!open} className="absolute inset-x-0 top-full z-40 border-b border-line bg-canvas md:hidden">
        <ul className="mx-auto max-w-[1200px] px-4 py-2">
          {links.map((link) => {
            const active = isActive(path, link.href);
            return (
              <li key={link.href} className="border-b border-line last:border-b-0">
                <Link
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-12 items-center justify-between text-base ${active ? "text-ink" : "text-body"}`}
                >
                  {link.label}
                  {active ? <span className="font-mono text-[12px] uppercase text-periwinkle">Current</span> : <span aria-hidden="true" className="text-muted">→</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
