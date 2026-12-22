import { describe, expect, it, vi } from 'vitest';

import { Account, Keypair, Networks } from '@stellar/stellar-base';
import { HttpClient } from '@astroid/core';
import {
  InsufficientBalanceError,
  NetworkError,
  PolicyViolationError,
  RateLimitError,
  SequenceConflictError,
  StellarAuthError,
  TransactionExpiredError,
  ValidationError,
} from '@astroid/errors';
import type { Transaction } from '@astroid/types';

import { buildPaymentTransaction } from '../builder.js';
import {
  isTransientSubmissionError,
  parseTransactionEnvelope,
  submitSignedTransaction,
  submitTransaction,
  submitTransactionToApi,
} from '../submit.js';
import {
  checkTransactionStatus,
  isFinalTransactionStatus,
  isSuccessfulTransactionStatus,
  verifyTransactionStatus,
} from '../status.js';

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** The signature of the injected `fetch` implementation used by the helpers. */
type FetchArgs = (url: string | URL | Request, init?: RequestInit) => Promise<Response>;

function buildSignedXdr(): string {
  const keypair = Keypair.random();
  const tx = buildPaymentTransaction({
    source: new Account(keypair.publicKey(), '7'),
    networkPassphrase: Networks.TESTNET,
    destination: Keypair.random().publicKey(),
    asset: 'XLM',
    amount: '10',
  });
  tx.sign(keypair);
  return tx.toXDR();
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const RECORD: Transaction = {
  id: 'tx_1',
  organizationId: 'org_1',
  walletId: 'w_1',
  asset: 'XLM',
  amount: '10',
  recipientAddress: 'GDESTINATION',
  status: 'SUBMITTED',
  riskScore: 0.1,
  riskBand: 'LOW',
  requiresApproval: false,
  stellarHash: 'abc123',
  confirmationCount: 0,
  metadata: {},
  createdAt: '2026-08-01T00:00:00.000Z',
  updatedAt: '2026-08-01T00:00:00.000Z',
};

function httpClient(fetchMock: FetchArgs): HttpClient {
  return new HttpClient({
    apiKey: 'sk_test',
    baseUrl: 'https://api.example.test',
    retry: false,
    fetch: fetchMock as unknown as typeof fetch,
  });
}

/* -------------------------------------------------------------------------- */
/* Envelope parsing                                                            */
/* -------------------------------------------------------------------------- */

describe('parseTransactionEnvelope', () => {
  it('extracts the hash, source and operation count from a signed envelope', () => {
    const xdr = buildSignedXdr();
    const parsed = parseTransactionEnvelope(xdr, { networkPassphrase: Networks.TESTNET });

    expect(parsed.xdr).toBe(xdr);
    expect(parsed.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.sourceAccount).toMatch(/^G/);
    expect(parsed.sequenceNumber).toMatch(/^\d+$/);
    expect(parsed.fee).toBe('100');
    expect(parsed.operationCount).toBe(1);
    expect(parsed.isFeeBump).toBe(false);
  });

  it('rejects a malformed envelope', () => {
    expect(() => parseTransactionEnvelope('not-a-valid-xdr')).toThrowError(ValidationError);
  });
});

/* -------------------------------------------------------------------------- */
/* Horizon submission                                                          */
/* -------------------------------------------------------------------------- */

describe('submitTransaction', () => {
  it('broadcasts the envelope and parses the hash and ledger from the response', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse({
        hash: 'deadbeef',
        ledger: 123456,
        result_codes: { transaction: 'tx_success', operations: ['op_success'] },
      }),
    );

    const xdr = buildSignedXdr();
    const result = await submitTransaction(xdr, {
      networkPassphrase: Networks.TESTNET,
      horizonUrl: 'https://horizon-testnet.stellar.org',
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(true);
    expect(result.status).toBe('SUCCESS');
    expect(result.hash).toBe('deadbeef');
    expect(result.ledger).toBe(123456);
    expect(result.resultCodes).toEqual({
      transaction: 'tx_success',
      operation: 'op_success',
      operations: ['op_success'],
    });
    expect(result.error).toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://horizon-testnet.stellar.org/transactions');
    expect((init as RequestInit).method).toBe('POST');
    expect(String((init as RequestInit).body)).toBe(`tx=${encodeURIComponent(xdr)}`);
  });

  it('maps an underfunded operation onto InsufficientBalanceError', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          type: 'https://stellar.org/horizon-errors/transaction_failed',
          title: 'Transaction Failed',
          status: 400,
          detail: 'The transaction failed when submitted to the stellar network.',
          extras: {
            result_codes: { transaction: 'tx_failed', operations: ['op_underfunded'] },
          },
        },
        400,
      ),
    );

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.error).toBeInstanceOf(InsufficientBalanceError);
    expect(result.error?.code).toBe('op_underfunded');
    expect(result.resultCodes).toEqual({
      transaction: 'tx_failed',
      operation: 'op_underfunded',
      operations: ['op_underfunded'],
    });
  });

  it('maps a stale sequence number onto SequenceConflictError', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          detail: 'Transaction failed.',
          extras: { result_codes: { transaction: 'tx_bad_seq' } },
        },
        400,
      ),
    );

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(SequenceConflictError);
    expect(result.error?.code).toBe('tx_bad_seq');
  });

  it('maps an expired transaction onto TransactionExpiredError', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          detail: 'Transaction failed.',
          extras: { result_codes: { transaction: 'tx_too_late' } },
        },
        400,
      ),
    );

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(TransactionExpiredError);
  });

  it('maps an authorization failure onto StellarAuthError', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          detail: 'Transaction failed.',
          extras: { result_codes: { transaction: 'tx_bad_auth' } },
        },
        400,
      ),
    );

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(StellarAuthError);
    expect(result.error?.code).toBe('tx_bad_auth');
  });

  it('maps a request timeout onto NetworkError', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () => {
      throw Object.assign(new Error('The operation was aborted due to timeout'), {
        name: 'TimeoutError',
      });
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.error).toBeInstanceOf(NetworkError);
  });

  it('reports a transport failure as a NetworkError', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () => {
      throw new TypeError('Failed to fetch');
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.error).toBeInstanceOf(NetworkError);
  });

  it('never reaches the network with a malformed envelope', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () => jsonResponse({}));

    const result = await submitTransaction('not-a-valid-xdr', {
      fetch: fetchMock as unknown as typeof fetch,
    });

    expect(result.successful).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.error).toBeInstanceOf(ValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

/* -------------------------------------------------------------------------- */
/* Astroid API submission                                                      */
/* -------------------------------------------------------------------------- */

describe('submitTransactionToApi', () => {
  it('POSTs the envelope to /transactions/submit and parses the record', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () => jsonResponse({ data: RECORD }));

    const xdr = buildSignedXdr();
    const result = await submitTransactionToApi(httpClient(fetchMock), xdr, {
      networkPassphrase: Networks.TESTNET,
    });

    expect(result.successful).toBe(true);
    expect(result.status).toBe('PENDING');
    expect(result.transactionId).toBe('tx_1');
    expect(result.hash).toBe('abc123');

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('/transactions/submit');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ transactionXdr: xdr });
  });

  it('maps a forwarded Stellar result code onto the matching SDK error', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          error: {
            code: 'TRANSACTION_FAILED',
            message: 'The transaction failed on the Stellar network.',
            details: {
              extras: {
                result_codes: { transaction: 'tx_failed', operations: ['op_underfunded'] },
              },
            },
          },
        },
        400,
      ),
    );

    const result = await submitTransactionToApi(httpClient(fetchMock), buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
    });

    expect(result.successful).toBe(false);
    expect(result.status).toBe('FAILED');
    expect(result.error).toBeInstanceOf(InsufficientBalanceError);
  });

  it('reports a completed record as a successful submission', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse({ data: { ...RECORD, status: 'COMPLETED', confirmationCount: 3 } }),
    );

    const result = await submitTransactionToApi(httpClient(fetchMock), buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
    });

    expect(result.successful).toBe(true);
    expect(result.status).toBe('SUCCESS');
  });
});

/* -------------------------------------------------------------------------- */
/* Status verification                                                         */
/* -------------------------------------------------------------------------- */

describe('transaction status verification', () => {
  it('classifies final and successful statuses', () => {
    expect(isFinalTransactionStatus('COMPLETED')).toBe(true);
    expect(isFinalTransactionStatus('REJECTED')).toBe(true);
    expect(isFinalTransactionStatus('SUBMITTED')).toBe(false);
    expect(isSuccessfulTransactionStatus('CONFIRMED')).toBe(true);
    expect(isSuccessfulTransactionStatus('PENDING')).toBe(false);
  });

  it('marks a completed transaction with enough confirmations as final', () => {
    const verification = checkTransactionStatus(
      { ...RECORD, status: 'COMPLETED', confirmationCount: 3 },
      { requiredConfirmations: 2 },
    );

    expect(verification).toEqual({
      status: 'COMPLETED',
      successful: true,
      final: true,
      confirmations: 3,
      requiredConfirmations: 2,
      hash: 'abc123',
    });
  });

  it('keeps a submitted transaction pending', () => {
    const verification = checkTransactionStatus(RECORD);

    expect(verification.successful).toBe(false);
    expect(verification.final).toBe(false);
    expect(verification.status).toBe('SUBMITTED');
  });

  it('fetches a transaction and verifies its status', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse({ data: { ...RECORD, status: 'COMPLETED', confirmationCount: 1 } }),
    );

    const verification = await verifyTransactionStatus(httpClient(fetchMock), 'tx_1');

    expect(verification.final).toBe(true);
    expect(verification.successful).toBe(true);
    const [url] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain('/transactions/tx_1');
  });
});

/* -------------------------------------------------------------------------- */
/* Retry configuration & exponential backoff                                   */
/* -------------------------------------------------------------------------- */

describe('transaction submission retry policy', () => {
  it('succeeds immediately without sleeping when the first attempt succeeds', async () => {
    const delays: number[] = [];
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse({
        hash: 'okhash',
        ledger: 42,
        result_codes: { transaction: 'tx_success', operations: ['op_success'] },
      }),
    );

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: {
        maxAttempts: 3,
        initialDelayMs: 100,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(true);
    expect(result.hash).toBe('okhash');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(delays).toEqual([]);
  });

  it('retries transient network errors with exponential backoff and succeeds on attempt 3', async () => {
    const delays: number[] = [];
    let calls = 0;
    const fetchMock = vi.fn<FetchArgs>(async () => {
      calls += 1;
      if (calls <= 2) {
        throw new TypeError('Failed to fetch');
      }
      return jsonResponse({
        hash: 'recovered-hash',
        ledger: 9001,
        result_codes: { transaction: 'tx_success', operations: ['op_success'] },
      });
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: {
        maxAttempts: 4,
        initialDelayMs: 100,
        backoffFactor: 2,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(true);
    expect(result.hash).toBe('recovered-hash');
    expect(result.ledger).toBe(9001);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([100, 200]);
  });

  it('retries transient 5xx and 429 RPC responses and respects maxDelayMs cap', async () => {
    const delays: number[] = [];
    let calls = 0;
    const fetchMock = vi.fn<FetchArgs>(async () => {
      calls += 1;
      if (calls === 1) return jsonResponse({ title: 'Service Unavailable' }, 503);
      if (calls === 2) return jsonResponse({ title: 'Bad Gateway' }, 502);
      if (calls === 3) return jsonResponse({ title: 'Too Many Requests' }, 429);
      return jsonResponse({
        hash: 'rpc-ok',
        ledger: 777,
        result_codes: { transaction: 'tx_success' },
      });
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: {
        maxAttempts: 4,
        initialDelayMs: 100,
        maxDelayMs: 250,
        backoffFactor: 2,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(true);
    expect(result.hash).toBe('rpc-ok');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(delays).toEqual([100, 200, 250]);
  });

  it('stops after maxAttempts when transient failures persist', async () => {
    const delays: number[] = [];
    const fetchMock = vi.fn<FetchArgs>(async () => {
      throw new TypeError('Network down');
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: {
        maxAttempts: 3,
        initialDelayMs: 50,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(NetworkError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([50, 100]);
  });

  it('fails fast without retrying on permanent Stellar rejection errors', async () => {
    const delays: number[] = [];
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          detail: 'Transaction failed.',
          extras: { result_codes: { transaction: 'tx_failed', operations: ['op_underfunded'] } },
        },
        400,
      ),
    );

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: {
        maxAttempts: 4,
        initialDelayMs: 100,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(InsufficientBalanceError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(delays).toEqual([]);
  });

  it('fails fast without retrying on malformed envelope validation errors', async () => {
    const delays: number[] = [];
    const fetchMock = vi.fn<FetchArgs>(async () => jsonResponse({}));

    const result = await submitTransaction('invalid-xdr', {
      fetch: fetchMock as unknown as typeof fetch,
      retry: {
        maxAttempts: 3,
        initialDelayMs: 100,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(ValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(delays).toEqual([]);
  });

  it('retries transient API errors in submitTransactionToApi and succeeds after 2 failures', async () => {
    const delays: number[] = [];
    let calls = 0;
    const fetchMock = vi.fn<FetchArgs>(async () => {
      calls += 1;
      if (calls <= 2) {
        return jsonResponse(
          { error: { code: 'SERVICE_UNAVAILABLE', message: 'Backend temporarily unavailable' } },
          503,
        );
      }
      return jsonResponse({ data: { ...RECORD, status: 'COMPLETED' } });
    });

    const result = await submitTransactionToApi(httpClient(fetchMock), buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      retry: {
        maxAttempts: 3,
        initialDelayMs: 75,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(true);
    expect(result.status).toBe('SUCCESS');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([75, 150]);
  });

  it('fails fast without retrying on policy rejection in submitTransactionToApi', async () => {
    const delays: number[] = [];
    const fetchMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        {
          error: {
            code: 'POLICY_VIOLATION',
            message: 'Transaction exceeds daily agent spending policy',
          },
        },
        422,
      ),
    );

    const result = await submitTransactionToApi(httpClient(fetchMock), buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      retry: {
        maxAttempts: 3,
        initialDelayMs: 100,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(PolicyViolationError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(delays).toEqual([]);
  });

  it('retries transient errors in submitSignedTransaction and throws immediately on permanent errors', async () => {
    const delays: number[] = [];
    let calls = 0;
    const fetchMock = vi.fn<FetchArgs>(async () => {
      calls += 1;
      if (calls <= 2) {
        throw new TypeError('ECONNRESET');
      }
      return jsonResponse({ data: RECORD });
    });

    const record = await submitSignedTransaction(httpClient(fetchMock), buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      retry: {
        maxAttempts: 3,
        initialDelayMs: 50,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    });

    expect(record.id).toBe('tx_1');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(delays).toEqual([50, 100]);

    const permanentMock = vi.fn<FetchArgs>(async () =>
      jsonResponse(
        { error: { code: 'POLICY_VIOLATION', message: 'Blocked by policy' } },
        422,
      ),
    );
    const permanentDelays: number[] = [];
    await expect(
      submitSignedTransaction(httpClient(permanentMock), buildSignedXdr(), {
        networkPassphrase: Networks.TESTNET,
        retry: {
          maxAttempts: 3,
          initialDelayMs: 50,
          sleep: async (ms) => {
            permanentDelays.push(ms);
          },
        },
      }),
    ).rejects.toBeInstanceOf(PolicyViolationError);
    expect(permanentMock).toHaveBeenCalledTimes(1);
    expect(permanentDelays).toEqual([]);
  });

  it('classifies transient vs permanent errors via isTransientSubmissionError', () => {
    expect(isTransientSubmissionError(new NetworkError('offline', { code: 'NETWORK_ERROR' }))).toBe(
      true,
    );
    expect(
      isTransientSubmissionError(new RateLimitError('rate limited', { code: 'RATE_LIMITED' })),
    ).toBe(true);
    expect(isTransientSubmissionError(new Error('gateway timeout'), 504)).toBe(true);
    expect(
      isTransientSubmissionError(new ValidationError('bad input', { code: 'VALIDATION_ERROR' })),
    ).toBe(false);
    expect(
      isTransientSubmissionError(new PolicyViolationError('denied', { code: 'POLICY_VIOLATION' })),
    ).toBe(false);
    expect(isTransientSubmissionError(new Error('bad request'), 400)).toBe(false);
  });

  it('disables retries when retry is explicitly set to false', async () => {
    const fetchMock = vi.fn<FetchArgs>(async () => {
      throw new TypeError('Failed to fetch');
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: false,
    });

    expect(result.successful).toBe(false);
    expect(result.error).toBeInstanceOf(NetworkError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('uses default retry policy when retry is set to true', async () => {
    let calls = 0;
    const fetchMock = vi.fn<FetchArgs>(async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ title: 'Service Unavailable' }, 503);
      }
      return jsonResponse({
        hash: 'retry-true-ok',
        ledger: 1234,
        result_codes: { transaction: 'tx_success', operations: ['op_success'] },
      });
    });

    const result = await submitTransaction(buildSignedXdr(), {
      networkPassphrase: Networks.TESTNET,
      fetch: fetchMock as unknown as typeof fetch,
      retry: true,
    });

    expect(result.successful).toBe(true);
    expect(result.hash).toBe('retry-true-ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
