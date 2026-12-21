import { describe, expect, it } from 'vitest';
import {
  BudgetThresholdResponseSchema,
  BudgetUtilizationSchema,
  CreateBudgetInputSchema,
  SetBudgetThresholdsInputSchema,
  UpdateBudgetInputSchema,
  isValidBudgetUtilizationDto,
  parseBudgetUtilizationDto,
} from '../schemas.js';
import { ValidationError } from '@astroid/errors';

describe('Budget Zod DTO schemas', () => {
  it('parses valid create and update payloads', () => {
    expect(
      CreateBudgetInputSchema.safeParse({
        name: 'Operations',
        limitAmount: '5000.00',
        period: 'MONTHLY',
        enabled: true,
      }).success,
    ).toBe(true);
    expect(UpdateBudgetInputSchema.safeParse({ limitAmount: 7500 }).success).toBe(true);
  });

  it('rejects malformed create and update payloads', () => {
    expect(CreateBudgetInputSchema.safeParse({ name: '', limitAmount: 0 }).success).toBe(false);
    expect(UpdateBudgetInputSchema.safeParse({}).success).toBe(false);
  });

  it('validates threshold configuration and responses', () => {
    expect(SetBudgetThresholdsInputSchema.safeParse({ thresholds: [50, 80, 95, 100] }).success).toBe(
      true,
    );
    expect(SetBudgetThresholdsInputSchema.safeParse({ thresholds: [80, 80] }).success).toBe(false);
    expect(
      BudgetThresholdResponseSchema.safeParse({
        budgetId: 'bud_1',
        threshold: 80,
        percent: 82,
        reached: true,
        exceeded: false,
        utilization: 0.82,
        level: 'warning',
      }).success,
    ).toBe(true);
  });

  it('parses valid budget utilization snapshots including boundary percentages', () => {
    const id = {
      budgetId: 'bud_1',
      period: 'MONTHLY',
      periodStart: '2026-08-01T00:00:00.000Z',
      periodEnd: '2026-09-01T00:00:00.000Z',
      limit: '1000',
      spent: '0',
      remaining: '1000',
      utilization: 0,
      percent: 0,
      state: 'healthy',
    };
    expect(BudgetUtilizationSchema.safeParse(id).success).toBe(true);
    expect(isValidBudgetUtilizationDto(id)).toBe(true);
    expect(parseBudgetUtilizationDto(id)).toEqual(id);

    const full = { ...id, spent: '1000', remaining: '0', utilization: 1, percent: 100, state: 'exhausted' };
    expect(BudgetUtilizationSchema.safeParse(full).success).toBe(true);
    expect(BudgetUtilizationSchema.safeParse({ ...full, utilization: 1.5, wouldExceed: true }).success).toBe(true);
  });

  it('rejects negative amounts, out-of-range percentages and malformed utilization snapshots', () => {
    const base = {
      budgetId: 'bud_1',
      period: 'DAILY',
      periodStart: '2026-08-01T00:00:00.000Z',
      periodEnd: '2026-08-02T00:00:00.000Z',
      limit: '100',
      spent: '10',
      remaining: '90',
      utilization: 0.1,
      percent: 10,
      state: 'healthy',
    };
    expect(BudgetUtilizationSchema.safeParse({ ...base, limit: '-1' }).success).toBe(false);
    expect(BudgetUtilizationSchema.safeParse({ ...base, spent: '-5' }).success).toBe(false);
    expect(BudgetUtilizationSchema.safeParse({ ...base, percent: 101 }).success).toBe(false);
    expect(BudgetUtilizationSchema.safeParse({ ...base, percent: -1 }).success).toBe(false);
    expect(BudgetUtilizationSchema.safeParse({ ...base, utilization: -0.1 }).success).toBe(false);
    expect(BudgetUtilizationSchema.safeParse({ ...base, period: 'BIWEEKLY' }).success).toBe(false);
    expect(BudgetUtilizationSchema.safeParse({ ...base, state: 'unknown' }).success).toBe(false);
    expect(() => parseBudgetUtilizationDto({ ...base, limit: '-1' })).toThrow(ValidationError);
  });
});
