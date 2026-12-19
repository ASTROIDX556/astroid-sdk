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

/** A simulation was rejected because an Astroid policy rule prohibited the transaction. */
export class SimulationPolicyViolationError extends TransactionSimulationError {}

/** A simulation found that an account or operation did not have enough funds or reserve. */
export class SimulationInsufficientBalanceError extends TransactionSimulationError {}

/** Short alias for {@link SimulationInsufficientBalanceError}. */
export { SimulationInsufficientBalanceError as InsufficientBalanceError };

/**
 * Map an untrusted simulation failure payload to an explicit typed error.
 *
 * @param payload Backend or Horizon-style failure payload.
 * @param defaultMessage Human-readable fallback when the payload has no message.
 * @param transactionXdr Optional XDR included in the error diagnostics.
 * @returns A policy, insufficient-balance, or generic simulation error.
 *
 * @example
 * ```ts
 * const error = mapSimulationFailure({
 *   code: 'POLICY_VIOLATION',
 *   violations: [{ message: 'Daily limit exceeded' }],
 * });
 * ```
 */
export function mapSimulationFailure(
  payload: unknown,
  defaultMessage = 'Transaction simulation failed',
  transactionXdr?: string,
): TransactionSimulationError {
  const record =
    payload !== null && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : undefined;
  const nestedError =
    record?.error !== null && typeof record?.error === 'object'
      ? (record.error as Record<string, unknown>)
      : undefined;
  const diagnostics =
    record?.diagnostics !== null && typeof record?.diagnostics === 'object'
      ? (record.diagnostics as Record<string, unknown>)
      : undefined;
  const codeValues = [
    record?.code,
    record?.errorCode,
    nestedError?.code,
    diagnostics?.stellarCode,
    diagnostics?.operationCode,
  ];
  const codes = codeValues.filter((value): value is string => typeof value === 'string');
  const messageValue =
    typeof record?.message === 'string'
      ? record.message
      : typeof nestedError?.message === 'string'
        ? nestedError.message
        : typeof diagnostics?.detail === 'string'
          ? diagnostics.detail
          : defaultMessage;
  const stellarCode =
    typeof diagnostics?.stellarCode === 'string' ? diagnostics.stellarCode : undefined;
  const operationCode =
    typeof diagnostics?.operationCode === 'string' ? diagnostics.operationCode : undefined;
  const violations = Array.isArray(record?.violations)
    ? record.violations
    : Array.isArray(nestedError?.violations)
      ? nestedError.violations
      : undefined;

  const options: AstroidErrorOptions & TransactionXdrOption & StellarCodeOptions = {
    code: codes[0] ?? 'SIMULATION_FAILED',
    status: 400,
    transactionXdr,
    details: record,
    stellarCode,
    operationCode,
  };

  if (
    codes.includes('POLICY_VIOLATION') ||
    record?.allowed === false ||
    nestedError?.allowed === false ||
    (violations !== undefined && violations.length > 0)
  ) {
    return new SimulationPolicyViolationError(messageValue, options);
  }

  if (
    codes.some((code) =>
      ['op_underfunded', 'op_low_reserve', 'tx_insufficient_balance', 'INSUFFICIENT_FUNDS', 'INSUFFICIENT_BALANCE'].includes(code),
    )
  ) {
    return new SimulationInsufficientBalanceError(messageValue, options);
  }

  return new TransactionSimulationError(messageValue, options);
}

/** Alias for {@link mapSimulationFailure}. */
export const mapSimulationError = mapSimulationFailure;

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
