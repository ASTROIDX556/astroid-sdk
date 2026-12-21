export * from './enums.js';
export * from './common.js';
export * from './asset.js';
export * from './entities.js';
export * from './dto.js';
export type {
  PolicyType,
  PolicyConditionType,
  PolicyConditionOperator,
  PolicyConditionTimeWindow,
  PolicyCondition,
  PolicyReasonCode,
  PolicySimulationDecision,
  PolicyViolation,
  PolicySimulationRequest,
  PolicyViolationDetail,
  PolicyRiskFactor,
  PolicyRiskAssessment,
  PolicyBudgetImpact,
  PolicySimulationResult,
  SimulatePolicyRequest,
  PolicyRuleSimulationRequest,
  PolicyRuleSimulationResult,
  PolicyEvaluationRequest,
  PolicyEvaluationOutcome,
  PolicyUpdateSimulationRequest,
  PolicyUpdateSimulationOutcome,
  PolicyUpdateSimulationImpact,
  PolicyUpdateSimulationResult,
  PolicySimulationInput,
  PolicyRuleBreach,
  PolicySimulationEvaluation,
  PolicyAllowedHours,
  TransactionSignature,
  TransactionDetails,
  PolicyRuleCheck,
  PolicyRule,
  PolicySet,
  PolicyRuleEvaluation,
  PolicyEvaluationResult,
} from './policy.js';
export { POLICY_REASON_CODE_VALUES, isPolicyReasonCode, isPolicySimulationDenied } from './policy.js';
export * from './analytics.js';
export * from './agent-events.js';
export * from './webhooks.js';
export * from './budget.js';
export * from './ai.js';
export * from './transaction-simulation.js';
export * from './transaction.js';
export * from './fee-optimization.js';
export * from './schemas.js';
export * from './guards.js';

// Agent resource DTOs and helpers. `AgentEntity`/`Agent`, `AgentStatus` and
// `AgentRole` originate in `./entities.js` and `./enums.js`, so re-export only
// the members `agent.ts` adds to avoid duplicate-export ambiguity.
export {
  type AgentEntity,
  type AgentMetadata,
  type AgentInitialBudget,
  type CreateAgentDto,
  type UpdateAgentDto,
  type CreateAgentParams,
  type UpdateAgentParams,
  type ListAgentsParams,
  type CreateAgentInput,
  type UpdateAgentInput,
  type ListAgentsQuery,
  type AgentTimestamp,
  AGENT_LIFECYCLE_EVENT_TYPE_VALUES,
  type AgentLifecycleEventType,
  type AgentLifecycleEventPayload,
  type AgentLifecycleEvent,
  type ListAgentEventsParams,
  type AgentEventSubscriptionOptions,
  type AgentEventSubscription,
  AGENT_STATUS_VALUES,
  AGENT_ROLE_VALUES,
  isAgentStatus,
  isAgentRole,
  isAgentEntity,
  parseAgentEntity,
  normalizeCreateAgentDto,
  AgentSchema,
  CreateAgentDtoSchema,
  UpdateAgentDtoSchema,
  ListAgentsParamsSchema,
  CreateAgentSchema,
  UpdateAgentSchema,
  ListAgentsSchema,
} from './agent.js';

export type AgentId = string & { readonly __brand: 'AgentId' };
export type WalletId = string & { readonly __brand: 'WalletId' };
export type PolicyId = string & { readonly __brand: 'PolicyId' };
export type BudgetId = string & { readonly __brand: 'BudgetId' };

export function isAgentId(value: unknown): value is AgentId {
  return typeof value === 'string' && /^agt_[a-zA-Z0-9_-]*$/.test(value);
}

export function isWalletId(value: unknown): value is WalletId {
  return typeof value === 'string' && /^w_[a-zA-Z0-9_-]*$/.test(value);
}

export function isPolicyId(value: unknown): value is PolicyId {
  return typeof value === 'string' && /^pol_[a-zA-Z0-9_-]*$/.test(value);
}

export function isBudgetId(value: unknown): value is BudgetId {
  return typeof value === 'string' && /^bdt_[a-zA-Z0-9_-]*$/.test(value);
  return typeof value === 'string' && /^(?:wal_|w_)[a-zA-Z0-9_-]+$/.test(value);
}

export function isPolicyId(value: unknown): value is PolicyId {
  return typeof value === 'string' && /^pol_[a-zA-Z0-9_-]+$/.test(value);
}

export function isBudgetId(value: unknown): value is BudgetId {
  return typeof value === 'string' && /^(?:bud_|bdt_)[a-zA-Z0-9_-]+$/.test(value);
}

export function formatAgentId(id: string): AgentId {
  if (!isAgentId(id)) {
    throw new Error(`Invalid AgentId format: ${id}`);
  }
  return id;
}

export function formatWalletId(id: string): WalletId {
  if (!isWalletId(id)) {
    throw new Error(`Invalid WalletId format: ${id}`);
  }
  return id;
}

export function formatPolicyId(id: string): PolicyId {
  if (!isPolicyId(id)) {
    throw new Error(`Invalid PolicyId format: ${id}`);
  }
  return id;
}

export function formatBudgetId(id: string): BudgetId {
  if (!isBudgetId(id)) {
    throw new Error(`Invalid BudgetId format: ${id}`);
  }
  return id;
}
