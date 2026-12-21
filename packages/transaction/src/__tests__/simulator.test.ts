/**
 * Unit tests for pre-submission simulation validation helpers.
 */

import { describe, expect, it } from 'vitest';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-base';
import {
  validateSimulationInput,
  validateTransactionSimulation,
} from '../simulator.js';

function buildXdr(options: { fee?: string; operations?: number; passphrase?: string } = {}): string {
  const keypair = Keypair.random();
  const builder = new TransactionBuilder(new Account(keypair.publicKey(), '1'), {
    fee: options.fee ?? '100',
    networkPassphrase: options.passphrase ?? Networks.TESTNET,
  });
  for (let index = 0; index < (options.operations ?? 1); index += 1) {
    builder.addOperation(
      Operation.payment({
        destination: keypair.publicKey(),
        asset: Asset.native(),
        amount: '1',
      }),
    );
  }
  return builder.setTimeout(30).build().toXDR();
}

describe('validateSimulationInput', () => {
  it('returns a passing structured result for a valid transaction', () => {
    const signer = Keypair.random().publicKey();
    const result = validateSimulationInput(buildXdr(), {
      networkPassphrase: Networks.TESTNET,
      requiredSigners: [signer],
      signers: [signer],
    });

    expect(result.valid).toBe(true);
    expect(result.status).toBe('passed');
    expect(result.operationCount).toBe(1);
    expect(result.fee).toBe(100);
    expect(result.violations).toEqual([]);
    expect(result.reasons).toEqual([]);
  });

  it('accepts a built Transaction object as well as an XDR string', () => {
    const keypair = Keypair.random();
    const tx = new TransactionBuilder(new Account(keypair.publicKey(), '1'), {
      fee: '100',
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(Operation.payment({ destination: keypair.publicKey(), asset: Asset.native(), amount: '1' }))
      .setTimeout(30)
      .build();

    expect(validateSimulationInput(tx, { networkPassphrase: Networks.TESTNET }).valid).toBe(true);
  });

  it('reports operation count violations with violation reasons', () => {
    const result = validateSimulationInput(buildXdr({ operations: 2 }), {
      networkPassphrase: Networks.TESTNET,
      maxOperations: 1,
    });

    expect(result.valid).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.violations).toEqual([
      expect.objectContaining({ code: 'TOO_MANY_OPERATIONS', field: 'operations' }),
    ]);
    expect(result.reasons[0]).toMatch(/maximum allowed is 1/);
  });

  it('reports fee ceiling violations', () => {
    const result = validateSimulationInput(buildXdr({ fee: '5000' }), {
      networkPassphrase: Networks.TESTNET,
      feeCeiling: 1000,
    });

    expect(result.valid).toBe(false);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: 'FEE_CEILING_EXCEEDED', field: 'fee' }),
    ]);
    expect(result.reasons[0]).toMatch(/exceeds the fee ceiling 1000/);
  });

  it('reports fee below the minimum', () => {
    const result = validateSimulationInput(buildXdr({ fee: '100' }), {
      networkPassphrase: Networks.TESTNET,
      minFee: 500,
    });

    expect(result.valid).toBe(false);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: 'FEE_BELOW_MINIMUM', field: 'fee' }),
    ]);
  });

  it('reports missing required signers', () => {
    const required = Keypair.random().publicKey();
    const result = validateSimulationInput(buildXdr(), {
      networkPassphrase: Networks.TESTNET,
      requiredSigners: [required],
      signers: [Keypair.random().publicKey()],
    });

    expect(result.valid).toBe(false);
    expect(result.violations).toEqual([
      expect.objectContaining({ code: 'MISSING_REQUIRED_SIGNER', field: 'signers' }),
    ]);
    expect(result.reasons[0]).toContain(required);
  });

  it('reports policy constraints and policy-level limits', () => {
    const result = validateSimulationInput(buildXdr({ fee: '5000' }), {
      networkPassphrase: Networks.TESTNET,
      policy: {
        allowed: false,
        feeCeiling: 1000,
        violations: [{ code: 'DAILY_LIMIT', message: 'Daily limit exceeded' }],
      },
    });

    expect(result.valid).toBe(false);
    const codes = result.violations.map((violation) => violation.code);
    expect(codes).toContain('POLICY_VIOLATION');
    expect(codes).toContain('FEE_CEILING_EXCEEDED');
    expect(result.reasons).toContain('Daily limit exceeded');
  });

  it('returns a structured failure for malformed envelopes instead of throwing', () => {
    const result = validateTransactionSimulation('not-valid-xdr');

    expect(result.valid).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.violations[0]).toMatchObject({ code: 'INVALID_ENVELOPE', field: 'transactionXdr' });
  });
});
