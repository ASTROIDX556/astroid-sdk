/**
 * Tests for configurable mutation invalidation in `@astroid/react`.
 *
 * Covers the shared invalidation helpers and the `invalidateOnSuccess` /
 * `invalidateQueries` options on mutation hooks.
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { Astroid } from '@astroid/client';
import type { Budget, CreateBudgetInput, Policy, Transaction } from '@astroid/types';
import { useCreatePolicy } from '../hooks/use-policies.js';
import { useCreateTransaction } from '../hooks/use-transactions.js';
import { useCreateAgent } from '../hooks/useAgents.js';
import { useCreateBudget } from '../hooks/useCreateBudget.js';
import { queryKeys } from '../hooks.js';
import {
  invalidateKeys,
  resolveInvalidationKeys,
  runMutationInvalidation,
} from '../hooks/invalidation.js';
import { AGENT_PAGE, createMockClient, createWrapper } from './test-utils.js';

function createClient(): Astroid {
  return new Astroid({ apiKey: 'sk_test', baseUrl: 'https://api.test' });
}

describe('invalidation helpers', () => {
  it('resolves static and function key sources', () => {
    expect(resolveInvalidationKeys(undefined, 'data', 'vars')).toEqual([]);
    expect(resolveInvalidationKeys([['a'], ['b']], 'data', 'vars')).toEqual([['a'], ['b']]);
    expect(
      resolveInvalidationKeys(
        (data: { id: string }, variables: string) => [['item', data.id], ['var', variables]],
        { id: '1' },
        'x',
      ),
    ).toEqual([['item', '1'], ['var', 'x']]);
  });

  it('invalidates only the provided keys', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['a'], 1);
    queryClient.setQueryData(['b'], 2);

    await invalidateKeys(queryClient, [['a']]);

    expect(queryClient.getQueryState(['a'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['b'])?.isInvalidated).toBe(false);
  });

  it('runs default keys and custom keys unless disabled', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['default'], 1);
    queryClient.setQueryData(['custom'], 2);
    queryClient.setQueryData(['extra'], 3);

    await runMutationInvalidation(
      queryClient,
      { invalidateQueries: [['custom']] },
      { id: '1' },
      undefined,
      [['default']],
    );

    expect(queryClient.getQueryState(['default'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['custom'])?.isInvalidated).toBe(true);

    const secondClient = new QueryClient();
    secondClient.setQueryData(['default'], 1);
    secondClient.setQueryData(['custom'], 2);
    await runMutationInvalidation(
      secondClient,
      { invalidateOnSuccess: false, invalidateQueries: () => [['custom']] },
      { id: '1' },
      undefined,
      [['default']],
    );
    expect(secondClient.getQueryState(['default'])?.isInvalidated).toBe(false);
    expect(secondClient.getQueryState(['custom'])?.isInvalidated).toBe(true);
  });
});

describe('mutation hook invalidation options', () => {
  it('useCreatePolicy supports custom keys and onSuccess callback', async () => {
    const client = createClient();
    vi.spyOn(client.policies, 'create').mockResolvedValue({ id: 'pol_1' } as Policy);
    const onSuccess = vi.fn();
    const { queryClient, Wrapper } = createWrapper(client, { gcTime: Infinity });
    queryClient.setQueryData(['custom', 'pol_1'], 1);

    const { result } = renderHook(
      () =>
        useCreatePolicy({
          invalidateOnSuccess: false,
          invalidateQueries: (data) => [['custom', data.id]],
          onSuccess,
        }),
      { wrapper: Wrapper },
    );

    await act(async () => {
      await result.current.mutateAsync({
        name: 'Policy',
        type: 'MAX_AMOUNT',
        configuration: { maxAmount: 1 },
        priority: 1,
        enabled: true,
      } as Parameters<typeof client.policies.create>[0]);
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 'pol_1' }, expect.anything());
    expect(queryClient.getQueryState(['custom', 'pol_1'])?.isInvalidated).toBe(true);
  });

  it('useCreateTransaction respects invalidateOnSuccess: false', async () => {
    const client = createClient();
    vi.spyOn(client.transactions, 'create').mockResolvedValue({ id: 'tx_1' } as Transaction);
    const { queryClient, Wrapper } = createWrapper(client, { gcTime: Infinity });
    queryClient.setQueryData(queryKeys.transactions.list(), { data: [], meta: {} });
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useCreateTransaction({ invalidateOnSuccess: false }), {
      wrapper: Wrapper,
    });

    await act(async () => {
      await result.current.mutateAsync({} as Parameters<typeof client.transactions.create>[0]);
    });

    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it('useCreateAgent supports custom invalidation keys and onSuccess', async () => {
    const client = createMockClient();
    const { queryClient, Wrapper } = createWrapper(client, { gcTime: Infinity });
    queryClient.setQueryData(queryKeys.agents.list(), AGENT_PAGE);
    queryClient.setQueryData(queryKeys.agents.detail('agent_created'), AGENT_PAGE.data[0]);
    const onSuccess = vi.fn();

    const { result } = renderHook(
      () =>
        useCreateAgent({
          invalidateQueries: (data) => [['astroid', 'agents', 'detail', data.id]],
          onSuccess,
        }),
      { wrapper: Wrapper },
    );

    await act(async () => {
      await result.current.mutateAsync({
        name: 'New Agent',
        capabilities: [],
        initialBudget: { currency: 'USD', amount: '100.00' },
      });
    });

    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'agent_created' }),
      expect.anything(),
      expect.anything(),
    );
    await waitFor(() =>
      expect(
        queryClient.getQueryState(['astroid', 'agents', 'detail', 'agent_created'])?.isInvalidated,
      ).toBe(true),
    );
  });

  it('useCreateBudget invalidates custom keys and skips defaults when disabled', async () => {
    const client = createClient();
    vi.spyOn(client.budgets, 'create').mockResolvedValue({
      id: 'bud_1',
      agentId: 'agent_1',
    } as Budget);
    const { queryClient, Wrapper } = createWrapper(client, { gcTime: Infinity });
    queryClient.setQueryData(['custom', 'bud_1'], 1);
    queryClient.setQueryData(queryKeys.budgets.list(), { data: [] });

    const { result } = renderHook(
      () =>
        useCreateBudget({
          invalidateOnSuccess: false,
          invalidateQueries: (data) => [['custom', data.id]],
        }),
      { wrapper: Wrapper },
    );

    await act(async () => {
      await result.current.mutateAsync({ name: 'Ops' } as CreateBudgetInput);
    });

    expect(queryClient.getQueryState(['custom', 'bud_1'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.budgets.list())?.isInvalidated).toBe(false);
  });
});
