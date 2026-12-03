import { Page, Section } from "@/components/prose";

export const metadata = { title: "Security and limitations" };

export default function Security() {
  return (
    <Page toc={["What Reprise can and cannot do", "Trust assumptions", "Known limits", "Reporting a vulnerability"]} title="Security and limitations" intro="Reprise is a testnet deployment built for the Reactive Omni Buildathon. It has not been audited and holds no real funds.">
      <Section title="What Reprise can and cannot do">
        <ul className="list-disc space-y-2 pl-5">
          <li>It only ever calls the endpoint&apos;s lzReceive with the original, enrolled packet, zero value and empty extra data.</li>
          <li>It never sends a new source message, and never calls clear, skip, burn or nilify.</li>
          <li>No delivery attempt happens unless the endpoint&apos;s pending commitment equals the enrolled one.</li>
          <li>The executor accepts callbacks only from the Reactive callback proxy, on behalf of its own reactive contract.</li>
          <li>The Base registry is the authority. Pause and cancel take effect there even if the Lasna mirror is behind.</li>
          <li>The web app and indexer hold no keys. Stopping every Reprise server does not stop recovery.</li>
        </ul>
      </Section>
      <Section title="Trust assumptions">
        <p>
          Reprise relies on LayerZero&apos;s configured verification, the Reactive Network delivering subscribed events and callbacks, the source app&apos;s enrollment and
          the receiver&apos;s readiness signal. It does not add verification security or fix application bugs.
        </p>
      </Section>
      <Section title="Known limits">
        <ul className="list-disc space-y-2 pl-5">
          <li>LzReceiveAlert is publicly emittable. It is only a hint; matching alerts still cost the reactive contract a reaction.</li>
          <li>If another executor delivers a message before Reprise ever sees it verified, Reprise cannot distinguish that from &quot;not yet verified&quot; and stops after its check budget. The read model still proves the external delivery.</li>
          <li>Events missed while a reactive contract is in debt are not replayed by the network.</li>
          <li>Cron ticks are billed whether or not anything is due.</li>
        </ul>
      </Section>
      <Section title="Reporting a vulnerability">
        <p>
          Please report privately through{" "}
          <a className="text-periwinkle underline-offset-4 hover:underline" href="https://github.com/gsoffmarket/reprise/security/advisories/new">
            GitHub security advisories
          </a>
          . Do not open a public issue.
        </p>
      </Section>
    </Page>
  );
}
