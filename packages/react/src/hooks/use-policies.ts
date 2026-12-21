import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { queryKeys } from '../query-keys.js';
import { useAstroidClient } from '../hooks.js';
import type { Astroid, PolicyListParams } from '@astroid/client';
import type { Paginated, Policy } from '@astroid/types';
import {
  resolveInvalidationKeys,
  invalidateKeys,
  type MutationInvalidationOptions,
} from './invalidation.js';

/** Optional callbacks and invalidation controls for policy mutation hooks. */
export interface PolicyMutationOptions<TData, TVariables>
  extends MutationInvalidationOptions<TData, TVariables> {
  /** Called after invalidation finishes on a successful mutation. */
  onSuccess?: (data: TData, variables: TVariables) => void | Promise<void>;
  /** Called when the mutation fails. */
  onError?: (error: Error, variables: TVariables) => void | Promise<void>;
}

async function finishPolicyMutation<TData, TVariables>(
  queryClient: ReturnType<typeof useQueryClient>,
  options: PolicyMutationOptions<TData, TVariables> | undefined,
  data: TData,
  variables: TVariables,
  defaultKeys: readonly (readonly unknown[])[],
): Promise<void> {
  if (options?.invalidateOnSuccess !== false) {
    await invalidateKeys(queryClient, defaultKeys);
  }
  await invalidateKeys(
    queryClient,
    resolveInvalidationKeys(options?.invalidateQueries, data, variables),
  );
  await options?.onSuccess?.(data, variables);
}

type CreatePolicyInput = Parameters<Astroid['policies']['create']>[0];
type UpdatePolicyInput = Parameters<Astroid['policies']['update']>[1];

/**
 * Fetch a paginated list of policies.
 *
 * @param params Optional enabled/type/agent/wallet filters.
 */
export function usePolicies(params?: PolicyListParams): UseQueryResult<Paginated<Policy>, Error> {
  const astroid = useAstroidClient();
  return useQuery({
    queryKey: queryKeys.policies.list(params),
    queryFn: () => astroid.policies.list(params),
  });
}

/**
 * Fetch a single policy by id. Disabled until a non-empty id is provided.
 */
export function usePolicy(id: string | undefined): UseQueryResult<Policy, Error> {
  const astroid = useAstroidClient();
  return useQuery({
    queryKey: queryKeys.policies.detail(id ?? ''),
    queryFn: () => astroid.policies.get(id as string),
    enabled: Boolean(id),
  });
}

/** Variables for {@link useUpdatePolicy}. */
export interface UpdatePolicyVariables {
  id: string;
  params: UpdatePolicyInput;
}

/**
 * Create a policy. Invalidates the policy domain on success.
 */
export function useCreatePolicy(
  options?: PolicyMutationOptions<Policy, CreatePolicyInput>,
): UseMutationResult<Policy, Error, CreatePolicyInput> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePolicyInput) => astroid.policies.create(input),
    onSuccess: async (data, variables) => {
      await finishPolicyMutation(queryClient, options, data, variables, [queryKeys.policies.all]);
    },
    onError: async (error, variables) => {
      await options?.onError?.(error, variables);
    },
  });
}

/**
 * Update a policy. Invalidates its detail query and the policy domain.
 */
export function useUpdatePolicy(
  options?: PolicyMutationOptions<Policy, UpdatePolicyVariables>,
): UseMutationResult<Policy, Error, UpdatePolicyVariables> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, params }: UpdatePolicyVariables) => astroid.policies.update(id, params),
    onSuccess: async (data, variables) => {
      await finishPolicyMutation(queryClient, options, data, variables, [
        queryKeys.policies.detail(variables.id),
        queryKeys.policies.all,
      ]);
    },
    onError: async (error, variables) => {
      await options?.onError?.(error, variables);
    },
  });
}

/**
 * Delete a policy. Invalidates its detail query and the policy domain.
 */
export function useDeletePolicy(
  options?: PolicyMutationOptions<void, string>,
): UseMutationResult<void, Error, string> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => astroid.policies.delete(id),
    onSuccess: async (data, variables) => {
      await finishPolicyMutation(queryClient, options, data, variables, [
        queryKeys.policies.detail(variables),
        queryKeys.policies.all,
      ]);
    },
    onError: async (error, variables) => {
      await options?.onError?.(error, variables);
    },
  });
}
