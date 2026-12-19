/**
 * Zod runtime validation schemas for budget threshold and lifecycle DTOs.
 *
 * @module
 */

import { z } from 'zod';
import { ValidationError } from '@astroid/errors';
import type {
  CreateBudgetAlertInput,
  CreateBudgetInput,
  SetBudgetThresholdsInput,
  UpdateBudgetAlertInput,
  UpdateBudgetInput,
} from '@astroid/types';

/** A decimal or numeric amount that is finite and non-negative. */
export const BudgetAmountSchema = z.union([
  z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/, 'Expected a non-negative decimal string'),
  z.number().finite().nonnegative(),
]);

/** A Stellar asset code (for example XLM or USDC), or a Stellar contract/issuer identifier. */
export const BudgetAssetIdentifierSchema = z.string().trim().min(1).max(128).refine(
  (value) =>
    /^[A-Z0-9]{1,12}$/.test(value) ||
    /^C[A-Z2-7]{55}$/.test(value) ||
    /^G[A-Z2-7]{55}$/.test(value),
  'Expected a Stellar asset code, contract ID (C...), or issuer address (G...)',
);

/** Utilization percentage between 1 and 100. */
export const BudgetThresholdPercentSchema = z.number().finite().min(1).max(100);

/** Schema for creating a budget. */
export const CreateBudgetDtoSchema: z.ZodType<CreateBudgetInput> = z.object({
  name: z.string().trim().min(1).max(100),
  limitAmount: BudgetAmountSchema,
  period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
  currency: z.string().trim().min(1).max(128).optional(),
  parentBudgetId: z.string().trim().min(1).optional(),
  agentId: z.string().trim().min(1).optional(),
  rollover: z.boolean().optional(),
  enabled: z.boolean().optional(),
  asset: BudgetAssetIdentifierSchema.optional(),
});

/** Schema for updating a budget. */
export const UpdateBudgetDtoSchema: z.ZodType<UpdateBudgetInput> = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    limitAmount: BudgetAmountSchema.optional(),
    period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
    rollover: z.boolean().optional(),
    enabled: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((entry) => entry !== undefined), {
    message: 'At least one budget update field must be provided',
  });

/** Schema for creating a threshold alert. */
export const CreateBudgetThresholdDtoSchema: z.ZodType<CreateBudgetAlertInput> = z.object({
  thresholdPercent: BudgetThresholdPercentSchema,
  channel: z.enum(['EMAIL', 'WEBHOOK', 'SLACK', 'DASHBOARD']),
  target: z.string().trim().optional(),
  recurring: z.boolean().optional(),
}).superRefine((value, context) => {
  if (value.channel !== 'DASHBOARD' && (!value.target || value.target.length === 0)) {
    context.addIssue({
      code: 'custom',
      path: ['target'],
      message: 'target is required for non-DASHBOARD channels',
    });
  }
});

/** Schema for updating a threshold alert. */
export const UpdateBudgetThresholdDtoSchema: z.ZodType<UpdateBudgetAlertInput> = z.object({
  thresholdPercent: BudgetThresholdPercentSchema.optional(),
  channel: z.enum(['EMAIL', 'WEBHOOK', 'SLACK', 'DASHBOARD']).optional(),
  target: z.string().trim().optional(),
  recurring: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'PAUSED']).optional(),
});

/** Schema for replacing a budget's threshold list. */
export const SetBudgetThresholdsDtoSchema: z.ZodType<SetBudgetThresholdsInput> = z.object({
  thresholds: z.array(BudgetThresholdPercentSchema).min(1).max(100),
});

/** Inferred create DTO type. */
export type CreateBudgetDto = z.infer<typeof CreateBudgetDtoSchema>;
/** Inferred update DTO type. */
export type UpdateBudgetDto = z.infer<typeof UpdateBudgetDtoSchema>;
/** Inferred threshold DTO type. */
export type CreateBudgetThresholdDto = z.infer<typeof CreateBudgetThresholdDtoSchema>;

function validationError(error: z.ZodError, action: string): ValidationError {
  const issue = error.issues[0];
  const field = issue?.path.length ? issue.path.join('.') : 'payload';
  return new ValidationError(`Invalid budget ${action} payload: ${field} ${issue?.message ?? 'is invalid'}.`, {
    code: 'BUDGET_VALIDATION_ERROR',
    status: 400,
    details: { field, issues: error.issues },
  });
}

/** Validate and return a budget creation payload. */
export function parseCreateBudgetDto(value: unknown): CreateBudgetDto {
  const parsed = CreateBudgetDtoSchema.safeParse(value);
  if (!parsed.success) throw validationError(parsed.error, 'creation');
  return parsed.data;
}

/** Validate and return a budget update payload. */
export function parseUpdateBudgetDto(value: unknown): UpdateBudgetDto {
  const parsed = UpdateBudgetDtoSchema.safeParse(value);
  if (!parsed.success) throw validationError(parsed.error, 'update');
  return parsed.data;
}

/** Validate and return a threshold creation payload. */
export function parseCreateBudgetThresholdDto(value: unknown): CreateBudgetThresholdDto {
  const parsed = CreateBudgetThresholdDtoSchema.safeParse(value);
  if (!parsed.success) throw validationError(parsed.error, 'threshold creation');
  return parsed.data;
}

/** Return whether a value is a valid budget creation payload. */
export function isValidCreateBudgetDto(value: unknown): value is CreateBudgetDto {
  return CreateBudgetDtoSchema.safeParse(value).success;
}

/** Return whether a value is a valid budget update payload. */
export function isValidUpdateBudgetDto(value: unknown): value is UpdateBudgetDto {
  return UpdateBudgetDtoSchema.safeParse(value).success;
}

/** Return whether a value is a valid threshold payload. */
export function isValidCreateBudgetThresholdDto(value: unknown): value is CreateBudgetThresholdDto {
  return CreateBudgetThresholdDtoSchema.safeParse(value).success;
}
