import { notFound } from "next/navigation";
import { type Address, encodeFunctionData, formatEther, isAddress, parseAbi } from "viem";
import { baseSepolia } from "viem/chains";
import { demoReceiverAbi, reactiveAbi, registryAbi } from "@reprise/shared";
import { Action, OwnerNote } from "@/components/action";
import { MessageTable } from "@/components/message-table";
import { PageIntro } from "@/components/page-intro";
import { Badge, ButtonLink, SiteFooter, SiteHeader } from "@/components/ui";
import { WalletButton } from "@/components/wallet-button";
import { demoScope, findApplication } from "@/lib/applications";
import { addressUrl, short } from "@/lib/chains";
import { db } from "@/lib/db";
import { type Instance, readInstance, readSandbox } from "@/lib/instance";
import { listMessages } from "@/lib/messages";
import { callbackProxy, lasna, reactiveSystem } from "@/lib/networks";
import { reserves } from "@/lib/setup";

export const dynamic = "force-dynamic";
export const metadata = { title: "Application" };

const payable = parseAbi(["function depositTo(address) payable"]);

function conditions(instance: Instance) {
  return [
    { label: "Recovery is switched on", met: !instance.paused && instance.laneEnabled, fix: "Resume recovery below." },
    { label: "Scheduler is connected to the executor", met: instance.connected, fix: "Finish the last setup step." },
    {
      label: "Scheduler has the latest policy",
      met: instance.mirroredVersion === instance.policyVersion,
      fix: `Base has version ${instance.policyVersion}, Lasna has ${instance.mirroredVersion}. This normally catches up within a minute.`,
    },
    { label: "Scheduler has funds", met: instance.reactiveReserves > 0n, fix: "Add lREACT below." },
    { label: "Executor has funds", met: instance.executorReserves > 0n, fix: "Add ETH below." },
  ];
}

export default async function ApplicationPage({ params }: { params: Promise<{ registry: string }> }) {
  const { registry } = await params;
  if (!isAddress(registry, { strict: false })) notFound();
  const application = await findApplication(db(), registry);
  if (application === null) notFound();
  const [instance, messages] = await Promise.all([readInstance(application), listMessages(db(), 50, application)]);
  const sandbox = instance === null ? null : await readSandbox(application, instance.admin);
  const health = instance === null ? [] : conditions(instance);
  const active = health.every((condition) => condition.met);
  const isDemo = application.registry === demoScope.registry;

  const onRegistry = (data: `0x${string}`) => ({ chainId: baseSepolia.id, to: application.registry as Address, data });
  const onReactive = (data: `0x${string}`) => ({ chainId: lasna.id, to: application.reactive as Address, data });
  const onReceiver = (functionName: "pause" | "resume") => ({
    chainId: baseSepolia.id,
    to: application.receiver as Address,
    data: encodeFunctionData({ abi: demoReceiverAbi, functionName }),
  });

  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageIntro
          eyebrow="Applications"
          title={isDemo ? "Reprise demo" : `Application ${short(application.receiver)}`}
          intro={instance ? <OwnerNote owner={instance.admin} /> : "The chains could not be read just now. Recorded messages are still shown below."}
          aside={<WalletButton />}
        >
          {instance ? (
            <div className="mt-6">
              <Badge tone={active ? "ok" : instance.paused ? "wait" : "fail"}>{active ? "Active" : instance.paused ? "Paused" : "Needs attention"}</Badge>
            </div>
          ) : null}
        </PageIntro>

        <div className="mx-auto max-w-[1200px] space-y-10 px-4 py-10 sm:px-6">
          {instance ? (
            <section aria-labelledby="health">
              <h2 id="health" className="text-xl">
                Health
              </h2>
              <ul className="mt-4 divide-y divide-line rounded-xs border border-line bg-panel">
                {health.map((condition) => (
                  <li key={condition.label} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
                    <Badge tone={condition.met ? "ok" : "wait"}>{condition.met ? "Yes" : "No"}</Badge>
                    <span className="text-ink">{condition.label}</span>
                    {condition.met ? null : <span className="text-muted">{condition.fix}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {instance && sandbox ? (
            <section aria-labelledby="try" className="rounded-xs border border-line bg-panel p-5">
              <h2 id="try" className="text-xl">
                Try a recovery
              </h2>
              <p className="mt-2 max-w-[72ch] text-sm">
                Create a real failure, then watch Reprise deliver the original message. The receiving app is currently{" "}
                <strong className={sandbox.paused ? "text-amber" : "text-lime"}>{sandbox.paused ? "paused" : "accepting messages"}</strong>.
              </p>
              <ol className="mt-5 grid gap-px overflow-hidden rounded-xs border border-line bg-line md:grid-cols-3">
                <li className="space-y-3 bg-canvas p-5">
                  <p className="text-sm">1. Pause the receiving app so the delivery fails.</p>
                  <Action owner={instance.admin} transaction={onReceiver("pause")}>
                    Pause the app
                  </Action>
                </li>
                <li className="space-y-3 bg-canvas p-5">
                  <p className="text-sm">2. Send a message. LayerZero takes about a minute to try it.</p>
                  <Action owner={instance.admin} transaction={sandbox.send}>
                    Send a message
                  </Action>
                </li>
                <li className="space-y-3 bg-canvas p-5">
                  <p className="text-sm">3. Resume the app. Reprise notices and delivers the message.</p>
                  <Action owner={instance.admin} transaction={onReceiver("resume")}>
                    Resume the app
                  </Action>
                </li>
              </ol>
              <div className="mt-5 space-y-3">
                <p className="max-w-[72ch] text-sm">
                  Or send a message with too little gas and let Reprise retry it with more. Switch on scheduled checks first, because nothing else will wake the scheduler.
                </p>
                <Action owner={instance.admin} transaction={sandbox.sendStarved}>
                  Send with too little gas
                </Action>
              </div>
            </section>
          ) : null}

          <section aria-labelledby="messages">
            <h2 id="messages" className="text-xl">
              Messages
            </h2>
            <div className="mt-4">
              <MessageTable messages={messages} empty="No messages yet. They appear here about a minute after your application sends one." />
            </div>
          </section>

          {instance ? (
            <section aria-labelledby="controls">
              <h2 id="controls" className="text-xl">
                Controls
              </h2>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {[
                  {
                    title: "Recovery",
                    body: instance.paused ? "Reprise is not retrying anything for this application." : "Pausing stops every retry at once. Messages are kept and continue after you resume.",
                    action: (
                      <Action owner={instance.admin} transaction={onRegistry(encodeFunctionData({ abi: registryAbi, functionName: "setAppPaused", args: [!instance.paused] }))}>
                        {instance.paused ? "Resume recovery" : "Pause recovery"}
                      </Action>
                    ),
                  },
                  {
                    title: "Scheduled checks",
                    body: instance.cronEnabled
                      ? "On. The scheduler also wakes about every two minutes, and every tick is billed in lREACT. Switch it off when nothing is pending."
                      : "Off. Events still wake the scheduler. Scheduled checks catch anything an event missed, and are needed for gas retries.",
                    action: (
                      <Action owner={instance.admin} transaction={onReactive(encodeFunctionData({ abi: reactiveAbi, functionName: "setCron", args: [!instance.cronEnabled] }))}>
                        {instance.cronEnabled ? "Switch off" : "Switch on"}
                      </Action>
                    ),
                  },
                  {
                    title: "Scheduler funds",
                    body: `${Number(formatEther(instance.reactiveReserves)).toFixed(4)} lREACT on Reactive Lasna. A reaction costs about 0.015.`,
                    action: (
                      <Action
                        owner={instance.admin}
                        transaction={{
                          chainId: lasna.id,
                          to: reactiveSystem,
                          value: reserves.reactive,
                          data: encodeFunctionData({ abi: payable, functionName: "depositTo", args: [application.reactive as Address] }),
                        }}
                      >
                        Add 1 lREACT
                      </Action>
                    ),
                  },
                  {
                    title: "Executor funds",
                    body: `${Number(formatEther(instance.executorReserves)).toFixed(5)} ETH on Base Sepolia, spent on each check and delivery.`,
                    action: (
                      <Action
                        owner={instance.admin}
                        transaction={{
                          chainId: baseSepolia.id,
                          to: callbackProxy,
                          value: reserves.executor,
                          data: encodeFunctionData({ abi: payable, functionName: "depositTo", args: [application.executor as Address] }),
                        }}
                      >
                        Add 0.001 ETH
                      </Action>
                    ),
                  },
                ].map((control) => (
                  <div key={control.title} className="flex flex-col justify-between gap-4 rounded-xs border border-line bg-panel p-5">
                    <div>
                      <h3 className="text-base">{control.title}</h3>
                      <p className="mt-2 text-sm">{control.body}</p>
                    </div>
                    {control.action}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xs border border-line bg-panel p-5">
                <p className="max-w-[60ch] text-sm">
                  Recovery policy version {instance.policyVersion.toString()} sets the gas steps, waiting times and limits.
                </p>
                <ButtonLink href={`/app/applications/${application.registry}/policy`} variant="ghost">
                  Edit policy
                </ButtonLink>
              </div>
            </section>
          ) : null}

          <section aria-labelledby="contracts">
            <h2 id="contracts" className="text-xl">
              Contracts
            </h2>
            <ul className="mt-4 grid gap-px overflow-hidden rounded-xs border border-line bg-line sm:grid-cols-2 lg:grid-cols-5">
              {[
                ["Sender", "11155111", application.sender],
                ["Scheduler", "5318007", application.reactive],
                ["Registry", "84532", application.registry],
                ["Executor", "84532", application.executor],
                ["Receiver", "84532", application.receiver],
              ].map(([label, chainId, address]) => (
                <li key={label} className="bg-panel p-4 text-sm">
                  <p>{label}</p>
                  <a href={addressUrl(chainId as string, address as string)} target="_blank" rel="noreferrer" className="mt-1 inline-block font-mono text-[13px] text-periwinkle hover:underline">
                    {short(address as string)} ↗
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
