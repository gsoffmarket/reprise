// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

// Ordinals are part of the public event ABI. Append only; never reorder or remove.
// If you change either enum, update packages/shared/src/codes.ts (its test compares the two).

/// @notice Outcome is what one authenticated recovery check concluded on the destination chain.
enum Outcome {
    WAIT,
    NOT_VERIFIED,
    RETRY_REVERTED,
    EXECUTED,
    NO_PENDING,
    PERMANENT,
    CANCELLED,
    EXPIRED,
    BUDGET,
    DUPLICATE,
    STALE,
    CALLBACK_GAS_LOW
}

/// @notice Reason refines an Outcome so the operator sees why Reprise waited, retried or stopped.
enum Reason {
    NONE,
    GRACE,
    RECEIVER_PAUSED,
    READINESS_FALSE,
    READINESS_UNKNOWN,
    NOT_VERIFIED,
    NONCE_GAP,
    COMMITMENT_MISMATCH,
    NIL_PAYLOAD,
    NO_PENDING,
    UNKNOWN_REVERT,
    GAS_RETRY_ALLOWED,
    GAS_CAP,
    CHECK_CAP,
    ATTEMPT_CAP,
    RATE_CAP,
    COOLDOWN,
    POLICY_VERSION,
    GENERATION,
    APP_PAUSED,
    EXPIRED,
    INVALID_SOURCE,
    MALFORMED_ALERT,
    UNSUPPORTED_VALUE,
    UNSUPPORTED_EXTRA_DATA,
    AUTH_FAILED,
    CALLBACK_GAS_LOW,
    IN_DEBT,
    CALLBACK_TIMEOUT,
    EXTERNAL_DELIVERY,
    DELIVERY_PROVEN
}
