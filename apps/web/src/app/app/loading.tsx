import { SiteHeader } from "@/components/ui";

/** Loading holds the layout while chain data is read, so nothing jumps when it arrives. */
export default function Loading() {
  return (
    <>
      <SiteHeader />
      <main id="main" aria-busy="true" className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <p className="sr-only">Reading message and contract state…</p>
        <div className="h-9 w-56 animate-pulse rounded-xs bg-panel" />
        <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="h-[104px] animate-pulse rounded-xs border border-line bg-panel" />
          ))}
        </div>
        <div className="mt-12 h-64 animate-pulse rounded-xs border border-line bg-panel" />
      </main>
    </>
  );
}
