/**
 * `@astroid/transaction` — typed error classes and error normalization helpers.
 *
 * @module
 */

import { AstroidError, type AstroidErrorOptions } from '@astroid/errors';

/**
 * Base error class for all transaction-related failures within `@astroid/transaction`.
 */
export class AstroidTransactionError extends AstroidError {
  readonly transactionXdr?: string;

  constructor(message: string, options?: AstroidErrorOptions & { transactionXdr?: string }) {
    super(message, options ?? { code: 'TRANSACTION_ERROR' });
    this.transactionXdr = options?.transactionXdr;
  }
}

/**
 * Error thrown when transaction simulation fails (e.g. malformed XDR, RPC failure, or ledger rejection).
 */
export class TransactionSimulationError extends AstroidTransactionError {
  readonly stellarCode?: string;
  readonly operationCode?: string;
  readonly operationResultCodes?: string[];

  constructor(
    message: string,
    options?: AstroidErrorOptions & TransactionXdrOption & StellarCodeOptions,
  ) {
    super(message, options);
    this.stellarCode = options?.stellarCode;
    this.operationCode = options?.operationCode;
    this.operationResultCodes = options?.operationResultCodes;
  }
}

/**
 * Error thrown when transaction submission fails on the Stellar network or API backend.
 */
export class TransactionSubmissionError extends AstroidTransactionError {
  readonly stellarCode?: string;
  readonly operationCode?: string;
  readonly operationResultCodes?: string[];

  constructor(
    message: string,
    options?: AstroidErrorOptions & TransactionXdrOption & StellarCodeOptions,
  ) {
    super(message, options);
    this.stellarCode = options?.stellarCode;
    this.operationCode = options?.operationCode;
    this.operationResultCodes = options?.operationResultCodes;
  }
}

/**
 * Format a simulation failure payload into a readable, deduplicated message.
 *
 * The formatter checks common Astroid and Horizon response locations for
 * transaction result codes, operation diagnostics, and policy violation text.
 *
 * @param error The caught error or untrusted simulation response payload.
 * @returns A human-readable summary, or an empty string when no useful detail exists.
 *
 * @example
 * ```ts
 * formatSimulationError({
 *   diagnostics: { stellarCode: 'tx_failed', operationCode: 'op_underfunded' },
 * }); // 'tx_failed; op_underfunded'
 * ```
 */
export function formatSimulationError(error: unknown): string {
  const record = toRecord(error);
  if (!record) return typeof error === 'string' ? error.trim() : '';

  const parts: string[] = [];
  const add = (value: unknown): void => {
    if (typeof value === 'string' && value.trim() !== '' && !parts.includes(value.trim())) {
      parts.push(value.trim());
    }
  };
  const nestedError = toRecord(record.error);
  const diagnostics = toRecord(record.diagnostics) ?? nestedError ?? toRecord(record.error) ?? record;
  const extras = toRecord(record.extras);
  const resultCodes = toRecord(extras?.result_codes);

  add(record.message);
  add(typeof record.error === 'string' ? record.error : nestedError?.message);
  add(diagnostics?.detail);
  add(diagnostics?.stellarCode ?? diagnostics?.transaction ?? resultCodes?.transaction);
  add(diagnostics?.operationCode);
  if (Array.isArray(diagnostics?.operationResultCodes)) {
    diagnostics.operationResultCodes.forEach(add);
  }
  if (Array.isArray(resultCodes?.operations)) resultCodes.operations.forEach(add);

  const policyEvaluation = toRecord(record.policyEvaluation) ?? toRecord(nestedError?.policyEvaluation);
  const policyViolations = policyEvaluation?.violations;
  let violations: unknown[] = [];
  if (Array.isArray(record.violations)) violations = record.violations;
  else if (Array.isArray(policyViolations)) violations = policyViolations;
  else if (Array.isArray(nestedError?.violations)) violations = nestedError.violations;
  for (const violation of violations) {
    const violationRecord = toRecord(violation);
    add(violationRecord?.message ?? violationRecord?.reason ?? violationRecord?.detail);
  }

  return parts.join('; ');
}

function toRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

interface TransactionXdrOption {
  transactionXdr?: string;
}

interface StellarCodeOptions {
  stellarCode?: string;
  operationCode?: string;
  operationResultCodes?: string[];
}

/**
 * Normalizes an unknown caught error during simulation or submission into an `AstroidTransactionError`.
 */
export function normalizeTransactionError(
  err: unknown,
  defaultMessage: string,
  options?: { transactionXdr?: string; isSimulation?: boolean },
): AstroidTransactionError {
  if (err instanceof AstroidTransactionError) {
    return err;
  }

  let message = defaultMessage;
  let stellarCode: string | undefined;
  let operationCode: string | undefined;
  let operationResultCodes: string[] | undefined;
  let status = 400;
  let details: Record<string, unknown> | undefined;

  if (err instanceof Error) {
    message = err.message || defaultMessage;
    if ('status' in err && typeof (err as Record<string, unknown>).status === 'number') {
      status = (err as Record<string, unknown>).status as number;
    }
    if ('stellarCode' in err && typeof (err as Record<string, unknown>).stellarCode === 'string') {
      stellarCode = (err as Record<string, unknown>).stellarCode as string;
    }
    if (
      'operationCode' in err &&
      typeof (err as Record<string, unknown>).operationCode === 'string'
    ) {
      operationCode = (err as Record<string, unknown>).operationCode as string;
    }
    if (
      'operationResultCodes' in err &&
      Array.isArray((err as Record<string, unknown>).operationResultCodes)
    ) {
      operationResultCodes = (err as Record<string, unknown>).operationResultCodes as string[];
    }
    if ('details' in err) {
      const d = (err as Record<string, unknown>).details;
      if (d && typeof d === 'object') details = d as Record<string, unknown>;
    }
  } else if (typeof err === 'string') {
    message = err;
  } else if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    if (typeof obj.message === 'string') message = obj.message;
    if (typeof obj.status === 'number') status = obj.status;
    if (typeof obj.stellarCode === 'string') stellarCode = obj.stellarCode;
    if (typeof obj.operationCode === 'string') operationCode = obj.operationCode;
    if (Array.isArray(obj.operationResultCodes))
      operationResultCodes = obj.operationResultCodes as string[];

    // Check Horizon extras result codes
    const extras = obj.extras as Record<string, unknown> | undefined;
    if (extras) {
      const resultCodes = extras.result_codes as Record<string, unknown> | undefined;
      if (resultCodes) {
        if (typeof resultCodes.transaction === 'string') stellarCode = resultCodes.transaction;
        if (Array.isArray(resultCodes.operations)) {
          operationResultCodes = resultCodes.operations as string[];
          operationCode = operationResultCodes[0];
          // Prefer the more specific operation-level code when present.
          if (operationCode) stellarCode = operationCode;
        }
      }
    }
  }

  const errorOpts = {
    code: stellarCode ?? (options?.isSimulation ? 'SIMULATION_FAILED' : 'SUBMISSION_FAILED'),
    status,
    details,
    transactionXdr: options?.transactionXdr,
    stellarCode,
    operationCode,
    operationResultCodes,
  };

  if (options?.isSimulation) {
    return new TransactionSimulationError(message, errorOpts);
  }
  return new TransactionSubmissionError(message, errorOpts);
}
