"use client";

import { useState } from "react";
import { type Address, type Hex, encodeFunctionData } from "viem";
import { baseSepolia } from "viem/chains";
import { type DecodedPolicy, registryAbi } from "@reprise/shared";
import { Action } from "./action";

type NumberKey = { [K in keyof DecodedPolicy]: DecodedPolicy[K] extends number | bigint ? K : never }[keyof DecodedPolicy];

const numbers: { key: Exclude<NumberKey, "version">; label: string; help: string }[] = [
  { key: "graceSeconds", label: "Grace after a send (seconds)", help: "How long LayerZero's own executor gets first." },
  { key: "cooldownSeconds", label: "Cooldown between checks (seconds)", help: "The shortest wait before looking again." },
  { key: "callbackTimeoutSeconds", label: "Callback timeout (seconds)", help: "When an unanswered check counts as lost." },
  { key: "recoveryWindowSeconds", label: "Recovery window (seconds)", help: "Reprise gives up after this. Up to 604,800 (7 days)." },
  { key: "callbackGasLimit", label: "Callback gas limit", help: "Must cover the largest gas step and about 250,000 for checks." },
  { key: "maxExecutionAttempts", label: "Delivery attempts per message", help: "At most one per gas step." },
  { key: "maxChecks", label: "Checks per message", help: "Up to 12." },
  { key: "maxChecksPerHour", label: "Checks per hour", help: "Across the whole application. Up to 60." },
  { key: "maxEnrolled", label: "Messages followed at once", help: "Up to 32." },
];

const switches = [
  { key: "allowConditionRecovery", label: "Wait for the app to be ready, then retry" },
  { key: "allowGasRecovery", label: "Retry with more gas when a delivery ran out" },
  { key: "enabled", label: "Recovery enabled on this route" },
] as const;

const field = "mt-2 block min-h-11 w-full rounded-xs border border-steel bg-canvas px-3 font-mono text-[13px] text-ink";

/** PolicyEditor edits a lane's policy and publishes it as the next version. The registry validates it: the
 * transaction is run against the chain before signing, and the rule it breaks is shown. */
export function PolicyEditor({ owner, registry, laneId, policy }: { owner: string; registry: Address; laneId: Hex; policy: DecodedPolicy }) {
  const [draft, setDraft] = useState(policy);
  const changes = [
    ...numbers.filter(({ key }) => draft[key] !== policy[key]).map(({ key, label }) => `${label}: ${policy[key]} → ${draft[key]}`),
    ...switches.filter(({ key }) => draft[key] !== policy[key]).map(({ key, label }) => `${label}: ${policy[key] ? "on" : "off"} → ${draft[key] ? "on" : "off"}`),
    ...draft.executionGasSteps.flatMap((step, index) => (step === policy.executionGasSteps[index] ? [] : [`Gas step ${index + 1}: ${policy.executionGasSteps[index]} → ${step}`])),
  ];

  // Digits only, so a half-typed value is never NaN; contract integer types decide number or bigint.
  function setNumber(key: (typeof numbers)[number]["key"], text: string) {
    const digits = text.replaceAll(/\D/g, "").slice(0, 9) || "0";
    setDraft({ ...draft, [key]: typeof policy[key] === "bigint" ? BigInt(digits) : Number(digits) });
  }

  function setStep(index: number, text: string) {
    const steps = draft.executionGasSteps.map((step, at) => (at === index ? Number(text.replaceAll(/\D/g, "").slice(0, 9)) : step));
    setDraft({ ...draft, executionGasSteps: steps as unknown as DecodedPolicy["executionGasSteps"] });
  }

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="text-base font-bold text-ink">Gas steps</legend>
        <p className="mt-1 text-sm text-muted">Each retry uses the next step up. Use 0 for an unused step.</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {draft.executionGasSteps.map((step, index) => (
            <label key={index} className="text-sm">
              Step {index + 1}
              <input inputMode="numeric" value={step} onChange={(event) => setStep(index, event.target.value)} className={field} />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-base font-bold text-ink">Timing and limits</legend>
        <div className="mt-3 grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {numbers.map(({ key, label, help }) => (
            <label key={key} className="text-sm">
              {label}
              <input inputMode="numeric" value={draft[key].toString()} onChange={(event) => setNumber(key, event.target.value)} className={field} />
              <span className="mt-1.5 block text-[13px] text-muted">{help}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-1">
        <legend className="text-base font-bold text-ink">Behaviour</legend>
        {switches.map(({ key, label }) => (
          <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.checked })} className="size-4 accent-periwinkle" />
            {label}
          </label>
        ))}
      </fieldset>

      <section aria-labelledby="changes" className="rounded-xs border border-line bg-panel p-5">
        <h2 id="changes" className="text-base">
          Publish version {(policy.version + 1n).toString()}
        </h2>
        {changes.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Nothing changed yet.</p>
        ) : (
          <>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              {changes.map((change) => (
                <li key={change}>{change}</li>
              ))}
            </ul>
            <p className="mt-4 max-w-[72ch] text-sm text-amber">Messages waiting under version {policy.version.toString()} stop until you recheck them.</p>
            <div className="mt-4">
              <Action
                owner={owner}
                prepare={() => ({
                  chainId: baseSepolia.id,
                  to: registry,
                  data: encodeFunctionData({ abi: registryAbi, functionName: "updatePolicy", args: [laneId, { ...draft, version: policy.version + 1n }] }),
                })}
              >
                Publish policy
              </Action>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
