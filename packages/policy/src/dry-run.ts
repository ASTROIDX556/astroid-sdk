/**
 * Policy dry-run simulation (`POST /policies/dry-run`).
 *
 * Where {@link simulatePolicyRuleEvaluation} (in `./rule-evaluation.js`)
 * evaluates a **single** proposed rule, a dry-run evaluates a **set** of
 * policy rule definitions against a target transaction payload and reports,
 * per rule, whether the action would be permitted or blocked — together with
 * the IDs of the rules that matched (applied to) the transaction and the IDs of
 * the rules that would block it. Nothing is executed on-chain and nothing is
 * persisted.
 *
 * The module has four layers, each usable on its own:
 *
 * 1. {@link validatePolicyDryRunRequest} — strict local payload checks, so a
 *    malformed rule set or transaction fails before it costs a round trip.
 * 2. {@link toPolicyDryRunResult} — a defensive parser that turns the raw API
 *    response into the strict {@link PolicyDryRunResult} DTO.
 * 3. {@link dryRunPolicy} — the transport helper that combines both, working
 *    against any {@link PolicySimulationHttpClient} (an `HttpClient`, an
 *    `@astroid/client` instance, or a mock in tests).
 * 4. {@link dryRunPolicyLocal} — the same evaluation performed offline with
 *    the local policy engine ({@link evaluatePolicy}), for agent runtimes that
 *    must decide without a network round trip.
 *
 * **Fail-closed by design.** A blocked action is not an error: it resolves
 * with `allowed: false` and the blocking rules listed. Only a response that
 * carries no decision at all is rejected — silently treating an unparseable
 * answer as an allow would be the worst possible failure mode for a financial
 * guard.
 *
 * @module
 */

import { z } from 'zod';
import type { RequestOptionsExtras } from '@astroid/core';
import { ValidationError } from '@astroid/errors';
import type {
  PolicyRule,
  PolicyRuleCheck,
  PolicyRuleEvaluation,
  PolicySimulationDecision,
  TransactionDetails,
} from '@astroid/types';

import { evaluatePolicy, type EvaluatePolicyOptions } from './evaluation.js';
import { PolicyAllowedHoursSchema, TransactionDetailsSchema } from './schemas.js';
import type { PolicySimulationHttpClient } from './simulate-policy.js';

/* -------------------------------------------------------------------------- */
/* DTOs                                                                        */
/* -------------------------------------------------------------------------- */

/** The path of the policy dry-run endpoint. */
export const POLICY_DRY_RUN_PATH = '/policies/dry-run';

/**
 * A request to dry-run a set of policy rules against a transaction payload.
 *
 * Every rule is identified in the result by its `id`, falling back to its
 * `name` when no id is given, so rule identifiers must be unique.
 */
export interface PolicyDryRunRequest {
  /** The policy rule definitions to evaluate. At least one is required. */
  rules: PolicyRule[];
  /** The target transaction payload the rules are evaluated against. */
  transaction: TransactionDetails;
  /** Agent the simulated action would be performed by, for audit context. */
  agentId?: string;
  /** Wallet the simulated action would be performed from, for audit context. */
  walletId?: string;
  /** Free-form metadata echoed into the simulation audit trail. */
  metadata?: Record<string, unknown>;
}

/** The per-rule outcome of a dry-run. */
export interface PolicyDryRunRuleResult {
  /** The rule identifier: the rule's `id`, or its `name` when it has none. */
  ruleId: string;
  /** The rule's human-readable name. */
  ruleName: string;
  /** `true` when the rule applied to the transaction (it was evaluated). */
  matched: boolean;
  /** `true` when the rule permits the transaction. */
  allowed: boolean;
  /** The individual checks performed for this rule. */
  checks: PolicyRuleEvaluation[];
}

/** The result of a policy dry-run. */
export interface PolicyDryRunResult {
  /** Always `true`: nothing was executed or persisted. */
  dryRun: true;
  /** `true` when every matching rule permits the transaction. */
  allowed: boolean;
  /** Convenience inverse of {@link PolicyDryRunResult.allowed}. */
  blocked: boolean;
  /** The decision as an enum, matching the other simulation DTOs. */
  decision: PolicySimulationDecision;
  /** IDs of the rules that applied to (were evaluated against) the transaction. */
  matchedRuleIds: string[];
  /** IDs of the rules that would block the transaction. Empty when allowed. */
  blockingRuleIds: string[];
  /** Per-rule detail, in the order the rules were supplied. */
  rules: PolicyDryRunRuleResult[];
  /** Human-readable summary of the decision. */
  explanation: string;
}

/* -------------------------------------------------------------------------- */
/* Request validation                                                          */
/* -------------------------------------------------------------------------- */

/** Rule schema used by the dry-run: keeps the rule `id`, which drives the result. */
const PolicyDryRunRuleSchema = z.looseObject({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  enabled: z.boolean().optional(),
  priority: z.number().optional(),
  allowedRecipients: z.array(z.string()).optional(),
  blockedRecipients: z.array(z.string()).optional(),
  allowedHours: PolicyAllowedHoursSchema.optional(),
  requiredSignatures: z.number().int().nonnegative().optional(),
});

/** Schema for {@link PolicyDryRunRequest}. */
export const PolicyDryRunRequestSchema = z
  .object({
    rules: z.array(PolicyDryRunRuleSchema).min(1, 'At least one rule is required.'),
    transaction: TransactionDetailsSchema,
    agentId: z.string().trim().min(1).optional(),
    walletId: z.string().trim().min(1).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.rules.forEach((rule, index) => {
      const ruleId = rule.id ?? rule.name;
      if (seen.has(ruleId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rules', index, rule.id !== undefined ? 'id' : 'name'],
          message: `Duplicate rule identifier "${ruleId}".`,
        });
      }
      seen.add(ruleId);
    });

    const amount = Number(value.transaction.amount);
    if (
      (typeof value.transaction.amount === 'string' && value.transaction.amount.trim() === '') ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['transaction', 'amount'],
        message: 'Amount must be a non-negative finite number.',
      });
    }
    if (value.transaction.asset.trim() === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['transaction', 'asset'],
        message: 'Asset is required.',
      });
    }
  });

/**
 * Validate a dry-run request before it reaches the network (or the local
 * engine).
 *
 * @param input The request to check.
 * @returns     The request, narrowed to {@link PolicyDryRunRequest}.
 * @throws      {ValidationError} With code `VALIDATION_ERROR` and `fieldErrors`
 *              naming every offending field.
 */
export function validatePolicyDryRunRequest(input: unknown): PolicyDryRunRequest {
  const result = PolicyDryRunRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ValidationError('Validation failed for PolicyDryRunRequest', {
      code: 'VALIDATION_ERROR',
      status: 400,
      details: {
        fields: result.error.flatten().fieldErrors,
      },
    });
  }
  return result.data as PolicyDryRunRequest;
}

/** Whether a value looks like a {@link PolicyDryRunRequest} (shape only, not validity). */
export function isPolicyDryRunRequest(value: unknown): value is PolicyDryRunRequest {
  return isRecord(value) && Array.isArray(value.rules) && isRecord(value.transaction);
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstString(...candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const trimmed = candidate.trim();
    if (trimmed !== '') return trimmed;
  }
  return undefined;
}

function firstBoolean(...candidates: unknown[]): boolean | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === 'boolean') return candidate;
  }
  return undefined;
}

function firstArray(...candidates: unknown[]): unknown[] | undefined {
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
  }
  return undefined;
}

function describeReceived(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

const POLICY_RULE_CHECKS: readonly PolicyRuleCheck[] = ['address', 'time', 'signatures', 'none'];

function toRuleCheck(value: unknown): PolicyRuleCheck {
  const name = firstString(value)?.toLowerCase();
  return POLICY_RULE_CHECKS.find((check) => check === name) ?? 'none';
}

/** The identifier a rule is reported under. */
export function policyRuleId(rule: Pick<PolicyRule, 'id' | 'name'>): string {
  return firstString(rule.id) ?? rule.name;
}

function toIdList(value: unknown): string[] {
  const ids: string[] = [];
  for (const entry of Array.isArray(value) ? value : []) {
    const id =
      typeof entry === 'string'
        ? firstString(entry)
        : isRecord(entry)
          ? firstString(entry.ruleId, entry.id, entry.rule, entry.name)
          : undefined;
    if (id !== undefined && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function toCheck(entry: unknown, fallbackRule: string): PolicyRuleEvaluation | null {
  if (!isRecord(entry)) return null;
  const check: PolicyRuleEvaluation = {
    rule: firstString(entry.rule, entry.name) ?? fallbackRule,
    check: toRuleCheck(entry.check ?? entry.type),
    success: firstBoolean(entry.success, entry.passed) ?? false,
  };
  const explanation = firstString(entry.explanation, entry.message, entry.reason);
  if (explanation !== undefined) check.explanation = explanation;
  return check;
}

function explain(allowed: boolean, blockingRuleIds: readonly string[], matched: number): string {
  if (allowed) {
    return `Transaction would be permitted by all ${matched} matching rule${matched === 1 ? '' : 's'}.`;
  }
  return `Transaction would be blocked by rule${blockingRuleIds.length === 1 ? '' : 's'} ${blockingRuleIds
    .map((id) => `"${id}"`)
    .join(', ')}.`;
}

function malformedResponse(message: string, received: unknown): ValidationError {
  return new ValidationError(message, {
    code: 'MALFORMED_RESPONSE',
    status: 502,
    details: { field: 'response', received: describeReceived(received) },
  });
}

/* -------------------------------------------------------------------------- */
/* Response parsing                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Parse a raw dry-run response into a strict {@link PolicyDryRunResult}.
 *
 * Understands the canonical payload (`{ allowed, blocked, matchedRuleIds,
 * blockingRuleIds, rules, explanation }`) and the common alternatives
 * (`permitted` / `passed` / `denied` for the decision, `triggeredRuleIds` for
 * the matching rules, `violatedRuleIds` for the blocking rules).
 *
 * The decision is fail-closed: a reported flag always wins; with no flag the
 * decision is derived from the reported blocking rules; a response with
 * neither is rejected. A response that reports a blocking rule can never be
 * parsed as an allow.
 *
 * @throws {ValidationError} With code `MALFORMED_RESPONSE` when the response
 *         carries no usable decision.
 */
export function toPolicyDryRunResult(
  raw: unknown,
  request: PolicyDryRunRequest,
): PolicyDryRunResult {
  if (!isRecord(raw)) {
    throw malformedResponse(
      'The policy dry-run endpoint returned a non-object response body.',
      raw,
    );
  }

  const rawRules = firstArray(raw.rules, raw.results, raw.evaluations) ?? [];
  const rules: PolicyDryRunRuleResult[] = [];
  for (const entry of rawRules) {
    if (!isRecord(entry)) continue;
    const ruleId = firstString(entry.ruleId, entry.id, entry.rule, entry.name);
    if (ruleId === undefined) continue;
    const ruleName = firstString(entry.ruleName, entry.name, entry.rule) ?? ruleId;
    const checks: PolicyRuleEvaluation[] = [];
    for (const check of firstArray(entry.checks, entry.results) ?? []) {
      const parsed = toCheck(check, ruleName);
      if (parsed !== null) checks.push(parsed);
    }
    const allowed =
      firstBoolean(entry.allowed, entry.passed, entry.success) ??
      (checks.length > 0 ? checks.every((c) => c.success) : false);
    rules.push({
      ruleId,
      ruleName,
      matched: firstBoolean(entry.matched, entry.applied) ?? true,
      allowed,
      checks,
    });
  }

  const reportedBlocking = firstArray(raw.blockingRuleIds, raw.violatedRuleIds, raw.deniedRuleIds);
  const blockingRuleIds = reportedBlocking
    ? toIdList(reportedBlocking)
    : rules.filter((r) => r.matched && !r.allowed).map((r) => r.ruleId);

  const reportedMatched = firstArray(raw.matchedRuleIds, raw.triggeredRuleIds, raw.matchingRuleIds);
  const matchedRuleIds = reportedMatched
    ? toIdList(reportedMatched)
    : rules.filter((r) => r.matched).map((r) => r.ruleId);

  const reportedAllowed = firstBoolean(raw.allowed, raw.permitted, raw.passed);
  const reportedBlocked = firstBoolean(raw.blocked, raw.denied);

  let allowed: boolean;
  if (reportedAllowed !== undefined) {
    allowed = reportedAllowed;
  } else if (reportedBlocked !== undefined) {
    allowed = !reportedBlocked;
  } else if (reportedBlocking !== undefined || rawRules.length > 0) {
    allowed = blockingRuleIds.length === 0;
  } else {
    throw malformedResponse(
      'The policy dry-run response did not include an allow/block decision.',
      raw,
    );
  }
  // Fail closed: any reported blocking rule overrides an "allowed" flag.
  if (blockingRuleIds.length > 0) allowed = false;

  const explanation =
    firstString(raw.explanation, raw.message, raw.summary) ??
    explain(allowed, blockingRuleIds, matchedRuleIds.length || request.rules.length);

  return {
    dryRun: true,
    allowed,
    blocked: !allowed,
    decision: allowed ? 'ALLOWED' : 'DENIED',
    matchedRuleIds,
    blockingRuleIds,
    rules,
    explanation,
  };
}

/* -------------------------------------------------------------------------- */
/* Local (offline) evaluation                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Dry-run a set of policy rules against a transaction payload **offline**,
 * using the local policy engine ({@link evaluatePolicy}).
 *
 * Disabled rules (`enabled: false`) do not match and never block. The result
 * has exactly the same shape as the server-side {@link dryRunPolicy}.
 *
 * @param request The rules and the transaction to evaluate.
 * @param options Engine options (e.g. a fixed `now` for time-window rules).
 * @returns       The dry-run decision with matching and blocking rule IDs.
 * @throws        {ValidationError} When the request is malformed.
 *
 * @example
 * ```ts
 * const result = dryRunPolicyLocal({
 *   rules: [{ id: 'r_treasury', name: 'treasury-only', allowedRecipients: ['GABC…'] }],
 *   transaction: { asset: 'USDC', amount: '250', recipientAddress: 'GXYZ…' },
 * });
 * result.blocked;          // true
 * result.blockingRuleIds;  // ['r_treasury']
 * ```
 */
export function dryRunPolicyLocal(
  request: PolicyDryRunRequest,
  options: EvaluatePolicyOptions = {},
): PolicyDryRunResult {
  const payload = validatePolicyDryRunRequest(request);

  const rules: PolicyDryRunRuleResult[] = payload.rules.map((rule) => {
    const ruleId = policyRuleId(rule);
    if (rule.enabled === false) {
      return { ruleId, ruleName: rule.name, matched: false, allowed: true, checks: [] };
    }
    const evaluation = evaluatePolicy({ rules: [rule] }, payload.transaction, options);
    return {
      ruleId,
      ruleName: rule.name,
      matched: true,
      allowed: evaluation.allowed,
      checks: evaluation.results,
    };
  });

  const matchedRuleIds = rules.filter((r) => r.matched).map((r) => r.ruleId);
  const blockingRuleIds = rules.filter((r) => r.matched && !r.allowed).map((r) => r.ruleId);
  const allowed = blockingRuleIds.length === 0;

  return {
    dryRun: true,
    allowed,
    blocked: !allowed,
    decision: allowed ? 'ALLOWED' : 'DENIED',
    matchedRuleIds,
    blockingRuleIds,
    rules,
    explanation: explain(allowed, blockingRuleIds, matchedRuleIds.length),
  };
}

/* -------------------------------------------------------------------------- */
/* Transport                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Dry-run a set of policy rules against a transaction payload on the server
 * (`POST /policies/dry-run`), without executing anything on-chain.
 *
 * The request is validated locally, posted, and the response parsed into a
 * strict {@link PolicyDryRunResult}. A blocked action resolves normally with
 * `allowed: false`; only malformed requests, transport failures and
 * unparseable responses reject.
 *
 * @param client  The transport used to reach the API (an `HttpClient` satisfies it).
 * @param request The rules and the transaction to evaluate.
 * @param options Extra request options (timeout, signal, headers).
 *
 * @example
 * ```ts
 * const result = await dryRunPolicy(http, {
 *   rules: [{ id: 'r_hours', name: 'business-hours', allowedHours: { startHour: 9, endHour: 17 } }],
 *   transaction: { asset: 'USDC', amount: '100', timestamp: new Date() },
 * });
 * if (result.blocked) console.warn(result.blockingRuleIds);
 * ```
 */
export async function dryRunPolicy(
  client: PolicySimulationHttpClient,
  request: PolicyDryRunRequest,
  options?: RequestOptionsExtras,
): Promise<PolicyDryRunResult> {
  const payload = validatePolicyDryRunRequest(request);
  const res = await client.post<unknown>(POLICY_DRY_RUN_PATH, payload, options);
  return toPolicyDryRunResult(res.data, payload);
}
