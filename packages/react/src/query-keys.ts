/**
 * Structured TanStack Query key factory and cache invalidation helpers.
 *
 * Centralizing every key under `'astroid'` + domain namespace keeps read hooks
 * and mutation hooks in agreement: mutation hooks import these helpers to
 * invalidate exactly the queries a successful write can affect.
 *
 * @module
 */

import type { QueryClient } from '@tanstack/react-query';

/** Resource domains covered by {@link queryKeys} and {@link invalidateQueries}. */
export type QueryDomain = 'wallets' | 'agents' | 'policies' | 'budgets' | 'transactions';

/**
 * Centralized query key factory for TanStack Query caching and invalidation.
 *
 * All keys are prefixed with `'astroid'` and namespaced by resource domain.
 * Keys are stable (`as const`) so TanStack Query's structural equality
 * comparison works correctly for cache lookups and invalidation.
 *
 * @example
 * ```ts
 * // Exact key for a single wallet detail:
 * queryKeys.wallets.detail('wal_abc123')
 * // => ['astroid', 'wallets', 'detail', 'wal_abc123']
 *
 * // Invalidate all wallet queries:
 * queryClient.invalidateQueries({ queryKey: queryKeys.wallets.all });
 *
 * // Invalidate just the wallet list:
 * queryClient.invalidateQueries({ queryKey: queryKeys.wallets.list() });
 * ```
 */
export const queryKeys = {
  wallets: {
    all: ['astroid', 'wallets'] as const,
    list: (params?: object) => ['astroid', 'wallets', 'list', params ?? {}] as const,
    detail: (id: string) => ['astroid', 'wallets', 'detail', id] as const,
    balance: (id: string) => ['astroid', 'wallets', 'detail', id, 'balance'] as const,
  },
  agents: {
    all: ['astroid', 'agents'] as const,
    list: (params?: object) => ['astroid', 'agents', 'list', params ?? {}] as const,
    detail: (id: string) => ['astroid', 'agents', 'detail', id] as const,
  },
  policies: {
    all: ['astroid', 'policies'] as const,
    list: (params?: object) => ['astroid', 'policies', 'list', params ?? {}] as const,
    detail: (id: string) => ['astroid', 'policies', 'detail', id] as const,
    evaluation: (id: string, input?: object) =>
      ['astroid', 'policies', 'evaluation', id, input ?? {}] as const,
  },
  budgets: {
    all: ['astroid', 'budgets'] as const,
    list: (params?: object) => ['astroid', 'budgets', 'list', params ?? {}] as const,
    detail: (id: string) => ['astroid', 'budgets', 'detail', id] as const,
    utilization: (id: string) => ['astroid', 'budgets', 'detail', id, 'utilization'] as const,
    expenditureAll: (id: string) => ['astroid', 'budgets', 'detail', id, 'expenditure'] as const,
    expenditure: (id: string, params?: object) =>
      ['astroid', 'budgets', 'detail', id, 'expenditure', params ?? {}] as const,
    alerts: (budgetId: string, params?: object) =>
      ['astroid', 'budgets', budgetId, 'alerts', params ?? {}] as const,
  },
  transactions: {
    all: ['astroid', 'transactions'] as const,
    list: (params?: object) => ['astroid', 'transactions', 'list', params ?? {}] as const,
    detail: (id: string) => ['astroid', 'transactions', 'detail', id] as const,
  },
} as const;

/**
 * Invalidation helpers for typed cache invalidation by resource domain.
 *
 * These helpers provide a clean API for invalidating queries by resource type
 * or specific entity ID, without requiring callers to know the key structure.
 *
 * @example
 * ```ts
 * // After a mutation, invalidate the agents list:
 * await invalidateQueries.agents(queryClient);
 *
 * // Invalidate a specific agent's detail:
 * await invalidateQueries.agent(queryClient, 'agent_abc123');
 * ```
 */
export const invalidateQueries = {
  /** Invalidate all queries for a specific resource domain. */
  all: (queryClient: QueryClient, domain: QueryDomain) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys[domain].all });
  },
  /** Invalidate the list query for a specific resource domain. */
  wallets: (queryClient: QueryClient, params?: object) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.wallets.list(params) });
  },
  agents: (queryClient: QueryClient, params?: object) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.agents.list(params) });
  },
  policies: (queryClient: QueryClient, params?: object) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.policies.list(params) });
  },
  budgets: (queryClient: QueryClient, params?: object) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.budgets.list(params) });
  },
  /** Invalidate a specific wallet's detail and related queries. */
  wallet: (queryClient: QueryClient, id: string) => {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.wallets.detail(id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.wallets.balance(id) }),
    ]);
  },
  /** Invalidate a specific agent's detail and related queries. */
  agent: (queryClient: QueryClient, id: string) => {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.agents.detail(id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.agents.all }),
    ]);
  },
  /** Invalidate a specific policy's detail. */
  policy: (queryClient: QueryClient, id: string) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.policies.detail(id) });
  },
  /** Invalidate a specific budget's detail and utilization. */
  budget: (queryClient: QueryClient, id: string) => {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.detail(id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.utilization(id) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.expenditureAll(id) }),
    ]);
  },
  /** Invalidate the transaction history list. */
  transactions: (queryClient: QueryClient, params?: object) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.transactions.list(params) });
  },
  /** Invalidate a specific transaction's detail. */
  transaction: (queryClient: QueryClient, id: string) => {
    return queryClient.invalidateQueries({ queryKey: queryKeys.transactions.detail(id) });
  },
};
