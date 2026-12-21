/**
 * `@astroid/agent` — agent lifecycle resource methods.
 *
 * The implementation lives in `./agent.js`; this entrypoint re-exports the
 * public surface so both import styles keep working:
 *
 * ```ts
 * import { AgentResource } from '@astroid/agent';
 * import { AgentResource } from '@astroid/agent/dist/agent.js';
 * ```
 *
 * @module
 */

export {
  AgentResource,
  AgentsResource,
  createAgent,
  getAgent,
  listAgents,
  DEFAULT_BATCH_STATUS_CONCURRENCY,
  partitionAgentStatuses,
  type AgentListParams,
  type AgentListOptions,
  type AgentCursorListParams,
  type AgentStatusLookup,
  type BatchAgentStatusOptions,
  type PartitionedAgentStatuses,
} from './agent.js';
export { AstroidValidationError } from './errors.js';
export {
  sanitizeAgentId,
  sanitizeCreateAgentParams,
  sanitizeListAgentsParams,
} from './sanitize.js';
export {
  // CreateAgentDto guards
  validateCreateAgentParams,
  isValidCreateAgentParams,
  validateAgentConfig,
  isValidAgentConfig,
  // UpdateAgentDto guards
  validateUpdateAgentParams,
  isValidUpdateAgentParams,
  // Shared primitive guards
  isValidStellarPublicKey,
  assertValidStellarPublicKey,
  isValidAmountString,
  assertValidAmountString,
  isValidAgentId,
  assertValidAgentId,
  // Metadata guards
  validateAgentMetadata,
  isValidAgentMetadata,
} from './validation.js';
export { AgentClient } from './client.js';
export {
  // Zod schemas for create / update / query params (issue #527)
  CreateAgentParamsSchema,
  UpdateAgentParamsSchema,
  AgentConfigSchema,
  AgentQueryParamsSchema,
  AgentLifecycleEventTypeSchema,
  AgentLifecycleEventPayloadSchema,
  AgentLifecycleEventSchema,
  ListAgentEventsParamsSchema,
  AgentEventSubscriptionOptionsSchema,
  AgentEventSubscriptionSchema,
  parseCreateAgentParams,
  parseUpdateAgentParams,
  parseAgentConfig,
  parseAgentQueryParams,
  parseListAgentEventsParams,
  parseAgentEventSubscriptionOptions,
  assertValidCreateAgentSchema,
  assertValidUpdateAgentSchema,
  assertValidAgentQueryParams,
  formatIssuePath,
  toAstroidValidationError,
  type CreateAgentParamsInput,
  type UpdateAgentParamsInput,
  type AgentConfig,
  type AgentConfigInput,
  type AgentQueryParams,
  type AgentLifecycleEventDtoType,
  type AgentLifecycleEventPayloadDto,
  type AgentLifecycleEventDto,
  type ListAgentEventsParamsInput,
  type AgentEventSubscriptionOptionsInput,
  type AgentEventSubscriptionDto,
} from './schemas.js';
export {
  hasAgentScope,
  validateAgentScopes,
  getMissingScopes,
  hasAnyScope,
  isScopedAgent,
  extractScopes,
  toScopedAgent,
  scopeMatches,
  type Scope,
  type ScopedAgent,
} from './scopes.js';

export type { ListAgentsOptions, AgentFilterStatus, AgentFilterOptions, AgentQuery } from './types.js';
export { serializeAgentQuery, createAgentQueryString } from './query.js';
