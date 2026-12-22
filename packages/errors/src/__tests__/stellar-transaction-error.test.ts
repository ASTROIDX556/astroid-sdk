/**
 * Unit tests for issue #549: Stellar API error-body parsing, transaction result
 * XDR decoding, and the `StellarTransactionError` base class.
 */

import { describe, it, expect } from 'vitest';
import {
  AstroidError,
  StellarTransactionError,
  StellarNetworkError,
  SequenceConflictError,
  InsufficientBalanceError,
  TrustlineMissingError,
  PolicyViolationError,
  decodeStellarResultXdr,
  extractStellarResultCodes,
  errorClassForCode,
  fromApiError,
  parseStellarErrorBody,
  isStellarError,
  toAstroidError,
} from '../index.js';

/** Build a base64 TransactionResult XDR with the given result discriminant. */
function resultXdr(discriminant: number): string {
  const bytes = new Uint8Array(16);
  const view = new DataView(bytes.buffer);
  view.setBigInt64(0, 0n, false); // feeCharged
  view.setInt32(8, discriminant, false);
  view.setInt32(12, 0, false); // ext
  return btoa(String.fromCharCode(...bytes));
}

describe('StellarTransactionError (issue #549)', () => {
  it('extends AstroidError and preserves result codes', () => {
    const err = new StellarTransactionError('Transaction failed', {
      code: 'tx_bad_seq',
      status: 409,
      stellarCode: 'tx_bad_seq',
      operationCode: 'op_underfunded',
      resultXdr: 'AAAA',
    });

    expect(err).toBeInstanceOf(AstroidError);
    expect(err).toBeInstanceOf(StellarTransactionError);
    expect(err.name).toBe('StellarTransactionError');
    expect(err.code).toBe('tx_bad_seq');
    expect(err.status).toBe(409);
    expect(err.stellarCode).toBe('tx_bad_seq');
    expect(err.operationCode).toBe('op_underfunded');
    expect(err.resultXdr).toBe('AAAA');
  });

  it('derives code and fields from details when options omit them', () => {
    const err = new StellarTransactionError('Failed', {
      code: 'STELLAR_TRANSACTION_FAILED',
      details: {
        stellarCode: 'tx_bad_seq',
        operationCode: 'op_low_reserve',
        resultXdr: 'BBBB',
      },
    });

    expect(err.stellarCode).toBe('tx_bad_seq');
    expect(err.operationCode).toBe('op_low_reserve');
    expect(err.resultXdr).toBe('BBBB');
  });

  it('defaults the code when no code is supplied', () => {
    expect(new StellarTransactionError('Failed').code).toBe('STELLAR_TRANSACTION_ERROR');
  });

  it('keeps StellarNetworkError compatible as a subclass', () => {
    const err = new StellarNetworkError('Network issue', { code: 'tx_failed' });
    expect(err).toBeInstanceOf(StellarTransactionError);
    expect(err).toBeInstanceOf(AstroidError);
    expect(isStellarError(err)).toBe(true);
  });

  it('keeps PolicyViolationError exported and typed', () => {
    const err = new PolicyViolationError('Blocked', {
      code: 'POLICY_VIOLATION',
      details: { policyId: 'pol_1', rule: 'maxAmount' },
    });
    expect(err).toBeInstanceOf(AstroidError);
    expect(err.policyId).toBe('pol_1');
    expect(err.rule).toBe('maxAmount');
  });
});

describe('nested Stellar error envelope parsing (issue #549)', () => {
  it('extracts result codes from a nested Astroid API error envelope', () => {
    const codes = extractStellarResultCodes({
      error: {
        code: 'STELLAR_TRANSACTION_FAILED',
        message: 'Transaction rejected',
        details: {
          result_codes: {
            transaction: 'tx_failed',
            operations: ['op_underfunded'],
          },
        },
      },
    });

    expect(codes).toEqual({
      transaction: 'tx_failed',
      operation: 'op_underfunded',
      operations: ['op_underfunded'],
    });
  });

  it('parses a nested API error body into the matching domain error', () => {
    const err = parseStellarErrorBody({
      error: {
        code: 'STELLAR_TRANSACTION_FAILED',
        message: 'Transaction rejected',
        details: { extras: { result_codes: { transaction: 'tx_bad_seq' } } },
      },
    });

    expect(err).toBeInstanceOf(SequenceConflictError);
    expect(err?.message).toBe('Transaction rejected');
    expect(err?.details?.stellarCode).toBe('tx_bad_seq');
  });

  it('returns undefined for non-Stellar API errors', () => {
    expect(
      parseStellarErrorBody({ error: { code: 'NOT_FOUND', message: 'Missing' } }),
    ).toBeUndefined();
    expect(parseStellarErrorBody({ error: { code: 'VALIDATION_ERROR' } })).toBeUndefined();
    expect(parseStellarErrorBody(null)).toBeUndefined();
  });

  it('handles unknown Stellar codes as StellarNetworkError', () => {
    const err = parseStellarErrorBody({
      error: { details: { result_code: 'tx_some_new_code' } },
    });
    expect(err).toBeInstanceOf(StellarNetworkError);
    expect(err?.code).toBe('tx_some_new_code');
  });

  it('preserves operation-level codes from nested envelopes', () => {
    const err = parseStellarErrorBody({
      error: {
        message: 'Insufficient balance',
        details: {
          result_codes: { transaction: 'tx_failed', operations: ['op_underfunded'] },
        },
      },
    });
    expect(err).toBeInstanceOf(InsufficientBalanceError);
    expect(err?.details?.operationCode).toBe('op_underfunded');
  });

  it('maps nested Stellar codes through fromApiError', () => {
    const err = fromApiError(
      {
        code: 'STELLAR_TRANSACTION_FAILED',
        message: 'Transaction failed',
        details: { result_codes: { transaction: 'tx_bad_seq' } },
      },
      { status: 400, requestId: 'req_1' },
    );
    expect(err).toBeInstanceOf(SequenceConflictError);
    expect(err.requestId).toBe('req_1');
  });

  it('routes a body code that is itself a Stellar code', () => {
    const err = fromApiError(
      { code: 'op_underfunded', message: 'Not enough funds' },
      { status: 400 },
    );
    expect(err).toBeInstanceOf(InsufficientBalanceError);
  });

  it('resolves stellar codes in errorClassForCode', () => {
    expect(errorClassForCode('tx_bad_seq')).toBe(SequenceConflictError);
    expect(errorClassForCode('op_no_trust')).toBe(TrustlineMissingError);
    expect(errorClassForCode('tx_unknown_code')).toBe(AstroidError);
  });

  it('maps a nested Stellar envelope through toAstroidError', async () => {
    const response = new Response(
      JSON.stringify({
        error: {
          code: 'STELLAR_TRANSACTION_FAILED',
          message: 'Rejected',
          details: { extras: { result_codes: { transaction: 'tx_bad_seq' } } },
        },
      }),
      { status: 400, headers: { 'content-type': 'application/json', 'x-request-id': 'req_9' } },
    );

    const err = await toAstroidError(response);
    expect(err).toBeInstanceOf(SequenceConflictError);
    expect(err.requestId).toBe('req_9');
  });
});

describe('transaction result XDR decoding (issue #549)', () => {
  it('decodes tx_bad_seq from a base64 TransactionResult XDR', () => {
    expect(decodeStellarResultXdr(resultXdr(-5))).toBe('tx_bad_seq');
  });

  it('decodes tx_insufficient_fee from XDR', () => {
    expect(decodeStellarResultXdr(resultXdr(-9))).toBe('tx_insufficient_fee');
  });

  it('returns undefined for success discriminants and malformed XDR', () => {
    expect(decodeStellarResultXdr(resultXdr(0))).toBeUndefined();
    expect(decodeStellarResultXdr(resultXdr(1))).toBeUndefined();
    expect(decodeStellarResultXdr('not xdr')).toBeUndefined();
    expect(decodeStellarResultXdr('')).toBeUndefined();
    expect(decodeStellarResultXdr(42)).toBeUndefined();
  });

  it('maps a nested resultXdr payload to a typed error', () => {
    const err = parseStellarErrorBody(
      { error: { message: 'Sequence mismatch', details: { resultXdr: resultXdr(-5) } } },
      { requestId: 'req_xdr' },
    );
    expect(err).toBeInstanceOf(SequenceConflictError);
    expect(err?.details?.resultXdr).toBe(resultXdr(-5));
    expect(err?.message).toBe('Sequence mismatch');
  });

  it('extracts result codes from result_xdr envelopes', () => {
    expect(extractStellarResultCodes({ result_xdr: resultXdr(-9) })?.transaction).toBe(
      'tx_insufficient_fee',
    );
  });
});
