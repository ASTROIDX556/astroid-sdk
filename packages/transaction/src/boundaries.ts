/**
 * Pre-submission boundary checks for Stellar transaction payloads.
 *
 * Agent runtimes build transactions from CLI flags, API bodies or model output,
 * so a malformed XDR string, a missing fee, an over-bid fee or an oversized
 * operation list can slip through before submission. These helpers wrap
 * {@link validateTransactionEnvelope} with small, composable boundary predicates
 * and assertion functions that fail locally with a machine-readable code.
 *
 * @module
 */

import { ValidationError } from '@astroid/errors';

import {
  MAX_OPERATIONS,
  MAX_TOTAL_FEE_STROOPS,
  MIN_BASE_FEE_STROOPS,
  TransactionEnvelopeValidationError,
  validateTransactionEnvelope,
  type TransactionEnvelopeInput,
  type TransactionValidationReport,
  type ValidateTransactionOptions,
} from './validator.js';

/* -------------------------------------------------------------------------- */
/* Public types                                                                */
/* -------------------------------------------------------------------------- */

/** Fee boundary thresholds (in stroops). */
export interface FeeBoundaryOptions {
  /** Minimum base fee per operation, in stroops. Defaults to the network floor. */
  minBaseFeeStroops?: number;
  /** Maximum total fee bid, in stroops. Defaults to the Astroid safety ceiling. */
  maxTotalFeeStroops?: number;
}

/** Options accepted by {@link checkTransactionBoundaries}. */
export interface TransactionBoundaryOptions
  extends ValidateTransactionOptions,
    FeeBoundaryOptions {
  /** Maximum number of operations allowed in the transaction. Defaults to {@link MAX_OPERATIONS}. */
  maxOperations?: number;
}

/** Boundary report extending the shared validation report with limit flags. */
export interface TransactionBoundaryReport extends TransactionValidationReport {
  /** `true` when no fee-related error was reported. */
  withinFeeBounds: boolean;
  /** `true` when the operation count is within limits (at least one, at most max). */
  withinOperationLimits: boolean;
}

/* -------------------------------------------------------------------------- */
/* Internal helpers                                                            */
/* -------------------------------------------------------------------------- */

const FEE_ERROR_CODES: ReadonlySet<string> = new Set([
  'MISSING_FEE',
  'INVALID_FEE',
  'FEE_BELOW_MINIMUM',
  'FEE_BID_TOO_HIGH',
]);

const OPERATION_ERROR_CODES: ReadonlySet<string> = new Set([
  'NO_OPERATIONS',
  'TOO_MANY_OPERATIONS',
]);

function resolveFeeThresholds(options: FeeBoundaryOptions): {
  minBaseFeeStroops: number;
  maxTotalFeeStroops: number;
} {
  return {
    minBaseFeeStroops: options.minBaseFeeStroops ?? MIN_BASE_FEE_STROOPS,
    maxTotalFeeStroops: options.maxTotalFeeStroops ?? MAX_TOTAL_FEE_STROOPS,
  };
}

function parseFeeStroops(fee: string | number | null | undefined): bigint | null {
  if (fee === null || fee === undefined) return null;
  const raw = String(fee).trim();
  if (raw === '' || !/^-?\d+$/.test(raw)) return null;
  return BigInt(raw);
}

/* -------------------------------------------------------------------------- */
/* Fee bounds                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Whether `fee` is a non-negative integer stroop amount within the configured
 * per-operation minimum and total-fee ceiling.
 *
 * @param fee            Total fee bid in stroops (string or number).
 * @param operationCount Number of operations in the transaction.
 * @param options        Fee threshold overrides.
 * @returns `true` when the fee is present and within bounds.
 */
export function isFeeWithinBounds(
  fee: string | number | null | undefined,
  operationCount: number,
  options: FeeBoundaryOptions = {},
): boolean {
  const parsed = parseFeeStroops(fee);
  if (parsed === null || parsed < 0n) return false;

  const { minBaseFeeStroops, maxTotalFeeStroops } = resolveFeeThresholds(options);
  const opCount = Number.isInteger(operationCount) && operationCount > 0 ? operationCount : 1;
  const minTotal = BigInt(opCount) * BigInt(minBaseFeeStroops);
  const maxTotal = BigInt(maxTotalFeeStroops);
  return parsed >= minTotal && parsed <= maxTotal;
}

/**
 * Assert that `fee` is present and within the configured fee bounds.
 *
 * @param fee            Total fee bid in stroops.
 * @param operationCount Number of operations in the transaction.
 * @param options        Fee threshold overrides.
 * @param field          Field name reported in error details (default `fee`).
 * @throws {ValidationError} With a specific boundary code when the fee is
 *   missing (`MISSING_FEE`), malformed (`INVALID_FEE`), below the floor
 *   (`FEE_BELOW_MINIMUM`) or above the ceiling (`FEE_BID_TOO_HIGH`).
 */
export function assertFeeWithinBounds(
  fee: string | number | null | undefined,
  operationCount: number,
  options: FeeBoundaryOptions = {},
  field = 'fee',
): void {
  const parsed = parseFeeStroops(fee);
  if (fee === null || fee === undefined || String(fee).trim() === '') {
    throw new ValidationError('Transaction is missing a fee.', {
      code: 'MISSING_FEE',
      details: { field },
    });
  }
  if (parsed === null) {
    throw new ValidationError(`Fee "${String(fee)}" is not an integer number of stroops.`, {
      code: 'INVALID_FEE',
      details: { field, received: fee },
    });
  }
  if (parsed < 0n) {
    throw new ValidationError('Fee must not be negative.', {
      code: 'INVALID_FEE',
      details: { field, received: fee },
    });
  }

  const { minBaseFeeStroops, maxTotalFeeStroops } = resolveFeeThresholds(options);
  const opCount = Number.isInteger(operationCount) && operationCount > 0 ? operationCount : 1;
  const minTotal = BigInt(opCount) * BigInt(minBaseFeeStroops);
  if (parsed < minTotal) {
    throw new ValidationError(
      `Fee ${parsed.toString()} stroops is below the network minimum of ${minTotal.toString()} stroops ` +
        `(${opCount} op(s) × ${minBaseFeeStroops}).`,
      {
        code: 'FEE_BELOW_MINIMUM',
        details: { field, received: fee, minimum: minTotal.toString() },
      },
    );
  }
  if (parsed > BigInt(maxTotalFeeStroops)) {
    throw new ValidationError(
      `Fee bid ${parsed.toString()} stroops exceeds the safety ceiling of ${maxTotalFeeStroops} stroops.`,
      {
        code: 'FEE_BID_TOO_HIGH',
        details: { field, received: fee, maximum: String(maxTotalFeeStroops) },
      },
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Operation limits                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Whether `operationCount` is a positive whole number no greater than
 * `maxOperations`.
 */
export function isWithinOperationLimit(
  operationCount: number,
  maxOperations: number = MAX_OPERATIONS,
): boolean {
  return (
    typeof operationCount === 'number' &&
    Number.isInteger(operationCount) &&
    operationCount >= 1 &&
    operationCount <= maxOperations
  );
}

/**
 * Assert that a transaction carries at least one operation and no more than
 * `maxOperations` operations.
 *
 * @throws {ValidationError} With code `NO_OPERATIONS` for a non-positive count,
 *   `INVALID_INPUT` for a non-integer count, or `TOO_MANY_OPERATIONS` when the
 *   limit is exceeded.
 */
export function assertWithinOperationLimit(
  operationCount: number,
  maxOperations: number = MAX_OPERATIONS,
  field = 'operations',
): void {
  if (typeof operationCount !== 'number' || !Number.isFinite(operationCount)) {
    throw new ValidationError('Operation count must be a finite number.', {
      code: 'INVALID_INPUT',
      details: { field, received: operationCount },
    });
  }
  if (!Number.isInteger(operationCount)) {
    throw new ValidationError('Operation count must be a whole number.', {
      code: 'INVALID_INPUT',
      details: { field, received: operationCount },
    });
  }
  if (operationCount < 1) {
    throw new ValidationError('Transaction must contain at least one operation.', {
      code: 'NO_OPERATIONS',
      details: { field, received: operationCount },
    });
  }
  if (operationCount > maxOperations) {
    throw new ValidationError(
      `Transaction has ${operationCount} operations; the maximum allowed is ${maxOperations}.`,
      {
        code: 'TOO_MANY_OPERATIONS',
        details: { field, received: operationCount, maximum: maxOperations },
      },
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Combined boundary check                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Validate a transaction payload and report whether its fee and operation count
 * are within bounds.
 *
 * Accepts a base64 XDR envelope (including fee-bump envelopes) or a
 * {@link TransactionJson} object. Malformed XDR strings are reported as
 * `INVALID_ENVELOPE_XDR` issues rather than thrown, so callers can inspect the
 * report; use {@link assertTransactionBoundaries} when a thrown error is wanted.
 *
 * @param input   The XDR string or transaction JSON to check.
 * @param options Network passphrase, fee thresholds and operation limit overrides.
 * @returns A {@link TransactionBoundaryReport}.
 */
export function checkTransactionBoundaries(
  input: TransactionEnvelopeInput,
  options: TransactionBoundaryOptions = {},
): TransactionBoundaryReport {
  const { maxOperations = MAX_OPERATIONS, ...validatorOptions } = options;
  const base = validateTransactionEnvelope(input, validatorOptions);
  const issues = [...base.issues];

  const operationCount = base.normalized.operationCount;
  const hasTooManyIssue = issues.some((issue) => issue.code === 'TOO_MANY_OPERATIONS');
  if (!hasTooManyIssue && maxOperations < MAX_OPERATIONS && operationCount > maxOperations) {
    issues.push({
      code: 'TOO_MANY_OPERATIONS',
      path: 'operations',
      message: `Transaction has ${operationCount} operations; the maximum allowed is ${maxOperations}.`,
      severity: 'error',
    });
  }

  const errors = issues.filter((issue) => issue.severity === 'error');
  const warnings = issues.filter((issue) => issue.severity === 'warning');

  return {
    ...base,
    valid: errors.length === 0,
    issues,
    errors,
    warnings,
    withinFeeBounds: !errors.some((issue) => FEE_ERROR_CODES.has(issue.code)),
    withinOperationLimits: !errors.some((issue) => OPERATION_ERROR_CODES.has(issue.code)),
  };
}

/**
 * Like {@link checkTransactionBoundaries}, but throws a
 * {@link TransactionEnvelopeValidationError} carrying the full report when any
 * boundary fails.
 *
 * @throws {TransactionEnvelopeValidationError} When the payload is invalid.
 */
export function assertTransactionBoundaries(
  input: TransactionEnvelopeInput,
  options: TransactionBoundaryOptions = {},
): TransactionBoundaryReport {
  const report = checkTransactionBoundaries(input, options);
  if (!report.valid) {
    throw new TransactionEnvelopeValidationError(report);
  }
  return report;
}
