/** React mutation hook for revoking a budget. @module */

import {
  useMutation,
  useQueryClient,
  type UseMutationOptions,
  type UseMutationResult,
} from '@tanstack/react-query';
import { queryKeys, useAstroidClient } from '../hooks.js';
import { agentBudgetKeys } from './useAgentBudget.js';

/** Options accepted by {@link useRevokeBudget}. */
export type RevokeBudgetOptions = Omit<
  UseMutationOptions<void, Error, string>,
  'mutationFn'
>;

/**
 * Revoke a budget and invalidate budget and agent-budget caches on settlement.
 *
 * @param options Optional TanStack Query mutation callbacks and configuration.
 * @returns A mutation accepting a budget ID and resolving after deletion.
 */
export function useRevokeBudget(
  options?: RevokeBudgetOptions,
): UseMutationResult<void, Error, string> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();

  return useMutation({
    ...options,
    mutationFn: (budgetId) => astroid.budgets.delete(budgetId),
    onSettled: async (_data, _error, budgetId, context) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all }),
        queryClient.invalidateQueries({ queryKey: agentBudgetKeys.root }),
      ]);
      await options?.onSettled?.(_data, _error, budgetId, context);
    },
  });
}
