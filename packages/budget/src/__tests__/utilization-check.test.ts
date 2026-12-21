import { describe, expect, it, vi } from 'vitest';
import { BudgetExceededError, ValidationError } from '@astroid/errors';
import type { BudgetDto } from '@astroid/types';

import { checkBudgetUtilization } from '../utilization-check.js';

function budget(limitAmount: string, id = 'bud_1'): BudgetDto {
  return { id, limitAmount, currency: 'XLM' };
}

describe('checkBudgetUtilization', () => {
  it('computes percentage and remaining below the warning threshold', () => {
    const status = checkBudgetUtilization(budget('100.0000000'), 50_0000000n);

    expect(status.percentage).toBe(50);
    expect(status.utilization).toBe(0.5);
    expect(status.remaining).toBe(50_0000000n);
    expect(status.isNearExhaustion).toBe(false);
    expect(status.isOverBudget).toBe(false);
    expect(status.isExhausted).toBe(false);
    expect(status.level).toBe('healthy');
    expect(status.breachedThresholds).toEqual([]);
    expect(status.warnings).toEqual([]);
  });

  it('flags the default 80% and 90% thresholds', () => {
    const at80 = checkBudgetUtilization(budget('100'), 80n);
    expect(at80.percentage).toBe(80);
    expect(at80.isNearExhaustion).toBe(true);
    expect(at80.breachedThresholds).toEqual([80]);
    expect(at80.reachedThreshold).toBe(80);
    expect(at80.level).toBe('warning');
    expect(at80.warnings).toHaveLength(1);
    expect(at80.warnings[0]).toMatchObject({ threshold: 80, level: 'warning' });

    const at90 = checkBudgetUtilization(budget('100'), 90n);
    expect(at90.breachedThresholds).toEqual([80, 90]);
    expect(at90.reachedThreshold).toBe(90);
    expect(at90.level).toBe('warning');

    const at95 = checkBudgetUtilization(budget('100'), 95n);
    expect(at95.level).toBe('critical');
  });

  it('supports custom warning thresholds passed via options', () => {
    const onWarning = vi.fn();
    const status = checkBudgetUtilization(budget('200'), 120n, {
      thresholds: [50, 60],
      onWarning,
    });

    expect(status.percentage).toBe(60);
    expect(status.breachedThresholds).toEqual([50, 60]);
    expect(onWarning).toHaveBeenCalledTimes(2);
    expect(onWarning.mock.calls[0]?.[0]).toMatchObject({ threshold: 50 });
    expect(onWarning.mock.calls[1]?.[0]).toMatchObject({ threshold: 60 });
    expect(onWarning.mock.calls[1]?.[1]).toBe(status);
  });

  it('handles 100% utilization as exhausted without over-budget', () => {
    const status = checkBudgetUtilization(budget('100'), 100n);

    expect(status.percentage).toBe(100);
    expect(status.utilization).toBe(1);
    expect(status.remaining).toBe(0n);
    expect(status.isExhausted).toBe(true);
    expect(status.isOverBudget).toBe(false);
    expect(status.level).toBe('exhausted');
    expect(status.breachedThresholds).toEqual([80, 90]);
    expect(status.warnings.some((warning) => warning.threshold === 100)).toBe(true);
  });

  it('handles over-budget spending and reports percentage above 100', () => {
    const status = checkBudgetUtilization(budget('100'), 150n);

    expect(status.percentage).toBe(150);
    expect(status.utilization).toBe(1);
    expect(status.remaining).toBe(0n);
    expect(status.isOverBudget).toBe(true);
    expect(status.isExhausted).toBe(true);
    expect(status.level).toBe('exhausted');
    expect(status.warnings.some((warning) => warning.level === 'exhausted')).toBe(true);
  });

  it('handles zero budgets safely', () => {
    const idle = checkBudgetUtilization(budget('0'), 0n);
    expect(idle.percentage).toBe(0);
    expect(idle.remaining).toBe(0n);
    expect(idle.isOverBudget).toBe(false);
    expect(idle.isExhausted).toBe(false);
    expect(idle.isNearExhaustion).toBe(false);

    const spentOnZero = checkBudgetUtilization(budget('0'), 1n);
    expect(spentOnZero.percentage).toBe(100);
    expect(spentOnZero.isOverBudget).toBe(true);
    expect(spentOnZero.isExhausted).toBe(true);
    expect(spentOnZero.level).toBe('exhausted');
  });

  it('keeps precision for very large Stellar amounts', () => {
    const status = checkBudgetUtilization(
      budget('999999999999999999.9900000'),
      899999999999999999_9910000n,
    );

    // 899999999999999999.991 / 999999999999999999.99 = 90.0000000009...%
    expect(status.percentage).toBe(90);
    expect(status.remaining).toBe(999999999999999999990000n);
    expect(status.breachedThresholds).toEqual([80, 90]);
  });

  it('computes fractional thresholds and percentages exactly', () => {
    const status = checkBudgetUtilization(budget('3'), 2n, {
      thresholds: [66.67],
    });

    expect(status.percentage).toBe(66.67);
    expect(status.breachedThresholds).toEqual([66.67]);
  });

  it('throws a BudgetExceededError when throwOnBreach is enabled', () => {
    expect(() =>
      checkBudgetUtilization(budget('100'), 101n, { throwOnBreach: true }),
    ).toThrow(BudgetExceededError);

    expect(() =>
      checkBudgetUtilization(budget('100'), 100n, { throwOnBreach: true }),
    ).not.toThrow();
  });

  it('rejects invalid limits, negative spend, and invalid thresholds', () => {
    expect(() => checkBudgetUtilization(budget('abc'), 0n)).toThrow(ValidationError);
    expect(() => checkBudgetUtilization(budget('-10'), 0n)).toThrow(ValidationError);
    expect(() => checkBudgetUtilization(budget('100'), -1n)).toThrow(ValidationError);
    expect(() =>
      checkBudgetUtilization(budget('100'), 10n, { thresholds: [0] }),
    ).toThrow(ValidationError);
    expect(() =>
      checkBudgetUtilization(budget('100'), 10n, { thresholds: [Number.NaN] }),
    ).toThrow(ValidationError);
  });
});
