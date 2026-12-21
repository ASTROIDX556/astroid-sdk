/**
 * Unit tests for transaction simulation wrapper methods.
 */

import { describe, expect, it, vi } from 'vitest';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-base';
import { HttpClient } from '@astroid/core';
import { formatSimulationError, TransactionSimulationError } from '../errors.js';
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
import { TransactionSimulationError } from '../errors.js';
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
    const res = await simulateTransaction(transactionXdr, { client: http, networkPassphrase: Networks.TESTNET });

    expect(res).toMatchObject({ viable: true, success: true });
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

    expect(res).toMatchObject({ viable: false, success: false, status: 'failed' });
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
