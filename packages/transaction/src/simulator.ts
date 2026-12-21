/**
 * Pure transaction simulation response parsing and validation helpers.
 *
 * @module
 */

import { z } from 'zod';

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
