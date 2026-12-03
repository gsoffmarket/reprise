"use client";

// Keeps a page showing chain data current: refreshes the server-rendered data on an interval while the
// tab is visible, and says how fresh it is. Nothing is polled while the tab is hidden.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const REFRESH_SECONDS = 15;

/** Live shows a pulsing indicator and the age of the data, and refreshes it every 15 seconds. */
export function Live() {
  const router = useRouter();
  const [age, setAge] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return;
      setAge((seconds) => {
        if (seconds + 1 < REFRESH_SECONDS) return seconds + 1;
        router.refresh();
        return 0;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <span className="inline-flex items-center gap-2 rounded-xs border border-line bg-panel px-2.5 py-1 font-mono text-[11px] uppercase text-muted">
      <span aria-hidden="true" className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-lime opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-lime" />
      </span>
      <span className="text-lime">Live</span>
      <span aria-live="off">· updated {age === 0 ? "just now" : `${age} s ago`}</span>
    </span>
  );
}
