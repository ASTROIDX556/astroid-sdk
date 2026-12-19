/** Zod runtime validation schemas for budget lifecycle DTOs. @module */

import { z } from 'zod';
import { ValidationError } from '@astroid/errors';
import type { CreateBudgetInput, UpdateBudgetInput } from '@astroid/types';

/** Decimal-string or finite-number amount, always non-negative. */
export const BudgetAmountSchema = z.union([
  z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/, 'Expected a non-negative decimal string'),
  z.number().finite().nonnegative(),
]);

/** Budget period accepted by the backend. */
export const BudgetPeriodDtoSchema = z.enum([
  'ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY',
]);

/** A percentage threshold in the inclusive 1–100 range. */
export const BudgetThresholdPercentSchema = z.number().finite().min(1).max(100);

/** Schema for budget creation payloads. */
export const CreateBudgetDtoSchema: z.ZodType<CreateBudgetInput> = z.object({
  name: z.string().trim().min(1).max(100),
  limitAmount: BudgetAmountSchema,
  currency: z.string().trim().min(1).max(128).optional(),
  period: BudgetPeriodDtoSchema.optional(),
  parentBudgetId: z.string().trim().min(1).optional(),
  agentId: z.string().trim().min(1).optional(),
  rollover: z.boolean().optional(),
  enabled: z.boolean().optional(),
});

/** Schema for budget update payloads; at least one field is required. */
export const UpdateBudgetDtoSchema: z.ZodType<UpdateBudgetInput> = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  limitAmount: BudgetAmountSchema.optional(),
  period: BudgetPeriodDtoSchema.optional(),
  rollover: z.boolean().optional(),
  enabled: z.boolean().optional(),
}).refine((value) => Object.values(value).some((entry) => entry !== undefined), {
  message: 'At least one budget update field must be provided',
});

/** Inferred create DTO type. */
export type CreateBudgetDto = z.infer<typeof CreateBudgetDtoSchema>;
/** Inferred update DTO type. */
export type UpdateBudgetDto = z.infer<typeof UpdateBudgetDtoSchema>;

function toValidationError(error: z.ZodError, action: string): ValidationError {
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
  if (!parsed.success) throw toValidationError(parsed.error, 'creation');
  return parsed.data;
}

/** Validate and return a budget update payload. */
export function parseUpdateBudgetDto(value: unknown): UpdateBudgetDto {
  const parsed = UpdateBudgetDtoSchema.safeParse(value);
  if (!parsed.success) throw toValidationError(parsed.error, 'update');
  return parsed.data;
}

/** Type guard for a valid budget creation payload. */
export function isValidCreateBudgetDto(value: unknown): value is CreateBudgetDto {
  return CreateBudgetDtoSchema.safeParse(value).success;
}

/** Type guard for a valid budget update payload. */
export function isValidUpdateBudgetDto(value: unknown): value is UpdateBudgetDto {
  return UpdateBudgetDtoSchema.safeParse(value).success;
}
