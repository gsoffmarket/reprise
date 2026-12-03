// Decodes the registry's PolicyConfigured payload: abi.encode(Lane, Policy) from Identity.sol and Policy.sol.
import { type Hex, decodeAbiParameters, parseAbiParameters } from "viem";

const layout = parseAbiParameters([
  "(uint256 srcChainId, uint32 srcEid, bytes32 sender, address noticeEmitter, uint32 dstEid, address receiver, address endpoint, address readinessAdapter) lane",
  "(uint64 version, uint64 graceSeconds, uint64 cooldownSeconds, uint64 callbackTimeoutSeconds, uint64 recoveryWindowSeconds, uint32[3] executionGasSteps, uint64 callbackGasLimit, uint8 maxExecutionAttempts, uint8 maxChecks, uint16 maxChecksPerHour, uint16 maxEnrolled, uint16 maxPayloadBytes, bool allowGasRecovery, bool allowConditionRecovery, bool allowTimeoutRecovery, bool enabled) policy",
]);

/** decodePolicy returns the lane and policy a registry event published. */
export function decodePolicy(encoded: string) {
  const [lane, policy] = decodeAbiParameters(layout, encoded as Hex);
  return { lane, policy };
}

export type DecodedPolicy = ReturnType<typeof decodePolicy>["policy"];
