import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-base';
import { describe, expect, it, vi } from 'vitest';
import { simulateTransactionWithClient } from '../simulation.js';

function transactionXdr(): string {
  const source = Keypair.random();
  return new TransactionBuilder(new Account(source.publicKey(), '1'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: Keypair.random().publicKey(),
        asset: Asset.native(),
        amount: '1',
      }),
    )
    .setTimeout(30)
    .build()
    .toXDR();
}

describe('simulateTransactionWithClient', () => {
  it('returns typed gas and asset path details and sends metadata', async () => {
    const post = vi.fn(async (_path: string, _body?: unknown) => ({
      data: {
        success: true,
        gasEstimate: { amount: '1200', unit: 'instructions' },
        assetPaths: [
          { assetIn: 'XLM', assetOut: 'USDC', amountIn: '10', amountOut: '9.8', path: ['XLM', 'USDC'] },
        ],
      },
    }));
    const result = await simulateTransactionWithClient(transactionXdr(), {
      client: {
        post: async <T>(path: string, body?: unknown) => {
          const response = await post(path, body);
          return { data: response.data as T };
        },
      },
      walletId: 'wlt_1',
      agentId: 'agt_1',
      metadata: { traceId: 'trace_1' },
    });

    expect(result.isViable).toBe(true);
    expect(result.gasEstimate).toEqual({ amount: '1200', unit: 'instructions' });
    expect(result.assetPaths?.[0]).toMatchObject({
      sourceAsset: { code: 'XLM' },
      destinationAsset: { code: 'USDC' },
      path: [{ code: 'XLM' }, { code: 'USDC' }],
    });
    expect(post).toHaveBeenCalledWith(
      '/transactions/simulate',
      expect.objectContaining({
        walletId: 'wlt_1',
        agentId: 'agt_1',
        metadata: { traceId: 'trace_1' },
      }),
    );
  });

  it('parses policy violations into a typed simulation error', async () => {
    const result = await simulateTransactionWithClient(transactionXdr(), {
      client: {
        post: async <T>() => ({
          data: {
            success: false,
            policyEvaluation: {
              allowed: false,
              violations: [{ policyId: 'pol_1', message: 'Daily limit exceeded' }],
            },
          } as T,
        }),
      },
    });

    expect(result.isViable).toBe(false);
    expect(result.error?.code).toBe('POLICY_VIOLATION');
    expect(result.policyViolations).toEqual([
      { policyId: 'pol_1', message: 'Daily limit exceeded' },
    ]);
    expect(result.remote?.success).toBe(false);
  });

  it('preserves policy violations from a typed HTTP rejection', async () => {
    const failure = Object.assign(new Error('Policy rejected transaction'), {
      status: 422,
      code: 'POLICY_VIOLATION',
      details: {
        policyEvaluation: {
          allowed: false,
          violations: [{ policyId: 'pol_2', message: 'Recipient is blocked' }],
        },
      },
    });
    const result = await simulateTransactionWithClient(transactionXdr(), {
      client: {
        post: async <T>() => {
          throw failure;
          return { data: undefined as T };
        },
      },
    });

    expect(result.isViable).toBe(false);
    expect(result.policyViolations).toEqual([
      { policyId: 'pol_2', message: 'Recipient is blocked' },
    ]);
    expect(result.error?.message).toBe('Policy rejected transaction');
    expect(result.remote?.success).toBe(false);
  });
});