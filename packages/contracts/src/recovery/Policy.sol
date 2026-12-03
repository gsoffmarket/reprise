// SPDX-License-Identifier: MIT
pragma solidity 0.8.29;

/// @notice Policy is an operator's recovery rules for one lane. The Base registry holds the authoritative
/// copy; the reactive contract mirrors it.
struct Policy {
    uint64 version;
    uint64 graceSeconds;
    uint64 cooldownSeconds;
    uint64 callbackTimeoutSeconds;
    uint64 recoveryWindowSeconds;
    uint32[3] executionGasSteps;
    uint64 callbackGasLimit;
    uint8 maxExecutionAttempts;
    uint8 maxChecks;
    uint16 maxChecksPerHour;
    uint16 maxEnrolled;
    uint16 maxPayloadBytes;
    bool allowGasRecovery;
    bool allowConditionRecovery;
    bool allowTimeoutRecovery;
    bool enabled;
}

/// @title PolicyRules
/// @notice PolicyRules holds the hard limits no operator can exceed and validates a policy against them.
/// @dev The maxima are engineering bounds, not network facts: they keep one callback inside Reactive's
/// gas cap and keep the reactive contract's queue scan bounded. Revisit them against measured gas
/// profiles (see docs/architecture.md).
library PolicyRules {
    uint32 internal constant EXECUTION_GAS_MAX = 1_000_000;
    // Reactive documents 100,000 as the smallest callback gas limit it will deliver.
    uint64 internal constant CALLBACK_GAS_MIN = 100_000;
    uint64 internal constant CALLBACK_GAS_MAX = 3_000_000;
    uint8 internal constant ATTEMPTS_MAX = 3;
    uint8 internal constant CHECKS_MAX = 12;
    uint16 internal constant CHECKS_PER_HOUR_MAX = 60;
    uint16 internal constant ENROLLED_MAX = 32;
    uint16 internal constant PAYLOAD_BYTES_MAX = 512;
    uint64 internal constant RECOVERY_WINDOW_MAX = 7 days;

    error InvalidPolicy(string rule);

    /// @notice validate reverts naming the first rule the policy breaks.
    function validate(Policy memory policy) internal pure {
        uint32[3] memory steps = policy.executionGasSteps;
        uint8 activeSteps = 0;
        for (uint256 i; i < steps.length; i++) {
            if (steps[i] == 0) break;
            if (steps[i] > EXECUTION_GAS_MAX) revert InvalidPolicy("execution gas step above maximum");
            if (i > 0 && steps[i] <= steps[i - 1]) revert InvalidPolicy("execution gas steps must increase");
            activeSteps++;
        }
        for (uint256 i = activeSteps; i < steps.length; i++) {
            if (steps[i] != 0) revert InvalidPolicy("execution gas steps must be contiguous");
        }
        if (activeSteps == 0) revert InvalidPolicy("at least one execution gas step");
        if (policy.maxExecutionAttempts == 0 || policy.maxExecutionAttempts > activeSteps) {
            revert InvalidPolicy("attempts must be between 1 and the number of gas steps");
        }
        if (policy.maxChecks < policy.maxExecutionAttempts || policy.maxChecks > CHECKS_MAX) {
            revert InvalidPolicy("checks must cover attempts and stay within maximum");
        }
        if (policy.maxChecksPerHour == 0 || policy.maxChecksPerHour > CHECKS_PER_HOUR_MAX) {
            revert InvalidPolicy("checks per hour out of range");
        }
        if (policy.maxEnrolled == 0 || policy.maxEnrolled > ENROLLED_MAX) {
            revert InvalidPolicy("enrolled message cap out of range");
        }
        if (policy.maxPayloadBytes == 0 || policy.maxPayloadBytes > PAYLOAD_BYTES_MAX) {
            revert InvalidPolicy("payload cap out of range");
        }
        if (policy.callbackGasLimit < CALLBACK_GAS_MIN || policy.callbackGasLimit > CALLBACK_GAS_MAX) {
            revert InvalidPolicy("callback gas limit out of range");
        }
        if (policy.cooldownSeconds == 0 || policy.callbackTimeoutSeconds == 0) {
            revert InvalidPolicy("cooldown and callback timeout must be positive");
        }
        if (policy.recoveryWindowSeconds == 0 || policy.recoveryWindowSeconds > RECOVERY_WINDOW_MAX) {
            revert InvalidPolicy("recovery window out of range");
        }
        if (policy.graceSeconds >= policy.recoveryWindowSeconds) {
            revert InvalidPolicy("grace must end before the recovery window");
        }
        if (!policy.allowGasRecovery && !policy.allowConditionRecovery) {
            revert InvalidPolicy("enable gas or condition recovery");
        }
    }
}
