import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { queryKeys } from '../query-keys.js';
import { useAstroidClient } from '../hooks.js';
import type {
  CreateTransactionInput,
  Paginated,
  Transaction,
  TransactionListParams,
} from '@astroid/types';
import {
  invalidateKeys,
  resolveInvalidationKeys,
  type MutationInvalidationOptions,
} from './invalidation.js';

/** Optional callbacks and invalidation controls for {@link useCreateTransaction}. */
export interface TransactionMutationOptions
  extends MutationInvalidationOptions<Transaction, CreateTransactionInput> {
  /** Called after invalidation finishes on a successful mutation. */
  onSuccess?: (data: Transaction, variables: CreateTransactionInput) => void | Promise<void>;
  /** Called when the mutation fails. */
  onError?: (error: Error, variables: CreateTransactionInput) => void | Promise<void>;
}

/**
 * Fetch a paginated transaction history.
 *
 * @param params Optional status/asset/wallet/agent filters and pagination.
 */
export function useTransactions(
  params?: TransactionListParams,
): UseQueryResult<Paginated<Transaction>, Error> {
  const astroid = useAstroidClient();
  return useQuery({
    queryKey: queryKeys.transactions.list(params),
    queryFn: () => astroid.transactions.list(params),
  });
}

/**
 * Fetch a single transaction by id. Disabled until a non-empty id is provided.
 */
export function useTransaction(id: string | undefined): UseQueryResult<Transaction, Error> {
  const astroid = useAstroidClient();
  return useQuery({
    queryKey: queryKeys.transactions.detail(id ?? ''),
    queryFn: () => astroid.transactions.get(id as string),
    enabled: Boolean(id),
  });
}

/**
 * Create a transaction envelope. Invalidates the transaction domain on success.
 */
export function useCreateTransaction(
  options?: TransactionMutationOptions,
): UseMutationResult<Transaction, Error, CreateTransactionInput> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) => astroid.transactions.create(input),
    onSuccess: async (data, variables) => {
      if (options?.invalidateOnSuccess !== false) {
        await invalidateKeys(queryClient, [queryKeys.transactions.all]);
      }
      await invalidateKeys(
        queryClient,
        resolveInvalidationKeys(options?.invalidateQueries, data, variables),
      );
      await options?.onSuccess?.(data, variables);
    },
    onError: async (error, variables) => {
      await options?.onError?.(error, variables);
    },
  });
}
