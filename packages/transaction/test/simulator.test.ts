import { describe, expect, it } from 'vitest';
import {
  parseSimulationFees,
  parseSimulationPolicyViolations,
  parseSimulationResourceUsage,
  parseSimulationResult,
  validateSimulationEnvelope,
} from '../src/simulator.js';

describe('transaction simulation parser', () => {
  it('parses a successful multi-operation-style simulation', () => {
    const parsed = parseSimulationResult({
      success: true,
      status: 'success',
      estimatedFee: '250',
      resourceUsage: {
        cpuInstructions: 1200,
        memoryBytes: 4096,
        readEntries: 3,
        writeEntries: 1,
      },
    });

    expect(parsed.success).toBe(true);
    expect(parsed.status).toBe('success');
    expect(parsed.feeStats.estimatedFee).toBe('250');
    expect(parsed.resourceUsage?.cpuInstructions).toBe(1200);
  });

  it('reports fee warnings for fee-bump-required responses', () => {
    const parsed = parseSimulationFees({
      status: 'fee_bump_required',
      feeBumpSuggestion: {
        required: true,
        suggestedFee: 500,
        reason: 'Inclusion fee is too low',
      },
    });

    expect(parsed.feeWarning).toBe(true);
    expect(parsed.suggestedFee).toBe(500);
  });

  it('blocks policy-violating simulations', () => {
    const result = parseSimulationResult({
      success: false,
      status: 'policy_violation',
      policyEvaluation: {
        allowed: false,
        violations: [{ policyId: 'pol_1', code: 'DAILY_LIMIT', message: 'Daily limit exceeded' }],
      },
    });

    expect(result.blockedByPolicy).toBe(true);
    expect(result.violations).toHaveLength(1);
    expect(parseSimulationPolicyViolations(result.raw)[0]?.blocked).toBe(true);
  });

  it('handles malformed and partial responses without throwing', () => {
    expect(parseSimulationResult(null).status).toBe('malformed');
    expect(parseSimulationResourceUsage({ resources: null })).toBeUndefined();
    expect(validateSimulationEnvelope({ success: 'yes' }).success).toBe(false);
  });
});
