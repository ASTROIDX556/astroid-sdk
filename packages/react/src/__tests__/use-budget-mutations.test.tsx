/** Unit tests for budget allocation and threshold mutation hooks. */

import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AstroidProvider } from '../provider.js';
import { useAllocateBudget, useUpdateBudget as useBudgetMutation } from '../hooks/use-budget-mutations.js';
import { queryKeys } from '../hooks.js';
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
  it('invalidates budget detail and utilization after update', async () => {
    const updated = { id: 'bud_1', name: 'Updated', limitAmount: '2500' };
    const client = {
      budgets: {
        update: vi.fn(async () => updated),
        requestAdjustment: vi.fn(),
      },
    } as unknown as Astroid;
    const queryClient = new QueryClient();
    const detailKey = queryKeys.budgets.detail('bud_1');
    const utilizationKey = queryKeys.budgets.utilization('bud_1');
    queryClient.setQueryData(detailKey, { id: 'bud_1', name: 'Old' });
    queryClient.setQueryData(utilizationKey, { budgetId: 'bud_1', percent: 40 });

    const { result } = renderHook(() => useBudgetMutation(), {
      wrapper: wrapper(client, queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({ budgetId: 'bud_1', input: { limitAmount: '2500' } });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(utilizationKey)?.isInvalidated).toBe(true);
  });

  it('invalidates the budget domain after allocation adjustment', async () => {
    const adjustment = { id: 'adj_1', budgetId: 'bud_1', amount: '100', status: 'APPROVED' };
    const client = {
      budgets: {
        update: vi.fn(),
        requestAdjustment: vi.fn(async () => adjustment),
      },
    } as unknown as Astroid;
    const queryClient = new QueryClient();
    const budgetAllKey = queryKeys.budgets.all;
    queryClient.setQueryData(budgetAllKey, { data: [] });

    const { result } = renderHook(() => useAllocateBudget(), {
      wrapper: wrapper(client, queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({ budgetId: 'bud_1', amount: '100', justification: 'Scaling operations' });
    });

    expect(queryClient.getQueryState(budgetAllKey)?.isInvalidated).toBe(true);
  });
});
