import { describe, expect, it, vi } from 'vitest';

import { ValidationError } from '@astroid/errors';
import type { HttpClient } from '@astroid/core';

import { BudgetClient, type BudgetHttpClient } from '../budget.js';
import {
  BudgetResource,
  isValidBudgetThresholdConfigDto,
  parseBudgetThresholdConfigDto,
} from '../index.js';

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

describe('BudgetResource runtime Zod validation', () => {
  function createResourceHttpMock() {
    const post = vi.fn();
    const patch = vi.fn();
    const client = { post, patch } as unknown as HttpClient;
    return { client, post, patch };
  }

  it('create() rejects invalid payloads before dispatching HTTP requests', async () => {
    const { client, post } = createResourceHttpMock();
    const resource = new BudgetResource(client);

    await expect(
      resource.create({ name: '', limitAmount: '1000' }),
    ).rejects.toThrowError(ValidationError);

    await expect(
      resource.create({ name: 'Ops', limitAmount: '-250.00' }),
    ).rejects.toThrowError(ValidationError);

    await expect(
      resource.create({ name: 'Ops', limitAmount: -10 }),
    ).rejects.toThrowError(ValidationError);

    expect(post).not.toHaveBeenCalled();
  });

  it('update() rejects empty or negative-limit payloads before dispatching HTTP requests', async () => {
    const { client, patch } = createResourceHttpMock();
    const resource = new BudgetResource(client);

    await expect(resource.update('bud_1', {})).rejects.toThrowError(ValidationError);
    await expect(
      resource.update('bud_1', { limitAmount: '-50' }),
    ).rejects.toThrowError(ValidationError);

    expect(patch).not.toHaveBeenCalled();
  });

  it('configureThreshold() validates BudgetThresholdConfigSchema before posting', async () => {
    const { client, post } = createResourceHttpMock();
    const resource = new BudgetResource(client);
    const validPayload = {
      limitAmount: '5000.00',
      assetCode: 'USDC',
      warningTriggers: [50, 80, 95],
      actionPolicy: 'REQUIRE_APPROVAL' as const,
      label: 'Operations monthly cap',
    };
    post.mockResolvedValueOnce({ data: validPayload });

    const res = await resource.configureThreshold('bud_1', validPayload);
    expect(res).toEqual(validPayload);
    expect(post).toHaveBeenCalledWith('/budgets/bud_1/thresholds', validPayload, undefined);

    post.mockClear();

    await expect(
      resource.configureThreshold('bud_1', {
        ...validPayload,
        limitAmount: '-100',
      }),
    ).rejects.toThrowError(ValidationError);

    await expect(
      resource.configureThreshold('bud_1', {
        ...validPayload,
        assetCode: 'INVALID_CODE_123',
      }),
    ).rejects.toThrowError(ValidationError);

    await expect(
      resource.configureThreshold('bud_1', {
        ...validPayload,
        warningTriggers: [],
      }),
    ).rejects.toThrowError(ValidationError);

    expect(post).not.toHaveBeenCalled();
  });

  it('parseBudgetThresholdConfigDto and isValidBudgetThresholdConfigDto handle valid and invalid DTOs', () => {
    const valid = {
      limitAmount: '1000',
      assetCode: 'XLM',
      warningTriggers: [75, 90],
      actionPolicy: 'BLOCK',
    };

    expect(isValidBudgetThresholdConfigDto(valid)).toBe(true);
    expect(parseBudgetThresholdConfigDto(valid)).toEqual(valid);

    expect(isValidBudgetThresholdConfigDto({ ...valid, limitAmount: -1 })).toBe(false);
    expect(isValidBudgetThresholdConfigDto({ ...valid, assetCode: 'BAD!' })).toBe(false);
    expect(() => parseBudgetThresholdConfigDto({ ...valid, assetCode: '' })).toThrowError(
      ValidationError,
    );
  });

  it('rejects duplicate, out-of-range warningTriggers and unknown keys on threshold DTOs', () => {
    const base = {
      limitAmount: '2500',
      assetCode: 'USDC',
      warningTriggers: [50, 80],
      actionPolicy: 'NOTIFY' as const,
    };

    expect(isValidBudgetThresholdConfigDto({ ...base, warningTriggers: [50, 50] })).toBe(false);
    expect(isValidBudgetThresholdConfigDto({ ...base, warningTriggers: [0, 80] })).toBe(false);
    expect(isValidBudgetThresholdConfigDto({ ...base, warningTriggers: [80, 101] })).toBe(false);
    expect(isValidBudgetThresholdConfigDto({ ...base, extraField: true })).toBe(false);
    expect(isValidBudgetThresholdConfigDto({ ...base, actionPolicy: 'ALLOW' })).toBe(false);
  });
});
