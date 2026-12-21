import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import {
  BudgetEventDtoSchema,
  BudgetThresholdActionPolicySchema,
  BudgetThresholdConfigSchema,
  BudgetThresholdSchema,
  BudgetUtilizationWarningSchema,
  parseBudgetEventDto,
  parseBudgetThreshold,
  parseBudgetThresholdConfig,
  parseBudgetUtilizationWarning,
  type BudgetEventDto,
  type BudgetThreshold,
  type BudgetThresholdConfig,
  type BudgetUtilizationWarning,
} from '../budget.js';

const VALID_ADDRESS = `G${'A'.repeat(55)}`;

function validWarning(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    budgetId: 'bud_1',
    thresholdPercent: 80,
    utilization: 0.82,
    percent: 82,
    state: 'warning',
    limit: '1000',
    spent: '820',
    remaining: '180',
    message: 'Budget bud_1 crossed 80% utilization.',
    occurredAt: '2026-08-10T12:00:00.000Z',
    ...overrides,
  };
}

function validEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'evt_1',
    event: 'budget.warning',
    budgetId: 'bud_1',
    thresholdPercent: 80,
    utilization: 0.82,
    percent: 82,
    state: 'warning',
    occurredAt: '2026-08-10T12:00:00.000Z',
    ...overrides,
  };
}

describe('budget Zod schemas', () => {
  describe('BudgetThresholdSchema', () => {
    it('parses a valid threshold object', () => {
      const parsed: BudgetThreshold = BudgetThresholdSchema.parse({
        budgetId: 'bud_1',
        thresholdPercent: 80,
        label: 'Early warning',
        enabled: true,
      });

      expect(parsed.thresholdPercent).toBe(80);
      expect(parsed.label).toBe('Early warning');
    });

    it('rejects missing, out-of-range and negative thresholds', () => {
      expect(BudgetThresholdSchema.safeParse({}).success).toBe(false);
      expect(BudgetThresholdSchema.safeParse({ thresholdPercent: 0 }).success).toBe(false);
      expect(BudgetThresholdSchema.safeParse({ thresholdPercent: -10 }).success).toBe(false);
      expect(BudgetThresholdSchema.safeParse({ thresholdPercent: 101 }).success).toBe(false);
      expect(BudgetThresholdSchema.safeParse({ thresholdPercent: '80' }).success).toBe(false);
    });

    it('rejects unknown keys', () => {
      expect(
        BudgetThresholdSchema.safeParse({ thresholdPercent: 80, threshold: 80 }).success,
      ).toBe(false);
    });

    it('parseBudgetThreshold throws a descriptive ZodError', () => {
      try {
        parseBudgetThreshold({ thresholdPercent: 150 });
        expect.unreachable('expected a ZodError');
      } catch (error) {
        expect(error).toBeInstanceOf(ZodError);
        const issues = (error as ZodError).issues;
        expect(issues[0]?.path).toEqual(['thresholdPercent']);
        expect(issues[0]?.message).toContain('at most 100');
      }
    });

    it('validates optional limitAmount, assetCode, warningTriggers, and actionPolicy on BudgetThresholdSchema', () => {
      const parsed: BudgetThreshold = BudgetThresholdSchema.parse({
        budgetId: 'bud_1',
        thresholdPercent: 80,
        limitAmount: '5000.00',
        assetCode: 'USDC',
        warningTriggers: [50, 80, 95],
        actionPolicy: 'REQUIRE_APPROVAL',
      });

      expect(parsed.limitAmount).toBe('5000.00');
      expect(parsed.assetCode).toBe('USDC');
      expect(parsed.warningTriggers).toEqual([50, 80, 95]);
      expect(parsed.actionPolicy).toBe('REQUIRE_APPROVAL');

      expect(
        BudgetThresholdSchema.safeParse({ thresholdPercent: 80, limitAmount: '-100' }).success,
      ).toBe(false);
      expect(
        BudgetThresholdSchema.safeParse({ thresholdPercent: 80, assetCode: 'BAD_ASSET!' }).success,
      ).toBe(false);
      expect(
        BudgetThresholdSchema.safeParse({ thresholdPercent: 80, actionPolicy: 'UNKNOWN' }).success,
      ).toBe(false);
    });
  });

  describe('BudgetThresholdConfigSchema', () => {
    function validConfig(overrides: Record<string, unknown> = {}): Record<string, unknown> {
      return {
        budgetId: 'bud_1',
        limitAmount: '2500.50',
        assetCode: 'USDC',
        warningTriggers: [50, 80, 95],
        actionPolicy: 'BLOCK',
        label: 'Treasury daily cap',
        enabled: true,
        ...overrides,
      };
    }

    it('parses a valid budget threshold configuration DTO', () => {
      const config: BudgetThresholdConfig = BudgetThresholdConfigSchema.parse(validConfig());
      expect(config.limitAmount).toBe('2500.50');
      expect(config.assetCode).toBe('USDC');
      expect(config.warningTriggers).toEqual([50, 80, 95]);
      expect(config.actionPolicy).toBe('BLOCK');

      const numericLimit = BudgetThresholdConfigSchema.parse(
        validConfig({ limitAmount: 1000, assetCode: 'XLM', actionPolicy: 'PAUSE_AGENT' }),
      );
      expect(numericLimit.limitAmount).toBe(1000);
      expect(BudgetThresholdActionPolicySchema.safeParse('WARN').success).toBe(true);
    });

    it('rejects negative, zero, or malformed budget limits', () => {
      expect(BudgetThresholdConfigSchema.safeParse(validConfig({ limitAmount: -50 })).success).toBe(
        false,
      );
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ limitAmount: '-50.00' })).success,
      ).toBe(false);
      expect(BudgetThresholdConfigSchema.safeParse(validConfig({ limitAmount: 0 })).success).toBe(
        false,
      );
      expect(BudgetThresholdConfigSchema.safeParse(validConfig({ limitAmount: '0' })).success).toBe(
        false,
      );
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ limitAmount: 'abc' })).success,
      ).toBe(false);
    });

    it('rejects invalid Stellar asset code formats', () => {
      expect(BudgetThresholdConfigSchema.safeParse(validConfig({ assetCode: '' })).success).toBe(
        false,
      );
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ assetCode: 'TOOLONGASSETCODE' }))
          .success,
      ).toBe(false);
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ assetCode: 'USD$' })).success,
      ).toBe(false);
    });

    it('rejects missing required fields, duplicate warning triggers, and invalid action policies', () => {
      const { limitAmount: _l, ...withoutLimit } = validConfig();
      expect(BudgetThresholdConfigSchema.safeParse(withoutLimit).success).toBe(false);

      const { assetCode: _a, ...withoutAsset } = validConfig();
      expect(BudgetThresholdConfigSchema.safeParse(withoutAsset).success).toBe(false);

      const { actionPolicy: _p, ...withoutPolicy } = validConfig();
      expect(BudgetThresholdConfigSchema.safeParse(withoutPolicy).success).toBe(false);

      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ warningTriggers: [] })).success,
      ).toBe(false);
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ warningTriggers: [80, 80] })).success,
      ).toBe(false);
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ warningTriggers: [0, 80] })).success,
      ).toBe(false);
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ actionPolicy: 'DESTROY' })).success,
      ).toBe(false);
      expect(
        BudgetThresholdConfigSchema.safeParse(validConfig({ extraField: true })).success,
      ).toBe(false);
    });

    it('parseBudgetThresholdConfig throws a descriptive ZodError', () => {
      expect(() => parseBudgetThresholdConfig(validConfig({ limitAmount: -10 }))).toThrow(ZodError);
    });
  });

  describe('BudgetUtilizationWarningSchema', () => {
    it('parses a valid warning', () => {
      const warning: BudgetUtilizationWarning = BudgetUtilizationWarningSchema.parse(
        validWarning({ agentAddress: VALID_ADDRESS }),
      );

      expect(warning.percent).toBe(82);
      expect(warning.agentAddress).toBe(VALID_ADDRESS);
    });

    it('rejects a warning with missing fields', () => {
      const { message: _message, ...withoutMessage } = validWarning();
      expect(BudgetUtilizationWarningSchema.safeParse(withoutMessage).success).toBe(false);
    });

    it('rejects negative and non-decimal amounts', () => {
      expect(BudgetUtilizationWarningSchema.safeParse(validWarning({ limit: '-1' })).success).toBe(
        false,
      );
      expect(BudgetUtilizationWarningSchema.safeParse(validWarning({ spent: -5 })).success).toBe(
        false,
      );
      expect(
        BudgetUtilizationWarningSchema.safeParse(validWarning({ remaining: '1e3' })).success,
      ).toBe(false);
    });

    it('rejects an invalid Stellar address', () => {
      expect(
        BudgetUtilizationWarningSchema.safeParse(validWarning({ agentAddress: 'not-an-address' }))
          .success,
      ).toBe(false);
    });

    it('parseBudgetUtilizationWarning throws a ZodError with the failing field', () => {
      expect(() => parseBudgetUtilizationWarning(validWarning({ budgetId: '' }))).toThrow(ZodError);
    });
  });

  describe('BudgetEventDtoSchema', () => {
    it('parses a valid event payload', () => {
      const event: BudgetEventDto = BudgetEventDtoSchema.parse(
        validEvent({ agentAddress: VALID_ADDRESS, metadata: { source: 'budget-monitor' } }),
      );

      expect(event.event).toBe('budget.warning');
      expect(event.metadata).toEqual({ source: 'budget-monitor' });
    });

    it('rejects unknown event names', () => {
      expect(BudgetEventDtoSchema.safeParse(validEvent({ event: 'budget.unknown' })).success).toBe(
        false,
      );
    });

    it('rejects missing required fields and invalid Stellar addresses', () => {
      const { id: _id, ...withoutId } = validEvent();
      expect(BudgetEventDtoSchema.safeParse(withoutId).success).toBe(false);
      expect(
        BudgetEventDtoSchema.safeParse(validEvent({ agentAddress: 'G123' })).success,
      ).toBe(false);
    });

    it('rejects negative amounts and malformed timestamps', () => {
      expect(BudgetEventDtoSchema.safeParse(validEvent({ spent: '-10' })).success).toBe(false);
      expect(
        BudgetEventDtoSchema.safeParse(validEvent({ occurredAt: '2026-08-10' })).success,
      ).toBe(false);
    });

    it('parseBudgetEventDto throws a descriptive ZodError', () => {
      expect(() => parseBudgetEventDto(validEvent({ thresholdPercent: 0 }))).toThrow(ZodError);
    });
  });
});
