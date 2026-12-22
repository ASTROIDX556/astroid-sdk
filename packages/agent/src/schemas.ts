/**
 * Zod schemas for `@astroid/agent` resource parameters.
 *
 * TypeScript types are erased at runtime, so a payload built from a form, a
 * JSON body, `localStorage` or a query string can still be malformed by the time
 * it reaches a resource method. These schemas validate the wire contract for
 * agent creation, updates and list queries **before** a request is dispatched,
 * and report the exact offending field instead of relying on a server `422`.
 *
 * The create/update schemas are the canonical DTO schemas shared with
 * `@astroid/types`, so the SDK and its consumers agree on one definition. The
 * query schema validates the filters accepted by `agents.list()` /
 * `agents.iterate()`. Parsing helpers throw {@link AstroidValidationError}, the
 * same typed error the resource methods already use, with the invalid field in
 * `details.field`.
 *
 * @module
 */

import {
  AGENT_ROLE_VALUES,
  AGENT_STATUS_VALUES,
  AGENT_LIFECYCLE_EVENT_TYPE_VALUES,
  AgentInitialBudgetSchema,
  AgentMetadataSchema,
  AgentRoleSchema,
  AgentStatusSchema,
  CreateAgentDtoSchema,
  IsoDateTimeSchema,
  UpdateAgentDtoSchema,
  type AgentLifecycleEventType as AgentLifecycleEventTypeValue,
  type AgentRole,
  type AgentStatus,
  type CreateAgentParams,
  type ListAgentsParams,
  type UpdateAgentParams,
} from '@astroid/types';
import { z } from 'zod';

import { AstroidValidationError } from './errors.js';
import { isValidStellarPublicKey } from './validation.js';

/* -------------------------------------------------------------------------- */
/* Create / update schemas                                                     */
/* -------------------------------------------------------------------------- */

/** Return capability names that appear more than once (ignoring outer space). */
function duplicateCapabilities(capabilities: readonly string[] | undefined): string[] {
  if (!capabilities) return [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const capability of capabilities) {
    const normalized = capability.trim();
    if (seen.has(normalized)) duplicates.add(normalized);
    seen.add(normalized);
  }
  return [...duplicates];
}

/** Report every duplicate capability on the `capabilities` path with its name. */
function addDuplicateCapabilityIssues(
  capabilities: readonly string[] | undefined,
  context: z.RefinementCtx,
): void {
  for (const duplicate of duplicateCapabilities(capabilities)) {
    context.addIssue({
      code: 'custom',
      path: ['capabilities'],
      message: `Duplicate capability "${duplicate}"`,
    });
  }
}

/**
 * Schema for an agent creation payload (`POST /agents`).
 *
 * Alias of {@link CreateAgentDtoSchema} exported from this package so consumers
 * can validate a payload without importing `@astroid/types` directly.
 */
export const CreateAgentParamsSchema: z.ZodType<CreateAgentParams> = CreateAgentDtoSchema.superRefine(
  (params, context) => {
    if ((params.initialBudget.amount.split('.')[1]?.length ?? 0) > 7) {
      context.addIssue({
        code: 'custom',
        path: ['initialBudget', 'amount'],
        message: 'Expected a Stellar amount with at most seven decimal places',
      });
    }
    const stellarAddress = params.metadata?.stellarAddress;
    if (stellarAddress !== undefined && !isValidStellarPublicKey(stellarAddress)) {
      context.addIssue({
        code: 'custom',
        path: ['metadata', 'stellarAddress'],
        message: 'Expected a format-valid Stellar public key',
      });
    }
    addDuplicateCapabilityIssues(params.capabilities, context);
  },
);

/**
 * Schema for an agent update payload (`PATCH /agents/:id`).
 *
 * Alias of {@link UpdateAgentDtoSchema}; at least one updatable field must be
 * present, and an empty patch is rejected before it costs a round trip.
 */
export const UpdateAgentParamsSchema: z.ZodType<UpdateAgentParams> = UpdateAgentDtoSchema.superRefine(
  (params, context) => {
    const stellarAddress = params.metadata?.stellarAddress;
    if (stellarAddress !== undefined && !isValidStellarPublicKey(stellarAddress)) {
      context.addIssue({
        code: 'custom',
        path: ['metadata', 'stellarAddress'],
        message: 'Expected a format-valid Stellar public key',
      });
    }
    addDuplicateCapabilityIssues(params.capabilities, context);
  },
);

/** A non-blank string, trimmed by the caller where relevant. */
const nonBlankString = z.string().refine((value) => value.trim() !== '', {
  message: 'Expected a non-blank string',
});

/** A syntactically valid Stellar public key (`G…`). */
const stellarPublicKeySchema = z.string().refine((value) => isValidStellarPublicKey(value), {
  message: 'Expected a format-valid Stellar public key',
});

/**
 * Schema for an agent configuration payload accepted by
 * `validateAgentConfig()` — creation plus the extra configuration keys
 * (`budget`, `stellarAddress`, `publicKey`, `signerAddress`, `signingKey`,
 * `policies`, `policyIds`) callers may supply before registration.
 *
 * `initialBudget` is required unless the `budget` alias is provided. Capability
 * names must be non-blank and unique, key material is checked for shape, and
 * policy bindings must be non-blank id strings. The schema strips unknown keys
 * (Zod's default object behaviour) so the validated configuration has a stable
 * shape.
 */
export const AgentConfigSchema = z
  .object({
    name: z.string().refine((value) => value.trim() !== '', {
      message: 'Expected "name" to be a non-blank string',
    }),
    capabilities: z
      .array(nonBlankString)
      .min(1, 'At least one agent capability is required'),
    initialBudget: AgentInitialBudgetSchema.optional(),
    budget: AgentInitialBudgetSchema.optional(),
    description: z.string().optional(),
    role: AgentRoleSchema.optional(),
    status: AgentStatusSchema.optional(),
    provider: nonBlankString.optional(),
    model: nonBlankString.optional(),
    primaryWalletId: nonBlankString.optional(),
    stellarAddress: stellarPublicKeySchema.optional(),
    publicKey: stellarPublicKeySchema.optional(),
    signerAddress: stellarPublicKeySchema.optional(),
    signingKey: nonBlankString.optional(),
    metadata: AgentMetadataSchema.optional(),
    policies: z.array(nonBlankString).optional(),
    policyIds: z.array(nonBlankString).optional(),
  })
  .superRefine((config, context) => {
    if (config.initialBudget === undefined && config.budget === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['initialBudget'],
        message: 'Expected "initialBudget" (or its "budget" alias) to be provided',
      });
    }
    addDuplicateCapabilityIssues(config.capabilities, context);
  });

/* -------------------------------------------------------------------------- */
/* Lifecycle event schemas                                                     */
/* -------------------------------------------------------------------------- */

/** Schema for the supported agent lifecycle event names. */
const lifecycleEventTypes: ReadonlySet<string> = new Set(AGENT_LIFECYCLE_EVENT_TYPE_VALUES);
export const AgentLifecycleEventTypeSchema = z
  .string()
  .refine((value): value is AgentLifecycleEventTypeValue => lifecycleEventTypes.has(value), {
    message: 'Expected a supported agent lifecycle event type',
  });

/** Schema for lifecycle event payload metadata. */
export const AgentLifecycleEventPayloadSchema = z.object({
  agentId: z.string().trim().min(1, 'Expected a non-blank agent id'),
  organizationId: z.string().trim().min(1, 'Expected a non-blank organization id'),
  occurredAt: IsoDateTimeSchema,
  details: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Schema for a lifecycle event returned by the agent event endpoints.
 *
 * Payload identity and timestamp fields must match the outer event so callers
 * do not accidentally attribute a valid payload to a different event.
 */
export const AgentLifecycleEventSchema = z
  .object({
    id: z.string().trim().min(1, 'Expected a non-blank event id'),
    type: AgentLifecycleEventTypeSchema,
    agentId: z.string().trim().min(1, 'Expected a non-blank agent id'),
    organizationId: z.string().trim().min(1, 'Expected a non-blank organization id'),
    occurredAt: IsoDateTimeSchema,
    payload: AgentLifecycleEventPayloadSchema,
  })
  .superRefine((event, context) => {
    for (const field of ['agentId', 'organizationId', 'occurredAt'] as const) {
      if (event.payload[field] !== event[field]) {
        context.addIssue({
          code: 'custom',
          path: ['payload', field],
          message: `Expected payload ${field} to match the event`,
        });
      }
    }
  });

/** Schema for event listing filters and pagination. */
export const ListAgentEventsParamsSchema = z
  .object({
    page: z.number().int().min(1).optional(),
    limit: z.number().int().min(1).optional(),
    cursor: nonBlankString.optional(),
    order: z.enum(['asc', 'desc']).optional(),
    eventTypes: z.array(AgentLifecycleEventTypeSchema).optional(),
    from: IsoDateTimeSchema.optional(),
    to: IsoDateTimeSchema.optional(),
  })
  .refine(
    (params) =>
      params.from === undefined ||
      params.to === undefined ||
      Date.parse(params.from) <= Date.parse(params.to),
    { message: '"from" must be before or equal to "to"', path: ['to'] },
  );

/** Schema for event subscription options. */
export const AgentEventSubscriptionOptionsSchema = z.object({
  eventTypes: z.array(AgentLifecycleEventTypeSchema).optional(),
  cursor: nonBlankString.optional(),
  includeHistory: z.boolean().optional(),
});

/** Schema for an agent lifecycle event subscription returned by the API. */
export const AgentEventSubscriptionSchema = z.object({
  id: z.string().trim().min(1, 'Expected a non-blank subscription id'),
  agentId: z.string().trim().min(1, 'Expected a non-blank agent id'),
  organizationId: z.string().trim().min(1, 'Expected a non-blank organization id'),
  eventTypes: z.array(AgentLifecycleEventTypeSchema),
  includeHistory: z.boolean(),
  status: z.enum(['ACTIVE', 'PAUSED']),
  createdAt: IsoDateTimeSchema,
});

/* -------------------------------------------------------------------------- */
/* Query schema                                                                */
/* -------------------------------------------------------------------------- */

/**
 * Schema for the filter and pagination parameters of `agents.list()`.
 *
 * `page` and `limit` are 1-based positive integers, `status`/`role` must be
 * members of their respective enums, and the string filters must not be blank.
 * `cursor` and `page` are mutually exclusive keyset/offset pagination modes;
 * supplying both is rejected because the API cannot honour both at once.
 */
export const AgentQueryParamsSchema: z.ZodType<ListAgentsParams> = z
  .object({
    page: z.number().int().min(1, 'Expected "page" to be a positive integer').optional(),
    limit: z
      .number()
      .int('Expected "limit" to be a positive integer')
      .min(1, 'Expected "limit" to be a positive integer')
      .max(200, 'Expected "limit" to be no greater than 200')
      .optional(),
    cursor: nonBlankString.optional(),
    order: z.enum(['asc', 'desc']).optional(),
    status: z
      .custom<AgentStatus>(
        (value) => typeof value === 'string' && (AGENT_STATUS_VALUES as readonly string[]).includes(value),
        { message: 'Expected a valid agent status' },
      )
      .optional(),
    role: z
      .custom<AgentRole>(
        (value) => typeof value === 'string' && (AGENT_ROLE_VALUES as readonly string[]).includes(value),
        { message: 'Expected a valid agent role' },
      )
      .optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    tag: nonBlankString.optional(),
    search: nonBlankString.optional(),
  })
  .strict()
  .refine((value) => !(value.page !== undefined && value.cursor !== undefined), {
    message: 'Pass either "page" or "cursor", not both',
    path: ['cursor'],
  });

/* -------------------------------------------------------------------------- */
/* Error conversion                                                            */
/* -------------------------------------------------------------------------- */

/** Render a Zod issue path as the field-addressed notation used across the SDK. */
export function formatIssuePath(path: readonly PropertyKey[], fallback = '(root)'): string {
  if (path.length === 0) return fallback;
  let rendered = '';
  for (const segment of path) {
    if (typeof segment === 'number') {
      rendered += `[${segment}]`;
    } else {
      rendered += rendered === '' ? String(segment) : `.${String(segment)}`;
    }
  }
  return rendered || fallback;
}

/**
 * Convert a {@link z.ZodError} into an {@link AstroidValidationError}.
 *
 * The message names the first invalid field and repeats Zod's own explanation,
 * and `details` carries the field path, a stable `expected` code and every
 * issue found so a form can highlight multiple fields at once.
 *
 * @param error   The Zod error to convert.
 * @param action  The operation name used in the message (e.g. `create`).
 * @param input   The original input, for diagnostics when it is not an object.
 */
export function toAstroidValidationError(
  error: z.ZodError,
  action: string,
  input?: unknown,
): AstroidValidationError {
  const issues = error.issues.map((issue) => ({
    field: formatIssuePath(issue.path),
    code: issue.code,
    message: issue.message,
  }));
  const first = issues[0];
  const field = first?.field ?? '(root)';
  const reason = first?.message ?? 'Invalid value';
  const message =
    field === '(root)'
      ? `Agent validation failed (${action}): ${reason}.`
      : `Agent validation failed (${action}): "${field}" ${reason.replace(/^Expected /, 'must be ')}.`;

  return new AstroidValidationError(message, {
    field,
    expected: first?.code ?? 'invalid',
    received: input,
    issues,
  });
}

/* -------------------------------------------------------------------------- */
/* Parsing helpers                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Validate and narrow an agent creation payload with Zod.
 *
 * @param params The untrusted payload.
 * @returns      The validated payload.
 * @throws {AstroidValidationError} With the offending field in `details.field`.
 */
export function parseCreateAgentParams(params: unknown): CreateAgentParams {
  const result = CreateAgentParamsSchema.safeParse(params);
  if (!result.success) {
    throw toAstroidValidationError(result.error, 'create', params);
  }
  return result.data;
}

/**
 * Validate and narrow an agent update payload with Zod.
 *
 * @param params The untrusted payload.
 * @returns      The validated payload.
 * @throws {AstroidValidationError} With the offending field in `details.field`.
 */
export function parseUpdateAgentParams(params: unknown): UpdateAgentParams {
  const result = UpdateAgentParamsSchema.safeParse(params);
  if (!result.success) {
    throw toAstroidValidationError(result.error, 'update', params);
  }
  return result.data;
}

/**
 * Validate agent list/query parameters with Zod.
 *
 * @param params The untrusted query parameters (or `undefined` for defaults).
 * @returns      The validated parameters.
 * @throws {AstroidValidationError} With the offending field in `details.field`.
 */
export function parseAgentQueryParams(params: unknown = {}): ListAgentsParams {
  const result = AgentQueryParamsSchema.safeParse(params ?? {});
  if (!result.success) {
    throw toAstroidValidationError(result.error, 'query', params);
  }
  return result.data;
}

/**
 * Assert that an agent creation payload conforms to {@link CreateAgentParamsSchema}.
 *
 * @throws {AstroidValidationError} When the payload does not match the schema.
 */
export function assertValidCreateAgentSchema(params: unknown): asserts params is CreateAgentParams {
  parseCreateAgentParams(params);
}

/**
 * Assert that an agent update payload conforms to {@link UpdateAgentParamsSchema}.
 *
 * @throws {AstroidValidationError} When the payload does not match the schema.
 */
export function assertValidUpdateAgentSchema(params: unknown): asserts params is UpdateAgentParams {
  parseUpdateAgentParams(params);
}

/**
 * Assert that agent query parameters conform to {@link AgentQueryParamsSchema}.
 *
 * @throws {AstroidValidationError} When any parameter is invalid.
 */
export function assertValidAgentQueryParams(
  params: unknown,
): asserts params is ListAgentsParams | undefined {
  parseAgentQueryParams(params);
}

/** Inferred input type of {@link CreateAgentParamsSchema}. */
export type CreateAgentParamsInput = z.input<typeof CreateAgentParamsSchema>;

/** Inferred type of {@link AgentConfigSchema}. */
export type AgentConfig = z.infer<typeof AgentConfigSchema>;

/** Inferred input type of {@link AgentConfigSchema}. */
export type AgentConfigInput = z.input<typeof AgentConfigSchema>;

/** Inferred input type of {@link UpdateAgentParamsSchema}. */
export type UpdateAgentParamsInput = z.input<typeof UpdateAgentParamsSchema>;

/** Inferred type of {@link AgentQueryParamsSchema}. */
export type AgentQueryParams = z.infer<typeof AgentQueryParamsSchema>;

/** Inferred event type accepted by {@link AgentLifecycleEventTypeSchema}. */
export type AgentLifecycleEventDtoType = z.infer<typeof AgentLifecycleEventTypeSchema>;

/** Inferred payload type from {@link AgentLifecycleEventPayloadSchema}. */
export type AgentLifecycleEventPayloadDto = z.infer<typeof AgentLifecycleEventPayloadSchema>;

/** Inferred event DTO type from {@link AgentLifecycleEventSchema}. */
export type AgentLifecycleEventDto = z.infer<typeof AgentLifecycleEventSchema>;

/** Inferred event-list query type from {@link ListAgentEventsParamsSchema}. */
export type ListAgentEventsParamsInput = z.infer<typeof ListAgentEventsParamsSchema>;

/** Inferred subscription-options type from {@link AgentEventSubscriptionOptionsSchema}. */
export type AgentEventSubscriptionOptionsInput = z.infer<
  typeof AgentEventSubscriptionOptionsSchema
>;

/** Inferred subscription DTO type from {@link AgentEventSubscriptionSchema}. */
export type AgentEventSubscriptionDto = z.infer<typeof AgentEventSubscriptionSchema>;

/**
 * Validate and narrow an agent configuration payload with Zod.
 *
 * @param config The untrusted configuration payload.
 * @returns      The validated configuration.
 * @throws {AstroidValidationError} With the offending field in `details.field`.
 */
export function parseAgentConfig(config: unknown): AgentConfig {
  const result = AgentConfigSchema.safeParse(config);
  if (!result.success) {
    throw toAstroidValidationError(result.error, 'config', config);
  }
  return result.data;
}

/**
 * Validate and narrow an agent event list query.
 *
 * @param params Untrusted list filters.
 * @returns The validated query parameters.
 * @throws {AstroidValidationError} With the offending field in `details.field`.
 */
export function parseListAgentEventsParams(params: unknown): ListAgentEventsParamsInput {
  const result = ListAgentEventsParamsSchema.safeParse(params);
  if (!result.success) throw toAstroidValidationError(result.error, 'event query', params);
  return result.data;
}

/**
 * Validate and narrow event subscription options.
 *
 * @param options Untrusted subscription options.
 * @returns The validated subscription options.
 * @throws {AstroidValidationError} With the offending field in `details.field`.
 */
export function parseAgentEventSubscriptionOptions(
  options: unknown,
): AgentEventSubscriptionOptionsInput {
  const result = AgentEventSubscriptionOptionsSchema.safeParse(options);
  if (!result.success) {
    throw toAstroidValidationError(result.error, 'event subscription', options);
  }
  return result.data;
}
