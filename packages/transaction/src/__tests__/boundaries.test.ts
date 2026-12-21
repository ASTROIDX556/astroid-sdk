import { Account, Keypair, Networks } from '@stellar/stellar-base';
import { describe, expect, it } from 'vitest';

import { ValidationError } from '@astroid/errors';

import { buildPaymentTransaction } from '../builder.js';
import {
  assertFeeWithinBounds,
  assertTransactionBoundaries,
  assertWithinOperationLimit,
  checkTransactionBoundaries,
  isFeeWithinBounds,
  isWithinOperationLimit,
} from '../boundaries.js';
import {
  MAX_OPERATIONS,
  MAX_TOTAL_FEE_STROOPS,
  MIN_BASE_FEE_STROOPS,
  TransactionEnvelopeValidationError,
} from '../validator.js';

function validTransactionJson(overrides: Record<string, unknown> = {}) {
  return {
    source: Keypair.random().publicKey(),
    fee: String(MIN_BASE_FEE_STROOPS),
    operations: [{}],
    memo: { type: 'none' },
    ...overrides,
  };
}

function validXdr(): string {
  return buildPaymentTransaction({
    source: new Account(Keypair.random().publicKey(), '1'),
    networkPassphrase: Networks.TESTNET,
    destination: Keypair.random().publicKey(),
    asset: 'XLM',
    amount: '1',
  }).toXDR();
}

describe('transaction boundary checks (issue #699)', () => {
  describe('valid payloads', () => {
    it('accepts a valid JSON transaction within all boundaries', () => {
      const report = checkTransactionBoundaries(validTransactionJson());
      expect(report.valid).toBe(true);
      expect(report.withinFeeBounds).toBe(true);
      expect(report.withinOperationLimits).toBe(true);
      expect(report.errors).toEqual([]);
    });

    it('accepts a valid base64 XDR envelope', () => {
      const report = checkTransactionBoundaries(validXdr(), {
        networkPassphrase: Networks.TESTNET,
      });
      expect(report.valid).toBe(true);
      expect(report.normalized.operationCount).toBe(1);
    });

    it('assertTransactionBoundaries returns the report when valid', () => {
      expect(assertTransactionBoundaries(validTransactionJson()).valid).toBe(true);
    });
  });

  describe('malformed XDR and missing fee', () => {
    it('reports a malformed XDR string instead of throwing', () => {
      const report = checkTransactionBoundaries('not-base64!!!');
      expect(report.valid).toBe(false);
      expect(report.errors.map((issue) => issue.code)).toContain('INVALID_ENVELOPE_XDR');
    });

    it('throws a typed envelope error for malformed XDR', () => {
      let caught: unknown;
      try {
        assertTransactionBoundaries('AAAA');
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(TransactionEnvelopeValidationError);
      const typed = caught as TransactionEnvelopeValidationError;
      expect(typed.report.errors.map((issue) => issue.code)).toContain('INVALID_ENVELOPE_XDR');
    });

    it('reports a missing fee configuration', () => {
      const { fee: _fee, ...noFee } = validTransactionJson();
      void _fee;
      const report = checkTransactionBoundaries(noFee);
      expect(report.valid).toBe(false);
      expect(report.withinFeeBounds).toBe(false);
      expect(report.errors.map((issue) => issue.code)).toContain('MISSING_FEE');
    });

    it('assertFeeWithinBounds rejects a missing fee with MISSING_FEE', () => {
      let caught: unknown;
      try {
        assertFeeWithinBounds(undefined, 1);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as ValidationError).code).toBe('MISSING_FEE');
    });
  });

  describe('fee bounds', () => {
    it('accepts the exact minimum and ceiling fees', () => {
      expect(isFeeWithinBounds(String(MIN_BASE_FEE_STROOPS), 1)).toBe(true);
      expect(isFeeWithinBounds(MAX_TOTAL_FEE_STROOPS, 1)).toBe(true);
    });

    it('rejects a fee below the minimum or above the ceiling', () => {
      expect(isFeeWithinBounds(MIN_BASE_FEE_STROOPS - 1, 1)).toBe(false);
      expect(isFeeWithinBounds(MAX_TOTAL_FEE_STROOPS + 1, 1)).toBe(false);
      expect(isFeeWithinBounds('100.5', 1)).toBe(false);
      expect(isFeeWithinBounds(-1, 1)).toBe(false);
    });

    it('scales the minimum by the operation count', () => {
      expect(isFeeWithinBounds(150, 2)).toBe(false);
      expect(isFeeWithinBounds(200, 2)).toBe(true);
    });

    it('throws the right code for each fee boundary failure', () => {
      const cases = [
        { fee: 'abc', expected: 'INVALID_FEE' },
        { fee: MIN_BASE_FEE_STROOPS - 1, expected: 'FEE_BELOW_MINIMUM' },
        { fee: MAX_TOTAL_FEE_STROOPS + 1, expected: 'FEE_BID_TOO_HIGH' },
      ] as const;

      for (const { fee, expected } of cases) {
        let caught: unknown;
        try {
          assertFeeWithinBounds(fee, 1);
        } catch (error) {
          caught = error;
        }
        expect(caught).toBeInstanceOf(ValidationError);
        expect((caught as ValidationError).code).toBe(expected);
      }
    });

    it('honours custom thresholds', () => {
      expect(
        isFeeWithinBounds(500, 1, { minBaseFeeStroops: 500, maxTotalFeeStroops: 1_000 }),
      ).toBe(true);
      expect(
        isFeeWithinBounds(1_001, 1, { minBaseFeeStroops: 500, maxTotalFeeStroops: 1_000 }),
      ).toBe(false);
    });
  });

  describe('operation limits', () => {
    it('accepts between one and MAX_OPERATIONS operations', () => {
      expect(isWithinOperationLimit(1)).toBe(true);
      expect(isWithinOperationLimit(MAX_OPERATIONS)).toBe(true);
      expect(isWithinOperationLimit(0)).toBe(false);
      expect(isWithinOperationLimit(MAX_OPERATIONS + 1)).toBe(false);
      expect(isWithinOperationLimit(1.5)).toBe(false);
    });

    it('reports zero and oversized operation lists', () => {
      const noOps = checkTransactionBoundaries(validTransactionJson({ operations: [] }));
      expect(noOps.withinOperationLimits).toBe(false);
      expect(noOps.errors.map((issue) => issue.code)).toContain('NO_OPERATIONS');

      const tooMany = checkTransactionBoundaries(
        validTransactionJson({ operations: Array.from({ length: MAX_OPERATIONS + 1 }, () => ({})) }),
      );
      expect(tooMany.withinOperationLimits).toBe(false);
      expect(tooMany.errors.map((issue) => issue.code)).toContain('TOO_MANY_OPERATIONS');
    });

    it('supports a custom maxOperations limit', () => {
      const report = checkTransactionBoundaries(
        validTransactionJson({ operations: [{}, {}, {}] }),
        { maxOperations: 2 },
      );
      expect(report.withinOperationLimits).toBe(false);
      expect(report.errors.map((issue) => issue.code)).toContain('TOO_MANY_OPERATIONS');
    });

    it('assertWithinOperationLimit throws the expected codes', () => {
      expect(() => assertWithinOperationLimit(0)).toThrowError(ValidationError);
      try {
        assertWithinOperationLimit(MAX_OPERATIONS + 1);
      } catch (error) {
        expect((error as ValidationError).code).toBe('TOO_MANY_OPERATIONS');
      }
      try {
        assertWithinOperationLimit(2, 1);
      } catch (error) {
        expect((error as ValidationError).code).toBe('TOO_MANY_OPERATIONS');
      }
    });
  });
});
