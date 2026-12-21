import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useBudgetAlertSubscriptions } from '../index.js';
import { useBudgetAlerts } from '../hooks/useBudgetAlerts.js';
import { createMockClient, createWrapper } from './test-utils.js';
import type { BudgetAlert, BudgetUtilization, Paginated } from '@astroid/types';

const MOCK_ALERT: BudgetAlert = {
  id: 'alt_123',
  budgetId: 'bud_123',
  organizationId: 'org_123',
  thresholdPercent: 80,
  channel: 'EMAIL',
  target: 'admin@example.com',
  status: 'ACTIVE',
  recurring: true,
  createdAt: '2025-01-01T00:00:00Z',
  updatedAt: '2025-01-01T00:00:00Z',
};

const MOCK_PAGINATED_ALERTS: Paginated<BudgetAlert> = {
  data: [MOCK_ALERT],
  meta: {
    page: 1,
    limit: 25,
    total: 1,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

/** Build a utilization snapshot at the given percent consumed. */
function utilizationAt(percent: number): BudgetUtilization {
  const limit = 1000;
  const spent = (limit * percent) / 100;
  return {
    budgetId: 'bud_123',
    period: 'MONTHLY',
    periodStart: '2025-01-01T00:00:00.000Z',
    periodEnd: '2025-02-01T00:00:00.000Z',
    limit: limit.toFixed(2),
    spent: spent.toFixed(2),
    remaining: (limit - spent).toFixed(2),
    utilization: spent / limit,
    percent,
    state: percent >= 100 ? 'exhausted' : percent >= 80 ? 'warning' : 'healthy',
  };
}

describe('useBudgetAlerts', () => {
  it('fetches budget alerts for a given budgetId', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123'), { wrapper: Wrapper });

    expect(result.current.isLoading).toBe(true);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toEqual(MOCK_PAGINATED_ALERTS);
    expect(client.budgets.listAlerts).toHaveBeenCalledWith('bud_123', undefined);
  });

  it('passes list params through to budgets.listAlerts', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);

    const { Wrapper } = createWrapper(client);
    const params = { limit: 5, cursor: 'cur_1' };
    const { result } = renderHook(() => useBudgetAlerts('bud_123', params), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.budgets.listAlerts).toHaveBeenCalledWith('bud_123', params);
  });

  it('is disabled when budgetId is undefined or empty', () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts(undefined), { wrapper: Wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.budgets.listAlerts).not.toHaveBeenCalled();
  });

  it('is disabled when enabled: false option is passed', () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123', undefined, { enabled: false }), {
      wrapper: Wrapper,
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.budgets.listAlerts).not.toHaveBeenCalled();
  });

  it('handles query errors correctly', async () => {
    const client = createMockClient();
    const mockError = new Error('Failed to fetch budget alerts');
    client.budgets.listAlerts = vi.fn(async () => {
      throw mockError;
    });

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123'), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(result.current.error).toEqual(mockError);
  });

  it('returns utilization ratio and normal threshold status below the warning threshold', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);
    client.budgets.utilization = vi.fn(async () => utilizationAt(45));

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123'), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.utilizationRatio).toBeCloseTo(0.45));

    expect(result.current.thresholdStatus).toBe('normal');
    expect(result.current.refetch).toEqual(expect.any(Function));
  });

  it('reports warning at 90% utilization', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);
    client.budgets.utilization = vi.fn(async () => utilizationAt(90));

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123'), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.thresholdStatus).toBe('warning'));
    expect(result.current.utilizationRatio).toBeCloseTo(0.9);
  });

  it('reports exceeded at 100% utilization', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);
    client.budgets.utilization = vi.fn(async () => utilizationAt(100));

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123'), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.thresholdStatus).toBe('exceeded'));
    expect(result.current.utilizationRatio).toBeCloseTo(1);
  });

  it('refetch refreshes both the alert list and the utilization snapshot', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);
    client.budgets.utilization = vi.fn(async () => utilizationAt(85));

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlerts('bud_123'), { wrapper: Wrapper });

    await waitFor(() => expect(result.current.thresholdStatus).toBe('warning'));
    expect(client.budgets.listAlerts).toHaveBeenCalledTimes(1);
    expect(client.budgets.utilization).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.refetch();
    });

    expect(client.budgets.listAlerts).toHaveBeenCalledTimes(2);
    expect(client.budgets.utilization).toHaveBeenCalledTimes(2);
  });
});

describe('useBudgetAlertSubscriptions', () => {
  it('fetches alert subscriptions through the shared alert hook', async () => {
    const client = createMockClient();
    client.budgets.listAlerts = vi.fn(async () => MOCK_PAGINATED_ALERTS);

    const { Wrapper } = createWrapper(client);
    const { result } = renderHook(() => useBudgetAlertSubscriptions('bud_123'), {
      wrapper: Wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(MOCK_PAGINATED_ALERTS);
    expect(client.budgets.listAlerts).toHaveBeenCalledWith('bud_123', undefined);
    expect(result.current.thresholdStatus).toBe('normal');
  });
});
