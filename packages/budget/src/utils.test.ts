import { describe, expect, it } from 'vitest';

import type { Budget, Transaction } from '@astroid/types';

import {
  calculateBudgetUtilization as exportedCalculateBudgetUtilization,
  isBudgetExceeded as exportedIsBudgetExceeded,
} from './index.js';
import { calculateBudgetUtilization, calculateUtilization, isBudgetExceeded } from './utils.js';

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const USD_ASSET = 'USDC';
const XLM_ASSET = 'XLM';

function makeBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: 'budget-1',
    organizationId: 'org-1',
    name: 'Test Budget',
    currency: USD_ASSET,
    limitAmount: '100',
    spent: '0',
    remaining: '100',
    period: 'DAILY',
    periodStart: '2025-06-15T00:00:00.000Z',
    rollover: false,
    enabled: true,
    createdAt: '2025-06-15T00:00:00.000Z',
    updatedAt: '2025-06-15T00:00:00.000Z',
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    organizationId: 'org-1',
    walletId: 'wallet-1',
    asset: USD_ASSET,
    amount: '10',
    status: 'COMPLETED',
    riskScore: 0,
    riskBand: 'LOW',
    requiresApproval: false,
    recipientAddress: 'GABC...',
    confirmationCount: 1,
    metadata: {},
    createdAt: '2025-06-15T12:00:00.000Z',
    updatedAt: '2025-06-15T12:00:00.000Z',
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* Tests                                                                       */
/* -------------------------------------------------------------------------- */

describe('calculateUtilization', () => {
  it('returns zeroed stats when there is no matching transaction history', () => {
    const budget = makeBudget({ limitAmount: '100' });
    const result = calculateUtilization(budget, []);

    expect(result.totalLimit).toBe('100');
    expect(result.spentAmount).toBe('0');
    expect(result.remainingAmount).toBe('100');
    expect(result.utilizationPercentage).toBe(0);
    expect(result.isOverBudget).toBe(false);
    expect(result.assets).toEqual([]);
  });

  it('returns zeroed stats when transactions fall outside the active window', () => {
    const budget = makeBudget({ limitAmount: '100' });
    const tx = makeTx({ createdAt: '2025-01-01T00:00:00.000Z' });

    const result = calculateUtilization(budget, [tx]);

    expect(result.spentAmount).toBe('0');
    expect(result.remainingAmount).toBe('100');
    expect(result.utilizationPercentage).toBe(0);
    expect(result.isOverBudget).toBe(false);
  });

  it('aggregates matching transactions within the window', () => {
    const budget = makeBudget({ limitAmount: '100' });
    const transactions = [makeTx({ amount: '25.5' }), makeTx({ amount: '10', id: 'tx-2' })];

    const result = calculateUtilization(budget, transactions);

    expect(result.spentAmount).toBe('35.5');
    expect(result.remainingAmount).toBe('64.5');
    expect(result.isOverBudget).toBe(false);
    expect(result.assets[0]?.spentAmount).toBe('35.5');
  });

  it('flags when aggregate spending exceeds the limit', () => {
    const budget = makeBudget({ limitAmount: '50' });
    const transactions = [makeTx({ amount: '30' }), makeTx({ amount: '25', id: 'tx-2' })];

    const result = calculateUtilization(budget, transactions);

    expect(result.spentAmount).toBe('55');
    expect(result.remainingAmount).toBe('0');
    expect(result.isOverBudget).toBe(true);
  });

  it('computes the exact utilization percentage', () => {
    const budget = makeBudget({ limitAmount: '100' });
    const result = calculateUtilization(budget, [makeTx({ amount: '50' })]);

    expect(result.utilizationPercentage).toBe(50);
  });

  it('computes fractional utilization without floating-point drift', () => {
    const budget = makeBudget({ limitAmount: '100' });
    const result = calculateUtilization(budget, [makeTx({ amount: '33.333333' })]);

    expect(result.utilizationPercentage).toBeCloseTo(33.3333, 4);
    expect(result.utilizationPercentage).toBeGreaterThan(0);
  });

  it('returns zero utilization when the limit is zero', () => {
    const budget = makeBudget({ limitAmount: '0' });
    const result = calculateUtilization(budget, [makeTx({ amount: '5' })]);

    expect(result.totalLimit).toBe('0');
    expect(result.utilizationPercentage).toBe(0);
    expect(result.isOverBudget).toBe(true);
    expect(result.remainingAmount).toBe('0');
  });

  it('normalises big decimal totals for the whole window', () => {
    const budget = makeBudget({ limitAmount: '1000' });
    const result = calculateUtilization(budget, [
      makeTx({ amount: '1.10' }),
      makeTx({ amount: '2.20', id: 'tx-2' }),
    ]);

    expect(result.spentAmount).toBe('3.3');
    expect(result.utilizationPercentage).toBeCloseTo(0.33, 2);
  });

  describe('multiple assets', () => {
    it('computes totals separately for each asset', () => {
      const budget = makeBudget({ limitAmount: '100' });
      const transactions = [
        makeTx({ asset: USD_ASSET, amount: '40' }),
        makeTx({ asset: USD_ASSET, amount: '10', id: 'tx-2' }),
        makeTx({ asset: XLM_ASSET, amount: '30', id: 'tx-3' }),
      ];

      const result = calculateUtilization(budget, transactions);

      expect(result.assets).toHaveLength(2);

      const usdc = result.assets.find((a) => a.asset === USD_ASSET);
      const xlm = result.assets.find((a) => a.asset === XLM_ASSET);

      expect(usdc?.spentAmount).toBe('50');
      expect(usdc?.remainingAmount).toBe('50');
      expect(usdc?.isOverBudget).toBe(false);
      expect(usdc?.utilizationPercentage).toBe(50);

      expect(xlm?.spentAmount).toBe('30');
      expect(xlm?.remainingAmount).toBe('70');
      expect(xlm?.isOverBudget).toBe(false);
      expect(xlm?.utilizationPercentage).toBe(30);

      // Overall sums every asset.
      expect(result.spentAmount).toBe('80');
      expect(result.remainingAmount).toBe('20');
      expect(result.isOverBudget).toBe(false);
    });

    it('flags an individual asset as over budget independently', () => {
      const budget = makeBudget({ limitAmount: '100' });
      const transactions = [
        makeTx({ asset: XLM_ASSET, amount: '120', id: 'tx-3' }),
        makeTx({ asset: USD_ASSET, amount: '10', id: 'tx-4' }),
      ];

      const result = calculateUtilization(budget, transactions);

      const xlm = result.assets.find((a) => a.asset === XLM_ASSET);
      const usdc = result.assets.find((a) => a.asset === USD_ASSET);

      expect(xlm?.isOverBudget).toBe(true);
      expect(xlm?.remainingAmount).toBe('0');
      expect(usdc?.isOverBudget).toBe(false);

      expect(result.isOverBudget).toBe(true);
    });
  });
});

describe('calculateBudgetUtilization', () => {
  it('computes utilization and aliases from a budget with transactions', () => {
    const budget = makeBudget({ limitAmount: '200' });
    const result = calculateBudgetUtilization(budget, [makeTx({ amount: '50' })]);

    expect(result.limit).toBe('200');
    expect(result.spent).toBe('50');
    expect(result.remaining).toBe('150');
    expect(result.percent).toBe(25);
    expect(result.utilization).toBe(0.25);
    expect(result.isExceeded).toBe(false);
  });

  it('accepts spent and limit amounts directly', () => {
    const result = calculateBudgetUtilization('75', '100');

    expect(result.utilizationPercentage).toBe(75);
    expect(result.remainingAmount).toBe('25');
    expect(result.isOverBudget).toBe(false);
  });

  it('accepts an input object without transactions', () => {
    const result = calculateBudgetUtilization({ spent: '120', limit: '100' });

    expect(result.spentAmount).toBe('120');
    expect(result.utilizationPercentage).toBe(120);
    expect(result.isOverBudget).toBe(true);
  });

  it('adds fractional asset amounts without floating-point drift', () => {
    const budget = makeBudget({ limitAmount: '0.3' });
    const transactions = [makeTx({ amount: '0.1' }), makeTx({ amount: '0.2', id: 'tx-2' })];

    const result = calculateBudgetUtilization(budget, transactions);

    expect(result.spentAmount).toBe('0.3');
    expect(result.utilizationPercentage).toBe(100);
    expect(result.isOverBudget).toBe(false);
  });

  it('handles exponent notation in amounts', () => {
    const result = calculateBudgetUtilization('1e-1', '1e0');

    expect(result.spentAmount).toBe('0.1');
    expect(result.totalLimit).toBe('1');
    expect(result.utilizationPercentage).toBe(10);
  });

  it('handles a zero budget with no spend and with spend', () => {
    const idle = calculateBudgetUtilization('0', '0');
    const spent = calculateBudgetUtilization('1', '0');

    expect(idle.utilizationPercentage).toBe(0);
    expect(idle.isOverBudget).toBe(false);
    expect(spent.utilizationPercentage).toBe(0);
    expect(spent.isOverBudget).toBe(true);
  });

  it('treats negative spend as zero instead of reducing utilization', () => {
    const result = calculateBudgetUtilization('-5', '100');

    expect(result.spentAmount).toBe('0');
    expect(result.utilizationPercentage).toBe(0);
    expect(result.isOverBudget).toBe(false);
  });
});

describe('isBudgetExceeded', () => {
  it('checks a budget against its transactions', () => {
    const budget = makeBudget({ limitAmount: '30' });
    const transactions = [makeTx({ amount: '30' })];

    expect(isBudgetExceeded(budget, transactions)).toBe(false);
    expect(isBudgetExceeded(budget, [makeTx({ amount: '30.000001' })])).toBe(true);
  });

  it('checks spent and limit amounts directly', () => {
    expect(isBudgetExceeded('0.1', '0.3')).toBe(false);
    expect(isBudgetExceeded('0.3', '0.3')).toBe(false);
    expect(isBudgetExceeded('0.3000001', '0.3')).toBe(true);
  });

  it('honours the input-object overload', () => {
    expect(isBudgetExceeded({ spent: '100', limit: '100' })).toBe(false);
    expect(isBudgetExceeded({ spent: '100.01', limit: '100' })).toBe(true);
  });

  it('treats any spend against a zero limit as exceeded', () => {
    expect(isBudgetExceeded('0', '0')).toBe(false);
    expect(isBudgetExceeded('0.0000001', '0')).toBe(true);
  });

  it('exports the new helpers from the package entry point', () => {
    expect(exportedCalculateBudgetUtilization).toBe(calculateBudgetUtilization);
    expect(exportedIsBudgetExceeded).toBe(isBudgetExceeded);
  });
});
