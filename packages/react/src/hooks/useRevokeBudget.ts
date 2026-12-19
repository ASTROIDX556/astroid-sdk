/** React mutation hook for revoking (deleting) a budget. @module */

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
 * Revoke a budget through the budget resource's delete endpoint.
 *
 * On success, invalidates the budget and agent-budget caches so removed budget
 * data is not retained by active views.
 *
 * @param options Optional TanStack Query mutation callbacks and settings.
 * @returns A mutation accepting the budget ID and resolving when revocation completes.
 */
export function useRevokeBudget(
  options?: RevokeBudgetOptions,
): UseMutationResult<void, Error, string> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();

  return useMutation({
    ...options,
    mutationFn: (budgetId) => astroid.budgets.delete(budgetId),
    onSuccess: async (data, budgetId, context) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all }),
        queryClient.invalidateQueries({ queryKey: agentBudgetKeys.root }),
      ]);
      await options?.onSuccess?.(data, budgetId, context);
    },
  });
}