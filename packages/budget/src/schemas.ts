import { z } from 'zod';
import { ValidationError } from '@astroid/errors';
import {
  BudgetThresholdActionPolicySchema,
  BudgetThresholdAssetCodeSchema,
  BudgetThresholdConfigSchema,
  BudgetThresholdLimitAmountSchema,
  BudgetThresholdSchema,
  type BudgetThreshold,
  type BudgetThresholdActionPolicy,
  type BudgetThresholdConfig,
  type BudgetUtilization,
  type CreateBudgetAlertInput,
  type CreateBudgetInput,
  type SetBudgetThresholdsInput,
  type UpdateBudgetAlertInput,
  type UpdateBudgetInput,
} from '@astroid/types';

export {
  BudgetThresholdActionPolicySchema,
  BudgetThresholdAssetCodeSchema,
  BudgetThresholdConfigSchema,
  BudgetThresholdLimitAmountSchema,
  BudgetThresholdSchema,
  type BudgetThreshold,
  type BudgetThresholdActionPolicy,
  type BudgetThresholdConfig,
};

/** A decimal or numeric amount that is finite and non-negative. */
export const BudgetAmountSchema = z.union([
  z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/, 'Expected a non-negative decimal string'),
  z.number().finite().nonnegative(),
]);

/** A Stellar asset code, contract ID, or issuer identifier. */
export const BudgetAssetIdentifierSchema = z.string().trim().min(1).max(128).refine(
  (value) =>
    /^[A-Z0-9]{1,12}$/.test(value) ||
    /^C[A-Z2-7]{55}$/.test(value) ||
    /^G[A-Z2-7]{55}$/.test(value),
  'Expected a Stellar asset code, contract ID (C...), or issuer address (G...)',
);

/** Utilization percentage between 1 and 100. */
export const BudgetThresholdPercentSchema = z.number().finite().min(1).max(100);

/** Zod schema for budget creation payloads. */
export const CreateBudgetInputSchema: z.ZodType<CreateBudgetInput> = z.object({
  name: z.string().trim().min(1),
  limitAmount: z.union([z.number().positive(), z.string().trim().min(1)]),
  currency: z.string().trim().min(1).optional(),
  period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
  asset: BudgetAssetIdentifierSchema.optional(),
  parentBudgetId: z.string().trim().min(1).optional(),
  agentId: z.string().trim().min(1).optional(),
  rollover: z.boolean().optional(),
  enabled: z.boolean().optional(),
});

/** Zod-inferred budget creation payload type. */
export type ValidatedCreateBudgetInput = z.infer<typeof CreateBudgetInputSchema>;

/** Zod schema for budget update payloads. */
export const UpdateBudgetInputSchema: z.ZodType<UpdateBudgetInput> = z
  .object({
    name: z.string().trim().min(1).optional(),
    limitAmount: z.union([z.number().positive(), z.string().trim().min(1)]).optional(),
    currency: z.string().trim().min(1).optional(),
    period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
    asset: BudgetAssetIdentifierSchema.optional(),
    rollover: z.boolean().optional(),
    enabled: z.boolean().optional(),
  })
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one budget field must be provided',
  });

/** Zod-inferred budget update payload type. */
export type ValidatedUpdateBudgetInput = z.infer<typeof UpdateBudgetInputSchema>;

/** Zod schema for setting budget threshold percentages. */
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

/** Zod schema for a threshold evaluation or response object. */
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

/** A non-negative decimal string amount. */
const DecimalStringSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/, 'Expected a non-negative decimal string');

/** Zod schema for a budget utilization snapshot DTO. */
export const BudgetUtilizationSchema: z.ZodType<BudgetUtilization> = z.object({
  budgetId: z.string().trim().min(1),
  period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']),
  periodStart: z.string().trim().min(1),
  periodEnd: z.string().trim().min(1),
  limit: DecimalStringSchema,
  spent: DecimalStringSchema,
  remaining: DecimalStringSchema,
  utilization: z.number().finite().min(0),
  percent: z.number().finite().min(0).max(100),
  state: z.enum(['healthy', 'warning', 'critical', 'exhausted']),
  wouldExceed: z.boolean().optional(),
});

/** Zod-inferred budget utilization DTO type. */
export type ValidatedBudgetUtilization = z.infer<typeof BudgetUtilizationSchema>;

/** Schema for creating a budget. */
export const CreateBudgetDtoSchema: z.ZodType<CreateBudgetInput> = z.object({
  name: z.string().trim().min(1).max(100),
  limitAmount: BudgetAmountSchema,
  period: z.enum(['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']).optional(),
  currency: z.string().trim().min(1).max(128).optional(),
  asset: BudgetAssetIdentifierSchema.optional(),
  parentBudgetId: z.string().trim().min(1).optional(),
  agentId: z.string().trim().min(1).optional(),
  rollover: z.boolean().optional(),
  enabled: z.boolean().optional(),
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
  .refine((input) => Object.keys(input).length > 0, {
    message: 'At least one budget field must be provided',
  });

/** Schema for creating a threshold alert. */
export const CreateBudgetThresholdDtoSchema: z.ZodType<CreateBudgetAlertInput> = z
  .object({
    thresholdPercent: BudgetThresholdPercentSchema,
    channel: z.enum(['EMAIL', 'WEBHOOK', 'SLACK', 'DASHBOARD']),
    target: z.string().trim().optional(),
    recurring: z.boolean().optional(),
  })
  .superRefine((value, context) => {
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
  return new ValidationError(
    `Invalid budget ${action} payload: ${field} ${issue?.message ?? 'is invalid'}.`,
    {
      code: 'BUDGET_VALIDATION_ERROR',
      status: 400,
      details: { field, issues: error.issues },
    },
  );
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

/** Validate and return a budget utilization snapshot DTO. */
export function parseBudgetUtilizationDto(value: unknown): ValidatedBudgetUtilization {
  const parsed = BudgetUtilizationSchema.safeParse(value);
  if (!parsed.success) throw validationError(parsed.error, 'utilization');
  return parsed.data;
}

/** Return whether a value is a valid budget utilization snapshot DTO. */
export function isValidBudgetUtilizationDto(value: unknown): value is ValidatedBudgetUtilization {
  return BudgetUtilizationSchema.safeParse(value).success;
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

/**
 * Validate and return a budget threshold configuration DTO, throwing a
 * descriptive {@link ValidationError} on invalid payloads.
 */
export function parseBudgetThresholdConfigDto(value: unknown): BudgetThresholdConfig {
  const parsed = BudgetThresholdConfigSchema.safeParse(value);
  if (!parsed.success) throw validationError(parsed.error, 'threshold configuration');
  return parsed.data;
}

/** Return whether a value is a valid budget threshold configuration DTO. */
export function isValidBudgetThresholdConfigDto(value: unknown): value is BudgetThresholdConfig {
  return BudgetThresholdConfigSchema.safeParse(value).success;
}
