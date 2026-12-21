export { queryKeys, invalidateQueries, type QueryDomain } from './query-keys.js';
export { AstroidProvider, type AstroidProviderProps } from './provider.js';
export {
  useUpdateBudget as useBudgetMutation,
  useAllocateBudget,
  invalidateBudgetMutations,
  type UpdateBudgetMutationVariables,
  type AllocateBudgetVariables,
  type UpdateBudgetThresholdMutationVariables,
  type UpdateBudgetMutationOptions,
  type AllocateBudgetMutationOptions,
} from './hooks/use-budget-mutations.js';
export {
  resolveInvalidationKeys,
  invalidateKeys,
  runMutationInvalidation,
  type InvalidationKeySource,
  type MutationInvalidationOptions,
} from './hooks/invalidation.js';
export type { AgentMutationOptions } from './hooks/useAgents.js';
export type { PolicyMutationOptions } from './hooks/use-policies.js';
export type { TransactionMutationOptions } from './hooks/use-transactions.js';
export {
  useAstroid,
  useAstroidClient,
  useWallets,
  useWallet,
  useTransfer,
  useWalletMutation,
  useAgents,
  useAgent,
  type UseAgentsOptions,
  type UseAgentOptions,
  useCreateAgent,
  useUpdateAgent,
  useUpdateAgentStatus,
  useUpdateAgentMetadata,
  useArchiveAgent,
  useDeleteAgent,
  useAgentMutations,
  useCreateAgentMutation,
  useUpdateAgentMutation,
  type UseAgentMutationsResult,
  useSimulatePolicy,
  type WalletMutationVariables,
  type WalletMutationResult,
  type TransferVariables,
  type WalletMutationOptions,
  type UseTransferOptions,
  type UseWalletMutationOptions,
  type UpdateAgentVariables,
  type UpdateAgentStatusVariables,
  type UpdateAgentMetadataVariables,
} from './hooks.js';

export {
  snapshotAgentCache,
  rollbackAgentCache,
  invalidateAgentQueries,
  type OptimisticCacheEntry,
  type OptimisticAgentContext,
} from './hooks.js';
export {
  useWalletBalances,
  useInvalidateWalletBalances,
  walletBalancesKeys,
  type UseWalletBalancesOptions,
  type UseWalletBalancesResult,
} from './hooks/useWalletBalances.js';
export { useAgentLogs, agentLogKeys, type UseAgentLogsOptions } from './hooks/useAgentLogs.js';
export {
  useAgentStatus,
  agentStatusKeys,
  type UseAgentStatusOptions,
} from './hooks/useAgentStatus.js';
export {
  useAgentMetrics,
  type UseAgentMetricsOptions,
  type AgentMetricsData,
  type UseAgentMetricsResult,
} from './hooks/useAgentMetrics.js';
export {
  useAgentStream,
  AGENT_STREAM_STATUS_EVENTS,
  type AgentStreamEvent,
  type AgentStreamEventSourceFactory,
  type UseAgentStreamOptions,
  type UseAgentStreamResult,
} from './hooks/useAgentStream.js';
export {
  useInfiniteResource,
  createPaginatedResourceHook,
  type PaginatedResourceConfig,
  type UsePaginatedResourceOptions,
  type UsePaginatedResourceResult,
} from './hooks/usePaginatedResource.js';
export {
  useAgentWalletBalance,
  agentWalletBalanceKeys,
  type UseAgentWalletBalanceOptions,
} from './hooks/useAgentWalletBalance.js';
export {
  useAgentBudget,
  agentBudgetKeys,
  type UseAgentBudgetOptions,
} from './hooks/useAgentBudget.js';
export {
  useBudgets,
  useCreateBudget,
  useUpdateBudget,
  useRevokeBudget,
  useUpdateBudgetMutation,
  type UpdateBudgetVariables,
  type UseUpdateBudgetOptions,
  type CreateBudgetVariables,
  type CreateBudgetResponse,
  type UseCreateBudgetOptions,
  type UseCreateBudgetResult,
} from './hooks/use-budgets.js';
/**
 * Budget query and threshold mutation hooks.
 *
 * @example
 * ```tsx
 * const mutation = useUpdateBudgetThreshold();
 * await mutation.mutateAsync({ budgetId, alertId, input: { thresholdPercent: 90 } });
 * ```
 */
export {
  useBudget,
  useBudgetUtilization,
  useBudgetThreshold,
  useUpdateBudgetThreshold,
  useBudgetExpenditureSummary,
  budgetExpenditureKeys,
  type BudgetThresholdResult,
  type BudgetThresholdStatus,
  type UseBudgetExpenditureSummaryOptions,
  type UseBudgetQueryOptions,
  type UseBudgetThresholdOptions,
  type UseUpdateBudgetThresholdOptions,
} from './hooks/use-budget.js';
export {
  useBudgetAlerts,
  useBudgetAlertSubscriptions,
  useBudgetThresholds,
  budgetAlertKeys,
  type UseBudgetAlertsOptions,
  type UseBudgetAlertsResult,
  type BudgetAlertThresholdStatus,
} from './hooks/useBudgetAlerts.js';
export {
  usePolicies,
  usePolicy,
  useCreatePolicy,
  useUpdatePolicy,
  useDeletePolicy,
  type UpdatePolicyVariables,
} from './hooks/use-policies.js';
export {
  usePolicyEvaluation,
  policyEvaluationKeys,
  type UsePolicyEvaluationOptions,
} from './hooks/usePolicyEvaluation.js';
export { useTransactions, useTransaction, useCreateTransaction } from './hooks/use-transactions.js';
export {
  useWalletBalance,
  walletBalanceKeys,
  isStellarPublicKey,
  type UseWalletBalanceOptions,
  type UseWalletBalanceResult,
} from './hooks/useWalletBalance.js';
export {
  useAgentList,
  type UseAgentListParams,
  type UseAgentListOptions,
  type UseAgentListResult,
  type AgentListPageParam,
} from './hooks/useAgentList.js';
export {
  useAgentAnalytics,
  agentAnalyticsKeys,
  type UseAgentAnalyticsOptions,
  type AgentAnalyticsData,
} from './hooks/useAgentAnalytics.js';
