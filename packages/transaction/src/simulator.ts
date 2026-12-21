/**
 * Pure transaction simulation response parsing and validation helpers.
 *
 * @module
 */

import { Networks, type FeeBumpTransaction, type Transaction } from '@stellar/stellar-base';
import { z } from 'zod';

import { encodeTransaction } from './builder.js';
import { decodeTransactionXDR } from './decoder.js';
import { MAX_OPERATIONS, MAX_TOTAL_FEE_STROOPS, MIN_BASE_FEE_STROOPS } from './validator.js';

/** Fee values reported by a simulation. */
export interface SimulationFeeStats {
  estimatedFee?: number | string;
  inclusionFee?: number | string;
  resourceFee?: number | string;
  suggestedFee?: number | string;
  feeWarning: boolean;
  reason?: string;
}

/** Resource metrics reported by a simulation. */
export interface SimulationResourceConsumption {
  cpuInstructions?: number | string;
  memoryBytes?: number | string;
  readBytes?: number | string;
  writeBytes?: number | string;
  readEntries?: number | string;
  writeEntries?: number | string;
  transactionSizeBytes?: number | string;
  [key: string]: number | string | undefined;
}

/** A policy violation detected while simulating a transaction. */
export interface SimulationPolicyViolationFlag {
  policyId?: string;
  code?: string;
  message: string;
  blocked: true;
}

/** Normalized result of parsing a transaction simulation envelope. */
export interface ParsedSimulationResult {
  success: boolean;
  status: 'success' | 'failed' | 'fee_bump_required' | 'policy_violation' | 'malformed';
  feeStats: SimulationFeeStats;
  resourceUsage?: SimulationResourceConsumption;
  violations: SimulationPolicyViolationFlag[];
  blockedByPolicy: boolean;
  error?: string;
  raw: unknown;
}

const recordSchema = z.record(z.string(), z.unknown());

/** Zod schema for a successful or failed simulation response envelope. */
export const SimulationEnvelopeSchema = z
  .object({
    success: z.boolean().optional(),
    status: z.string().optional(),
    estimatedFee: z.union([z.number(), z.string()]).optional(),
    fee: z.union([z.number(), z.string()]).optional(),
    minResourceFee: z.union([z.number(), z.string()]).optional(),
    resourceUsage: recordSchema.optional(),
    resources: recordSchema.optional(),
    feeBumpSuggestion: recordSchema.optional(),
    feeBump: recordSchema.optional(),
    policyEvaluation: recordSchema.optional(),
    policyViolations: z.array(z.unknown()).optional(),
    violations: z.array(z.unknown()).optional(),
    error: z.union([z.string(), recordSchema]).optional(),
  })
  .passthrough();

/** Validation result for a raw simulation envelope. */
export type SimulationValidationResult =
  | { success: true; data: z.infer<typeof SimulationEnvelopeSchema> }
  | { success: false; error: z.ZodError };

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function readNumberOrString(record: Record<string, unknown>, key: string): number | string | undefined {
  const value = record[key];
  return typeof value === 'number' || typeof value === 'string' ? value : undefined;
}

/** Validate a simulation envelope without throwing. */
export function validateSimulationEnvelope(input: unknown): SimulationValidationResult {
  const result = SimulationEnvelopeSchema.safeParse(input);
  return result.success
    ? { success: true, data: result.data }
    : { success: false, error: result.error };
}

/** Parse fees and determine whether a fee-bump warning is present. */
export function parseSimulationFees(input: unknown): SimulationFeeStats {
  const record = asRecord(input);
  if (!record) return { feeWarning: false };

  const feeBump = asRecord(record.feeBumpSuggestion) ?? asRecord(record.feeBump);
  const required = record.status === 'fee_bump_required' || feeBump?.required === true;
  return {
    estimatedFee: readNumberOrString(record, 'estimatedFee') ??
      readNumberOrString(record, 'fee') ??
      readNumberOrString(record, 'minResourceFee'),
    inclusionFee: readNumberOrString(record, 'inclusionFee'),
    resourceFee: readNumberOrString(record, 'resourceFee'),
    suggestedFee:
      readNumberOrString(feeBump ?? {}, 'suggestedFee') ??
      readNumberOrString(record, 'suggestedFee'),
    feeWarning: required,
    reason:
      (typeof feeBump?.reason === 'string' ? feeBump.reason : undefined) ??
      (typeof record.reason === 'string' ? record.reason : undefined),
  };
}

/** Parse resource consumption metrics from a simulation envelope. */
export function parseSimulationResourceUsage(input: unknown): SimulationResourceConsumption | undefined {
  const record = asRecord(input);
  const usage = record ? (asRecord(record.resourceUsage) ?? asRecord(record.resources)) : undefined;
  if (!usage) return undefined;
  const parsed: SimulationResourceConsumption = {};
  for (const key of [
    'cpuInstructions',
    'memoryBytes',
    'readBytes',
    'writeBytes',
    'readEntries',
    'writeEntries',
    'transactionSizeBytes',
  ] as const) {
    const value = readNumberOrString(usage, key);
    if (value !== undefined) parsed[key] = value;
  }
  return parsed;
}

/** Extract policy violations and whether the transaction is blocked. */
export function parseSimulationPolicyViolations(
  input: unknown,
): SimulationPolicyViolationFlag[] {
  const record = asRecord(input);
  if (!record) return [];
  const policyEvaluation = asRecord(record.policyEvaluation);
  const candidates = Array.isArray(record.policyViolations)
    ? record.policyViolations
    : Array.isArray(record.violations)
      ? record.violations
      : policyEvaluation && Array.isArray(policyEvaluation.violations)
        ? policyEvaluation.violations
        : [];

  return candidates.flatMap((candidate): SimulationPolicyViolationFlag[] => {
    const violation = asRecord(candidate);
    if (!violation) return [];
    const message =
      typeof violation.message === 'string'
        ? violation.message
        : typeof violation.reason === 'string'
          ? violation.reason
          : 'Transaction blocked by policy';
    return [{
      policyId: typeof violation.policyId === 'string' ? violation.policyId : undefined,
      code: typeof violation.code === 'string'
        ? violation.code
        : typeof violation.reasonCode === 'string'
          ? violation.reasonCode
          : undefined,
      message,
      blocked: true,
    }];
  });
}

/**
 * Parse a raw simulation response into a normalized, non-throwing result.
 *
 * @param input Raw JSON response, HTTP payload, or malformed value.
 * @returns A normalized result with fee, resource, and policy details.
 */
export function parseSimulationResult(input: unknown): ParsedSimulationResult {
  const record = asRecord(input);
  if (!record) {
    return {
      success: false,
      status: 'malformed',
      feeStats: { feeWarning: false },
      violations: [],
      blockedByPolicy: false,
      error: 'Malformed simulation response',
      raw: input,
    };
  }

  const violations = parseSimulationPolicyViolations(record);
  const feeStats = parseSimulationFees(record);
  const statusValue =
    typeof record.status === 'string'
      ? record.status
      : violations.length > 0
        ? 'policy_violation'
        : record.success === false
          ? 'failed'
          : 'success';
  const status: ParsedSimulationResult['status'] =
    statusValue === 'success' ||
    statusValue === 'failed' ||
    statusValue === 'fee_bump_required' ||
    statusValue === 'policy_violation'
      ? statusValue
      : 'failed';
  const blockedByPolicy = violations.length > 0 || status === 'policy_violation';

  return {
    success: record.success !== false && status === 'success',
    status,
    feeStats,
    resourceUsage: parseSimulationResourceUsage(record),
    violations,
    blockedByPolicy,
    error:
      typeof record.error === 'string'
        ? record.error
        : blockedByPolicy
          ? violations.map((violation) => violation.message).join('; ')
          : undefined,
    raw: input,
  };
}

/** Alias for {@link parseSimulationResult}. */
export const parseTransactionSimulation = parseSimulationResult;

/* -------------------------------------------------------------------------- */
/* Pre-submission simulation validation                                        */
/* -------------------------------------------------------------------------- */

/** Machine-readable codes emitted by {@link validateSimulationInput}. */
export type SimulationValidationCode =
  | 'INVALID_ENVELOPE'
  | 'NO_OPERATIONS'
  | 'TOO_MANY_OPERATIONS'
  | 'ZERO_OR_NEGATIVE_FEE'
  | 'FEE_BELOW_MINIMUM'
  | 'FEE_CEILING_EXCEEDED'
  | 'MISSING_REQUIRED_SIGNER'
  | 'POLICY_VIOLATION';

/** One problem found before a transaction is sent for simulation. */
export interface SimulationValidationViolation {
  /** Machine-readable violation code. */
  code: SimulationValidationCode;
  /** Field or context value that failed validation. */
  field: string;
  /** Human-readable explanation of the violation. */
  message: string;
}

/** Policy constraints supplied as part of a simulation validation context. */
export interface SimulationPolicyContext {
  /** Whether the policy allows the transaction. */
  allowed?: boolean;
  /** Optional policy-level operation ceiling. */
  maxOperations?: number;
  /** Optional policy-level total fee ceiling in stroops. */
  feeCeiling?: number;
  /** Policy violations already detected by the policy engine. */
  violations?: Array<{ code?: string; message?: string }>;
}

/** Context used to validate a transaction before simulation. */
export interface SimulationValidationContext {
  /** Network passphrase used to decode an XDR envelope. Defaults to public. */
  networkPassphrase?: string;
  /** Maximum number of operations allowed. Defaults to {@link MAX_OPERATIONS}. */
  maxOperations?: number;
  /** Maximum total fee in stroops. Defaults to {@link MAX_TOTAL_FEE_STROOPS}. */
  feeCeiling?: number;
  /** Minimum total fee in stroops. Defaults to `operationCount × MIN_BASE_FEE_STROOPS`. */
  minFee?: number;
  /** Public keys that must be present in `signers`. */
  requiredSigners?: string[];
  /** Public keys of signers available to sign the transaction. */
  signers?: string[];
  /** Optional policy constraints supplied by the caller. */
  policy?: SimulationPolicyContext;
}

/** Structured result of pre-submission simulation validation. */
export interface SimulationInputValidationResult {
  /** Whether the transaction passed all checks. */
  valid: boolean;
  /** Pass/fail status for easy branching. */
  status: 'passed' | 'failed';
  /** Number of operations in the decoded transaction. */
  operationCount: number;
  /** Total fee bid decoded from the transaction, in stroops. */
  fee: number;
  /** Every violation found; empty when `valid` is `true`. */
  violations: SimulationValidationViolation[];
  /** Short human-readable reasons mirroring `violations`. */
  reasons: string[];
}

/**
 * Validate a transaction locally before dispatching it to the simulation API.
 *
 * Checks operation bounds, fee limits, required signer presence and optional
 * policy constraints. The helper never throws for malformed envelopes: it
 * returns a structured fail result with violation reasons.
 *
 * @param transactionOrXdr A base64 XDR envelope, a built `Transaction`, or a `FeeBumpTransaction`.
 * @param context Optional operation, fee, signer and policy constraints.
 * @returns A structured pass/fail result with every violation and reason.
 *
 * @example
 * ```ts
 * const result = validateSimulationInput(tx, {
 *   maxOperations: 10,
 *   feeCeiling: 1_000_000,
 *   requiredSigners: [signer.publicKey()],
 *   signers: [signer.publicKey()],
 * });
 * if (!result.valid) console.error(result.violations);
 * ```
 */
export function validateSimulationInput(
  transactionOrXdr: string | Transaction | FeeBumpTransaction,
  context: SimulationValidationContext = {},
): SimulationInputValidationResult {
  const networkPassphrase = context.networkPassphrase ?? Networks.PUBLIC;
  const policy = context.policy;
  const maxOperations = policy?.maxOperations ?? context.maxOperations ?? MAX_OPERATIONS;
  const feeCeiling = policy?.feeCeiling ?? context.feeCeiling ?? MAX_TOTAL_FEE_STROOPS;
  const violations: SimulationValidationViolation[] = [];
  const addViolation = (
    code: SimulationValidationCode,
    field: string,
    message: string,
  ): void => {
    violations.push({ code, field, message });
  };

  let operationCount = 0;
  let fee = 0;
  try {
    const xdr = encodeTransaction(transactionOrXdr);
    const decoded = decodeTransactionXDR(xdr, networkPassphrase);
    operationCount = decoded.operations.length;
    fee = Number(decoded.fee);
  } catch {
    addViolation(
      'INVALID_ENVELOPE',
      'transactionXdr',
      'Transaction must be a valid Stellar envelope.',
    );
    return {
      valid: false,
      status: 'failed',
      operationCount,
      fee,
      violations,
      reasons: violations.map((violation) => violation.message),
    };
  }

  if (operationCount === 0) {
    addViolation('NO_OPERATIONS', 'operations', 'Transaction must contain at least one operation.');
  } else if (operationCount > maxOperations) {
    addViolation(
      'TOO_MANY_OPERATIONS',
      'operations',
      `Transaction has ${operationCount} operations; the maximum allowed is ${maxOperations}.`,
    );
  }

  if (!Number.isFinite(fee) || fee <= 0) {
    addViolation(
      'ZERO_OR_NEGATIVE_FEE',
      'fee',
      'Transaction fee must be a positive number of stroops.',
    );
  } else {
    const minFee = context.minFee ?? operationCount * MIN_BASE_FEE_STROOPS;
    if (fee < minFee) {
      addViolation(
        'FEE_BELOW_MINIMUM',
        'fee',
        `Transaction fee ${fee} stroops is below the minimum ${minFee} stroops.`,
      );
    }
    if (fee > feeCeiling) {
      addViolation(
        'FEE_CEILING_EXCEEDED',
        'fee',
        `Transaction fee ${fee} stroops exceeds the fee ceiling ${feeCeiling} stroops.`,
      );
    }
  }

  const providedSigners = new Set((context.signers ?? []).map((signer) => signer.trim()));
  for (const requiredSigner of context.requiredSigners ?? []) {
    if (!providedSigners.has(requiredSigner.trim())) {
      addViolation(
        'MISSING_REQUIRED_SIGNER',
        'signers',
        `Required signer ${requiredSigner} is missing.`,
      );
    }
  }

  if (policy) {
    if (policy.allowed === false) {
      addViolation(
        'POLICY_VIOLATION',
        'policy',
        'The supplied policy does not allow this transaction.',
      );
    }
    for (const policyViolation of policy.violations ?? []) {
      addViolation(
        'POLICY_VIOLATION',
        'policy',
        policyViolation.message ?? policyViolation.code ?? 'Transaction blocked by policy.',
      );
    }
  }

  const valid = violations.length === 0;
  return {
    valid,
    status: valid ? 'passed' : 'failed',
    operationCount,
    fee,
    violations,
    reasons: violations.map((violation) => violation.message),
  };
}

/** Alias for {@link validateSimulationInput}. */
export const validateTransactionSimulation = validateSimulationInput;
