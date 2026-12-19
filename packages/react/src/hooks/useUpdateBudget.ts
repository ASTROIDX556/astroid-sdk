import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { queryKeys, useAstroidClient } from '../hooks.js';
import { agentBudgetKeys } from './useAgentBudget.js';
import type { Budget, BudgetUtilization, UpdateBudgetInput } from '@astroid/types';

/** Options for {@link useUpdateBudget}. */
export interface UseUpdateBudgetOptions {
  /**
   * Preview a changed `limitAmount` in a cached utilization snapshot while the
   * mutation is pending. A failed mutation restores the previous snapshot.
   * Defaults to `false`.
   */
  optimisticUtilization?: boolean;
}

interface UpdateBudgetContext {
  queryKey: ReturnType<typeof queryKeys.budgets.utilization>;
  previous: BudgetUtilization;
}

/** Variables for the `useUpdateBudget` mutation. */
export interface UpdateBudgetVariables {
  /** The budget to update. */
  id: string;
  /** The fields to patch. */
  params: UpdateBudgetInput;
}

/**
 * Mutation hook to update a budget's limit, period, rollover, or enabled state.
 *
 * On success the budget's detail and utilization queries, plus every cached
 * list, are invalidated so the UI converges on the authoritative state.
 *
 * @param options Optional cache behavior. Set `optimisticUtilization` to
 *   preview limit changes in a cached utilization snapshot before the server
 *   responds; failures roll the snapshot back.
 * @returns A TanStack Query mutation with `mutate({ id, params })`, `isPending`,
 *   `error`, etc.
 *
 * @example
 * ```tsx
 * const updateBudget = useUpdateBudget();
 * updateBudget.mutate({ id: 'bud_abc123', params: { limitAmount: '2500' } });
 * ```
 */
export function useUpdateBudget(
  options: UseUpdateBudgetOptions = {},
): UseMutationResult<Budget, Error, UpdateBudgetVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, params }: UpdateBudgetVariables) => astroid.budgets.update(id, params),
    onMutate: async ({ id, params }): Promise<UpdateBudgetContext | undefined> => {
      if (!options.optimisticUtilization || params.limitAmount === undefined) return undefined;

      const queryKey = queryKeys.budgets.utilization(id);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<BudgetUtilization>(queryKey);
      if (!previous) return undefined;

      const nextLimit = Number(params.limitAmount);
      const spent = Number(previous.spent);
      if (!Number.isFinite(nextLimit) || nextLimit < 0 || !Number.isFinite(spent)) {
        return undefined;
      }

      const utilization = nextLimit > 0 ? Math.min(1, spent / nextLimit) : spent > 0 ? 1 : 0;
      const percent =
        nextLimit > 0 ? Math.round((spent / nextLimit) * 10_000) / 100 : spent > 0 ? 100 : 0;
      const state =
        percent >= 100 ? 'exhausted' : percent >= 95 ? 'critical' : percent >= 80 ? 'warning' : 'healthy';

      queryClient.setQueryData<BudgetUtilization>(queryKey, {
        ...previous,
        limit: String(params.limitAmount),
        remaining: String(Math.max(0, nextLimit - spent)),
        utilization,
        percent,
        state,
      });
      return { queryKey, previous };
    },
    onError: (_error, _variables, context) => {
      if (context) queryClient.setQueryData(context.queryKey, context.previous);
    },
    onSuccess: async (_data, { id }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets.detail(id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets.utilization(id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all }),
        queryClient.invalidateQueries({ queryKey: agentBudgetKeys.root }),
      ]);
    },
  });
}
