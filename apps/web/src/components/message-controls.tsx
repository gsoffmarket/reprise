import { type Address, type Hex, encodeFunctionData } from "viem";
import { baseSepolia } from "viem/chains";
import { commitment, executorAbi, registryAbi } from "@reprise/shared";
import type { Application } from "@/lib/applications";
import { readPolicy } from "@/lib/instance";
import type { StoredEvent } from "@/lib/timeline";
import { Action, OwnerNote } from "./action";
import { WalletButton } from "./wallet-button";

/** MessageControls lets the owner act on a message that has not been delivered. Every action runs the same
 * on-chain checks and shares the same limits as automatic recovery. */
export async function MessageControls({ application, enrollment }: { application: Application; enrollment: StoredEvent }) {
  const current = await readPolicy(application);
  if (current === null) return null;
  const messageId = enrollment.args.messageId as Hex;
  const { guid, message } = enrollment.args as { guid: Hex; message: Hex };
  const onRegistry = (data: Hex) => ({ chainId: baseSepolia.id, to: application.registry as Address, data });
  const actions = [
    {
      label: "Retry now",
      body: "Check the message on Base Sepolia and deliver it at once if the app is ready.",
      transaction: {
        chainId: baseSepolia.id,
        to: application.executor as Address,
        data: encodeFunctionData({ abi: executorAbi, functionName: "manualRetry", args: [messageId, current.policy.version] }),
      },
    },
    {
      label: "Let Reprise try again",
      body: "Reopen a message Reprise has stopped on. Its limits and deadline stay as they were.",
      transaction: onRegistry(encodeFunctionData({ abi: registryAbi, functionName: "authorizeRecheck", args: [messageId, commitment(guid, message)] })),
    },
    {
      label: "Stop retrying",
      body: "Reprise leaves this message alone. LayerZero or anyone else can still deliver it.",
      transaction: onRegistry(encodeFunctionData({ abi: registryAbi, functionName: "cancelMessage", args: [messageId] })),
    },
  ];
  return (
    <section aria-labelledby="operator" className="mt-6 rounded-xs border border-line bg-panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="operator" className="text-base">
            Act on this message
          </h2>
          <div className="mt-1">
            <OwnerNote owner={current.admin} />
          </div>
        </div>
        <WalletButton />
      </div>
      <ul className="mt-5 grid gap-px overflow-hidden rounded-xs border border-line bg-line md:grid-cols-3">
        {actions.map((action) => (
          <li key={action.label} className="flex flex-col justify-between gap-4 bg-canvas p-5 text-sm">
            <p>{action.body}</p>
            <Action owner={current.admin} transaction={action.transaction}>
              {action.label}
            </Action>
          </li>
        ))}
      </ul>
    </section>
  );
}
