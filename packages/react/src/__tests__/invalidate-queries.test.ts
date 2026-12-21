/**
 * Tests for the dedicated query-key module and domain invalidation helpers
 * (`@astroid/react/src/query-keys.ts`, issue #698).
 */

import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '../query-keys.js';
import { invalidateQueries } from '../query-keys.js';
import { queryKeys as hooksQueryKeys, invalidateQueries as hooksInvalidateQueries } from '../hooks.js';
import { AGENT_A, AGENT_PAGE } from './test-utils.js';

describe('query-keys module exports', () => {
  it('is re-exported from the package hooks entrypoint', () => {
    expect(hooksQueryKeys).toBe(queryKeys);
    expect(hooksInvalidateQueries).toBe(invalidateQueries);
  });
});

describe('invalidateQueries — domain helpers', () => {
  it('wallet invalidates detail and balance keys', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.wallets.detail('wal_1'), { id: 'wal_1' });
    queryClient.setQueryData(queryKeys.wallets.balance('wal_1'), { balances: [] });

    await invalidateQueries.wallet(queryClient, 'wal_1');

    expect(queryClient.getQueryState(queryKeys.wallets.detail('wal_1'))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.wallets.balance('wal_1'))?.isInvalidated).toBe(true);
  });

  it('budget invalidates detail, utilization, and expenditure keys', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.budgets.detail('bud_1'), { id: 'bud_1' });
    queryClient.setQueryData(queryKeys.budgets.utilization('bud_1'), { percent: 50 });
    queryClient.setQueryData(queryKeys.budgets.expenditureAll('bud_1'), { data: [] });

    await invalidateQueries.budget(queryClient, 'bud_1');

    expect(queryClient.getQueryState(queryKeys.budgets.detail('bud_1'))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.budgets.utilization('bud_1'))?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(queryKeys.budgets.expenditureAll('bud_1'))?.isInvalidated).toBe(
      true,
    );
  });

  it('policy invalidates its detail key', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.policies.detail('pol_1'), { id: 'pol_1' });

    await invalidateQueries.policy(queryClient, 'pol_1');

    expect(queryClient.getQueryState(queryKeys.policies.detail('pol_1'))?.isInvalidated).toBe(true);
  });

  it('transaction invalidates its detail key and transactions list helper invalidates lists', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.transactions.detail('tx_1'), { id: 'tx_1' });
    queryClient.setQueryData(queryKeys.transactions.list({ page: 1 }), { data: [] });

    await invalidateQueries.transaction(queryClient, 'tx_1');
    await invalidateQueries.transactions(queryClient, { page: 1 });

    expect(queryClient.getQueryState(queryKeys.transactions.detail('tx_1'))?.isInvalidated).toBe(
      true,
    );
    expect(
      queryClient.getQueryState(queryKeys.transactions.list({ page: 1 }))?.isInvalidated,
    ).toBe(true);
  });

  it('all invalidation scopes to the requested domain only', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.wallets.list({}), { data: [] });
    queryClient.setQueryData(queryKeys.agents.list({}), AGENT_PAGE);
    queryClient.setQueryData(queryKeys.agents.detail(AGENT_A.id), AGENT_A);

    await invalidateQueries.all(queryClient, 'wallets');

    expect(queryClient.getQueryState(queryKeys.wallets.list({}))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(queryKeys.agents.list({}))?.isInvalidated).toBe(false);
  });
});
