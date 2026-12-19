import { describe, expect, it, vi } from 'vitest';
import { ValidationError } from '@astroid/errors';
import {
  CreateBudgetDtoSchema,
  UpdateBudgetDtoSchema,
  isValidCreateBudgetDto,
  parseCreateBudgetDto,
  parseUpdateBudgetDto,
} from '../src/schemas.js';
import { BudgetClient } from '../src/budget.js';

describe('budget lifecycle DTO Zod schemas', () => {
  it('accepts valid create and update payloads', () => {
    const create = { name: 'Operations', limitAmount: '5000.00', period: 'MONTHLY' };
    expect(CreateBudgetDtoSchema.safeParse(create).success).toBe(true);
    expect(isValidCreateBudgetDto(create)).toBe(true);
    expect(parseCreateBudgetDto(create)).toEqual(create);
    expect(parseUpdateBudgetDto({ limitAmount: '7500' })).toEqual({ limitAmount: '7500' });
  });

  it('rejects malformed names, amounts, periods, and empty updates', () => {
    expect(CreateBudgetDtoSchema.safeParse({ name: '', limitAmount: '100' }).success).toBe(false);
    expect(CreateBudgetDtoSchema.safeParse({ name: 'Ops', limitAmount: '-1' }).success).toBe(false);
    expect(CreateBudgetDtoSchema.safeParse({ name: 'Ops', limitAmount: '100', period: 'WEEKLY-ish' }).success).toBe(false);
    expect(UpdateBudgetDtoSchema.safeParse({}).success).toBe(false);
  });

  it('throws ValidationError before create/update dispatch', async () => {
    const post = vi.fn();
    const patch = vi.fn();
    const client = new BudgetClient({ post, patch } as never);

    await expect(client.create({ name: '', limitAmount: '100' })).rejects.toBeInstanceOf(ValidationError);
    await expect(client.update('bud_1', {})).rejects.toBeInstanceOf(ValidationError);
    expect(post).not.toHaveBeenCalled();
    expect(patch).not.toHaveBeenCalled();
  });
});
