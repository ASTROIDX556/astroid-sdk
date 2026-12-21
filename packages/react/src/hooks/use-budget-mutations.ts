/** Budget allocation and threshold mutation hooks for @astroid/react. @module */

import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
  type UseMutationResult,
} from '@tanstack/react-query';
import { queryKeys, useAstroidClient } from '../hooks.js';
import { agentBudgetKeys } from './useAgentBudget.js';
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

/** Update a budget allocation or configuration field. */
export function useUpdateBudget(
  options?: Omit<UseMutationOptions<Budget, Error, UpdateBudgetMutationVariables>, 'mutationFn'>,
): UseMutationResult<Budget, Error, UpdateBudgetMutationVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, input }) => astroid.budgets.update(budgetId, input),
    onSuccess: async (data, variables, context) => {
      await invalidateBudgetMutations(queryClient, variables.budgetId);
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}

/** Variables for the `useAllocateBudget` mutation. */
export interface AllocateBudgetMutationData {
  /** The budget that was adjusted. */
  budget: Budget;
  /** The adjustment response from the server. */
  adjustment: BudgetAdjustmentResponse;
}

/** Request a dynamic budget allocation adjustment. */
export function useAllocateBudget(
  options?: Omit<
    UseMutationOptions<AllocateBudgetMutationData, Error, AllocateBudgetVariables>,
    'mutationFn'
  >,
): UseMutationResult<AllocateBudgetMutationData, Error, AllocateBudgetVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();

  return useMutation({
    ...options,
    mutationFn: async ({ budgetId, amount, justification }) => {
      const response = await astroid.budgets.requestAdjustment(budgetId, amount, justification);
      return {
        budget: response,
        adjustment: response,
      };
    },
    onSuccess: async (data, variables, context) => {
      await invalidateBudgetMutations(queryClient, variables.budgetId);
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
    onError: (error, variables, context) => {
      if (options?.onError) options.onError(error, variables, context);
    },
  });
}

/** Create a budget threshold alert mutation. */
export function useUpdateBudgetThreshold(
  options?: Omit<UseMutationOptions<BudgetAlert, Error, UpdateBudgetThresholdMutationVariables>, 'mutationFn'>,
): UseMutationResult<BudgetAlert, Error, UpdateBudgetThresholdMutationVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, alertId, input }) => astroid.budgets.updateAlert(budgetId, alertId, input),
    onSuccess: async (data, variables, context) => {
      await invalidateBudgetMutations(queryClient, variables.budgetId);
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}
