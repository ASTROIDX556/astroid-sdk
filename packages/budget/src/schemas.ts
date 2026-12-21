import { z } from 'zod';
import type {
  CreateBudgetInput,
  UpdateBudgetInput,
  SetBudgetThresholdsInput,
} from '@astroid/types';

/**
 * Zod schema for budget creation payloads.
 *
 * @packageDocumentation
 */
export const CreateBudgetInputSchema: z.ZodType<CreateBudgetInput> = z.object({
  name: z.string().trim().min(1),
  limitAmount: z.union([z.number().positive(), z.string().trim().min(1)]),
  currency: z.string().trim().min(1).optional(),
  period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
  parentBudgetId: z.string().trim().min(1).optional(),
  agentId: z.string().trim().min(1).optional(),
  rollover: z.boolean().optional(),
  enabled: z.boolean().optional(),
});

/** Zod-inferred budget creation payload type. */
export type ValidatedCreateBudgetInput = z.infer<typeof CreateBudgetInputSchema>;

/**
 * Zod schema for budget update payloads.
 *
 * @packageDocumentation
 */
export const UpdateBudgetInputSchema: z.ZodType<UpdateBudgetInput> = z
  .object({
    name: z.string().trim().min(1).optional(),
    limitAmount: z.union([z.number().positive(), z.string().trim().min(1)]).optional(),
    period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
    rollover: z.boolean().optional(),
    enabled: z.boolean().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one budget field must be provided',
  });

/** Zod-inferred budget update payload type. */
export type ValidatedUpdateBudgetInput = z.infer<typeof UpdateBudgetInputSchema>;

/**
 * Zod schema for setting budget threshold percentages.
 *
 * @packageDocumentation
 */
export const SetBudgetThresholdsInputSchema: z.ZodType<SetBudgetThresholdsInput> = z
  .object({
    thresholds: z
      .array(z.number().finite().min(0).max(100))
      .min(1)
      .refine(
        (values) => new Set(values).size === values.length,
        'Threshold percentages must be unique',
      ),
  })
  .strict();

/** Zod-inferred threshold configuration payload type. */
export type ValidatedSetBudgetThresholdsInput = z.infer<typeof SetBudgetThresholdsInputSchema>;

/**
 * Zod schema for a threshold evaluation/response object.
 *
 * @packageDocumentation
 */
export const BudgetThresholdResponseSchema = z
  .object({
    budgetId: z.string().optional(),
    threshold: z.number().finite().min(0).max(100).optional(),
    percent: z.number().finite().optional(),
    reached: z.boolean().optional(),
    exceeded: z.boolean().optional(),
    utilization: z.number().finite().min(0).optional(),
    level: z.enum(['healthy', 'warning', 'critical', 'exceeded', 'unknown']).optional(),
    thresholds: z.array(z.number().finite().min(0).max(100)).optional(),
  })
  .passthrough();

/** Zod-inferred threshold response type. */
export type BudgetThresholdResponse = z.infer<typeof BudgetThresholdResponseSchema>;
