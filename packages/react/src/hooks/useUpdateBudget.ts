import {
  useMutation,
  useQueryClient,
  type QueryKey,
  type UseMutationResult,
} from '@tanstack/react-query';
import { queryKeys } from '../query-keys.js';
import { useAstroidClient } from '../hooks.js';
import { agentBudgetKeys } from './useAgentBudget.js';
import {
  invalidateKeys,
  resolveInvalidationKeys,
  type MutationInvalidationOptions,
} from './invalidation.js';
import type { Budget, BudgetUtilization, UpdateBudgetInput } from '@astroid/types';

/** Variables for the `useUpdateBudget` mutation. */
export interface UpdateBudgetVariables {
  /** The budget to update. */
  id: string;
  /** The fields to patch. */
  params: UpdateBudgetInput;
}

interface UpdateBudgetMutationContext {
  snapshots: Array<[QueryKey, unknown]>;
}

interface DecimalValue {
  units: bigint;
  scale: number;
}

function parseDecimal(value: string): DecimalValue | undefined {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return undefined;
  const fraction = match[2] ?? '';
  return { units: BigInt(`${match[1]}${fraction}`), scale: fraction.length };
}

function subtractDecimal(left: string, right: string): string | undefined {
  const a = parseDecimal(left);
  const b = parseDecimal(right);
  if (!a || !b) return undefined;

  const scale = Math.max(a.scale, b.scale);
  const difference =
    a.units * 10n ** BigInt(scale - a.scale) - b.units * 10n ** BigInt(scale - b.scale);
  const digits = (difference > 0n ? difference : 0n).toString().padStart(scale + 1, '0');
  if (scale === 0) return digits;
  return `${digits.slice(0, -scale)}.${digits.slice(-scale)}`.replace(/\.?0+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function updateBudgetListCache(value: unknown, id: string, params: UpdateBudgetInput): unknown {
  if (!isRecord(value) || !Array.isArray(value['data'])) return value;
  const data = value['data'].map((entry: unknown) => {
    if (!isRecord(entry) || entry['id'] !== id) return entry;
    const updated: Record<string, unknown> = { ...entry, ...params };
    if (params.limitAmount !== undefined && typeof entry['spent'] === 'string') {
      const remaining = subtractDecimal(String(params.limitAmount), entry['spent']);
      if (remaining !== undefined) updated['remaining'] = remaining;
    }
    return updated;
  });
  return { ...value, data };
}

function updateBudgetUtilization(
  current: BudgetUtilization | undefined,
  id: string,
  params: UpdateBudgetInput,
): BudgetUtilization | undefined {
  if (!current || current.budgetId !== id) return current;
  if (params.limitAmount === undefined) return current;

  const limit = String(params.limitAmount);
  const remaining = subtractDecimal(limit, current.spent);
  const numericLimit = Number(limit);
  const numericSpent = Number(current.spent);
  const utilization =
    Number.isFinite(numericLimit) && numericLimit > 0 && Number.isFinite(numericSpent)
      ? numericSpent / numericLimit
      : current.utilization;

  return {
    ...current,
    limit,
    ...(remaining !== undefined ? { remaining } : {}),
    utilization,
    percent: utilization * 100,
  };
}

/**
 * Mutation hook to update a budget's limit, period, rollover, or enabled state.
 *
 * The detail, utilization, and cached budget-list queries are updated
 * optimistically. Failed requests restore their exact previous cache values;
 * settled requests invalidate all affected budget and agent-allocation data.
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
export function useUpdateBudgetMutation(
  options?: MutationInvalidationOptions<Budget, UpdateBudgetVariables>,
): UseMutationResult<Budget, Error, UpdateBudgetVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, params }: UpdateBudgetVariables) => astroid.budgets.update(id, params),
    onMutate: async ({ id, params }): Promise<UpdateBudgetMutationContext> => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: queryKeys.budgets.all }),
        queryClient.cancelQueries({ queryKey: agentBudgetKeys.root }),
      ]);

      const snapshots = [
        ...queryClient.getQueriesData({ queryKey: queryKeys.budgets.all }),
        ...queryClient.getQueriesData({ queryKey: agentBudgetKeys.root }),
      ];

      queryClient.setQueryData<Budget>(queryKeys.budgets.detail(id), (current) => {
        if (!current || current.id !== id) return current;
        const updated: Budget = { ...current };
        if (params.name !== undefined) updated.name = params.name;
        if (params.period !== undefined) updated.period = params.period;
        if (params.rollover !== undefined) updated.rollover = params.rollover;
        if (params.enabled !== undefined) updated.enabled = params.enabled;
        if (params.limitAmount !== undefined) {
          updated.limitAmount = String(params.limitAmount);
          const remaining = subtractDecimal(String(params.limitAmount), current.spent);
          if (remaining !== undefined) updated.remaining = remaining;
        }
        return updated;
      });

      queryClient.setQueryData<BudgetUtilization>(
        queryKeys.budgets.utilization(id),
        (current) => updateBudgetUtilization(current, id, params),
      );

      for (const [key, value] of snapshots) {
        if (key[2] === 'list') {
          queryClient.setQueryData(key, updateBudgetListCache(value, id, params));
        }
      }

      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [key, value] of context?.snapshots ?? []) {
        if (value !== undefined) queryClient.setQueryData(key, value);
      }
    },
    onSettled: async (data, _error, variables) => {
      if (options?.invalidateOnSuccess !== false) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.budgets.detail(variables.id) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.budgets.utilization(variables.id) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all }),
          queryClient.invalidateQueries({ queryKey: agentBudgetKeys.root }),
        ]);
      }
      if (data !== undefined) {
        await invalidateKeys(
          queryClient,
          resolveInvalidationKeys(options?.invalidateQueries, data, variables),
        );
      }
    },
  });
}

/**
 * Options for {@link useUpdateBudget}.
 *
 * Accepts the shared invalidation options. `optimisticUtilization` is kept for
 * callers that opt in explicitly: cached utilization snapshots are always
 * updated optimistically and rolled back when the mutation fails.
 */
export interface UseUpdateBudgetOptions
  extends MutationInvalidationOptions<Budget, UpdateBudgetVariables> {
  /** Preview a changed `limitAmount` in cached utilization while pending. */
  optimisticUtilization?: boolean;
}

/**
 * Backwards-compatible alias for {@link useUpdateBudgetMutation}.
 *
 * @param options Optional invalidation options.
 * @returns The optimistic budget update mutation.
 */
export function useUpdateBudget(
  options?: UseUpdateBudgetOptions,
): UseMutationResult<Budget, Error, UpdateBudgetVariables> {
  return useUpdateBudgetMutation(options);
}
