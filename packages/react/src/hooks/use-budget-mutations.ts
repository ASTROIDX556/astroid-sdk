/** Budget allocation and threshold mutation hooks for @astroid/react. @module */

import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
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
import type {
  Budget,
  BudgetAdjustmentRequest,
  BudgetAdjustmentResponse,
  BudgetAlert,
  UpdateBudgetAlertInput,
  UpdateBudgetInput,
} from '@astroid/types';

/** Variables accepted by {@link useUpdateBudget}. */
export interface UpdateBudgetMutationVariables {
  budgetId: string;
  input: UpdateBudgetInput;
}

/** Variables accepted by {@link useAllocateBudget}. */
export interface AllocateBudgetVariables {
  budgetId: string;
  amount: number | string;
  justification?: string | Record<string, unknown> | BudgetAdjustmentRequest;
}

/** Variables accepted by {@link useUpdateBudgetThreshold}. */
export interface UpdateBudgetThresholdMutationVariables {
  budgetId: string;
  alertId: string;
  input: UpdateBudgetAlertInput;
}

/** Optimistic-cache context returned by {@link useUpdateBudgetThreshold}. */
export interface UpdateBudgetThresholdMutationContext {
  alertKey: readonly unknown[];
  alertKeyData: unknown;
  detailKey: readonly unknown[];
  detailKeyData: unknown;
}

/** Invalidate budget detail, utilization, list, alert and agent allocation caches. */
export async function invalidateBudgetMutations(
  queryClient: QueryClient,
  budgetId?: string,
): Promise<void> {
  const invalidations = [queryClient.invalidateQueries({ queryKey: queryKeys.budgets.all })];
  if (budgetId) {
    invalidations.push(
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.detail(budgetId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.utilization(budgetId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.expenditureAll(budgetId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.budgets.alerts(budgetId) }),
    );
  }
  invalidations.push(queryClient.invalidateQueries({ queryKey: agentBudgetKeys.root }));
  await Promise.all(invalidations);
}

/** Options for {@link useUpdateBudget}. */
export type UpdateBudgetMutationOptions = Omit<
  UseMutationOptions<Budget, Error, UpdateBudgetMutationVariables>,
  'mutationFn'
> &
  MutationInvalidationOptions<Budget, UpdateBudgetMutationVariables>;

/** Options for {@link useAllocateBudget}. */
export type AllocateBudgetMutationOptions = Omit<
  UseMutationOptions<BudgetAdjustmentResponse, Error, AllocateBudgetVariables>,
  'mutationFn'
> &
  MutationInvalidationOptions<BudgetAdjustmentResponse, AllocateBudgetVariables>;

/** Update a budget allocation or configuration field. */
export function useUpdateBudget(
  options?: UpdateBudgetMutationOptions,
): UseMutationResult<Budget, Error, UpdateBudgetMutationVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, input }) => astroid.budgets.update(budgetId, input),
    onSuccess: async (data, variables, context) => {
      if (options?.invalidateOnSuccess !== false) {
        await invalidateBudgetMutations(queryClient, variables.budgetId);
      }
      await invalidateKeys(
        queryClient,
        resolveInvalidationKeys(options?.invalidateQueries, data, variables),
      );
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}

/** Request a dynamic budget allocation adjustment. */
export function useAllocateBudget(
  options?: AllocateBudgetMutationOptions,
): UseMutationResult<BudgetAdjustmentResponse, Error, AllocateBudgetVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, amount, justification }) =>
      astroid.budgets.requestAdjustment(budgetId, amount, justification),
    onSuccess: async (data, variables, context) => {
      if (options?.invalidateOnSuccess !== false) {
        await invalidateBudgetMutations(queryClient, variables.budgetId);
      }
      await invalidateKeys(
        queryClient,
        resolveInvalidationKeys(options?.invalidateQueries, data, variables),
      );
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}

/** Create a budget threshold alert mutation. */
export function useUpdateBudgetThreshold(
  options?: Omit<
    UseMutationOptions<
      BudgetAlert,
      Error,
      UpdateBudgetThresholdMutationVariables,
      UpdateBudgetThresholdMutationContext
    >,
    'mutationFn'
  > &
    MutationInvalidationOptions<
      BudgetAlert,
      UpdateBudgetThresholdMutationVariables
    >,
): UseMutationResult<
  BudgetAlert,
  Error,
  UpdateBudgetThresholdMutationVariables,
  UpdateBudgetThresholdMutationContext
> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, alertId, input }) => astroid.budgets.updateAlert(budgetId, alertId, input),
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.budgets.alerts(variables.budgetId) });
      await queryClient.cancelQueries({ queryKey: queryKeys.budgets.detail(variables.budgetId) });

      const alertKey = queryKeys.budgets.alerts(variables.budgetId);
      const detailKey = queryKeys.budgets.detail(variables.budgetId);
      const alertKeyData = queryClient.getQueryData(alertKey);
      const detailKeyData = queryClient.getQueryData(detailKey);

      queryClient.setQueryData(alertKey, (current: unknown) => {
        if (typeof current !== 'object' || current === null) return current;
        if ('data' in current && Array.isArray(current.data)) {
          return {
            ...current,
            data: current.data.map((alert) =>
              typeof alert === 'object' &&
              alert !== null &&
              'id' in alert &&
              alert.id === variables.alertId
                ? { ...alert, ...variables.input }
                : alert,
            ),
          };
        }
        if ('id' in current && current.id === variables.alertId) {
          return { ...current, ...variables.input };
        }
        return current;
      });
      queryClient.setQueryData(detailKey, (current: unknown) => {
        if (typeof current !== 'object' || current === null) return current;
        if ('thresholdPercent' in variables.input) {
          return { ...current, thresholdPercent: variables.input.thresholdPercent };
        }
        return current;
      });

      const context: UpdateBudgetThresholdMutationContext = {
        alertKey,
        alertKeyData,
        detailKey,
        detailKeyData,
      };
      if (options?.onMutate) await options.onMutate(variables);
      return context;
    },
    onError: async (error, variables, context) => {
      if (context) {
        queryClient.setQueryData(context.alertKey, context.alertKeyData);
        queryClient.setQueryData(context.detailKey, context.detailKeyData);
      }
      if (options?.onError) await options.onError(error, variables, context);
    },
    onSuccess: async (data, variables, context) => {
      if (options?.invalidateOnSuccess !== false) {
        await invalidateBudgetMutations(queryClient, variables.budgetId);
      }
      await invalidateKeys(
        queryClient,
        resolveInvalidationKeys(options?.invalidateQueries, data, variables),
      );
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}
