"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** NavLinks marks the section the visitor is in, for sighted and screen-reader users alike. */
export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1">
      {links.map((link) => {
        const active = link.href === "/app" ? path === "/app" : path.startsWith(link.href);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`label hover:text-ink ${active ? "text-ink before:text-periwinkle" : ""}`}
            >
              {link.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
