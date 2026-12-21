import { useContext } from 'react';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { AstroidClientContext } from './provider.js';
import type { Astroid } from '@astroid/client';
import type {
  PolicySimulationRequest,
  PolicySimulationResult,
} from '@astroid/types';

export {
  useCreateAgent,
  useUpdateAgent,
  useUpdateAgentStatus,
  useUpdateAgentMetadata,
  useArchiveAgent,
  useDeleteAgent,
  type UpdateAgentVariables,
  type UpdateAgentStatusVariables,
  type UpdateAgentMetadataVariables,
} from './hooks/useAgents.js';
export {
  useAgents,
  useAgent,
  type UseAgentsOptions,
  type UseAgentOptions,
} from './hooks/useAgentQueries.js';
export {
  useAgentMutations,
  useCreateAgentMutation,
  useUpdateAgentMutation,
  type UseAgentMutationsResult,
} from './hooks/useAgentMutations.js';
export {
  snapshotAgentCache,
  rollbackAgentCache,
  invalidateAgentQueries,
  type OptimisticCacheEntry,
  type OptimisticAgentContext,
} from './hooks/optimistic-agent.js';
export {
  useWallet,
  useWallets,
  useTransfer,
  useWalletMutation,
  type WalletMutationVariables,
  type WalletMutationResult,
  type TransferVariables,
  type WalletMutationOptions,
  type UseTransferOptions,
  type UseWalletMutationOptions,
} from './hooks/useWallets.js';
export {
  useWalletBalance,
  walletBalanceKeys,
  isStellarPublicKey,
  type UseWalletBalanceOptions,
  type UseWalletBalanceResult,
} from './hooks/useWalletBalance.js';
export {
  useWalletBalances,
  useInvalidateWalletBalances,
  walletBalancesKeys,
  type UseWalletBalancesOptions,
  type UseWalletBalancesResult,
} from './hooks/useWalletBalances.js';
export {
  usePolicyEvaluation,
  policyEvaluationKeys,
  type UsePolicyEvaluationOptions,
} from './hooks/usePolicyEvaluation.js';

/**
 * Retrieve the active {@link Astroid} client instance from the React context.
 *
 * @throws Error if called outside an {@link AstroidProvider}.
 */
export function useAstroid(): Astroid {
  const client = useContext(AstroidClientContext);
  if (!client) {
    throw new Error(
      'useAstroid must be used within an <AstroidProvider>. Wrap your component tree with <AstroidProvider client={client}>.',
    );
  }
  return client;
}

/**
 * Alias for {@link useAstroid} to match naming conventions.
 */
export function useAstroidClient(): Astroid {
  return useAstroid();
}

export { queryKeys, invalidateQueries, type QueryDomain } from './query-keys.js';

/**
 * Mutation hook to simulate a policy against a proposed transaction.
 *
 * Wraps {@link PolicyResource.simulatePolicy} with TanStack Query so components
 * get `isPending`/`isSuccess`/`isError`, the resolved simulation `data`, and the
 * `error` for free. Per-call `onSuccess`/`onError` callbacks can be passed to
 * `mutate` for component-level handling.
 *
 * @returns A TanStack Query mutation over a {@link PolicySimulationRequest}.
 *
 * @example
 * ```tsx
 * const simulate = useSimulatePolicy();
 *
 * simulate.mutate(
 *   { walletId: 'wal_abc', asset: 'USDC', amount: '1500' },
 *   {
 *     onSuccess: (result) =>
 *       result.allowed ? approve() : showViolations(result.violations),
 *     onError: (error) => toast.error(error.message),
 *   },
 * );
 * ```
 */
export function useSimulatePolicy(): UseMutationResult<
  PolicySimulationResult,
  Error,
  PolicySimulationRequest
> {
  const astroid = useAstroidClient();
  return useMutation({
    mutationFn: (params: PolicySimulationRequest) => astroid.policies.simulatePolicy(params),
  });
}
