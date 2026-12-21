import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Astroid } from '@astroid/client';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AstroidProvider, queryKeys, useRevokeBudget } from '../index.js';
import { agentBudgetKeys } from '../hooks/useAgentBudget.js';

function createWrapper(client: Astroid, queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(AstroidProvider, { client, children }),
    );
  };
}

describe('useRevokeBudget', () => {
  it('deletes a budget and invalidates budget and agent-budget caches', async () => {
    const client = new Astroid({ apiKey: 'sk_test_budgets', baseUrl: 'https://api.test' });
    const deleteSpy = vi.spyOn(client.budgets, 'delete').mockResolvedValue(undefined);
    const queryClient = new QueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useRevokeBudget(), {
      wrapper: createWrapper(client, queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync('bud_1');
    });

    expect(deleteSpy).toHaveBeenCalledWith('bud_1');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: queryKeys.budgets.all });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: agentBudgetKeys.root });
  });
});