// Mirrors packages/contracts/src/recovery/Codes.sol. Index = on-chain ordinal.

/** outcomes lists every Outcome emitted by RecoveryExecutor, in ordinal order. */
export const outcomes = [
  "WAIT",
  "NOT_VERIFIED",
  "RETRY_REVERTED",
  "EXECUTED",
  "NO_PENDING",
  "PERMANENT",
  "CANCELLED",
  "EXPIRED",
  "BUDGET",
  "DUPLICATE",
  "STALE",
  "CALLBACK_GAS_LOW",
] as const;

/** reasons lists every Reason code shared by the contracts, in ordinal order. */
export const reasons = [
  "NONE",
  "GRACE",
  "RECEIVER_PAUSED",
  "READINESS_FALSE",
  "READINESS_UNKNOWN",
  "NOT_VERIFIED",
  "NONCE_GAP",
  "COMMITMENT_MISMATCH",
  "NIL_PAYLOAD",
  "NO_PENDING",
  "UNKNOWN_REVERT",
  "GAS_RETRY_ALLOWED",
  "GAS_CAP",
  "CHECK_CAP",
  "ATTEMPT_CAP",
  "RATE_CAP",
  "COOLDOWN",
  "POLICY_VERSION",
  "GENERATION",
  "APP_PAUSED",
  "EXPIRED",
  "INVALID_SOURCE",
  "MALFORMED_ALERT",
  "UNSUPPORTED_VALUE",
  "UNSUPPORTED_EXTRA_DATA",
  "AUTH_FAILED",
  "CALLBACK_GAS_LOW",
  "IN_DEBT",
  "CALLBACK_TIMEOUT",
  "EXTERNAL_DELIVERY",
  "DELIVERY_PROVEN",
] as const;

/** recoveryStatuses lists RepriseReactive.Status, the scheduler's view of a message, in ordinal order. */
export const recoveryStatuses = [
  "NONE",
  "WAIT_GRACE",
  "WAIT_CONDITION",
  "WAIT_VERIFICATION",
  "WAIT_COOLDOWN",
  "REQUESTED",
  "STOPPED_DELIVERED",
  "STOPPED_NO_PENDING",
  "EXPIRED",
  "CANCELLED",
  "NEEDS_REVIEW",
  "SUSPENDED_POLICY",
] as const;

export type RecoveryStatus = (typeof recoveryStatuses)[number];
export type Outcome = (typeof outcomes)[number];
export type Reason = (typeof reasons)[number];

/** outcomeAt parses an on-chain ordinal; an unknown ordinal means the ABI moved ahead of this build. */
export function outcomeAt(ordinal: number): Outcome {
  const outcome = outcomes[ordinal];
  if (outcome === undefined) throw new RangeError(`unknown outcome ordinal ${ordinal}: upgrade @reprise/shared`);
  return outcome;
}

/** recoveryStatusAt parses an on-chain ordinal; an unknown ordinal means the ABI moved ahead of this build. */
export function recoveryStatusAt(ordinal: number): RecoveryStatus {
  const status = recoveryStatuses[ordinal];
  if (status === undefined) throw new RangeError(`unknown recovery status ordinal ${ordinal}: upgrade @reprise/shared`);
  return status;
}

/** reasonAt parses an on-chain ordinal; an unknown ordinal means the ABI moved ahead of this build. */
export function reasonAt(ordinal: number): Reason {
  const reason = reasons[ordinal];
  if (reason === undefined) throw new RangeError(`unknown reason ordinal ${ordinal}: upgrade @reprise/shared`);
  return reason;
}
