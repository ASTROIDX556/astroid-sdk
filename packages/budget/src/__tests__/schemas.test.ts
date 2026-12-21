import { describe, expect, it } from 'vitest';
import {
  BudgetThresholdResponseSchema,
  CreateBudgetInputSchema,
  SetBudgetThresholdsInputSchema,
  UpdateBudgetInputSchema,
} from '../schemas.js';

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
});
