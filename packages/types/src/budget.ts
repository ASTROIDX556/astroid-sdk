/**
 * Budget-related DTOs for simulation and utilization queries.
 *
 * These complement the {@link Budget} entity. The budget API lets agents
 * simulate whether a prospective draw would breach their allocation before
 * committing to it, and exposes a per-budget utilization snapshot.
 *
 * Monetary amounts are decimal strings (see `DecimalString`) so values never
 * round-trip through IEEE-754 floats.
 *
 * @module
 *
 * @example
 * ```ts
 * import type { BudgetUtilization } from '@astroid/types';
 *
 * function isOverBudget(u: BudgetUtilization): boolean {
 *   return u.state === 'exhausted' || Number(u.spent) >= Number(u.limit);
 * }
 * ```
 */

import { z } from 'zod';

import type { DecimalString, IsoDateTime } from './entities.js';
import type { Budget } from './entities.js';
import type { BudgetPeriod } from './enums.js';
import type { PaginationParams } from './common.js';
import { DecimalAmountStringSchema, IsoDateTimeSchema, StellarPublicKeySchema } from './schemas.js';

/**
 * Minimal budget DTO used for client-side utilization checks.
 *
 * Any API `Budget` entity satisfies this shape. `limitAmount` is a decimal
 * string so calculations can stay exact, and `currentSpent` passed to
 * `checkBudgetUtilization` uses the same smallest-unit precision as
 * `limitAmount` (for example 7 decimal places for Stellar amounts).
 */
export interface BudgetDto {
  /** The budget id. */
  id: string;
  /** Total allocated limit for the active period, as a decimal string. */
  limitAmount: DecimalString;
  /** Optional budget name. */
  name?: string;
  /** Optional asset or currency code. */
  currency?: string;
  /** Optional budget period. */
  period?: BudgetPeriod;
  /** Optional server-reported amount already spent. */
  spent?: DecimalString;
  /** Optional server-reported remaining amount. */
  remaining?: DecimalString;
}

/** A prospective spend draw to simulate against a budget. */
export interface BudgetSimulationInput {
  /** Asset identifier (e.g. `"XLM"`, `"USDC"`, `"USDC:G...Issuer"`). */
  asset: string;
  /** Amount to draw (decimal string or number). */
  amount: DecimalString | number;
}

/** The outcome of simulating a draw against a budget (nothing is committed). */
export interface BudgetSimulationResult {
  /** The budget the simulation ran against. */
  budget: Budget;
  /** Whether the draw is permitted under the budget's rules. */
  allowed: boolean;
  /** Whether the draw would breach the budget's remaining allowance. */
  wouldExceed: boolean;
  /** Remaining headroom after applying the simulated draw (decimal string). */
  remainingAfter: DecimalString;
  /** When `wouldExceed` is true, a human-readable description of the breach. */
  restriction: string | null;
  /** The active window start the simulation was evaluated against (ISO-8601 UTC). */
  windowStart: IsoDateTime;
  /** The active window end the simulation was evaluated against (ISO-8601 UTC). */
  windowEnd: IsoDateTime;
}

/** Health of a budget's current allocation, bucketed by utilisation. */
export type BudgetAllocationState = 'healthy' | 'warning' | 'critical' | 'exhausted';

/** A point-in-time view of how much of a budget's allocation is consumed. */
export interface BudgetAllocationStatus {
  /** The budget this status describes. */
  budgetId: string;
  /** The active-window limit. */
  limit: DecimalString;
  /** Amount consumed in the active window. */
  spent: DecimalString;
  /** `limit - spent`, clamped at 0. */
  remaining: DecimalString;
  /** Fraction of the limit consumed, `0`–`1` (clamped). */
  utilization: number;
  /** {@link utilization} as a percentage, `0`–`100`, rounded to 2 dp. */
  percent: number;
  /** Bucketed health derived from {@link percent} and the configured thresholds. */
  state: BudgetAllocationState;
  /** Whether a prospective spend (when supplied) would push spending past the limit. */
  wouldExceed?: boolean;
}

/** A utilization snapshot for a single budget.
 *
 * @example
 * ```ts
 * const u: BudgetUtilization = await budgets.getBudgetUtilization('bud_1');
 * if (u.state === 'critical' || u.state === 'exhausted') pauseAgent();
 * ```
 */
export interface BudgetUtilization {
  budgetId: string;
  period: BudgetPeriod;
  periodStart: IsoDateTime;
  periodEnd: IsoDateTime;
  /** Configured spend limit for the active window (decimal string). */
  limit: DecimalString;
  /** Total consumption so far in the active window (decimal string). */
  spent: DecimalString;
  /** Headroom left (limit minus spent), as a decimal string. */
  remaining: DecimalString;
  /** Fraction consumed (0..1+), useful for progress bars. */
  utilization: number;
  /** {@link utilization} as a percentage, `0`–`100`, rounded to 2 dp. */
  percent: number;
  /** Bucketed health derived from {@link percent} and the configured thresholds. */
  state: BudgetAllocationState;
  /** Whether a prospective spend (when supplied) would push spending past the limit. */
  wouldExceed?: boolean;
}

/** Thresholds (percent of limit) that bucket an allocation into a {@link BudgetAllocationState}. */
export interface BudgetAllocationThresholds {
  /** Percent at which the state becomes `warning`. Default `80`. */
  warnAt?: number;
  /** Percent at which the state becomes `critical`. Default `95`. */
  criticalAt?: number;
}

/* -------------------------------------------------------------------------- */
/* Simulation                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Why a simulated spend was rejected.
 *
 * - `LIMIT_OVERFLOW` — the spend (plus any converted draw) would push the
 *   budget past its remaining allowance.
 * - `EXPIRED_BUDGET` — the budget's active window has already closed.
 * - `DISABLED` — the budget is disabled, so nothing can be drawn from it.
 * - `CURRENCY_MISMATCH` — the requested asset is not the budget currency and
 *   no accepted conversion rate was supplied.
 */
export type BudgetSimulationRejectionReason =
  | 'LIMIT_OVERFLOW'
  | 'EXPIRED_BUDGET'
  | 'DISABLED'
  | 'CURRENCY_MISMATCH';

/** A prospective spend to simulate against a budget. */
export interface BudgetSimulationRequest {
  /** Asset identifier (e.g. `"USDC"`, `"XLM"`). */
  asset: string;
  /** Amount to spend (decimal string or number). */
  amount: DecimalString | number;
  /** Optional agent the spend is attributed to. */
  agentId?: string;
  /** Optional originating transaction. */
  transactionId?: string;
  /**
   * Optional fixed conversion rate applied when the requested asset differs
   * from the budget's currency.
   *
   * Expressed as "budget currency units per one unit of `asset`" (e.g. `0.5`
   * when spending 100 XLM against a USDC budget means a 50 USDC draw). When
   * omitted, a mismatched asset is rejected with `CURRENCY_MISMATCH` instead of
   * being silently converted.
   *
   * This supports the multi-asset edge case from the simulation contract:
   * agents that quote their own rates can still dry-run against a single-
   * currency budget, while the conversion stays explicit and auditable.
   */
  conversionRate?: DecimalString | number;
}

/** A single rule/reason the dry-run rejected the proposed spend. */
export interface BudgetSimulationViolation {
  /** Machine-readable reason for the rejection. */
  reason: BudgetSimulationRejectionReason;
  /** Human-readable description of the violated rule. */
  message: string;
  /** Limit checked when the reason is `LIMIT_OVERFLOW` (decimal string). */
  limit?: DecimalString;
  /** Total projected spend when the reason is `LIMIT_OVERFLOW` (decimal string). */
  projectedSpend?: DecimalString;
  /** Remaining allowance checked when the reason is `LIMIT_OVERFLOW` (decimal string). */
  remaining?: DecimalString;
  /** Budget currency evaluated for this violation. */
  currency?: string;
  /** ISO-8601 instant the window closed, when the reason is `EXPIRED_BUDGET`. */
  expiredAt?: IsoDateTime;
}

/** The outcome of a policy/budget check simulation (`simulateBudgetCheck`). */
export interface BudgetCheckResult {
  budgetId: string;
  /** Whether the spend is allowed under the budget's limits. */
  allowed: boolean;
  /** Whether the spend would push the budget past its limit. */
  wouldExceed: boolean;
  /** Remaining headroom after the simulated spend. */
  afterRemaining: DecimalString;
  /** Utilization fraction after the simulated spend, `0`–`1`. */
  utilizationAfter: number;
  /** Bucketed health after the simulated spend. */
  state: BudgetAllocationState;
  /** Violated rules (empty when `allowed` is true). */
  violations: string[];
  /** Human-readable explanation of the outcome. */
  explanation: string;
}

/**
 * Structured dry-run outcome for the budget simulation resource method
 * (`BudgetResource.simulateBudgetCheck`).
 *
 * A sibling of the wire shape {@link BudgetCheckResult} with a typed
 * `violations` list covering the API's edge cases — expired budgets,
 * multi-asset conversions and limit overflows — so agents can branch on
 * machine-readable reasons instead of parsing the `explanation` string.
 */
export interface BudgetSimulationCheckResult {
  /** The id of the budget the simulation ran against. */
  budgetId: string;
  /** Whether the proposed spend is allowed under the budget's rules. */
  allowed: boolean;
  /** Whether the spend would push the budget past its limit. */
  wouldExceed: boolean;
  /** Remaining headroom after the simulated spend (decimal string). */
  afterRemaining: DecimalString;
  /** Utilization fraction after the simulated spend, `0`–`1`. */
  utilizationAfter: number;
  /** Bucketed health after the simulated spend. */
  state: BudgetAllocationState;
  /** Human-readable explanation of the outcome. */
  explanation: string;
  /** Typed violation list (empty when {@link allowed} is true). */
  violations: BudgetSimulationViolation[];
  /** Whether the budget was past its active window when evaluated. */
  expired: boolean;
  /**
   * The converted draw in budget-currency terms, when a `conversionRate` was
   * applied to a cross-asset request.
   */
  convertedAmount?: DecimalString;
  /** The conversion rate used, if any. */
  appliedConversionRate?: DecimalString;
  /** The budget currency the draw was evaluated in. */
  currency: string;
  /** ISO-8601 instant the simulation was evaluated at. */
  evaluatedAt: IsoDateTime;
}

/* -------------------------------------------------------------------------- */
/* Threshold alerts                                                            */
/* -------------------------------------------------------------------------- */

/** Delivery channel for a budget threshold alert. */
export type BudgetAlertChannel = 'EMAIL' | 'WEBHOOK' | 'SLACK' | 'DASHBOARD';

/** Lifecycle status of a budget alert subscription. */
export type BudgetAlertStatus = 'ACTIVE' | 'PAUSED' | 'TRIGGERED';

/** The utilization percentages Astroid recommends configuring alerts at. */
export const BUDGET_ALERT_THRESHOLDS = Object.freeze([50, 80, 100] as const);

/** A configured budget threshold alert subscription. */
export interface BudgetAlert {
  id: string;
  budgetId: string;
  organizationId: string;
  /** Utilization percentage (`1`–`1000`) at which the alert fires. */
  thresholdPercent: number;
  /** Where the notification is delivered. */
  channel: BudgetAlertChannel;
  /**
   * Channel-specific destination: a URL for `WEBHOOK`, an email address for
   * `EMAIL`, a channel id for `SLACK`. Ignored for `DASHBOARD`.
   */
  target: string;
  /** Current status. */
  status: BudgetAlertStatus;
  /** Whether the alert re-arms after the budget period resets. */
  recurring: boolean;
  /** Last time this alert fired, if ever. */
  lastTriggeredAt?: IsoDateTime | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** Payload for creating a budget threshold alert. */
export interface CreateBudgetAlertInput {
  /** Utilization percentage at which to fire (e.g. `50`, `80`, `100`). */
  thresholdPercent: number;
  /** Delivery channel. */
  channel: BudgetAlertChannel;
  /** Channel-specific destination. Required for every channel except `DASHBOARD`. */
  target?: string;
  /** Whether the alert re-arms each budget period. Defaults to `true` server-side. */
  recurring?: boolean;
}

/** Payload for updating a budget threshold alert (all fields optional). */
export interface UpdateBudgetAlertInput {
  thresholdPercent?: number;
  channel?: BudgetAlertChannel;
  target?: string;
  recurring?: boolean;
  status?: Extract<BudgetAlertStatus, 'ACTIVE' | 'PAUSED'>;
}

/** Filter + pagination parameters for listing budget alerts. */
export interface ListBudgetAlertsParams extends PaginationParams {
  /** Only alerts in this status. */
  status?: BudgetAlertStatus;
  /** Only alerts on this channel. */
  channel?: BudgetAlertChannel;
}

/** DTO for setting budget thresholds. */
export interface SetBudgetThresholdsInput {
  thresholds: number[];
}

/** Parameters for querying budget alerts. */
export interface GetBudgetAlertsParams {
  budgetId?: string;
  status?: BudgetAlertStatus;
  channel?: BudgetAlertChannel;
}

/** Alias for {@link BudgetAlert}. */
export type BudgetThresholdAlert = BudgetAlert;

/** Alias for {@link CreateBudgetAlertInput}. */
export type CreateBudgetThresholdAlertInput = CreateBudgetAlertInput;

/** Alias for {@link UpdateBudgetAlertInput}. */
export type UpdateBudgetThresholdAlertInput = UpdateBudgetAlertInput;

/** Alias for {@link ListBudgetAlertsParams}. */
export type ListBudgetThresholdAlertsParams = ListBudgetAlertsParams;

/* -------------------------------------------------------------------------- */
/* Budget history queries                                                      */
/* -------------------------------------------------------------------------- */

/** Filter + pagination parameters for a budget's consumption history. */
export interface BudgetHistoryQueryParams extends PaginationParams {
  /** Only entries created at or after this instant (ISO-8601). */
  from?: IsoDateTime;
  /** Only entries created at or before this instant (ISO-8601). */
  to?: IsoDateTime;
  /** Only entries linked to this transaction. */
  transactionId?: string;
  /** Only entries whose `amount` is at least this value. */
  minAmount?: DecimalString | number;
  /** Only entries whose `amount` is at most this value. */
  maxAmount?: DecimalString | number;
}

/* -------------------------------------------------------------------------- */
/* Expenditure summary                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Utilization percentage at which an expenditure summary reports a warning
 * when the caller does not supply `thresholdPercent`.
 */
export const DEFAULT_BUDGET_EXPENDITURE_THRESHOLD_PERCENT = 80;

/**
 * Time-range and threshold filters for a budget expenditure summary
 * (`GET /budgets/:id/expenditure`).
 *
 * All fields are optional; omitting them summarizes the budget's active
 * window against the default threshold
 * ({@link DEFAULT_BUDGET_EXPENDITURE_THRESHOLD_PERCENT}).
 */
export interface BudgetExpenditureSummaryParams {
  /** Inclusive start of the reporting window (ISO-8601 date or timestamp). */
  from?: IsoDateTime;
  /** Inclusive end of the reporting window (ISO-8601 date or timestamp). */
  to?: IsoDateTime;
  /**
   * Utilization percentage (`(0, 100]`) at which the summary flags a warning.
   * Defaults to {@link DEFAULT_BUDGET_EXPENDITURE_THRESHOLD_PERCENT}.
   */
  thresholdPercent?: number;
}

/**
 * Point-in-time expenditure (spend velocity) summary for a budget.
 *
 * Money fields are decimal strings so values never round-trip through
 * IEEE-754 floats. `utilization` / `percent` mirror the live counters while
 * `thresholdExceeded` / `thresholdWarning` answer "is this budget close to its
 * limit?" without the caller doing any arithmetic.
 */
export interface BudgetExpenditureSummary {
  /** The budget this summary describes. */
  budgetId: string;
  /** Currency the amounts are denominated in. */
  currency: string;
  /** The budget's period cadence. */
  period: BudgetPeriod;
  /** Start of the budget's active window (ISO-8601 UTC). */
  periodStart: IsoDateTime;
  /** End of the budget's active window (ISO-8601 UTC). */
  periodEnd: IsoDateTime;
  /** Inclusive start of the reporting window, echoed when `from` was supplied. */
  from?: IsoDateTime;
  /** Inclusive end of the reporting window, echoed when `to` was supplied. */
  to?: IsoDateTime;
  /** Configured spend limit for the reporting window (decimal string). */
  limit: DecimalString;
  /** Total expenditure inside the reporting window (decimal string). */
  spent: DecimalString;
  /** Headroom left (limit minus spent), as a decimal string. */
  remaining: DecimalString;
  /** Fraction of the limit consumed (`0`–`1`+, useful for progress bars). */
  utilization: number;
  /** {@link utilization} as a percentage, `0`–`100`, rounded to 2 dp. */
  percent: number;
  /** Bucketed health derived from {@link percent}. */
  state: BudgetAllocationState;
  /** Threshold percentage this summary was evaluated against. */
  thresholdPercent: number;
  /** Whether expenditure has reached or exceeded {@link thresholdPercent}. */
  thresholdExceeded: boolean;
  /** Human-readable warning when the threshold is breached, else `null`. */
  thresholdWarning: string | null;
  /** When the API generated this snapshot (ISO-8601 UTC). */
  generatedAt: IsoDateTime;
}

/* -------------------------------------------------------------------------- */
/* Budget allocation adjustments                                               */
/* -------------------------------------------------------------------------- */

/** Status of a budget allocation adjustment proposal. */
export type BudgetAdjustmentStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'APPLIED';

/** Lifecycle state of a budget allocation adjustment. */
export type BudgetAdjustmentState = 'pending' | 'resolved' | 'approved' | 'rejected';

/** Request parameters for dynamically adjusting budget allocation. */
export interface BudgetAdjustmentRequest {
  amount: DecimalString | number;
  justification?: string;
  metadata?: Record<string, unknown>;
  targetBudgetId?: string;
}

/** Response object representing the pending or resolved allocation state. */
export interface BudgetAdjustmentResponse {
  id: string;
  budgetId: string;
  targetBudgetId?: string;
  amount: DecimalString;
  status: BudgetAdjustmentStatus;
  state: BudgetAdjustmentState;
  allocationState?: BudgetAllocationState;
  currentLimit?: DecimalString;
  adjustedLimit?: DecimalString;
  justification?: string;
  metadata?: Record<string, unknown>;
  rejectionReason?: string;
  createdAt: IsoDateTime;
  updatedAt?: IsoDateTime;
}

/* -------------------------------------------------------------------------- */
/* Runtime validation schemas                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Utilization percentage accepted by a threshold: a finite number from `1` to
 * `100`, inclusive.
 */
export const BudgetThresholdPercentSchema = z
  .number()
  .finite('thresholdPercent must be a finite number')
  .min(1, 'thresholdPercent must be at least 1')
  .max(100, 'thresholdPercent must be at most 100');

/** Health of a budget's allocation, as a Zod enum. */
export const BudgetAllocationStateSchema = z.enum([
  'healthy',
  'warning',
  'critical',
  'exhausted',
]);

/** Supported enforcement actions when a budget threshold is crossed. */
export const BudgetThresholdActionPolicySchema = z.enum([
  'ALERT_ONLY',
  'WARN',
  'REQUIRE_APPROVAL',
  'PAUSE_AGENT',
  'BLOCK',
]);

/** Enforcement action policy inferred from {@link BudgetThresholdActionPolicySchema}. */
export type BudgetThresholdActionPolicy = z.infer<typeof BudgetThresholdActionPolicySchema>;

/** Valid Stellar asset code (1–12 alphanumeric characters, e.g. `"XLM"`, `"USDC"`). */
export const BudgetThresholdAssetCodeSchema = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z0-9]{1,12}$/,
    'assetCode must be a valid Stellar asset code (1–12 alphanumeric characters)',
  );

/**
 * Positive budget limit amount: either a positive finite number or a positive
 * decimal string (e.g. `"1000.00"`). Rejects negative values, zero, and
 * malformed numeric strings.
 */
export const BudgetThresholdLimitAmountSchema = z.union([
  z
    .number()
    .finite('limitAmount must be a finite number')
    .positive('limitAmount must be greater than 0'),
  z
    .string()
    .trim()
    .regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/, 'limitAmount must be a positive decimal string')
    .refine((value) => Number(value) > 0, 'limitAmount must be greater than 0'),
]);

/**
 * A single budget threshold object.
 *
 * `thresholdPercent` is the utilization percentage at which the threshold
 * fires. Optional configuration fields (`limitAmount`, `assetCode`,
 * `warningTriggers`, `actionPolicy`) are strictly validated when supplied.
 * Unknown keys are rejected so a typo in a caller payload is a clear
 * validation error instead of a silently ignored field.
 */
export const BudgetThresholdSchema = z
  .object({
    /** Optional id of the stored threshold. */
    id: z.string().trim().min(1).optional(),
    /** Optional budget the threshold belongs to. */
    budgetId: z.string().trim().min(1).optional(),
    /** Utilization percentage (`1`–`100`) at which the threshold fires. */
    thresholdPercent: BudgetThresholdPercentSchema,
    /** Optional spending limit amount for the budget window (must be positive). */
    limitAmount: BudgetThresholdLimitAmountSchema.optional(),
    /** Optional Stellar asset code the budget is denominated in (e.g. `"USDC"`, `"XLM"`). */
    assetCode: BudgetThresholdAssetCodeSchema.optional(),
    /** Optional unique warning trigger percentages (`1`–`100`). */
    warningTriggers: z
      .array(BudgetThresholdPercentSchema)
      .min(1, 'At least one warning trigger percentage is required')
      .refine(
        (values) => new Set(values).size === values.length,
        'warningTriggers must not contain duplicate percentages',
      )
      .optional(),
    /** Optional policy action enforced when the threshold is crossed. */
    actionPolicy: BudgetThresholdActionPolicySchema.optional(),
    /** Optional human-readable label. */
    label: z.string().trim().min(1).max(64).optional(),
    /** Whether the threshold is active. Defaults to `true` server-side. */
    enabled: z.boolean().optional(),
  })
  .strict();

/** A validated budget threshold object. Inferred from {@link BudgetThresholdSchema}. */
export type BudgetThreshold = z.infer<typeof BudgetThresholdSchema>;

/**
 * Strict Zod schema for a full budget threshold configuration DTO.
 *
 * Validates required spending limit amounts (positive decimal string or
 * number), Stellar asset codes, unique warning trigger percentages (`1`–`100`),
 * and enforcement action policies. Unknown keys are rejected.
 */
export const BudgetThresholdConfigSchema = z
  .object({
    /** Optional id of the stored threshold configuration. */
    id: z.string().trim().min(1).optional(),
    /** Optional budget identifier the threshold configuration applies to. */
    budgetId: z.string().trim().min(1).optional(),
    /** Maximum spending limit for the budget window (must be positive). */
    limitAmount: BudgetThresholdLimitAmountSchema,
    /** Stellar asset code the budget is denominated in (e.g. `"USDC"`, `"XLM"`). */
    assetCode: BudgetThresholdAssetCodeSchema,
    /** Unique utilization percentages (`1`–`100`) at which warnings trigger. */
    warningTriggers: z
      .array(BudgetThresholdPercentSchema)
      .min(1, 'At least one warning trigger percentage is required')
      .refine(
        (values) => new Set(values).size === values.length,
        'warningTriggers must not contain duplicate percentages',
      ),
    /** Policy action enforced when the threshold or hard limit is crossed. */
    actionPolicy: BudgetThresholdActionPolicySchema,
    /** Optional human-readable label. */
    label: z.string().trim().min(1).max(64).optional(),
    /** Whether the threshold configuration is active. Defaults to `true` server-side. */
    enabled: z.boolean().optional(),
  })
  .strict();

/**
 * A validated budget threshold configuration DTO. Inferred from
 * {@link BudgetThresholdConfigSchema}.
 */
export type BudgetThresholdConfig = z.infer<typeof BudgetThresholdConfigSchema>;

/**
 * A utilization warning emitted when a budget crosses a configured threshold.
 *
 * Money fields use decimal strings (never floats), `percent` is the utilization
 * percentage at the time of the warning, and `agentAddress` — when present —
 * must be a Stellar public key.
 */
export const BudgetUtilizationWarningSchema = z
  .object({
    /** The budget that crossed the threshold. */
    budgetId: z.string().trim().min(1, 'budgetId is required'),
    /** Optional human-readable budget name. */
    budgetName: z.string().trim().min(1).optional(),
    /** The threshold percentage that was crossed (`1`–`100`). */
    thresholdPercent: BudgetThresholdPercentSchema,
    /** Utilization as a fraction, e.g. `0.82`. */
    utilization: z.number().finite().nonnegative(),
    /** Utilization as a percentage, e.g. `82`. */
    percent: z.number().finite().nonnegative(),
    /** Bucketed health at the time of the warning. */
    state: BudgetAllocationStateSchema,
    /** Configured limit for the active window (decimal string). */
    limit: DecimalAmountStringSchema,
    /** Amount spent in the active window (decimal string). */
    spent: DecimalAmountStringSchema,
    /** Headroom left (decimal string). */
    remaining: DecimalAmountStringSchema,
    /** Currency the amounts are denominated in. */
    currency: z.string().trim().min(1).optional(),
    /** Optional Stellar public key of the agent that owns the budget. */
    agentAddress: StellarPublicKeySchema.optional(),
    /** Human-readable warning message. */
    message: z.string().trim().min(1, 'message is required'),
    /** When the warning was produced (ISO-8601 UTC). */
    occurredAt: IsoDateTimeSchema,
  })
  .strict();

/**
 * A validated budget utilization warning. Inferred from
 * {@link BudgetUtilizationWarningSchema}.
 */
export type BudgetUtilizationWarning = z.infer<typeof BudgetUtilizationWarningSchema>;

/** Event names for budget threshold notifications. */
export const BUDGET_EVENT_NAMES = Object.freeze([
  'budget.warning',
  'budget.threshold_reached',
  'budget.exceeded',
] as const);

/** Union of the supported budget event names. */
export type BudgetEventName = (typeof BUDGET_EVENT_NAMES)[number];

/**
 * A budget threshold event payload, as delivered to clients.
 *
 * Discriminated by `event`; amount fields are decimal strings and
 * `agentAddress` must be a Stellar public key when supplied.
 */
export const BudgetEventDtoSchema = z
  .object({
    /** Unique event id. */
    id: z.string().trim().min(1, 'id is required'),
    /** Event name. */
    event: z.enum(BUDGET_EVENT_NAMES),
    /** The budget the event belongs to. */
    budgetId: z.string().trim().min(1, 'budgetId is required'),
    /** Optional organization id. */
    organizationId: z.string().trim().min(1).optional(),
    /** The threshold percentage that was crossed (`1`–`100`). */
    thresholdPercent: BudgetThresholdPercentSchema,
    /** Utilization as a fraction, e.g. `0.82`. */
    utilization: z.number().finite().nonnegative(),
    /** Utilization as a percentage, e.g. `82`. */
    percent: z.number().finite().nonnegative(),
    /** Bucketed health at the time of the event. */
    state: BudgetAllocationStateSchema,
    /** Configured limit for the active window (decimal string). */
    limit: DecimalAmountStringSchema.optional(),
    /** Amount spent in the active window (decimal string). */
    spent: DecimalAmountStringSchema.optional(),
    /** Headroom left (decimal string). */
    remaining: DecimalAmountStringSchema.optional(),
    /** Currency the amounts are denominated in. */
    currency: z.string().trim().min(1).optional(),
    /** Optional Stellar public key of the agent that owns the budget. */
    agentAddress: StellarPublicKeySchema.optional(),
    /** When the event occurred (ISO-8601 UTC). */
    occurredAt: IsoDateTimeSchema,
    /** Optional event metadata. */
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

/** A validated budget event payload. Inferred from {@link BudgetEventDtoSchema}. */
export type BudgetEventDto = z.infer<typeof BudgetEventDtoSchema>;

/**
 * Parse a budget threshold object, throwing a descriptive Zod error when the
 * payload is invalid.
 *
 * @throws {z.ZodError} When the payload does not match {@link BudgetThresholdSchema}.
 */
export function parseBudgetThreshold(value: unknown): BudgetThreshold {
  return BudgetThresholdSchema.parse(value);
}

/**
 * Parse a budget threshold configuration DTO, throwing a descriptive Zod error
 * when the payload is invalid.
 *
 * @throws {z.ZodError} When the payload does not match
 *   {@link BudgetThresholdConfigSchema}.
 */
export function parseBudgetThresholdConfig(value: unknown): BudgetThresholdConfig {
  return BudgetThresholdConfigSchema.parse(value);
}

/**
 * Parse a budget utilization warning, throwing a descriptive Zod error when
 * the payload is invalid.
 *
 * @throws {z.ZodError} When the payload does not match
 *   {@link BudgetUtilizationWarningSchema}.
 */
export function parseBudgetUtilizationWarning(value: unknown): BudgetUtilizationWarning {
  return BudgetUtilizationWarningSchema.parse(value);
}

/**
 * Parse a budget event payload, throwing a descriptive Zod error when the
 * payload is invalid.
 *
 * @throws {z.ZodError} When the payload does not match {@link BudgetEventDtoSchema}.
 */
export function parseBudgetEventDto(value: unknown): BudgetEventDto {
  return BudgetEventDtoSchema.parse(value);
}
