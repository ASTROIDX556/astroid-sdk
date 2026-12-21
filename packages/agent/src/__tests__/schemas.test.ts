import { describe, expect, it, vi } from 'vitest';

import { AgentStatus } from '@astroid/types';

import { AstroidValidationError } from '../errors.js';
import { AgentResource } from '../agent.js';
import {
  AgentConfigSchema,
  AgentEventSubscriptionOptionsSchema,
  AgentEventSubscriptionSchema,
  AgentLifecycleEventSchema,
  AgentQueryParamsSchema,
  CreateAgentParamsSchema,
  ListAgentEventsParamsSchema,
  UpdateAgentParamsSchema,
  assertValidAgentQueryParams,
  parseAgentConfig,
  parseAgentEventSubscriptionOptions,
  parseAgentQueryParams,
  parseListAgentEventsParams,
  parseCreateAgentParams,
  parseUpdateAgentParams,
} from '../schemas.js';

const VALID_CREATE = {
  name: 'TradingBot',
  capabilities: ['swap'],
  initialBudget: { currency: 'USDC', amount: '500' },
};

const VALID_STELLAR_ADDRESS = `G${'A'.repeat(55)}`;

/** Narrow a thrown unknown value to the field-addressed validation error. */
function asValidationError(error: unknown): AstroidValidationError {
  expect(error).toBeInstanceOf(AstroidValidationError);
  return error as AstroidValidationError;
}

describe('agent Zod schemas (issue #527)', () => {
  describe('agent lifecycle event schemas (issue #668)', () => {
    const event = {
      id: 'evt_1',
      type: 'agent.created',
      agentId: 'agt_1',
      organizationId: 'org_1',
      occurredAt: '2026-08-29T10:00:00.000Z',
      payload: {
        agentId: 'agt_1',
        organizationId: 'org_1',
        occurredAt: '2026-08-29T10:00:00.000Z',
        details: { source: 'dashboard' },
      },
    };

    it('parses valid lifecycle events and optional payload metadata', () => {
      expect(AgentLifecycleEventSchema.parse(event)).toEqual(event);
      expect(AgentLifecycleEventSchema.safeParse({
        ...event,
        payload: { agentId: 'agt_1', organizationId: 'org_1', occurredAt: event.occurredAt },
      }).success).toBe(true);
    });

    it('rejects invalid event names and mismatched payload identifiers', () => {
      expect(AgentLifecycleEventSchema.safeParse({ ...event, type: 'agent.deleted' }).success).toBe(
        false,
      );
      const mismatch = AgentLifecycleEventSchema.safeParse({
        ...event,
        payload: { ...event.payload, agentId: 'agt_other' },
      });
      expect(mismatch.success).toBe(false);
      if (!mismatch.success) {
        expect(mismatch.error.issues[0]?.path).toEqual(['payload', 'agentId']);
        expect(mismatch.error.issues[0]?.message).toContain('match the event');
      }
    });

    it('validates event query bounds and subscription options', () => {
      expect(ListAgentEventsParamsSchema.safeParse({
        eventTypes: ['agent.created', 'agent.budget_exhausted'],
        from: '2026-08-01T00:00:00.000Z',
        to: '2026-08-02T00:00:00.000Z',
      }).success).toBe(true);
      expect(ListAgentEventsParamsSchema.safeParse({
        from: '2026-08-03T00:00:00.000Z',
        to: '2026-08-02T00:00:00.000Z',
      }).success).toBe(false);
      expect(AgentEventSubscriptionOptionsSchema.safeParse({
        eventTypes: ['agent.suspended'],
        cursor: 'cursor_1',
        includeHistory: true,
      }).success).toBe(true);
      expect(AgentEventSubscriptionSchema.safeParse({
        id: 'sub_1',
        agentId: 'agt_1',
        organizationId: 'org_1',
        eventTypes: ['agent.suspended'],
        includeHistory: true,
        status: 'ACTIVE',
        createdAt: '2026-08-29T10:00:00.000Z',
      }).success).toBe(true);
    });

    it('provides parsed event filters and reports invalid subscription fields', () => {
      expect(parseListAgentEventsParams({ limit: 10 })).toEqual({ limit: 10 });
      expect(() => parseAgentEventSubscriptionOptions({ eventTypes: ['agent.unknown'] })).toThrow(
        /eventTypes/,
      );
    });
  });

  describe('CreateAgentParamsSchema', () => {
    it('accepts a minimal valid creation payload', () => {
      expect(CreateAgentParamsSchema.safeParse(VALID_CREATE).success).toBe(true);
      expect(parseCreateAgentParams(VALID_CREATE)).toEqual(VALID_CREATE);
    });

    it('rejects a blank name and points at the field', () => {
      let caught: unknown;
      try {
        parseCreateAgentParams({ ...VALID_CREATE, name: '  ' });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.message).toMatch(/name/);
      expect(validationError.details?.['field']).toBe('name');
      expect(validationError.code).toBe('ASTROID_VALIDATION_ERROR');
    });

    it('rejects an empty capability list', () => {
      let caught: unknown;
      try {
        parseCreateAgentParams({ ...VALID_CREATE, capabilities: [] });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.message).toMatch(/capabilities/);
      expect(validationError.details?.['field']).toBe('capabilities');
    });

    it('rejects an invalid budget amount at the nested field path', () => {
      let caught: unknown;
      try {
        parseCreateAgentParams({
          ...VALID_CREATE,
          initialBudget: { currency: 'USDC', amount: '-5' },
        });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.details?.['field']).toBe('initialBudget.amount');
    });

    it('rejects a malformed metadata Stellar address', () => {
      let caught: unknown;
      try {
        parseCreateAgentParams({
          ...VALID_CREATE,
          metadata: { stellarAddress: 'GABC' },
        });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.details?.['field']).toBe('metadata.stellarAddress');
    });

    it('rejects unknown top-level and nested initial-budget fields', () => {
      expect(() => parseCreateAgentParams({ ...VALID_CREATE, unexpected: true })).toThrow(
        AstroidValidationError,
      );
      expect(() =>
        parseCreateAgentParams({
          ...VALID_CREATE,
          initialBudget: { ...VALID_CREATE.initialBudget, extra: true },
        }),
      ).toThrow(AstroidValidationError);
    });

    it('rejects Stellar amounts with more than seven fractional digits', () => {
      let caught: unknown;
      try {
        parseCreateAgentParams({
          ...VALID_CREATE,
          initialBudget: { currency: 'USDC', amount: '1.00000001' },
        });
      } catch (error) {
        caught = error;
      }
      expect(asValidationError(caught).details?.['field']).toBe('initialBudget.amount');
    });

    it('rejects duplicate capabilities with a descriptive message', () => {
      expect(CreateAgentParamsSchema.safeParse({
        ...VALID_CREATE,
        capabilities: ['swap', 'swap'],
      }).success).toBe(false);

      let caught: unknown;
      try {
        parseCreateAgentParams({ ...VALID_CREATE, capabilities: ['swap', ' swap '] });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.details?.['field']).toBe('capabilities');
      expect(validationError.message).toMatch(/Duplicate capability "swap"/);
    });
  });

  describe('UpdateAgentParamsSchema', () => {
    it('accepts a single-field update', () => {
      expect(parseUpdateAgentParams({ status: AgentStatus.PAUSED })).toEqual({
        status: AgentStatus.PAUSED,
      });
    });

    it('rejects an empty update payload', () => {
      let caught: unknown;
      try {
        parseUpdateAgentParams({});
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.details?.['field']).toBe('(root)');
      expect(validationError.message).toMatch(/at least one/i);
    });

    it('rejects an invalid status enum value', () => {
      let caught: unknown;
      try {
        parseUpdateAgentParams({ status: 'BOGUS' });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.details?.['field']).toBe('status');
    });

    it('rejects unknown update fields while allowing a valid partial update', () => {
      expect(() => parseUpdateAgentParams({ status: AgentStatus.PAUSED, unknown: true })).toThrow(
        AstroidValidationError,
      );
      expect(parseUpdateAgentParams({ status: AgentStatus.PAUSED })).toEqual({
        status: AgentStatus.PAUSED,
      });
    });

    it('rejects duplicate capabilities on update', () => {
      expect(
        UpdateAgentParamsSchema.safeParse({ capabilities: ['trade', 'trade'] }).success,
      ).toBe(false);
    });

    it('allows primaryWalletId to be detached with null', () => {
      expect(parseUpdateAgentParams({ primaryWalletId: null })).toEqual({
        primaryWalletId: null,
      });
    });
  });

  describe('AgentConfigSchema', () => {
    const validConfig = {
      ...VALID_CREATE,
      role: 'FINANCE',
      status: AgentStatus.ACTIVE,
      stellarAddress: VALID_STELLAR_ADDRESS,
      publicKey: VALID_STELLAR_ADDRESS,
      signerAddress: VALID_STELLAR_ADDRESS,
      signingKey: 'secret-material-placeholder',
      policyIds: ['pol_1', 'pol_2'],
      metadata: { team: 'ops', tags: ['prod'], stellarAddress: VALID_STELLAR_ADDRESS },
    };

    it('accepts a complete configuration payload', () => {
      expect(AgentConfigSchema.safeParse(validConfig).success).toBe(true);
      expect(parseAgentConfig(validConfig)).toEqual(validConfig);
    });

    it('accepts the budget alias in place of initialBudget', () => {
      const parsed = parseAgentConfig({
        ...validConfig,
        initialBudget: undefined,
        budget: validConfig.initialBudget,
      });
      expect(parsed.budget).toEqual(validConfig.initialBudget);
    });

    it('rejects a missing budget', () => {
      let caught: unknown;
      try {
        parseAgentConfig({ ...validConfig, initialBudget: undefined });
      } catch (error) {
        caught = error;
      }
      const validationError = asValidationError(caught);
      expect(validationError.details?.['field']).toBe('initialBudget');
      expect(validationError.message).toMatch(/initialBudget/);
    });

    it('rejects malformed Stellar keys with an actionable field path', () => {
      for (const field of ['stellarAddress', 'publicKey', 'signerAddress'] as const) {
        const result = AgentConfigSchema.safeParse({ ...validConfig, [field]: 'not-a-key' });
        expect(result.success, field).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0]?.path).toEqual([field]);
          expect(result.error.issues[0]?.message).toMatch(/Stellar public key/);
        }
      }
    });

    it('rejects blank signing keys, invalid roles/statuses, and bad policy ids', () => {
      expect(AgentConfigSchema.safeParse({ ...validConfig, signingKey: '  ' }).success).toBe(false);
      expect(AgentConfigSchema.safeParse({ ...validConfig, role: 'BOGUS' }).success).toBe(false);
      expect(AgentConfigSchema.safeParse({ ...validConfig, status: 'BOGUS' }).success).toBe(false);
      expect(
        AgentConfigSchema.safeParse({ ...validConfig, policyIds: ['pol_1', ''] }).success,
      ).toBe(false);
    });

    it('rejects duplicate capabilities in a configuration', () => {
      const result = AgentConfigSchema.safeParse({
        ...validConfig,
        capabilities: ['trade', 'trade'],
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toMatch(/Duplicate capability/);
      }
    });
  });

  describe('AgentQueryParamsSchema', () => {
    it('accepts pagination and filter parameters', () => {
      const parsed = parseAgentQueryParams({
        page: 2,
        limit: 50,
        status: AgentStatus.ACTIVE,
        tag: 'treasury',
        search: 'bot',
      });
      expect(parsed).toEqual({
        page: 2,
        limit: 50,
        status: 'ACTIVE',
        tag: 'treasury',
        search: 'bot',
      });
    });

    it('accepts date filters but rejects unknown query parameters', () => {
      expect(
        parseAgentQueryParams({ from: '2026-01-01T00:00:00Z', to: '2026-01-31T23:59:59Z' }),
      ).toEqual({ from: '2026-01-01T00:00:00Z', to: '2026-01-31T23:59:59Z' });
      expect(() => parseAgentQueryParams({ extra: 'unexpected' })).toThrow(AstroidValidationError);
    });

    it('treats missing parameters as an empty query', () => {
      expect(parseAgentQueryParams(undefined)).toEqual({});
      expect(AgentQueryParamsSchema.safeParse({}).success).toBe(true);
    });

    it('rejects a non-positive page or limit', () => {
      for (const params of [{ page: 0 }, { limit: -1 }, { limit: 1.5 }]) {
        expect(() => parseAgentQueryParams(params)).toThrow(AstroidValidationError);
      }
    });

    it('rejects an unknown status with a field-addressed error', () => {
      let caught: unknown;
      try {
        parseAgentQueryParams({ status: 'SLEEPING' });
      } catch (error) {
        caught = error;
      }
      expect(asValidationError(caught).details?.['field']).toBe('status');
    });

    it('rejects supplying both page and cursor', () => {
      let caught: unknown;
      try {
        parseAgentQueryParams({ page: 1, cursor: 'cur_1' });
      } catch (error) {
        caught = error;
      }
      expect(asValidationError(caught).details?.['field']).toBe('cursor');
    });

    it('exposes an assertion helper', () => {
      expect(() => assertValidAgentQueryParams({ limit: 10 })).not.toThrow();
      expect(() => assertValidAgentQueryParams({ limit: 0 })).toThrow(AstroidValidationError);
    });
  });

  describe('resource integration', () => {
    function createClientMock() {
      return { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() };
    }

    it('rejects out-of-bound list limits before dispatching', async () => {
      const http = createClientMock();
      http.get.mockResolvedValue({ data: { data: [], meta: { page: 1, limit: 1, total: 0, totalPages: 0 } } });
      const resource = new AgentResource(http as never);

      await expect(resource.list({ limit: 0 })).rejects.toBeInstanceOf(AstroidValidationError);
      await expect(resource.list({ limit: 500 })).rejects.toBeInstanceOf(AstroidValidationError);
      await expect(
        resource.list({ limit: 'not-a-number' as never }),
      ).rejects.toBeInstanceOf(AstroidValidationError);
      expect(http.get).not.toHaveBeenCalled();
    });

    it('still validates create payloads before posting', async () => {
      const http = createClientMock();
      const resource = new AgentResource(http as never);

      await expect(
        resource.create({ name: '', capabilities: [], initialBudget: { currency: '', amount: '' } }),
      ).rejects.toBeInstanceOf(AstroidValidationError);
      expect(http.post).not.toHaveBeenCalled();
    });
  });
});
