import { describe, expect, it } from 'vitest';
import {
  CreateAgentSchema,
  ListAgentsSchema,
  UpdateAgentSchema,
  type CreateAgentInput,
  type UpdateAgentInput,
} from '../index.js';

describe('agent registration schemas', () => {
  it('validates a create DTO and infers its input type', () => {
    const input: CreateAgentInput = {
      name: 'Treasury Agent',
      capabilities: ['transfer', 'trade'],
      initialBudget: { currency: 'USDC', amount: '1000.00' },
      metadata: {
        team: 'Treasury',
        stellarAddress: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      },
    };
    expect(CreateAgentSchema.safeParse(input).success).toBe(true);
  });

  it('returns structured Zod errors for invalid create and update DTOs', () => {
    const createResult = CreateAgentSchema.safeParse({
      name: '',
      capabilities: [],
      initialBudget: { currency: '', amount: '-1' },
    });
    expect(createResult.success).toBe(false);

    const updateInput: unknown = { name: '' };
    const updateResult = UpdateAgentSchema.safeParse(updateInput);
    expect(updateResult.success).toBe(false);

    const validUpdate: UpdateAgentInput = { status: 'PAUSED' as UpdateAgentInput['status'] };
    expect(UpdateAgentSchema.safeParse(validUpdate).success).toBe(true);
  });

  it('validates list query filters', () => {
    expect(ListAgentsSchema.safeParse({ page: 2, limit: 20, order: 'desc' }).success).toBe(true);
    expect(ListAgentsSchema.safeParse({ page: 0 }).success).toBe(false);
  });
});
