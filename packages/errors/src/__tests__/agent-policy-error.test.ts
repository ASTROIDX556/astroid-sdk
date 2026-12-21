/**
 * Issue #600 — specialized error classes and response mapping.
 *
 * Pins the agent-scoped `AgentPolicyError`, its place in the class hierarchy,
 * and that every mapping entrypoint (envelope code, flat body, raw response,
 * `fromApiError`) resolves agent policy rejections to it while the existing
 * `ValidationError` / `RateLimitError` / `AuthenticationError` mapping keeps
 * working.
 */

import { describe, it, expect } from 'vitest';
import {
  AGENT_POLICY_VIOLATION_CODE,
  AgentPolicyError,
  AstroidError,
  AuthenticationError,
  PolicyViolationError,
  RateLimitError,
  ValidationError,
  createErrorFromResponse,
  errorClassForCode,
  fromApiError,
  isAgentPolicyError,
  isPolicyViolationError,
  mapStatusToError,
  toAstroidError,
} from '../index.js';

describe('AgentPolicyError', () => {
  it('extends PolicyViolationError and AstroidError with an intact prototype chain', () => {
    const err = new AgentPolicyError('Agent spend cap reached', {
      code: AGENT_POLICY_VIOLATION_CODE,
      status: 403,
      details: { agentId: 'agt_1', policyId: 'pol_9', rule: 'daily_cap' },
    });

    expect(err).toBeInstanceOf(AgentPolicyError);
    expect(err).toBeInstanceOf(PolicyViolationError);
    expect(err).toBeInstanceOf(AstroidError);
    expect(err).toBeInstanceOf(Error);
    expect(Object.getPrototypeOf(err)).toBe(AgentPolicyError.prototype);
    expect(err.name).toBe('AgentPolicyError');
    expect(err.status).toBe(403);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('AGENT_POLICY_VIOLATION');
    expect(err.agentId).toBe('agt_1');
    expect(err.policyId).toBe('pol_9');
    expect(err.rule).toBe('daily_cap');
    expect(err.isRetryable).toBe(false);
  });

  it('defaults the code when constructed without options', () => {
    const err = new AgentPolicyError('blocked');
    expect(err.code).toBe(AGENT_POLICY_VIOLATION_CODE);
    expect(err.agentId).toBeUndefined();
  });

  it('ignores a non-string agentId in details', () => {
    const err = new AgentPolicyError('blocked', { code: 'X', details: { agentId: 42 } });
    expect(err.agentId).toBeUndefined();
  });

  it('is matched by both the narrow and the broad guard', () => {
    const err = new AgentPolicyError('blocked');
    expect(isAgentPolicyError(err)).toBe(true);
    expect(isPolicyViolationError(err)).toBe(true);
    expect(isAgentPolicyError(new PolicyViolationError('x', { code: 'POLICY_VIOLATION' }))).toBe(
      false,
    );
    expect(isAgentPolicyError(new Error('x'))).toBe(false);
    expect(isAgentPolicyError({ name: 'AgentPolicyError' })).toBe(false);
  });

  it('serializes agent context through toJSON', () => {
    const json = new AgentPolicyError('blocked', {
      code: AGENT_POLICY_VIOLATION_CODE,
      status: 403,
      details: { agentId: 'agt_1' },
    }).toJSON();
    expect(json).toMatchObject({
      name: 'AgentPolicyError',
      code: 'AGENT_POLICY_VIOLATION',
      status: 403,
      details: { agentId: 'agt_1' },
    });
  });
});

describe('error code parsing', () => {
  it('maps AGENT_POLICY_VIOLATION to AgentPolicyError', () => {
    expect(errorClassForCode(AGENT_POLICY_VIOLATION_CODE)).toBe(AgentPolicyError);
  });

  it('upgrades a generic policy code to AgentPolicyError when details.agentId is present', () => {
    const err = fromApiError(
      { code: 'POLICY_VIOLATION', message: 'Over cap', details: { agentId: 'agt_7' } },
      { status: 422, requestId: 'req_1' },
    );
    expect(err).toBeInstanceOf(AgentPolicyError);
    expect((err as AgentPolicyError).agentId).toBe('agt_7');
    expect(err.requestId).toBe('req_1');
  });

  it('keeps a generic policy code as PolicyViolationError without an agentId', () => {
    const err = fromApiError({ code: 'POLICY_VIOLATION', message: 'Over cap' }, { status: 422 });
    expect(err).toBeInstanceOf(PolicyViolationError);
    expect(err).not.toBeInstanceOf(AgentPolicyError);
  });
});

describe('status matching via mapStatusToError', () => {
  it('maps an enveloped agent policy rejection', () => {
    const err = mapStatusToError(403, undefined, {
      body: {
        error: {
          code: 'AGENT_POLICY_VIOLATION',
          message: 'Capability not granted',
          details: { agentId: 'agt_3', policyId: 'pol_1' },
        },
      },
    });
    expect(err).toBeInstanceOf(AgentPolicyError);
    expect(err.message).toBe('Capability not granted');
    expect(err.status).toBe(403);
    expect((err as AgentPolicyError).policyId).toBe('pol_1');
  });

  it.each([
    [400, ValidationError],
    [422, ValidationError],
    [401, AuthenticationError],
    [429, RateLimitError],
  ] as const)('status %i without a body maps to %s', (status, ErrorClass) => {
    const err = mapStatusToError(status);
    expect(err).toBeInstanceOf(ErrorClass);
    expect(err.status).toBe(status);
  });
});

describe('createErrorFromResponse', () => {
  it('returns AgentPolicyError for an AGENT_POLICY_VIOLATION body on 403', () => {
    const err = createErrorFromResponse({
      status: 403,
      body: { code: 'AGENT_POLICY_VIOLATION', message: 'Blocked', agentId: 'agt_1' },
    });
    expect(err).toBeInstanceOf(AgentPolicyError);
    expect((err as AgentPolicyError).agentId).toBe('agt_1');
  });

  it('returns AgentPolicyError for a POLICY_VIOLATION body that names an agent', () => {
    const err = createErrorFromResponse({
      status: 422,
      body: { code: 'POLICY_VIOLATION', message: 'Blocked', agentId: 'agt_2', policyId: 'p' },
    });
    expect(err).toBeInstanceOf(AgentPolicyError);
  });

  it('still returns PolicyViolationError when no agent is named', () => {
    const err = createErrorFromResponse({
      status: 422,
      body: { code: 'POLICY_VIOLATION', message: 'Blocked' },
    });
    expect(err).toBeInstanceOf(PolicyViolationError);
    expect(err).not.toBeInstanceOf(AgentPolicyError);
  });

  it('keeps a plain 403 as a non-policy error', () => {
    const err = createErrorFromResponse({ status: 403, body: { message: 'nope' } });
    expect(err).not.toBeInstanceOf(PolicyViolationError);
  });
});

describe('toAstroidError', () => {
  it('maps a fetch Response carrying an agent policy envelope', async () => {
    const res = new Response(
      JSON.stringify({
        success: false,
        error: { code: 'AGENT_POLICY_VIOLATION', message: 'Blocked', details: { agentId: 'a1' } },
      }),
      { status: 403, headers: { 'x-request-id': 'req_9' } },
    );
    const err = await toAstroidError(res);
    expect(err).toBeInstanceOf(AgentPolicyError);
    expect(err.requestId).toBe('req_9');
  });
});
