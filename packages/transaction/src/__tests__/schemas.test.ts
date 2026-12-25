import { Account, Keypair, Networks } from '@stellar/stellar-base';
import { describe, expect, it } from 'vitest';

import { ValidationError } from '@astroid/errors';
import {
  PaymentTransactionInputSchema,
  TransactionBuildOptionsSchema,
  TransactionSimulationRequestSchema,
  TransactionSimulationResponseSchema,
  isValidTransactionSimulationResponse,
  parseTransactionSimulationRequest,
  parseTransactionSimulationResponse,
  type TransactionSimulationResponse,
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

describe('transaction simulation request and response Zod schemas (issue #755)', () => {
  it('validates complete simulation requests and rejects missing or malformed XDR fields', () => {
    const options = makePaymentOptions();
    const transactionXdr = buildPaymentTransaction(options).toXDR();

    const parsed = parseTransactionSimulationRequest({
      transactionXdr,
      networkPassphrase: Networks.TESTNET,
      walletId: 'w_123',
      agentId: 'agt_456',
      metadata: { source: 'unit-test' },
    });

    expect(parsed.transactionXdr).toBe(transactionXdr);
    expect(parsed.walletId).toBe('w_123');
    expect(parsed.agentId).toBe('agt_456');

    // Missing transactionXdr
    expect(TransactionSimulationRequestSchema.safeParse({}).success).toBe(false);
    // Blank transactionXdr
    expect(TransactionSimulationRequestSchema.safeParse({ transactionXdr: '   ' }).success).toBe(
      false,
    );
    // Malformed XDR string
    expect(
      TransactionSimulationRequestSchema.safeParse({ transactionXdr: 'not-a-stellar-xdr' }).success,
    ).toBe(false);
    // Blank optional walletId
    expect(
      TransactionSimulationRequestSchema.safeParse({
        transactionXdr,
        networkPassphrase: Networks.TESTNET,
        walletId: '   ',
      }).success,
    ).toBe(false);
  });

  it('validates full transaction simulation response payloads', () => {
    const feeSource = Keypair.random().publicKey();
    const payload = {
      success: true,
      status: 'success' as const,
      feeCharged: '100',
      estimatedFee: 115,
      baseFee: 100,
      resultXdr: 'AAAAAAAAAGQAAAAAAAAAAQAAAAAAAAABAAAAAAAAAAA=',
      resourceUsage: {
        cpuInstructions: 250000,
        memoryBytes: 65536,
        readBytes: 1024,
        writeBytes: 512,
        readEntries: 2,
        writeEntries: 1,
        resourceFee: 500,
        transactionSizeBytes: 320,
      },
      feeBumpSuggestion: {
        required: false,
        suggestedFee: 200,
        suggestedBaseFee: 200,
        suggestedFeeSource: feeSource,
        reason: 'Optional headroom buffer',
      },
      policyCompliance: {
        compliant: true,
        violations: [],
      },
    };

    const parsed: TransactionSimulationResponse = parseTransactionSimulationResponse(payload);
    expect(parsed.success).toBe(true);
    expect(parsed.feeCharged).toBe('100');
    expect(parsed.resourceUsage?.cpuInstructions).toBe(250000);
    expect(isValidTransactionSimulationResponse(payload)).toBe(true);
  });

  it('handles partial simulation responses and missing optional fee parameters', () => {
    // Minimal success response without any fee fields
    const minimal = parseTransactionSimulationResponse({ success: true });
    expect(minimal.success).toBe(true);
    expect(minimal.feeCharged).toBeUndefined();
    expect(minimal.estimatedFee).toBeUndefined();

    // Partial failure response with diagnostics only
    const partialFailure = parseTransactionSimulationResponse({
      success: false,
      status: 'failed',
      errorCode: 'tx_failed',
      errorMessage: 'Insufficient funds',
      diagnostics: {
        stellarCode: 'tx_failed',
        operationCode: 'op_underfunded',
        operationResultCodes: ['op_underfunded'],
        failedOperationIndex: 0,
      },
      failureReasons: ['Account balance is below the required amount'],
    });
    expect(partialFailure.success).toBe(false);
    expect(partialFailure.diagnostics?.operationCode).toBe('op_underfunded');

    // Partial resource usage without feeCharged
    const partialResources = parseTransactionSimulationResponse({
      success: true,
      resourceUsage: { cpuInstructions: 1000 },
    });
    expect(partialResources.resourceUsage?.cpuInstructions).toBe(1000);
  });

  it('rejects malformed simulation responses with descriptive ValidationError', () => {
    // Missing required `success`
    expect(TransactionSimulationResponseSchema.safeParse({}).success).toBe(false);
    expect(isValidTransactionSimulationResponse({})).toBe(false);

    // Invalid status enum
    expect(
      TransactionSimulationResponseSchema.safeParse({ success: false, status: 'bogus_status' })
        .success,
    ).toBe(false);

    // Negative fee parameters
    expect(
      TransactionSimulationResponseSchema.safeParse({ success: true, feeCharged: '-100' }).success,
    ).toBe(false);
    expect(
      TransactionSimulationResponseSchema.safeParse({ success: true, estimatedFee: -1 }).success,
    ).toBe(false);

    // Invalid suggestedFeeSource Stellar public key
    expect(
      TransactionSimulationResponseSchema.safeParse({
        success: false,
        feeBumpSuggestion: { required: true, suggestedFeeSource: 'INVALID_KEY' },
      }).success,
    ).toBe(false);

    // Unknown top-level key rejected by .strict()
    expect(
      TransactionSimulationResponseSchema.safeParse({ success: true, unknownField: 123 }).success,
    ).toBe(false);

    try {
      parseTransactionSimulationResponse({ success: true, estimatedFee: -50 });
      expect.unreachable('expected ValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).code).toBe('INVALID_TRANSACTION_SIMULATION_RESPONSE');
      expect((error as ValidationError).details).toMatchObject({ field: 'estimatedFee' });
    }
  });

  it('validates policyCompliance violations and rejects unknown nested fields', () => {
    const validWithViolations = parseTransactionSimulationResponse({
      success: false,
      status: 'failed',
      policyCompliance: {
        compliant: false,
        violations: [
          {
            rule: 'daily_spend_cap',
            message: 'Transaction exceeds remaining daily limit',
          },
        ],
      },
    });

    expect(validWithViolations.policyCompliance?.compliant).toBe(false);
    expect(validWithViolations.policyCompliance?.violations).toHaveLength(1);

    expect(
      TransactionSimulationResponseSchema.safeParse({
        success: true,
        baseFee: -1,
      }).success,
    ).toBe(false);

    expect(
      TransactionSimulationResponseSchema.safeParse({
        success: false,
        policyCompliance: {
          compliant: false,
          violations: [{ rule: 'cap', message: 'exceeded', unexpectedField: true }],
        },
      }).success,
    ).toBe(false);
  });
});
