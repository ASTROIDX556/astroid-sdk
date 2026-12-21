/**
 * Unit tests for policy dry-run simulation (issue #618).
 *
 * Covers request validation, the offline engine (`dryRunPolicyLocal`), the
 * defensive response parser (`toPolicyDryRunResult`), the transport helper
 * (`dryRunPolicy`) and the `PolicyResource#simulatePolicy` / `#dryRun`
 * entry points — for both allowed and blocked scenarios. No live API is
 * contacted.
 */

import { describe, expect, it, vi } from 'vitest';
import type { AstroidResponse, HttpClient } from '@astroid/core';
import { ValidationError } from '@astroid/errors';

import {
  POLICY_DRY_RUN_PATH,
  PolicyResource,
  dryRunPolicy,
  dryRunPolicyLocal,
  isPolicyDryRunRequest,
  policyRuleId,
  toPolicyDryRunResult,
  validatePolicyDryRunRequest,
  type PolicyDryRunRequest,
  type PolicySimulationHttpClient,
} from '../src/index.js';

const TREASURY = 'GBTYP6STUV6PLZX2WOBP2MASVABW72U3NLFUP7T5C5K5EIKQ6T7C6XUI';
const STRANGER = 'GDQNY3PBOJOKYZSRMK2S7LHHGWZIUISD4QORETLMXEWXBI7KFZZMKTL3';

const allowedRequest: PolicyDryRunRequest = {
  rules: [
    { id: 'r_treasury', name: 'treasury-only', allowedRecipients: [TREASURY] },
    { id: 'r_hours', name: 'business-hours', allowedHours: { startHour: 9, endHour: 17 } },
  ],
  transaction: {
    asset: 'USDC',
    amount: '250',
    recipientAddress: TREASURY,
    timestamp: '2026-09-28T12:00:00.000Z',
  },
  agentId: 'agt_1',
};

const blockedRequest: PolicyDryRunRequest = {
  ...allowedRequest,
  transaction: {
    ...allowedRequest.transaction,
    recipientAddress: STRANGER,
    timestamp: '2026-09-28T22:00:00.000Z',
  },
};

/** A mock transport whose `post` resolves with the given body. */
function mockClient(
  data: unknown,
): PolicySimulationHttpClient & { post: ReturnType<typeof vi.fn> } {
  const post = vi.fn(
    async (): Promise<AstroidResponse<unknown>> =>
      ({ data, status: 200, headers: {} }) as unknown as AstroidResponse<unknown>,
  );
  return { post } as PolicySimulationHttpClient & { post: ReturnType<typeof vi.fn> };
}

describe('validatePolicyDryRunRequest', () => {
  it('accepts a well-formed request and keeps rule ids', () => {
    const parsed = validatePolicyDryRunRequest(allowedRequest);
    expect(parsed.rules.map((r) => r.id)).toEqual(['r_treasury', 'r_hours']);
    expect(parsed.transaction.asset).toBe('USDC');
  });

  it('rejects an empty rule set', () => {
    expect(() => validatePolicyDryRunRequest({ ...allowedRequest, rules: [] })).toThrow(
      ValidationError,
    );
  });

  it('rejects duplicate rule identifiers', () => {
    const request = {
      ...allowedRequest,
      rules: [
        { id: 'dup', name: 'a' },
        { id: 'dup', name: 'b' },
      ],
    };
    expect(() => validatePolicyDryRunRequest(request)).toThrow(/PolicyDryRunRequest/);
  });

  it('rejects a negative or non-numeric amount and a blank asset', () => {
    for (const transaction of [
      { asset: 'USDC', amount: '-1' },
      { asset: 'USDC', amount: 'abc' },
      { asset: ' ', amount: '1' },
    ]) {
      expect(() => validatePolicyDryRunRequest({ ...allowedRequest, transaction })).toThrow(
        ValidationError,
      );
    }
  });

  it('rejects a rule without a name', () => {
    expect(() => validatePolicyDryRunRequest({ ...allowedRequest, rules: [{ id: 'x' }] })).toThrow(
      ValidationError,
    );
  });
});

describe('isPolicyDryRunRequest / policyRuleId', () => {
  it('recognises the dry-run shape only', () => {
    expect(isPolicyDryRunRequest(allowedRequest)).toBe(true);
    expect(isPolicyDryRunRequest({ asset: 'USDC', amount: '1' })).toBe(false);
    expect(isPolicyDryRunRequest({ name: 'rule' })).toBe(false);
    expect(isPolicyDryRunRequest(null)).toBe(false);
  });

  it('falls back to the rule name when no id is given', () => {
    expect(policyRuleId({ id: 'r_1', name: 'one' })).toBe('r_1');
    expect(policyRuleId({ name: 'one' })).toBe('one');
  });
});

describe('dryRunPolicyLocal', () => {
  it('permits a transaction that satisfies every rule', () => {
    const result = dryRunPolicyLocal(allowedRequest);
    expect(result).toMatchObject({
      dryRun: true,
      allowed: true,
      blocked: false,
      decision: 'ALLOWED',
      matchedRuleIds: ['r_treasury', 'r_hours'],
      blockingRuleIds: [],
    });
    expect(result.rules.every((r) => r.allowed)).toBe(true);
  });

  it('blocks a transaction and names the blocking rules', () => {
    const result = dryRunPolicyLocal(blockedRequest);
    expect(result.allowed).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.decision).toBe('DENIED');
    expect(result.blockingRuleIds).toEqual(['r_treasury', 'r_hours']);
    expect(result.explanation).toContain('r_treasury');
    const treasury = result.rules.find((r) => r.ruleId === 'r_treasury');
    expect(treasury?.checks.some((c) => !c.success && c.check === 'address')).toBe(true);
  });

  it('ignores disabled rules', () => {
    const result = dryRunPolicyLocal({
      ...blockedRequest,
      rules: [
        { id: 'r_treasury', name: 'treasury-only', allowedRecipients: [TREASURY], enabled: false },
      ],
    });
    expect(result.allowed).toBe(true);
    expect(result.matchedRuleIds).toEqual([]);
    expect(result.rules[0]?.matched).toBe(false);
  });

  it('throws on a malformed request', () => {
    expect(() =>
      dryRunPolicyLocal({ rules: [], transaction: { asset: 'USDC', amount: 1 } }),
    ).toThrow(ValidationError);
  });
});

describe('toPolicyDryRunResult', () => {
  it('parses a canonical allowed response', () => {
    const result = toPolicyDryRunResult(
      { allowed: true, matchedRuleIds: ['r_treasury', 'r_hours'], blockingRuleIds: [] },
      allowedRequest,
    );
    expect(result.allowed).toBe(true);
    expect(result.matchedRuleIds).toEqual(['r_treasury', 'r_hours']);
    expect(result.explanation).toMatch(/permitted/);
  });

  it('parses a blocked response with per-rule detail', () => {
    const result = toPolicyDryRunResult(
      {
        blocked: true,
        rules: [
          {
            ruleId: 'r_treasury',
            ruleName: 'treasury-only',
            allowed: false,
            checks: [{ rule: 'treasury-only', check: 'address', success: false, message: 'nope' }],
          },
          { ruleId: 'r_hours', ruleName: 'business-hours', allowed: true, checks: [] },
        ],
      },
      blockedRequest,
    );
    expect(result.allowed).toBe(false);
    expect(result.blockingRuleIds).toEqual(['r_treasury']);
    expect(result.matchedRuleIds).toEqual(['r_treasury', 'r_hours']);
    expect(result.rules[0]?.checks[0]).toEqual({
      rule: 'treasury-only',
      check: 'address',
      success: false,
      explanation: 'nope',
    });
  });

  it('fails closed when a blocking rule is reported alongside allowed: true', () => {
    const result = toPolicyDryRunResult(
      { allowed: true, blockingRuleIds: ['r_treasury'] },
      blockedRequest,
    );
    expect(result.allowed).toBe(false);
    expect(result.decision).toBe('DENIED');
  });

  it('rejects responses without a decision', () => {
    for (const raw of [null, 'ok', {}, { explanation: 'hmm' }]) {
      expect(() => toPolicyDryRunResult(raw, allowedRequest)).toThrow(ValidationError);
    }
  });
});

describe('dryRunPolicy (transport)', () => {
  it('posts the validated request to the dry-run endpoint', async () => {
    const client = mockClient({ allowed: true, matchedRuleIds: ['r_treasury', 'r_hours'] });
    const signal = new AbortController().signal;
    const result = await dryRunPolicy(client, allowedRequest, { signal });

    expect(client.post).toHaveBeenCalledTimes(1);
    const [path, body, options] = client.post.mock.calls[0] as [
      string,
      PolicyDryRunRequest,
      unknown,
    ];
    expect(path).toBe(POLICY_DRY_RUN_PATH);
    expect(body.rules[0]?.id).toBe('r_treasury');
    expect(options).toEqual({ signal });
    expect(result.allowed).toBe(true);
  });

  it('never hits the network for a malformed request', async () => {
    const client = mockClient({ allowed: true });
    await expect(
      dryRunPolicy(client, { rules: [], transaction: { asset: 'USDC', amount: '1' } }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(client.post).not.toHaveBeenCalled();
  });
});

describe('PolicyResource dry-run entry points', () => {
  function resource(data: unknown): { policies: PolicyResource; post: ReturnType<typeof vi.fn> } {
    const client = mockClient(data);
    const policies = new PolicyResource(client as unknown as HttpClient);
    return { policies, post: client.post };
  }

  it('simulatePolicy({ rules, transaction }) returns an allowed dry-run result', async () => {
    const { policies, post } = resource({
      allowed: true,
      matchedRuleIds: ['r_treasury', 'r_hours'],
    });
    const result = await policies.simulatePolicy(allowedRequest);
    expect(post.mock.calls[0]?.[0]).toBe(POLICY_DRY_RUN_PATH);
    expect(result.allowed).toBe(true);
    expect(result.matchedRuleIds).toEqual(['r_treasury', 'r_hours']);
  });

  it('dryRun returns a blocked result with the blocking rule ids', async () => {
    const { policies } = resource({
      allowed: false,
      matchedRuleIds: ['r_treasury', 'r_hours'],
      blockingRuleIds: ['r_treasury'],
    });
    const result = await policies.dryRun(blockedRequest);
    expect(result.blocked).toBe(true);
    expect(result.blockingRuleIds).toEqual(['r_treasury']);
  });
});
