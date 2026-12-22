/**
 * `@astroid/transaction` — typed error classes and error normalization helpers.
 *
 * @module
 */

import { AstroidError, type AstroidErrorOptions } from '@astroid/errors';
import { xdr } from '@stellar/stellar-base';

interface TransactionErrorOptions extends AstroidErrorOptions {
  transactionXdr?: string;
  subCode?: string;
}

/**
 * Base error class for all transaction-related failures within `@astroid/transaction`.
 */
export class AstroidTransactionError extends AstroidError {
  readonly transactionXdr?: string;
  readonly subCode?: string;

  constructor(message: string, options?: TransactionErrorOptions) {
    super(message, options ?? { code: 'TRANSACTION_ERROR' });
    this.transactionXdr = options?.transactionXdr;
    this.subCode = options?.subCode;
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
  subCode?: string;
}

/** Options used to turn an untrusted simulation response into a typed error. */
export interface ParseSimulationErrorOptions {
  /** Fallback message when the response has no usable message. */
  fallbackMessage?: string;
  /** Override the error code when the caller has already classified the failure. */
  code?: string;
  /** The transaction envelope associated with the failed simulation. */
  transactionXdr?: string;
  /** Structured detail to expose instead of the full raw response. */
  details?: Record<string, unknown>;
  /** HTTP status from the simulation endpoint, when available. */
  status?: number;
}

const STELLAR_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  op_underfunded: 'The source account has insufficient funds for this operation.',
  op_low_reserve: 'The operation would leave the account below its minimum reserve.',
  op_no_trust: 'The destination account has no trustline for the asset.',
  op_no_issuer: 'The asset issuer account does not exist.',
  tx_bad_seq: 'The transaction sequence number is stale; refresh the account sequence and rebuild it.',
  tx_insufficient_fee: 'The fee bid is below the network minimum; increase the transaction fee.',
  tx_insufficient_balance: 'The source account cannot cover the transaction amount and fees.',
  tx_too_late: 'The transaction time bounds have expired; rebuild it with a later timeout.',
};

/**
 * Parse a raw simulation error or failed response into an actionable typed error.
 *
 * Supports API error envelopes, Horizon `extras.result_codes`, Soroban contract
 * error text, and Stellar `resultXdr` transaction result codes. Unrecognized or
 * malformed payloads retain their original message and details.
 *
 * @param payload - Raw response body or caught error.
 * @param options - Fallback message and transaction/request context.
 * @returns A `TransactionSimulationError` with status, code, and diagnostics.
 */
export function parseSimulationError(
  payload: unknown,
  options: ParseSimulationErrorOptions = {},
): TransactionSimulationError {
  if (payload instanceof TransactionSimulationError) return payload;

  const root = asRecord(payload);
  const records = collectRecords(root);
  const resultCodes = findResultCodes(records);
  const operationResultCodes = resultCodes?.operations?.filter(
    (code): code is string => typeof code === 'string' && code.length > 0,
  );
  const operationCode =
    firstStringFrom(records, 'operationCode') ??
    (operationResultCodes?.length ? operationResultCodes[0] : undefined);
  const stellarCode =
    firstStringFrom(records, 'stellarCode', 'transaction') ?? resultCodes?.transaction;
  const resultXdrCode = findResultXdrCode(records);
  const contractCode = findContractErrorCode(records);
  const subCode = contractCode ?? firstStringFrom(records, 'subCode', 'subcode');
  const rawMessage =
    firstStringFrom(records, 'message', 'detail', 'reason') ??
    (typeof root?.error === 'string' ? root.error : undefined) ??
    (payload instanceof Error ? payload.message : undefined);

  const message =
    contractCode !== undefined
      ? `Soroban contract execution failed with contract error #${contractCode}. Check the contract's error definitions and transaction inputs.`
      : (rawMessage !== undefined && !isGenericSimulationMessage(rawMessage)
          ? rawMessage
          : undefined) ??
        friendlyStellarMessage(operationCode ?? stellarCode ?? resultXdrCode) ??
        rawMessage ??
        options.fallbackMessage ??
        'Transaction simulation failed.';

  const rawCode = firstStringFrom(records, 'code', 'errorCode');
  const code =
    options.code ??
    (contractCode !== undefined ? 'SOROBAN_CONTRACT_ERROR' : undefined) ??
    operationCode ??
    rawCode ??
    resultXdrCode ??
    stellarCode ??
    'SIMULATION_FAILED';
  const status =
    options.status ??
    firstNumberFrom(records, 'status', 'statusCode') ??
    (options.fallbackMessage === undefined ? undefined : 400);
  const errorOptions: AstroidErrorOptions & TransactionXdrOption & StellarCodeOptions = {
    code,
    status,
    details: options.details ?? root,
    transactionXdr: options.transactionXdr,
    stellarCode: stellarCode ?? resultXdrCode,
    operationCode,
    operationResultCodes,
    subCode,
    cause: payload instanceof Error ? payload : undefined,
  };
  return new TransactionSimulationError(message, errorOptions);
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
  if (options?.isSimulation) {
    return parseSimulationError(err, {
      fallbackMessage: defaultMessage,
      transactionXdr: options.transactionXdr,
    });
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

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function collectRecords(root: Record<string, unknown> | undefined): Record<string, unknown>[] {
  if (!root) return [];
  const records: Record<string, unknown>[] = [root];
  for (let index = 0; index < records.length; index++) {
    const record = records[index]!;
    for (const key of ['error', 'details', 'response', 'data', 'diagnostics'] as const) {
      const nested = asRecord(record[key]);
      if (nested && !records.includes(nested)) records.push(nested);
    }
  }
  return records;
}

function findResultCodes(
  records: readonly Record<string, unknown>[],
): { transaction?: string; operations?: unknown[] } | undefined {
  for (const record of records) {
    const extras = asRecord(record.extras);
    const codes = asRecord(extras?.result_codes) ?? asRecord(record.result_codes);
    if (codes) {
      return {
        transaction: typeof codes.transaction === 'string' ? codes.transaction : undefined,
        operations: Array.isArray(codes.operations) ? codes.operations : undefined,
      };
    }
  }
  return undefined;
}

function findResultXdrCode(records: readonly Record<string, unknown>[]): string | undefined {
  for (const record of records) {
    const encoded = record.resultXdr ?? record.result_xdr;
    if (typeof encoded !== 'string' || encoded.length === 0) continue;
    try {
      const result = xdr.TransactionResult.fromXDR(encoded, 'base64');
      const name = result.result().switch().name;
      if (typeof name === 'string' && name.length > 0) {
        return name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
      }
    } catch {
      // Some providers include non-TransactionResult XDR in this field.
    }
  }
  return undefined;
}

function findContractErrorCode(records: readonly Record<string, unknown>[]): string | undefined {
  for (const record of records) {
    for (const key of [
      'contractErrorCode',
      'contract_error_code',
      'sorobanErrorCode',
      'soroban_error_code',
    ] as const) {
      const value = record[key];
      if (typeof value === 'number' && Number.isInteger(value)) return String(value);
      if (typeof value === 'string' && /^\d+$/.test(value)) return value;
    }
    for (const value of Object.values(record)) {
      if (typeof value !== 'string') continue;
      const match = /Error\s*\(\s*Contract\s*,\s*#?(\d+)\s*\)/i.exec(value);
      if (match?.[1]) return match[1];
    }
  }
  return undefined;
}

function firstStringFrom(
  records: readonly Record<string, unknown>[],
  ...keys: string[]
): string | undefined {
  for (const record of records) {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
  }
  return undefined;
}

function firstNumberFrom(
  records: readonly Record<string, unknown>[],
  ...keys: string[]
): number | undefined {
  for (const record of records) {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'number' && Number.isFinite(value)) return value;
    }
  }
  return undefined;
}

function friendlyStellarMessage(code: string | undefined): string | undefined {
  if (!code) return undefined;
  return STELLAR_ERROR_MESSAGES[code.toLowerCase()];
}

function isGenericSimulationMessage(message: string): boolean {
  return /^(?:transaction(?: simulation)? failed|simulation failed|remote simulation failed)(?:\b|[.:])/i.test(
    message.trim(),
  );
}
