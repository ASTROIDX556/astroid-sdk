import { describe, expect, it } from 'vitest';
import { ValidationError } from '@astroid/errors';
import {
  CreateBudgetDtoSchema,
  UpdateBudgetDtoSchema,
  CreateBudgetThresholdDtoSchema,
  SetBudgetThresholdsDtoSchema,
  isValidCreateBudgetDto,
  parseCreateBudgetDto,
  parseUpdateBudgetDto,
} from '../src/schemas.js';

describe('budget DTO Zod schemas', () => {
  it('parses a valid creation payload', () => {
    const payload = {
      name: 'Operations',
      limitAmount: '5000.00',
      period: 'MONTHLY',
      currency: 'USDC',
      asset: 'USDC',
      agentId: 'agt_123',
      enabled: true,
    };
    expect(CreateBudgetDtoSchema.safeParse(payload).success).toBe(true);
    expect(isValidCreateBudgetDto(payload)).toBe(true);
    expect(parseCreateBudgetDto(payload)).toEqual(payload);
  });

  it('rejects invalid creation fields and negative amounts', () => {
    expect(CreateBudgetDtoSchema.safeParse({ name: '', limitAmount: '100' }).success).toBe(false);
    expect(CreateBudgetDtoSchema.safeParse({ name: 'Ops', limitAmount: '-1' }).success).toBe(false);
    expect(CreateBudgetDtoSchema.safeParse({ name: 'Ops', limitAmount: '100', asset: 'invalid!' }).success).toBe(false);
  });

  it('accepts partial updates and rejects empty patches', () => {
    expect(parseUpdateBudgetDto({ limitAmount: '7500' })).toEqual({ limitAmount: '7500' });
    expect(UpdateBudgetDtoSchema.safeParse({}).success).toBe(false);
  });

  it('validates threshold percentages and targeted channel destinations', () => {
    expect(CreateBudgetThresholdDtoSchema.safeParse({ thresholdPercent: 80, channel: 'DASHBOARD' }).success).toBe(true);
    expect(CreateBudgetThresholdDtoSchema.safeParse({ thresholdPercent: 80, channel: 'WEBHOOK', target: 'https://example.com/hook' }).success).toBe(true);
    expect(CreateBudgetThresholdDtoSchema.safeParse({ thresholdPercent: 80, channel: 'WEBHOOK' }).success).toBe(false);
    expect(CreateBudgetThresholdDtoSchema.safeParse({ thresholdPercent: 101, channel: 'DASHBOARD' }).success).toBe(false);
  });

  it('validates threshold lists and throws typed validation errors', () => {
    expect(SetBudgetThresholdsDtoSchema.safeParse({ thresholds: [50, 80, 100] }).success).toBe(true);
    expect(SetBudgetThresholdsDtoSchema.safeParse({ thresholds: [0, 101] }).success).toBe(false);
    expect(() => parseCreateBudgetDto({ name: '', limitAmount: '-1' })).toThrow(ValidationError);
  });
});
