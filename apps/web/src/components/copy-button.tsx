"use client";

import { useState } from "react";

/** CopyButton copies the full value of an abbreviated hash or address. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex min-h-6 min-w-6 items-center justify-center rounded-xs px-1 text-muted hover:bg-raised hover:text-ink"
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
    >
      <span aria-hidden="true">{copied ? "✓" : "⧉"}</span>
    </button>
  );
}
