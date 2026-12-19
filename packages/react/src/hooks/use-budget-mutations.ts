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
  CreateBudgetAlertInput,
  UpdateBudgetInput,
} from '@astroid/types';

/** Variables accepted by {@link useUpdateBudget}. */
export interface UpdateBudgetMutationVariables {
  /** Budget id to update. */
  budgetId: string;
  /** Fields to patch. */
  input: UpdateBudgetInput;
}

/** Variables accepted by {@link useAllocateBudget}. */
export interface AllocateBudgetVariables {
  /** Budget id receiving the allocation adjustment. */
  budgetId: string;
  /** Adjustment amount. */
  amount: number | string;
  /** Human-readable or structured adjustment justification. */
  justification?: string | Record<string, unknown> | BudgetAdjustmentRequest;
}

/** Variables accepted by the threshold-alert mutation. */
export interface CreateBudgetThresholdMutationVariables {
  /** Budget id to configure. */
  budgetId: string;
  /** Alert threshold payload. */
  input: CreateBudgetAlertInput;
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

/** Request a dynamic budget allocation adjustment. */
export function useAllocateBudget(
  options?: Omit<UseMutationOptions<BudgetAdjustmentResponse, Error, AllocateBudgetVariables>, 'mutationFn'>,
): UseMutationResult<BudgetAdjustmentResponse, Error, AllocateBudgetVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, amount, justification }) =>
      astroid.budgets.requestAdjustment(budgetId, amount, justification),
    onSuccess: async (data, variables, context) => {
      await invalidateBudgetMutations(queryClient, variables.budgetId);
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}

/** Create a budget threshold alert mutation. */
export function useUpdateBudgetThreshold(
  options?: Omit<UseMutationOptions<BudgetAlert, Error, CreateBudgetThresholdMutationVariables>, 'mutationFn'>,
): UseMutationResult<BudgetAlert, Error, CreateBudgetThresholdMutationVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: ({ budgetId, input }) => astroid.budgets.createAlert(budgetId, input),
    onSuccess: async (data, variables, context) => {
      await invalidateBudgetMutations(queryClient, variables.budgetId);
      if (options?.onSuccess) await options.onSuccess(data, variables, context);
    },
  });
}
