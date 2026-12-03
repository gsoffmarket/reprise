// Turns the stored events of one message into what the workspace shows: its state on each axis, the
// cause → decision → action line, and a timeline ordered by cause rather than by clock.
//
// Why not by clock: each chain stamps its own blocks, and Lasna's clock runs a second or two ahead of
// Base Sepolia's, so a Lasna observation can carry an earlier timestamp than the Base event it reacts
// to. causalOrder merges the chains' own block orders, correcting that skew and never placing an event
// before the one that caused it.
import { outcomeAt, reasonAt, recoveryStatusAt } from "@reprise/shared";
import { formatUnits } from "viem";
import { short } from "./chains.ts";

/** StoredEvent is one chain_logs row as the web app reads it. */
export type StoredEvent = {
  chainId: string;
  blockNumber: number;
  blockTime: Date;
  txHash: string;
  logIndex: number;
  eventName: string;
  args: Record<string, unknown>;
};

/** Tone drives colour and icon; every tone also has a text label. */
export type Tone = "neutral" | "info" | "wait" | "ok" | "fail";

/** TimelineEntry is one line of a message's history. */
export type TimelineEntry = StoredEvent & { title: string; detail: string | null; tone: Tone };

/** Delivery is positive evidence that the receiver ran the original message, and who caused it. */
export type Delivery = { actor: "reprise" | "external"; txHash: string; blockTime: Date } | null;

/** Scheduler is where Reprise's own contract stands on a message. It is separate from delivery: another
 * executor can deliver a message Reprise had already given up on. */
export type Scheduler = { status: string; label: string; explanation: string };

/** MessageView is everything the message page renders. */
export type MessageView = {
  timeline: TimelineEntry[];
  protocolState: "SOURCE_SENT" | "VERIFIED_PENDING" | "FAILURE_REPORTED" | "DELIVERED";
  scheduler: Scheduler | null;
  delivery: Delivery;
  checks: number;
  attempts: number;
  cause: string;
  decision: string;
  action: string;
};

const humanReason: Record<string, string> = {
  GRACE: "inside the grace period",
  RECEIVER_PAUSED: "receiver paused",
  READINESS_FALSE: "receiver not ready",
  READINESS_UNKNOWN: "receiver readiness unknown",
  NOT_VERIFIED: "not yet verified on Base Sepolia",
  NONCE_GAP: "an earlier message is still unverified",
  COOLDOWN: "cooling down after the last attempt",
  RATE_CAP: "hourly check limit reached",
  APP_PAUSED: "recovery paused for this application",
  CALLBACK_TIMEOUT: "no callback result arrived in time",
  GAS_RETRY_ALLOWED: "policy allows a retry with more gas",
  DELIVERY_PROVEN: "delivery proven",
  POLICY_VERSION: "policy changed",
  GENERATION: "superseded by an operator recheck",
};

const humanStatus: Record<string, string> = {
  WAIT_GRACE: "waiting for the grace period",
  WAIT_CONDITION: "waiting for the receiver",
  WAIT_VERIFICATION: "waiting for verification",
  WAIT_COOLDOWN: "waiting out the cooldown",
  REQUESTED: "checking on Base Sepolia",
  STOPPED_DELIVERED: "stopped after delivery",
  STOPPED_NO_PENDING: "stopped: no pending commitment",
  EXPIRED: "stopped: recovery window ended",
  CANCELLED: "stopped: cancelled by the operator",
  NEEDS_REVIEW: "stopped: needs operator review",
  SUSPENDED_POLICY: "suspended by a policy change",
};

function statusText(status: string): string {
  return humanStatus[status] ?? status.toLowerCase().replaceAll("_", " ");
}

function reasonText(reason: string): string {
  return humanReason[reason] ?? reason.toLowerCase().replaceAll("_", " ");
}

function num(value: unknown): number {
  return Number(value);
}

/** describe turns one stored event into its human title, detail and tone. */
export function describe(event: StoredEvent): Omit<TimelineEntry, keyof StoredEvent> {
  const a = event.args;
  switch (event.eventName) {
    case "PacketEnrolled":
      return {
        title: "Message sent and enrolled",
        detail: `Nonce ${a.nonce}, original execution gas ${Number(a.originalExecutionGas).toLocaleString("en")}`,
        tone: "neutral",
      };
    case "Enrolled":
      return { title: "Reactive contract enrolled the message", detail: null, tone: "info" };
    case "PacketVerified":
      return { title: "Verified on Base Sepolia", detail: "Payload hash committed at the endpoint", tone: "neutral" };
    case "LzReceiveAlert":
      return {
        title: "Execution failure reported",
        detail: `By ${short(String(a.executor))}. The alert alone does not prove a failed execution.`,
        tone: "fail",
      };
    case "AlertObserved":
      return { title: a.matched ? "Reactive contract matched the alert" : "Alert ignored: not enrolled", detail: null, tone: "info" };
    case "RecoveryDecision": {
      const status = recoveryStatusAt(num(a.status));
      return { title: `Scheduler ${statusText(status)}`, detail: reasonText(reasonAt(num(a.reason))), tone: "info" };
    }
    case "CallbackRequested":
      return {
        title: `Reactive requested check #${a.sequence}`,
        detail: `Callback gas limit ${Number(a.gasLimit).toLocaleString("en")}, policy v${a.policyVersion}`,
        tone: "info",
      };
    case "MessageRegistered":
      return { title: "Executor recorded the canonical packet", detail: null, tone: "neutral" };
    case "AttemptResult": {
      const outcome = outcomeAt(num(a.outcome));
      const reason = reasonAt(num(a.reason));
      if (outcome === "EXECUTED") return { title: "Original message executed", detail: "Endpoint commitment cleared", tone: "ok" };
      if (outcome === "WAIT") return { title: "Waiting, no delivery attempt", detail: reasonText(reason), tone: "wait" };
      if (outcome === "NOT_VERIFIED") return { title: "Not yet verified", detail: "Checked again after cooldown", tone: "wait" };
      if (outcome === "RETRY_REVERTED") return { title: "Retry reverted", detail: reasonText(reason), tone: "fail" };
      return { title: `Check result: ${outcome.toLowerCase().replaceAll("_", " ")}`, detail: reasonText(reason), tone: "fail" };
    }
    case "ExecutionAttempt":
      return {
        title: a.success ? "Endpoint lzReceive succeeded" : "Endpoint lzReceive reverted",
        detail: `${Number(a.executionGas).toLocaleString("en")} execution gas`,
        tone: a.success ? "ok" : "fail",
      };
    case "ResultObserved":
      return { title: "Reactive contract consumed the result", detail: null, tone: "info" };
    case "PacketDelivered":
      return { title: "Endpoint delivered the packet", detail: null, tone: "ok" };
    case "DemoDelivered":
      return {
        title: `Application paid ${formatUnits(BigInt(String(a.amount)), 18)} rDEMO`,
        detail: `To ${short(String(a.beneficiary))}`,
        tone: "ok",
      };
    case "ReceiverPausedChanged":
      return { title: a.paused ? "Operator paused the receiver" : "Operator resumed the receiver", detail: null, tone: "neutral" };
    case "PolicyConfigured":
      return { title: `Recovery policy v${a.version} published`, detail: "Registry on Base Sepolia", tone: "neutral" };
    case "AppPaused":
      return { title: a.paused ? "Recovery paused for the app" : "Recovery unpaused for the app", detail: null, tone: "neutral" };
    case "CronChanged":
      return { title: a.enabled ? "Cron reconciliation switched on" : "Cron reconciliation switched off", detail: null, tone: "neutral" };
    case "RecoveryReady":
      return { title: "Receiver signalled it is ready", detail: `Readiness epoch ${a.readinessEpoch}`, tone: "neutral" };
    default:
      return { title: event.eventName, detail: null, tone: "neutral" };
  }
}

const LASNA = "5318007";

/** causeOf finds the event on another chain that must have happened before this one. */
function causeOf(event: StoredEvent, events: StoredEvent[]): StoredEvent | undefined {
  const request = event.args.requestId;
  switch (event.eventName) {
    case "Enrolled":
      return events.find((other) => other.eventName === "PacketEnrolled");
    case "AlertObserved":
      return events.find((other) => other.eventName === "LzReceiveAlert");
    case "AttemptResult":
      return events.find((other) => other.eventName === "CallbackRequested" && other.args.requestId === request);
    case "ResultObserved":
      return events.find((other) => other.eventName === "AttemptResult" && other.args.requestId === request);
    default:
      return undefined;
  }
}

// Merges the chains' own block orders into one sequence. A transaction waits until every cause of every
// event in it has been placed; among transactions that are ready, the earliest corrected time goes first.
function causalOrder(events: StoredEvent[]): StoredEvent[] {
  const skews = events.map((event) => {
    const cause = event.chainId === LASNA ? causeOf(event, events) : undefined;
    return cause === undefined ? 0 : cause.blockTime.getTime() - event.blockTime.getTime();
  });
  const lasnaSkewMs = Math.max(0, ...skews);
  const time = (event: StoredEvent) => event.blockTime.getTime() + (event.chainId === LASNA ? lasnaSkewMs : 0);

  const chains = new Map<string, StoredEvent[][]>();
  for (const event of [...events].sort((x, y) => x.blockNumber - y.blockNumber || x.logIndex - y.logIndex)) {
    const transactions = chains.get(event.chainId) ?? [];
    const current = transactions.at(-1);
    if (current?.[0]?.txHash === event.txHash) current.push(event);
    else transactions.push([event]);
    chains.set(event.chainId, transactions);
  }

  const placed = new Set<StoredEvent>();
  const ordered: StoredEvent[] = [];
  while (ordered.length < events.length) {
    const heads = [...chains.values()].flatMap((transactions) => (transactions[0] === undefined ? [] : [transactions[0]]));
    const ready = heads.filter((transaction) =>
      transaction.every((event) => {
        const cause = causeOf(event, events);
        return cause === undefined || placed.has(cause);
      }),
    );
    // On a tie Lasna goes last: it reacts to the other chains, not the reverse.
    const [next] = (ready.length > 0 ? ready : heads).sort(
      ([x], [y]) => time(x as StoredEvent) - time(y as StoredEvent) || Number(x?.chainId === LASNA) - Number(y?.chainId === LASNA),
    );
    if (next === undefined) break;
    chains.get((next[0] as StoredEvent).chainId)?.shift();
    for (const event of next) {
      placed.add(event);
      ordered.push(event);
    }
  }
  return ordered;
}

function schedulerOf(status: string, reason: string, delivery: Delivery): Scheduler {
  if (delivery?.actor !== "external") {
    const label = statusText(status);
    return { status, label: label.charAt(0).toUpperCase() + label.slice(1), explanation: `Reason: ${reasonText(reason)}.` };
  }
  if (status === "NEEDS_REVIEW") {
    return {
      status,
      label: "Stopped, no action needed",
      explanation:
        "Reprise could not confirm the delivery within its check limit, so its contract ended on “needs review”. Base Sepolia shows the message was delivered, so there is nothing left to review.",
    };
  }
  if (status === "STOPPED_NO_PENDING" || status === "STOPPED_DELIVERED") {
    return { status, label: "Stopped, no action needed", explanation: "Reprise found nothing left to deliver and stood down." };
  }
  return { status, label: "No action needed", explanation: `Another executor delivered the message. Reprise's contract last recorded: ${statusText(status)}.` };
}

/** view derives a message's state from its stored events. */
export function view(events: StoredEvent[]): MessageView {
  const timeline = causalOrder(events).map((event) => ({ ...event, ...describe(event) }));
  const has = (name: string) => events.some((event) => event.eventName === name);

  // Two kinds of proof count: Reprise's executor saw lzReceive succeed, or the application's own receipt
  // shares a transaction with the endpoint's delivery. The endpoint event alone also fires on clear().
  const executed = events.find((event) => event.eventName === "ExecutionAttempt" && event.args.success === true);
  const receipt = events.find(
    (event) => event.eventName === "DemoDelivered" && events.some((other) => other.eventName === "PacketDelivered" && other.txHash === event.txHash),
  );
  const proof = executed ?? receipt;
  const delivery: Delivery =
    proof === undefined ? null : { actor: proof === executed ? "reprise" : "external", txHash: proof.txHash, blockTime: proof.blockTime };

  const protocolState = delivery !== null ? "DELIVERED" : has("LzReceiveAlert") ? "FAILURE_REPORTED" : has("PacketVerified") ? "VERIFIED_PENDING" : "SOURCE_SENT";
  const decisions = timeline.filter((entry) => entry.eventName === "RecoveryDecision");
  const lastDecision = decisions.at(-1);
  const results = timeline.filter((entry) => entry.eventName === "AttemptResult");
  const lastResult = results.at(-1);
  const scheduler =
    lastDecision === undefined ? null : schedulerOf(recoveryStatusAt(num(lastDecision.args.status)), reasonAt(num(lastDecision.args.reason)), delivery);
  const firstWait = results.find((entry) => outcomeAt(num(entry.args.outcome)) === "WAIT" || outcomeAt(num(entry.args.outcome)) === "RETRY_REVERTED");

  const alert = events.find((event) => event.eventName === "LzReceiveAlert");
  const emptyRevert = alert !== undefined && (alert.args.reason === "0x" || alert.args.reason === "");
  const cause = alert !== undefined
    ? firstWait !== undefined
      ? `LayerZero's delivery attempt failed: ${firstWait.detail}.`
      : emptyRevert
        ? "LayerZero's delivery attempt failed with an empty revert, consistent with too little execution gas."
        : "LayerZero's delivery attempt failed."
    : protocolState === "VERIFIED_PENDING"
      ? "Verified on Base Sepolia and not yet delivered."
      : "Waiting for destination verification.";
  const waitedForReceiver = results.some((entry) => entry.title === "Waiting, no delivery attempt" && entry.detail === "receiver paused");
  const enrolledGas = num(events.find((event) => event.eventName === "PacketEnrolled")?.args.originalExecutionGas ?? 0);
  const retryGas = executed === undefined ? 0 : num(executed.args.executionGas);
  const decision =
    lastDecision === undefined
      ? "Not yet scheduled."
      : waitedForReceiver && delivery !== null && has("RecoveryReady")
        ? "Waited while the receiver was paused, without attempting delivery, then retried when the receiver signalled it was ready."
        : delivery?.actor === "reprise" && retryGas > enrolledGas && !waitedForReceiver
          ? `Retried with ${retryGas.toLocaleString("en")} gas, the first policy step above the ${enrolledGas.toLocaleString("en")} the app sent.`
          : delivery?.actor === "external" && scheduler !== null
            ? scheduler.explanation
            : `${lastDecision.title} (${lastDecision.detail}).`;
  const action =
    delivery?.actor === "reprise"
      ? "Reprise re-executed the original packet. No new source transfer was initiated."
      : delivery?.actor === "external"
        ? "Another executor delivered the original message. Reprise will not retry it."
        : lastResult === undefined
          ? "No destination check yet."
          : `Last check: ${lastResult.title.toLowerCase()}${lastResult.detail ? ` (${lastResult.detail})` : ""}.`;

  return {
    timeline,
    protocolState,
    scheduler,
    delivery,
    checks: Math.max(0, ...results.map((entry) => num(entry.args.checks))),
    attempts: Math.max(0, ...results.map((entry) => num(entry.args.attempts))),
    cause,
    decision,
    action,
  };
}
