/**
 * `@astroid/errors` — structured error mapping for Stellar network error codes.
 *
 * Debugging agent runtime failures requires distinct, strongly-typed error
 * classes rather than generic errors. This module is the **centralized**
 * mapping layer that translates raw Stellar Horizon (and Soroban RPC) error
 * payloads into dedicated domain error instances:
 *
 * - `InsufficientBalanceError` — `op_underfunded`, `op_low_reserve`,
 *   `tx_insufficient_balance`, `tx_insufficient_fee`
 * - `TrustlineMissingError` — `op_no_trust`, `op_line_full`, `op_no_issuer`
 * - `StellarAuthError` — `op_bad_auth`, `tx_bad_auth`, `op_unauthorized`
 * - `SequenceConflictError` — `tx_bad_seq`
 * - `TransactionExpiredError` — `tx_too_late`, `tx_timebounds_not_met`
 * - `StellarMalformedError` — `tx_malformed`, `tx_failed`, …
 * - `StellarNetworkError` — generic Horizon/RPC failure with the raw result
 *   codes preserved for diagnostics
 *
 * Every mapped error preserves the original message, the machine-readable
 * result codes (`stellarCode`, `operationCode`), and the diagnostic details
 * from the payload.
 *
 * @example
 * ```ts
 * import { mapStellarError } from '@astroid/errors';
 *
 * const err = mapStellarError(
 *   { extras: { result_codes: { transaction: 'tx_bad_seq' } } },
 *   { status: 400, message: 'Transaction failed' },
 * );
 * err instanceof SequenceConflictError; // true
 * err.stellarCode;                      // 'tx_bad_seq'
 * ```
 *
 * @module
 */

import type { ApiError } from '@astroid/types';
import { AstroidError, type AstroidErrorOptions } from './base.js';
import {
  InsufficientFundsError,
  AuthenticationError,
  ValidationError,
  ConflictError,
} from './classes.js';

/* -------------------------------------------------------------------------- */
/* Stellar-specific domain errors                                              */
/* -------------------------------------------------------------------------- */

/**
 * A transaction failed because the source account lacks sufficient funds or
 * reserve. Extends {@link InsufficientFundsError} so both names work with
 * `instanceof` (issue #253 keeps the legacy class fully compatible).
 */
export class InsufficientBalanceError extends InsufficientFundsError {}

/**
 * A transaction failed because a required trustline is missing, full, or
 * unauthorized. Extends {@link ValidationError} — trustline problems are
 * request/state validation issues.
 */
export class TrustlineMissingError extends ValidationError {}

/**
 * A Stellar operation failed signature/authorization checks. Extends
 * {@link AuthenticationError} for parity with the HTTP auth semantics.
 */
export class StellarAuthError extends AuthenticationError {}

/**
 * A transaction was rejected because its sequence number is stale or invalid.
 * Extends {@link ConflictError} — 409 semantics for on-chain state.
 */
export class SequenceConflictError extends ConflictError {}

/** A transaction missed its time bounds and expired before inclusion in a ledger. */
export class TransactionExpiredError extends AstroidError {}

/** The submitted Stellar transaction envelope was malformed or failed validation. */
export class StellarMalformedError extends ValidationError {}

/** Options accepted by {@link StellarTransactionError}. */
export interface StellarTransactionErrorOptions extends AstroidErrorOptions {
  /** The raw Stellar transaction-level result code, when known. */
  stellarCode?: string;
  /** The Horizon operation-level result code, when known. */
  operationCode?: string;
  /** The base64-encoded transaction result XDR, when known. */
  resultXdr?: string;
}

/**
 * Base error for a transaction rejected by the Stellar network, Horizon, or
 * Soroban RPC.
 *
 * It preserves the machine-readable result code (`stellarCode`), the first
 * operation-level code (`operationCode`), and the raw `resultXdr` for
 * diagnostics. More specific domain errors fall back to this class when a
 * caller needs a single transaction failure type.
 *
 * @example
 * ```ts
 * const err = new StellarTransactionError('Transaction failed', {
 *   code: 'tx_bad_seq',
 *   stellarCode: 'tx_bad_seq',
 * });
 * err instanceof AstroidError; // true
 * err.stellarCode;             // 'tx_bad_seq'
 * ```
 */
export class StellarTransactionError extends AstroidError {
  /** The raw Stellar transaction-level result code, when known. */
  readonly stellarCode: string | undefined;
  /** The Horizon operation-level result code, when known. */
  readonly operationCode: string | undefined;
  /** The base64-encoded transaction result XDR, when known. */
  readonly resultXdr: string | undefined;

  constructor(
    message: string,
    options: StellarTransactionErrorOptions = { code: 'STELLAR_TRANSACTION_ERROR' },
  ) {
    const stellarCode =
      options.stellarCode ??
      (typeof options.details?.stellarCode === 'string' ? options.details.stellarCode : undefined);
    const operationCode =
      options.operationCode ??
      (typeof options.details?.operationCode === 'string'
        ? options.details.operationCode
        : undefined);
    const resultXdr =
      options.resultXdr ??
      (typeof options.details?.resultXdr === 'string' ? options.details.resultXdr : undefined);
    super(message, {
      ...options,
      code: options.code ?? stellarCode ?? 'STELLAR_TRANSACTION_ERROR',
    });
    this.stellarCode = stellarCode;
    this.operationCode = operationCode;
    this.resultXdr = resultXdr;
  }
}

/**
 * A generic Stellar Horizon / RPC failure that has no more specific domain
 * mapping. The raw result codes remain available for diagnostics.
 *
 * Extends {@link StellarTransactionError} so callers can catch either the
 * generic transaction failure base or this more specific network error.
 */
export class StellarNetworkError extends StellarTransactionError {}

/* -------------------------------------------------------------------------- */
/* Horizon result-code tables                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Horizon operation result codes mapped to their domain error class.
 * Codes not listed here produce a {@link StellarNetworkError}.
 */
export const STELLAR_OPERATION_CODE_MAP: Record<string, typeof AstroidError> = {
  op_underfunded: InsufficientBalanceError,
  op_low_reserve: InsufficientBalanceError,
  op_no_destination: StellarNetworkError,
  op_no_trust: TrustlineMissingError,
  op_line_full: TrustlineMissingError,
  op_no_issuer: TrustlineMissingError,
  op_not_authorized: TrustlineMissingError,
  op_unauthorized: StellarAuthError,
  op_bad_auth: StellarAuthError,
  op_bad_sponsor: StellarMalformedError,
  op_invalid_asset: StellarMalformedError,
};

/**
 * Horizon transaction result codes mapped to their domain error class.
 * Codes not listed here produce a {@link StellarNetworkError}.
 */
export const STELLAR_TRANSACTION_CODE_MAP: Record<string, typeof AstroidError> = {
  tx_insufficient_balance: InsufficientBalanceError,
  tx_insufficient_fee: InsufficientBalanceError,
  tx_bad_auth: StellarAuthError,
  tx_bad_auth_extra: StellarAuthError,
  tx_bad_seq: SequenceConflictError,
  tx_too_early: TransactionExpiredError,
  tx_too_late: TransactionExpiredError,
  tx_timebounds_not_met: TransactionExpiredError,
  tx_malformed: StellarMalformedError,
  tx_invalid: StellarMalformedError,
  tx_failed: StellarNetworkError,
  tx_no_source_account: StellarMalformedError,
  tx_missing_operation: StellarMalformedError,
  tx_bad_sponsorship: StellarMalformedError,
  tx_bad_min_seq_age_or_gap: SequenceConflictError,
  tx_soroban_invalid: StellarMalformedError,
};

/**
 * The HTTP status each known Stellar result code maps to, so downstream
 * consumers see familiar REST semantics even for on-chain failures.
 */
export const STELLAR_CODE_STATUS_MAP: Record<string, number> = {
  op_underfunded: 402,
  op_low_reserve: 402,
  tx_insufficient_balance: 402,
  tx_insufficient_fee: 402,
  op_no_destination: 404,
  op_no_trust: 422,
  op_line_full: 422,
  op_no_issuer: 404,
  op_not_authorized: 403,
  op_unauthorized: 403,
  op_bad_auth: 401,
  op_bad_sponsor: 400,
  op_invalid_asset: 400,
  tx_bad_auth: 401,
  tx_bad_auth_extra: 401,
  tx_bad_seq: 409,
  tx_too_early: 410,
  tx_too_late: 410,
  tx_timebounds_not_met: 410,
  tx_malformed: 400,
  tx_invalid: 400,
  tx_no_source_account: 400,
  tx_missing_operation: 400,
  tx_bad_sponsorship: 400,
  tx_bad_min_seq_age_or_gap: 409,
  tx_soroban_invalid: 400,
};

/**
 * Stellar XDR `TransactionResultCode` discriminants mapped to their Horizon
 * code names. Used to decode base64 `resultXdr` payloads without depending on
 * `@stellar/stellar-base` in this package.
 */
export const STELLAR_XDR_RESULT_CODE_MAP: Readonly<Record<number, string>> = {
  [-1]: 'tx_failed',
  [-2]: 'tx_too_early',
  [-3]: 'tx_too_late',
  [-4]: 'tx_missing_operation',
  [-5]: 'tx_bad_seq',
  [-6]: 'tx_bad_auth',
  [-7]: 'tx_insufficient_balance',
  [-8]: 'tx_no_account',
  [-9]: 'tx_insufficient_fee',
  [-10]: 'tx_bad_auth_extra',
  [-11]: 'tx_internal_error',
  [-12]: 'tx_not_supported',
  [-13]: 'tx_fee_bump_inner_failed',
  [-14]: 'tx_bad_sponsorship',
  [-15]: 'tx_bad_min_seq_age_or_gap',
  [-16]: 'tx_malformed',
  [-17]: 'tx_soroban_invalid',
};

const STELLAR_CODE_PATTERN = /^(?:tx|op)_[a-z0-9_]+$/i;

/* -------------------------------------------------------------------------- */
/* Payload inspection                                                          */
/* -------------------------------------------------------------------------- */

/** The result codes extracted from a Horizon-style error payload. */
export interface StellarResultCodes {
  /** Transaction-level result code, e.g. `tx_bad_seq`. */
  transaction?: string;
  /** First operation-level result code, e.g. `op_underfunded`. */
  operation?: string;
  /** All operation-level result codes, when the payload provides them. */
  operations?: string[];
}

/** Narrow an unknown value to a plain record. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Whether a string looks like a Stellar transaction or operation result code
 * (e.g. `tx_bad_seq`, `op_underfunded`).
 *
 * @param value The candidate error code.
 * @returns `true` when the code follows the Stellar result-code naming shape.
 */
export function isStellarResultCode(value: string): boolean {
  return STELLAR_CODE_PATTERN.test(value);
}

/**
 * Collect the root payload and nested error envelopes the Astroid API backend
 * may wrap around a Stellar error (`error`, `details`, `data`, `response`,
 * `diagnostics`, `extras`, `result_codes` and their camelCase aliases).
 */
function collectRecords(body: unknown): Record<string, unknown>[] {
  const root = asRecord(body);
  if (!root) return [];
  const records: Record<string, unknown>[] = [root];
  const seen = new Set<Record<string, unknown>>([root]);
  const nestedKeys = [
    'error',
    'details',
    'data',
    'response',
    'diagnostics',
    'extras',
    'result_codes',
    'resultCodes',
  ] as const;
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    if (!record) continue;
    for (const key of nestedKeys) {
      const nested = asRecord(record[key]);
      if (nested && !seen.has(nested)) {
        seen.add(nested);
        records.push(nested);
      }
    }
  }
  return records;
}

/**
 * Decode a base64-encoded Stellar `TransactionResult` XDR into a Horizon-style
 * transaction result code (e.g. `tx_bad_seq`).
 *
 * Only the leading `feeCharged` (int64) and the `TransactionResultCode`
 * discriminant (int32) are read, so no Stellar SDK dependency is required.
 * Returns `undefined` for malformed input or for successful results.
 *
 * @param encoded Base64-encoded transaction result XDR.
 * @returns The mapped failure code, or `undefined` when none applies.
 */
export function decodeStellarResultXdr(encoded: unknown): string | undefined {
  if (typeof encoded !== 'string') return undefined;
  const compact = encoded.replace(/\s+/g, '');
  if (compact.length === 0 || compact.length % 4 !== 0) return undefined;
  let bytes: Uint8Array;
  try {
    const binary = atob(compact);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch {
    return undefined;
  }
  if (bytes.length < 12) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // feeCharged is an 8-byte int64; the union discriminant follows at offset 8.
  const discriminant = view.getInt32(8, false);
  return STELLAR_XDR_RESULT_CODE_MAP[discriminant];
}

/** Extract the raw base64 result XDR from any level of the payload. */
function extractResultXdr(body: unknown): string | undefined {
  for (const record of collectRecords(body)) {
    for (const key of ['resultXdr', 'result_xdr', 'envelopeXdr', 'envelope_xdr'] as const) {
      const value = record[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
  }
  return undefined;
}

/**
 * Detect Stellar Horizon result codes from the payload shapes the Horizon
 * server and the Astroid API backend may return, including nested envelopes:
 *
 * - `{ extras: { result_codes: { transaction, operations } } }` — standard Horizon envelope
 * - `{ error: { details: { result_codes: … } } }` — nested API error envelope
 * - `{ result_code: '...' }` / `{ stellarCode: '...' }` / `{ code: 'tx_…' }` — flat shapes
 * - `{ resultXdr: 'AAAA…' }` / `{ result_xdr: 'AAAA…' }` — base64 transaction result XDR
 *
 * @param body Any parsed error payload.
 * @returns The extracted codes, or `undefined` when the payload has no Stellar codes.
 */
export function extractStellarResultCodes(body: unknown): StellarResultCodes | undefined {
  const records = collectRecords(body);
  if (records.length === 0) return undefined;

  for (const record of records) {
    const extras = asRecord(record.extras);
    const resultCodes =
      asRecord(extras?.result_codes) ??
      asRecord(record.result_codes) ??
      asRecord(record.resultCodes);
    if (resultCodes) {
      const transaction =
        typeof resultCodes.transaction === 'string' ? resultCodes.transaction : undefined;
      const operations = Array.isArray(resultCodes.operations)
        ? resultCodes.operations.filter((code): code is string => typeof code === 'string')
        : undefined;
      const explicitOperation =
        typeof resultCodes.operation === 'string' ? resultCodes.operation : undefined;
      const operation = operations?.[0] ?? explicitOperation;
      if (transaction || operation) {
        return { transaction, operation, operations };
      }
    }
  }

  for (const record of records) {
    const resultCode = typeof record.result_code === 'string' ? record.result_code : undefined;
    const stellarCode = typeof record.stellarCode === 'string' ? record.stellarCode : undefined;
    const code = resultCode ?? stellarCode;
    if (code) return { transaction: code };
  }

  for (const record of records) {
    const code = record.code ?? record.errorCode;
    if (typeof code === 'string' && isStellarResultCode(code)) {
      return { transaction: code };
    }
  }

  for (const record of records) {
    for (const key of ['resultXdr', 'result_xdr'] as const) {
      const decoded = decodeStellarResultXdr(record[key]);
      if (decoded) return { transaction: decoded };
    }
  }

  return undefined;
}

/** Extract a human-readable message from a Horizon/API error payload. */
function extractStellarMessage(body: unknown): string | undefined {
  for (const record of collectRecords(body)) {
    for (const key of ['title', 'detail', 'message', 'reason'] as const) {
      const value = record[key];
      if (typeof value === 'string' && value.length > 0) return value;
    }
    if (typeof record.error === 'string' && record.error.length > 0) return record.error;
  }
  return undefined;
}

/** Extract structured diagnostic details from a nested Horizon/API payload. */
function extractStellarDetails(body: unknown): Record<string, unknown> | undefined {
  const merged: Record<string, unknown> = {};
  for (const record of collectRecords(body)) {
    for (const key of ['extras', 'details'] as const) {
      const value = asRecord(record[key]);
      if (value) Object.assign(merged, value);
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}

/* -------------------------------------------------------------------------- */
/* Core mapping                                                                */
/* -------------------------------------------------------------------------- */

/** Options for {@link mapStellarError}. */
export interface StellarMappingContext {
  /** HTTP status of the failed response, when the error came from HTTP. */
  status?: number;
  /** Explicit message override; extracted from the payload when omitted. */
  message?: string;
  /** The API request id, for correlating with backend logs. */
  requestId?: string;
  /** Additional structured detail to merge into the error. */
  details?: Record<string, unknown>;
  /** Underlying cause (e.g. the original transport failure). */
  cause?: unknown;
}

/**
 * Resolve the domain error class for a Stellar result code. Operation codes
 * are checked first, then transaction codes; unknown codes resolve to
 * {@link StellarNetworkError}.
 */
export function errorClassForStellarCode(code: string): typeof AstroidError {
  return (
    STELLAR_OPERATION_CODE_MAP[code] ?? STELLAR_TRANSACTION_CODE_MAP[code] ?? StellarNetworkError
  );
}

/**
 * Centralized mapping from a raw Stellar Horizon/RPC error payload (with
 * optional HTTP context) to a typed domain error instance.
 *
 * The returned error always preserves:
 * - the original `message` (explicit → payload → result-code-derived fallback)
 * - the machine-readable `stellarCode` / `operationCode` in `details`
 * - the HTTP `status` / `statusCode` (from {@link StellarMappingContext.status}
 *   or the known status for the result code)
 * - `requestId` and any extra `details`
 *
 * @param body     The parsed error payload (Horizon envelope or normalized shape).
 * @param context  Optional HTTP/message/requestId/details/cause context.
 * @returns The instantiated domain error — throw it, or inspect it.
 *
 * @example
 * ```ts
 * const err = mapStellarError(
 *   { extras: { result_codes: { operations: ['op_underfunded'] } } },
 *   { status: 400 },
 * );
 * err instanceof InsufficientBalanceError; // true
 * err.statusCode;                          // 402
 * ```
 */
export function mapStellarError(body: unknown, context: StellarMappingContext = {}): AstroidError {
  const codes = extractStellarResultCodes(body);
  const stellarCode = codes?.operation ?? codes?.transaction ?? 'unknown';
  const operationCode = codes?.operation;
  const resultXdr = extractResultXdr(body);

  const ErrorClass = errorClassForStellarCode(stellarCode);
  // The known status for the result code wins: on-chain failures carry REST
  // semantics (e.g. op_underfunded → 402) regardless of the HTTP envelope that
  // carried them. Fall back to the response status, then 400.
  const status = STELLAR_CODE_STATUS_MAP[stellarCode] ?? context.status ?? 400;
  const message =
    context.message ?? extractStellarMessage(body) ?? `Stellar transaction failed: ${stellarCode}`;

  const payloadDetails = extractStellarDetails(body);
  const details: Record<string, unknown> = {
    ...(payloadDetails ?? {}),
    ...(context.details ?? {}),
    stellarCode,
    ...(operationCode !== undefined ? { operationCode } : {}),
    ...(codes?.operations !== undefined ? { operations: codes.operations } : {}),
    ...(resultXdr !== undefined ? { resultXdr } : {}),
  };

  const errorOptions: StellarTransactionErrorOptions = {
    code: stellarCode,
    status,
    requestId: context.requestId,
    details,
    cause: context.cause,
    stellarCode,
    operationCode,
    resultXdr,
  };

  if (ErrorClass === StellarNetworkError) {
    return new StellarNetworkError(message, errorOptions);
  }
  if (ErrorClass === StellarTransactionError) {
    return new StellarTransactionError(message, errorOptions);
  }

  return new ErrorClass(message, {
    code: stellarCode,
    status,
    requestId: context.requestId,
    details,
    cause: context.cause,
  });
}

/**
 * Parse an API error body that may contain Stellar result codes in a nested
 * envelope and return the matching typed error.
 *
 * Understands the Astroid API error envelope (`{ error: { … } }`), Horizon
 * `extras.result_codes`, nested `details`/`data`/`response` wrappers, flat
 * `result_code`/`stellarCode` fields, and base64 `resultXdr` values. Returns
 * `undefined` when the body carries no recognizable Stellar result code, so
 * callers can fall back to generic API error mapping.
 *
 * @param body    The parsed API error body.
 * @param context Optional HTTP status, message, requestId, details, and cause.
 * @returns The typed Stellar error, or `undefined` when the body is not a Stellar failure.
 *
 * @example
 * ```ts
 * const err = parseStellarErrorBody({
 *   error: {
 *     code: 'STELLAR_TRANSACTION_FAILED',
 *     message: 'Transaction rejected',
 *     details: { result_codes: { transaction: 'tx_bad_seq' } },
 *   },
 * });
 * err instanceof SequenceConflictError; // true
 * ```
 */
export function parseStellarErrorBody(
  body: unknown,
  context: StellarMappingContext = {},
): AstroidError | undefined {
  if (extractStellarResultCodes(body) === undefined) return undefined;
  return mapStellarError(body, context);
}

/**
 * Map a Stellar result code into the {@link ApiError} envelope shape, so
 * pipelines that speak the API error dialect can surface on-chain failures
 * without losing fidelity.
 */
export function stellarCodeToApiError(code: string, message?: string): ApiError {
  const ErrorClass = errorClassForStellarCode(code);
  return {
    code: code,
    message: message ?? `Stellar transaction failed: ${code}`,
    details: { stellarCode: code, domainError: ErrorClass.name },
  };
}

/** Type guard: is this value a Stellar-mapped domain error? */
export function isStellarError(value: unknown): value is StellarTransactionError {
  return (
    value instanceof StellarTransactionError ||
    value instanceof InsufficientBalanceError ||
    value instanceof TrustlineMissingError ||
    value instanceof StellarAuthError ||
    value instanceof SequenceConflictError ||
    value instanceof TransactionExpiredError ||
    value instanceof StellarMalformedError ||
    value instanceof StellarNetworkError
  );
}
