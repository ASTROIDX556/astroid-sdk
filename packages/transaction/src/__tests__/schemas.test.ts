import { Account, Keypair, Networks } from '@stellar/stellar-base';
import { describe, expect, it } from 'vitest';

import { ValidationError } from '@astroid/errors';
import {
  PaymentTransactionInputSchema,
  TransactionBuildOptionsSchema,
  TransactionSimulationRequestSchema,
  parseTransactionSimulationRequest,
} from '../schemas.js';
import { buildPaymentTransaction } from '../builder.js';

function makePaymentOptions() {
  return {
    source: new Account(Keypair.random().publicKey(), '1'),
    networkPassphrase: Networks.TESTNET,
    destination: Keypair.random().publicKey(),
    asset: 'XLM',
    amount: '1.0000001',
  };
}

describe('transaction input schemas (issue #666)', () => {
  it('accepts a valid payment with Stellar precision', () => {
    expect(PaymentTransactionInputSchema.safeParse(makePaymentOptions()).success).toBe(true);
  });

  it('rejects malformed destinations, asset codes, and over-precise amounts', () => {
    const options = makePaymentOptions();
    for (const [field, value] of [
      ['destination', 'GABC'],
      ['asset', 'BAD-CODE:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'],
      ['amount', '0.00000001'],
    ] as const) {
      const result = PaymentTransactionInputSchema.safeParse({ ...options, [field]: value });
      expect(result.success, field).toBe(false);
      if (!result.success) expect(result.error.issues[0]?.path).toContain(field);
    }
  });

  it('validates common build options with field-addressed errors', () => {
    const options = makePaymentOptions();
    expect(TransactionBuildOptionsSchema.safeParse(options).success).toBe(true);
    expect(() =>
      TransactionBuildOptionsSchema.parse({ ...options, fee: 99 }),
    ).toThrow(/fee/);
  });

  it('accepts decodable XDR and rejects malformed simulation envelopes', () => {
    const options = makePaymentOptions();
    const transactionXdr = buildPaymentTransaction(options).toXDR();
    expect(TransactionSimulationRequestSchema.safeParse({
      transactionXdr,
      networkPassphrase: Networks.TESTNET,
    }).success).toBe(true);

    expect(TransactionSimulationRequestSchema.safeParse({ transactionXdr: 'AAAA' }).success).toBe(
      false,
    );
    expect(() => parseTransactionSimulationRequest({ transactionXdr: 'AAAA' })).toThrow(
      ValidationError,
    );
  });
});
