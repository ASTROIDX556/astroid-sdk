export { AstroidProvider, type AstroidProviderProps } from './provider.js';
export {
  useAstroid,
  useAstroidClient,
  queryKeys,
  invalidateQueries,
  useWallets,
  useWallet,
  useTransfer,
  useWalletMutation,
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
  useAgents,
  useAgent,
  type UseAgentsOptions,
  type UseAgentOptions,
} from './hooks/useAgentQueries.js';
export {
  useBudgets,
  useCreateBudget,
  useUpdateBudget,
  useRevokeBudget,
  type UpdateBudgetVariables,
  type CreateBudgetVariables,
  type CreateBudgetResponse,
  type UseCreateBudgetOptions,
  type UseCreateBudgetResult,
} from './hooks/use-budgets.js';
export {
  useBudget,
  useBudgetUtilization,
  useBudgetThreshold,
  useBudgetExpenditureSummary,
  budgetExpenditureKeys,
  type BudgetThresholdResult,
  type BudgetThresholdStatus,
  type UseBudgetExpenditureSummaryOptions,
  type UseBudgetQueryOptions,
  type UseBudgetThresholdOptions,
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
  useUpdateBudgetThreshold,
  type UpdateBudgetThresholdMutationVariables,
} from './hooks/use-budget-mutations.js';
export type { UseUpdateBudgetThresholdOptions } from './hooks/use-budget.js';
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
