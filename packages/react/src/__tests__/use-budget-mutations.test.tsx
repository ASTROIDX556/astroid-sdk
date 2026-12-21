/** Unit tests for dedicated budget mutation hooks. */

import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AstroidProvider } from '../provider.js';
import {
  useAllocateBudget,
  useUpdateBudget,
  useUpdateBudgetThreshold,
} from '../hooks/use-budget-mutations.js';
import { queryKeys } from '../hooks.js';
import { useBudgetThresholds, budgetAlertKeys } from '../index.js';
import type { Astroid } from '@astroid/client';

function wrapper(client: Astroid, queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AstroidProvider client={client}>{children}</AstroidProvider>
      </QueryClientProvider>
    );
  };
}

describe('budget mutation hooks', () => {
  it('invalidates detail and utilization after update', async () => {
    const client = {
      budgets: {
        update: vi.fn(async () => ({ id: 'bud_1', limitAmount: '2500' })),
        requestAdjustment: vi.fn(),
      },
    } as unknown as Astroid;
    const queryClient = new QueryClient();
    const detailKey = queryKeys.budgets.detail('bud_1');
    const utilizationKey = queryKeys.budgets.utilization('bud_1');
    queryClient.setQueryData(detailKey, { id: 'bud_1' });
    queryClient.setQueryData(utilizationKey, { budgetId: 'bud_1', percent: 40 });

    const { result } = renderHook(() => useUpdateBudget(), { wrapper: wrapper(client, queryClient) });
    await act(async () => {
      await result.current.mutateAsync({ budgetId: 'bud_1', input: { limitAmount: '2500' } });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(utilizationKey)?.isInvalidated).toBe(true);
  });

  it('invalidates budget domain after allocation adjustment', async () => {
    const client = {
      budgets: {
        update: vi.fn(),
        requestAdjustment: vi.fn(async () => ({ id: 'adj_1', budgetId: 'bud_1', status: 'APPROVED' })),
      },
    } as unknown as Astroid;
    const queryClient = new QueryClient();
    const allKey = queryKeys.budgets.all;
    queryClient.setQueryData(allKey, { data: [] });

    const { result } = renderHook(() => useAllocateBudget(), { wrapper: wrapper(client, queryClient) });
    await act(async () => {
      await result.current.mutateAsync({ budgetId: 'bud_1', amount: '100' });
    });

    expect(queryClient.getQueryState(allKey)?.isInvalidated).toBe(true);
  });

  it('fetches threshold alerts under the budget alert query key', async () => {
    const alertPage = { data: [], meta: { total: 0, page: 1, limit: 20 } };
    const client = {
      budgets: {
        listAlerts: vi.fn(async () => alertPage),
        updateAlert: vi.fn(),
      },
    } as unknown as Astroid;
    const queryClient = new QueryClient();
    const { result } = renderHook(() => useBudgetThresholds('bud_1'), {
      wrapper: wrapper(client, queryClient),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(alertPage);
    expect(client.budgets.listAlerts).toHaveBeenCalledWith('bud_1', undefined);
    expect(queryClient.getQueryData(budgetAlertKeys.list('bud_1'))).toEqual(alertPage);
  });

  it('updates a threshold and invalidates its alert cache after success', async () => {
    const alert = { id: 'al_1', budgetId: 'bud_1', thresholdPercent: 90 };
    const client = {
      budgets: {
        updateAlert: vi.fn(async () => alert),
      },
    } as unknown as Astroid;
    const queryClient = new QueryClient();
    const alertKey = queryKeys.budgets.alerts('bud_1');
    queryClient.setQueryData(alertKey, { data: [] });
    const { result } = renderHook(() => useUpdateBudgetThreshold(), {
      wrapper: wrapper(client, queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        budgetId: 'bud_1',
        alertId: 'al_1',
        input: { thresholdPercent: 90 },
      });
    });

    expect(client.budgets.updateAlert).toHaveBeenCalledWith('bud_1', 'al_1', {
      thresholdPercent: 90,
    });
    expect(queryClient.getQueryState(alertKey)?.isInvalidated).toBe(true);
  });
});
