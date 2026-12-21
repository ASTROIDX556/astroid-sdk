/**
 * Client-side budget utilization checks with BigInt precision.
 *
 * Computes how much of a budget's allocated limit has been consumed, flags
 * configured warning thresholds, and optionally throws when the limit is
 * breached. All math uses integer BigInt units so Stellar token amounts never
 * lose precision through floating-point rounding.
 *
 * @module
 */

import { BudgetExceededError, ValidationError } from '@astroid/errors';
import type {
  BudgetAllocationState,
  BudgetDto,
  DecimalString,
} from '@astroid/types';

/** Default warning thresholds (percent of limit): 80% and 90%. */
export const DEFAULT_UTILIZATION_THRESHOLDS: readonly number[] = Object.freeze([80, 90]);

/** A single warning raised when utilization reaches a configured threshold. */
export interface BudgetStatusWarning {
  /** Threshold percentage that was reached. */
  threshold: number;
  /** Severity derived from the threshold and whether the limit is exceeded. */
  level: 'warning' | 'critical' | 'exhausted';
  /** Human-readable explanation of the warning. */
  message: string;
}

/** Options for {@link checkBudgetUtilization}. */
export interface BudgetUtilizationOptions {
  /**
   * Warning thresholds as percentages of the limit. Defaults to
   * {@link DEFAULT_UTILIZATION_THRESHOLDS} (`[80, 90]`).
   */
  thresholds?: readonly number[];
  /** Called once for each threshold reached, in ascending threshold order. */
  onWarning?: (warning: BudgetStatusWarning, status: BudgetStatus) => void;
  /**
   * When `true`, throws a {@link BudgetExceededError} if spending exceeds the
   * limit. Warning flags are still populated on the returned status otherwise.
   */
  throwOnBreach?: boolean;
}

/** Utilization status returned by {@link checkBudgetUtilization}. */
export interface BudgetStatus {
  /** The budget id. */
  budgetId: string;
  /** The budget limit as a decimal string. */
  limitAmount: DecimalString;
  /** The limit in integer atomic units. */
  limit: bigint;
  /** Amount spent, in the same atomic units as the limit. */
  currentSpent: bigint;
  /** Limit minus spent, clamped at `0n`. */
  remaining: bigint;
  /** Percentage of the limit spent (for example `80` or `125.5`). */
  percentage: number;
  /** Utilization fraction `0`–`1`, clamped; `1` once the limit is reached. */
  utilization: number;
  /** Whether spending exceeds the limit. */
  isOverBudget: boolean;
  /** Whether the limit is fully consumed or exceeded. */
  isExhausted: boolean;
  /** Whether at least one warning threshold was reached. */
  isNearExhaustion: boolean;
  /** Bucketed health derived from utilization and thresholds. */
  level: BudgetAllocationState;
  /** Highest reached threshold, or `null` when none was reached. */
  reachedThreshold: number | null;
  /** All reached thresholds, sorted ascending. */
  breachedThresholds: number[];
  /** Structured warnings for every reached threshold. */
  warnings: BudgetStatusWarning[];
}

/** Parse a non-negative decimal string into integer atomic units. */
function parseLimit(limitAmount: DecimalString): bigint {
  const trimmed = limitAmount.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new ValidationError(
      `Budget limitAmount must be a non-negative decimal string, received "${limitAmount}".`,
      {
        code: 'BUDGET_LIMIT_INVALID',
        status: 400,
        details: { field: 'limitAmount', received: limitAmount },
      },
    );
  }
  const integer = match[1] ?? '0';
  const fraction = match[2] ?? '';
  return BigInt(`${integer}${fraction}`);
}

/** Validate and normalize warning thresholds. */
function normalizeThresholds(thresholds: readonly number[]): number[] {
  if (!Array.isArray(thresholds)) {
    throw new ValidationError('Budget warning thresholds must be an array of percentages.', {
      code: 'BUDGET_THRESHOLD_INVALID',
      status: 400,
      details: { field: 'thresholds', received: thresholds },
    });
  }
  const unique = new Set<number>();
  for (const threshold of thresholds) {
    if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold <= 0) {
      throw new ValidationError(
        `Budget warning threshold must be a finite percentage greater than 0, received ${String(threshold)}.`,
        {
          code: 'BUDGET_THRESHOLD_INVALID',
          status: 400,
          details: { field: 'thresholds', received: threshold },
        },
      );
    }
    unique.add(threshold);
  }
  return [...unique].sort((a, b) => a - b);
}

/**
 * Evaluate a budget's utilization against a current spend total.
 *
 * `currentSpent` must be expressed in the same atomic units as
 * `budget.limitAmount` (for example, if `limitAmount` is `"100.0000000"`,
 * pass stroops such as `800000000n` for 80%). Percentages are computed with
 * BigInt math and rounded to two decimal places for display.
 *
 * @param budget The budget DTO containing the allocated limit.
 * @param currentSpent Amount spent so far, in atomic units.
 * @param options Optional warning thresholds, callback, and breach behavior.
 * @returns A {@link BudgetStatus} with metrics and warning flags.
 * @throws {ValidationError} When the limit, spend, or thresholds are invalid.
 * @throws {BudgetExceededError} When `options.throwOnBreach` is true and the
 *   limit is exceeded.
 *
 * @example
 * ```ts
 * const status = checkBudgetUtilization(
 *   { id: 'bud_1', limitAmount: '100.0000000' },
 *   850000000n,
 * );
 * // status.percentage === 85, status.breachedThresholds === [80]
 * ```
 */
export function checkBudgetUtilization(
  budget: BudgetDto,
  currentSpent: bigint,
  options: BudgetUtilizationOptions = {},
): BudgetStatus {
  if (currentSpent < 0n) {
    throw new ValidationError('currentSpent must not be negative.', {
      code: 'BUDGET_SPENT_INVALID',
      status: 400,
      details: { field: 'currentSpent', received: currentSpent.toString() },
    });
  }

  const limit = parseLimit(budget.limitAmount);
  const thresholds = normalizeThresholds(options.thresholds ?? DEFAULT_UTILIZATION_THRESHOLDS);
  const isOverBudget = currentSpent > limit;
  const isExhausted = limit === 0n ? currentSpent > 0n : currentSpent >= limit;
  const remaining = limit > currentSpent ? limit - currentSpent : 0n;

  // Percentage in hundredths of a percent (1 unit = 0.01%), rounded half-up.
  const percentHundredths =
    limit === 0n
      ? currentSpent > 0n
        ? 10000n
        : 0n
      : (currentSpent * 10000n + limit / 2n) / limit;

  const percentage = Number(percentHundredths) / 100;
  const clampedHundredths =
    percentHundredths > 10000n ? 10000n : percentHundredths < 0n ? 0n : percentHundredths;
  const utilization = Number(clampedHundredths) / 10000;

  const breachedThresholds: number[] = [];
  const warnings: BudgetStatusWarning[] = [];
  const limitDisplay = budget.limitAmount;
  for (const threshold of thresholds) {
    const thresholdHundredths = BigInt(Math.round(threshold * 100));
    if (percentHundredths >= thresholdHundredths) {
      const level: BudgetStatusWarning['level'] =
        isOverBudget || isExhausted
          ? 'exhausted'
          : threshold >= 95
            ? 'critical'
            : 'warning';
      breachedThresholds.push(threshold);
      warnings.push({
        threshold,
        level,
        message: `Budget ${budget.id} has reached ${percentage}% of its ${limitDisplay} limit (threshold ${threshold}%).`,
      });
    }
  }

  if (isExhausted && !breachedThresholds.includes(100)) {
    warnings.push({
      threshold: 100,
      level: 'exhausted',
      message: isOverBudget
        ? `Budget ${budget.id} is over its limit: spent ${currentSpent.toString()} of ${limitDisplay}.`
        : `Budget ${budget.id} has exhausted its ${limitDisplay} limit.`,
    });
  }

  const reachedThreshold = breachedThresholds.at(-1) ?? null;
  const level: BudgetAllocationState =
    isOverBudget || isExhausted
      ? 'exhausted'
      : percentage >= 95
        ? 'critical'
        : reachedThreshold !== null
          ? 'warning'
          : 'healthy';

  const status: BudgetStatus = {
    budgetId: budget.id,
    limitAmount: budget.limitAmount,
    limit,
    currentSpent,
    remaining,
    percentage,
    utilization,
    isOverBudget,
    isExhausted,
    isNearExhaustion: breachedThresholds.length > 0,
    level,
    reachedThreshold,
    breachedThresholds,
    warnings,
  };

  if (options.onWarning) {
    for (const warning of warnings) {
      options.onWarning(warning, status);
    }
  }

  if (options.throwOnBreach && isOverBudget) {
    throw new BudgetExceededError(
      `Budget ${budget.id} exceeded: spent ${currentSpent.toString()} of ${limitDisplay}.`,
      {
        code: 'BUDGET_EXCEEDED',
        status: 422,
        details: {
          budgetId: budget.id,
          limitAmount: budget.limitAmount,
          currentSpent: currentSpent.toString(),
          percentage,
        },
      },
    );
  }

  return status;
}
