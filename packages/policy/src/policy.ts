/**
 * `@astroid/policy` — canonical policy module exports.
 *
 * Provides client-side input validation and sanitization helpers for policies,
 * re-exporting the core PolicyResource and policy configuration validators,
 * plus simulation and CRUD wrapper functions for policy management.
 *
 * @module
 */

export * from './validation.js';

export {
  PolicyResource,
  PoliciesResource,
  PolicyClient,
} from './index.js';

/**
 * Server-side policy simulation endpoint helper.
 * Import `simulatePolicy` to run a dry-run against the API without constructing
 * a {@link PolicyResource}.
 */
export { simulatePolicy } from './simulate-policy.js';

/**
 * CRUD + simulation wrapper for the `/policies` resource.
 * Also exported as `PolicyClient` (the name used in the acceptance criteria).
 */
export { PolicyClient } from './client.js';

/**
 * Server-side policy simulation endpoint helper (issue #249).
 * Import `simulatePolicyUpdate` to validate a proposed rule change against
 * historical transactions without constructing a {@link PolicyResource}.
 */
export {
  simulatePolicyUpdate,
  validatePolicyUpdateSimulationInput,
} from './simulate-policy-update.js';

/**
 * Policy rule evaluation helper — evaluates a single proposed rule against
 * a proposed transaction (`POST /policies/simulate-rule`), plus the local
 * payload validation and the defensive response parser that back it.
 */
export {
  simulatePolicyRuleEvaluation,
  toPolicyEvaluationOutcome,
  validatePolicyEvaluationRequest,
} from './rule-evaluation.js';

/**
 * Single-policy simulation helper — a dry-run against one policy by id
 * (`POST /policies/{id}/simulate`), plus the local payload validation and the
 * defensive response parser that back it.
 */
export {
  simulatePolicyEvaluation,
  toPolicySimulationEvaluation,
  validatePolicySimulationInput,
  policySimulationPath,
  isValidPolicySimulationAmount,
  isValidPolicySpentInWindow,
  riskBandForScore,
  POLICY_SIMULATE_BY_ID_PATH,
} from './simulation.js';

/**
 * Strongly typed simulation result parser — parses simulation JSON into clear
 * summary objects showing whether a transaction passed or failed and
 * identifying any violated policy rules.
 */
export {
  parseSimulationResult,
  parsePolicySimulationResult,
  parseSimulation,
  parsePolicyResult,
  extractViolatedRules,
  isSimulationFailed,
  isSimulationPassed,
  type SimulationResultSummary,
  type ViolatedPolicyRule,
} from './parser.js';

/**
 * Offline policy-engine types and helpers (see {@link evaluatePolicyRules}).
 */
export {
  simulatePolicyLocal,
  type SimulatedTransaction,
  type PolicySimulationReport,
  type DecodedOperation,
  type DecodedTxPayload,
  type LocalPolicySimulationResult,
} from './simulator.js';

/**
 * Policy scope matchers — selecting which rules apply to a transaction
 * context before simulation ({@link matchesPolicyScope}, {@link matchPolicies}).
 */
export {
  matchesPolicyScope,
  matchPolicies,
  combineMatchers,
  type PolicyMatcher,
  type PolicyScope,
} from './matchers.js';

/**
 * Local authorization pre-flight engine — validating a proposed transaction
 * against a {@link PolicySet} offline ({@link evaluatePolicy}), including
 * destination allow/deny lists, time-of-day windows and signature weight
 * thresholds. See `./evaluation.js`.
 */
export {
  evaluatePolicy,
  policySetFromPolicies,
  normalizeAddress,
  addressesMatch,
  isActionWithinAllowedHours,
  resolveSignedWeight,
  type EvaluatePolicyOptions,
  type PolicyAllowedHours,
  type PolicyEvaluationResult,
  type PolicyRule,
  type PolicyRuleCheck,
  type PolicyRuleEvaluation,
  type PolicySet,
  type TransactionDetails,
  type TransactionSignature,
} from './evaluation.js';
