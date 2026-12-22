/**
 * Unit tests for transaction simulation wrapper methods.
 */

import { describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-base';
import { HttpClient } from '@astroid/core';
import {
  InsufficientBalanceError,
  SimulationPolicyViolationError,
  TransactionSimulationError,
  formatSimulationError,
  mapSimulationError,
  mapSimulationFailure,
} from '../errors.js';
import {
  parseTransactionSimulationRequest as parseSharedSimulationRequest,
  TransactionSimulationRequestSchema,
  validateTransactionSimulationRequest,
} from '@astroid/types';
import { simulateTransaction, validateSimulationResponse } from '../simulation.js';

function buildSampleXdr(): string {
  const keypair = Keypair.random();
  return new TransactionBuilder(new Account(keypair.publicKey(), '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: keypair.publicKey(),
        asset: Asset.native(),
        amount: '1',
      }),
    )
    .setTimeout(30)
    .build()
    .toXDR();
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function client(fetchImpl: typeof fetch): { http: HttpClient; fetch: ReturnType<typeof vi.fn> } {
  const fetchMock = vi.fn(fetchImpl);
  const http = new HttpClient({
    apiKey: 'sk_test',
    baseUrl: 'https://api.example.test',
    retry: false,
    fetch: fetchMock as unknown as typeof fetch,
  });
  return { http, fetch: fetchMock };
}

describe('simulation failure mapping', () => {
  it('maps policy violations to a dedicated simulation error', () => {
    const error = mapSimulationFailure({
      code: 'POLICY_VIOLATION',
      violations: [{ message: 'Daily limit exceeded' }],
    });
    expect(error).toBeInstanceOf(SimulationPolicyViolationError);
  });

  it('maps Stellar underfunded codes to insufficient balance', () => {
    const error = mapSimulationFailure({ diagnostics: { operationCode: 'op_underfunded' } });
    expect(error).toBeInstanceOf(InsufficientBalanceError);
  });

  it('falls back to a generic simulation error and exposes the mapping alias', () => {
    const error = mapSimulationError({ code: 'tx_failed', message: 'Transaction failed' });
    expect(error).toBeInstanceOf(TransactionSimulationError);
  });
});

describe('simulateTransaction wrapper', () => {
  it('validates simulation response payloads against the shared response schema', () => {
    expect(validateSimulationResponse({ status: 'failed', diagnostics: { detail: 'tx_failed' } }))
      .toMatchObject({ status: 'failed' });
    expect(() => validateSimulationResponse({ status: 'unknown' })).toThrowError(
      /malformed response/i,
    );
  });

  it('formats Stellar diagnostics and policy violation messages', () => {
    expect(
      formatSimulationError({
        diagnostics: { stellarCode: 'tx_failed', operationCode: 'op_underfunded' },
        violations: [{ message: 'Daily transfer limit exceeded' }],
      }),
    ).toBe('tx_failed; op_underfunded; Daily transfer limit exceeded');
  });

  it('sends the transaction XDR string to /transactions/simulate and returns the result', async () => {
    const transactionXdr = buildSampleXdr();
    const simResult = {
      success: true,
      status: 'success',
      estimatedFee: 150,
      resourceUsage: { cpuInstructions: 1000 },
    };
    const { http, fetch } = client(async () => jsonResponse(simResult));

    const res = await simulateTransaction(transactionXdr, {
      client: http,
      networkPassphrase: Networks.TESTNET,
    });

    expect(res).toMatchObject({ viable: true, success: true, status: 'success' });
    expect(res.remote?.data).toEqual(simResult);
    expect(res.estimatedFee).toBe(150);
    expect(res.resourceUsage).toEqual({ cpuInstructions: 1000 });
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toContain('/transactions/simulate');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      transactionXdr,
    });
  });

  it('accepts a full simulation request object with walletId and networkPassphrase', async () => {
    const transactionXdr = buildSampleXdr();
    const simResult = {
      success: false,
      status: 'failed',
      code: 'SIMULATION_FAILED',
      message: 'Not enough balance',
      diagnostics: {
        stellarCode: 'tx_failed',
        operationCode: 'op_underfunded',
        detail: 'Not enough balance',
      },
    };
    const { http, fetch } = client(async () => jsonResponse(simResult));

    const res = await simulateTransaction(transactionXdr, {
      client: http,
      walletId: 'w_1',
      networkPassphrase: Networks.TESTNET,
    });

    expect(res).toMatchObject({
      viable: false,
      success: false,
      status: 'failed',
      errorCode: 'SIMULATION_FAILED',
      errorMessage: 'Not enough balance',
      diagnostics: { stellarCode: 'tx_failed', operationCode: 'op_underfunded' },
    });
    const [, init] = fetch.mock.calls[0]!;
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      transactionXdr,
      walletId: 'w_1',
    });
  });

  it('returns an invalid-envelope outcome if transactionXdr is missing or empty', async () => {
    const result = await simulateTransaction('');

    expect(result.viable).toBe(false);
    expect(result.errorCode).toBe('INVALID_ENVELOPE');
    expect(result.error).toBeInstanceOf(TransactionSimulationError);
  });
});

describe('transaction simulation request validation', () => {
  it('validates valid and invalid payloads with the shared Zod schema', () => {
    const transactionXdr = buildSampleXdr();
    expect(
      TransactionSimulationRequestSchema.safeParse({
        transactionXdr,
        networkPassphrase: Networks.TESTNET,
        walletId: 'w_1',
        agentId: 'agt_1',
        metadata: { traceId: 'trace_1' },
      }).success,
    ).toBe(true);

    const validation = validateTransactionSimulationRequest({ transactionXdr: '' });
    expect(validation.success).toBe(false);
    if (!validation.success) {
      expect(validation.error.issues[0]?.path).toEqual(['transactionXdr']);
    }

    expect(() => parseSharedSimulationRequest({ transactionXdr: transactionXdr })).not.toThrow();
    expect(() => parseSharedSimulationRequest({ transactionXdr: '' })).toThrow(ZodError);
    expect(() =>
      parseSharedSimulationRequest({ transactionXdr, walletId: '   ' }),
    ).toThrow(/walletId/);
    expect(() =>
      parseSharedSimulationRequest({ transactionXdr, metadata: [] }),
    ).toThrow(/metadata/);
  });

  it('returns a structured validation failure before calling the HTTP client', async () => {
    const transactionXdr = buildSampleXdr();
    const { http, fetch } = client(async () => jsonResponse({ success: true }));

    const res = await simulateTransaction(transactionXdr, {
      client: http,
      networkPassphrase: Networks.TESTNET,
      walletId: '   ',
    });

    expect(res.viable).toBe(false);
    expect(res.errorCode).toBe('VALIDATION_FAILED');
    expect(res.error).toBeInstanceOf(TransactionSimulationError);
    expect(res.error?.message).toMatch(/walletId/);
    expect(fetch).not.toHaveBeenCalled();
  });
});
