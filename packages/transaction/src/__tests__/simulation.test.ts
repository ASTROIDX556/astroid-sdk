/**
 * Unit tests for transaction simulation wrapper methods.
 */

import { describe, expect, it, vi } from 'vitest';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-base';
import { HttpClient } from '@astroid/core';
import {
  InsufficientBalanceError,
  SimulationPolicyViolationError,
  TransactionSimulationError,
  mapSimulationError,
  mapSimulationFailure,
} from '../errors.js';
import { simulateTransaction } from '../simulation.js';

function buildSampleXdr(): string {
  const keypair = Keypair.random();
  return new TransactionBuilder(new Account(keypair.publicKey(), '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.payment({ destination: keypair.publicKey(), asset: Asset.native(), amount: '1' }))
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
    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0]!;
    expect(String(url)).toContain('/transactions/simulate');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ transactionXdr });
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
