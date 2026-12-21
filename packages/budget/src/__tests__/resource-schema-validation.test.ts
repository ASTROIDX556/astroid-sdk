import { describe, expect, it, vi } from 'vitest';

import { ValidationError } from '@astroid/errors';

import { BudgetClient, type BudgetHttpClient } from '../budget.js';

function createHttpMock() {
  return {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  } satisfies Record<keyof BudgetHttpClient, ReturnType<typeof vi.fn>>;
}

describe('BudgetClient runtime validation', () => {
  it('setBudgetThresholds() rejects invalid percentages with a structured error', async () => {
    const http = createHttpMock();
    const client = new BudgetClient(http);

    await expect(
      client.setBudgetThresholds('bud_1', { thresholds: [0] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      client.setBudgetThresholds('bud_1', { thresholds: [-10, 80] }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      client.setBudgetThresholds('bud_1', { thresholds: [80, 150] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(http.post).not.toHaveBeenCalled();
  });

  it('setBudgetThresholds() reports the failing threshold field', async () => {
    const http = createHttpMock();
    const client = new BudgetClient(http);

    try {
      await client.setBudgetThresholds('bud_1', { thresholds: [101] });
      expect.unreachable('expected a ValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).code).toBe('INVALID_THRESHOLD');
      expect((error as ValidationError).details).toMatchObject({ threshold: 101 });
    }
  });

  it('setBudgetThresholds() posts valid thresholds unchanged', async () => {
    const http = createHttpMock();
    const client = new BudgetClient(http);
    http.post.mockResolvedValue([]);

    await client.setBudgetThresholds('bud_1', { thresholds: [50, 80, 100] });

    expect(http.post).toHaveBeenCalledWith('/v1/budgets/bud_1/thresholds', {
      thresholds: [50, 80, 100],
    });
  });

  it('create() rejects a negative limit before calling the transport', async () => {
    const http = createHttpMock();
    const client = new BudgetClient(http);

    await expect(
      client.create({ name: 'Ops', limitAmount: '-5' }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(http.post).not.toHaveBeenCalled();
  });

  it('update() rejects an empty payload before calling the transport', async () => {
    const http = createHttpMock();
    const client = new BudgetClient(http);

    await expect(client.update('bud_1', {})).rejects.toBeInstanceOf(ValidationError);
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('create() and update() still forward valid payloads', async () => {
    const http = createHttpMock();
    const client = new BudgetClient(http);
    http.post.mockResolvedValue({ id: 'bud_1' });
    http.patch.mockResolvedValue({ id: 'bud_1' });

    await client.create({ name: 'Ops', limitAmount: '1000' });
    await client.update('bud_1', { limitAmount: '750' });

    expect(http.post).toHaveBeenCalledWith('/v1/budgets', { name: 'Ops', limitAmount: '1000' });
    expect(http.patch).toHaveBeenCalledWith('/v1/budgets/bud_1', { limitAmount: '750' });
  });
});
