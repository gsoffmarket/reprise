import Link from "next/link";
import { Code, Page, Section } from "@/components/prose";

export const metadata = { title: "Integration guide" };

export default function Guide() {
  return (
    <Page
      toc={["What your application needs", "Deploy an instance", "Recovery policy", "Outcomes you will see", "Operator runbook"]}
      title="Integration guide"
      intro="Reprise recovers messages for LayerZero V2 applications that opt in. The source app enrolls each message it sends; the receiver says when it can accept one; Reprise does the waiting and the retrying."
    >
      <Section title="What your application needs">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-ink">Source:</strong> inherit <code className="font-mono text-[14px]">RepriseSourceNotice</code> and call{" "}
            <code className="font-mono text-[14px]">_enroll(guid, nonce, message, executionGas, requestedExpiry)</code> right after your
            OApp&apos;s <code className="font-mono text-[14px]">_lzSend</code>, in the same transaction. Messages up to 512 bytes, no native value, no extra data.
          </li>
          <li>
            <strong className="text-ink">Receiver:</strong> implement <code className="font-mono text-[14px]">IRecoveryReadiness.ready(laneId, packet)</code> as a
            cheap view, and emit <code className="font-mono text-[14px]">RecoveryReady</code> when the receiver becomes able to accept messages again.
          </li>
          <li>
            <strong className="text-ink">Ownership:</strong> the account that creates the registry must own the receiver. Reprise never recovers messages for an
            application that has not opted in.
          </li>
        </ul>
        <p>
          The demo contracts in <code className="font-mono text-[14px]">packages/contracts/src/demo</code> are complete examples of both sides.
        </p>
      </Section>

      <Section title="Deploy an instance">
        <p>Each application gets its own registry and executor on Base Sepolia and its own reactive contract on Lasna, so funds and queues never mix.</p>
        <p>
          <Link href="/app/applications/new" className="text-periwinkle underline-offset-4 hover:underline">
            Set it up in your browser
          </Link>
          : connect a testnet wallet, check your contracts or create a sample pair, and confirm each step. To deploy from the command line instead:
        </p>
        <Code>{`git clone https://github.com/gsoffmarket/reprise && cd reprise
pnpm install && (cd packages/contracts && forge build)
cast wallet import reprise-deployer --interactive
REPRISE_DEPLOYER=<your address> ./scripts/deploy-testnet.sh`}</Code>
        <p>
          The script deploys in dependency order (registry, reactive contract, executor), funds both Reactive ledgers, records every address in{" "}
          <code className="font-mono text-[14px]">deployments/testnet/manifest.json</code> and resumes from the last finished step if interrupted.
        </p>
      </Section>

      <Section title="Recovery policy">
        <p>Policies live in the Base registry and are mirrored to Lasna through events. The deployed default:</p>
        <Code>{`grace 30 s · cooldown 20 s · callback timeout 180 s · window 24 h
execution gas steps 150,000 / 250,000 / 400,000 · callback gas 1,000,000
3 execution attempts · 8 checks per message · 24 checks per hour · 12 active messages`}</Code>
        <p>
          Hard limits in <code className="font-mono text-[14px]">PolicyRules</code> bound every field. Publishing a new version freezes work queued under the old one
          until an operator authorizes a recheck.
        </p>
      </Section>

      <Section title="Outcomes you will see">
        <dl className="divide-y divide-line rounded-xs border border-line">
          {[
            ["WAIT", "Verified, but the receiver is not ready, the app is paused or a cooldown applies. No delivery attempt."],
            ["NOT_VERIFIED", "No pending commitment yet. Rechecked within the check budget."],
            ["EXECUTED", "The original packet ran and the endpoint commitment cleared."],
            ["RETRY_REVERTED", "The attempt reverted; the next gas step is used only if the policy allows it."],
            ["NO_PENDING", "Reprise saw the message verified and now the commitment is gone: someone else delivered it. Reprise stops."],
            ["NEEDS_REVIEW", "A budget ran out or the result is unsafe to retry. An operator decides."],
          ].map(([term, text]) => (
            <div key={term} className="grid gap-1 px-4 py-3 sm:grid-cols-[160px_1fr]">
              <dt className="font-mono text-[13px] text-ink">{term}</dt>
              <dd className="text-sm">{text}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Operator runbook">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Diagnose from the message timeline: cause, decision, action.</li>
          <li>If unsure, pause recovery for the app in the registry. In-flight transactions may already have executed.</li>
          <li>Fund and settle debt: Lasna reserves via the system contract, Base reserves via the callback proxy.</li>
          <li>Cancel or authorize a recheck per message. Rechecks never reset lifetime caps or extend the deadline.</li>
          <li>Unpause. Cron is optional: events wake the reactive contract, cron only reconciles missed ones and is billed every tick.</li>
        </ol>
        <p>The application page offers the same controls to the owner's wallet. From the command line:</p>
        <Code>{`./scripts/demo.sh status | pause | resume | cron on|off | app-pause | app-unpause`}</Code>
      </Section>
    </Page>
  );
}
