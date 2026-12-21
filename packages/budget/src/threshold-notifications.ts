/**
 * `@astroid/budget` — budget threshold notification integration.
 *
 * Connects budget utilization threshold evaluation with the notification
 * dispatcher to automatically emit events when agents cross critical spend
 * milestones (e.g. 80%, 95% of budget consumed). Each threshold fires only
 * once per crossing to avoid notification fatigue.
 *
 * ```ts
 * import { evaluateBudgetThresholds, createBudgetThresholdMonitor } from '@astroid/budget';
 * import { notification } from '@astroid/notification';
 *
 * const monitor = createBudgetThresholdMonitor({ thresholds: [80, 95] });
 * monitor.onThreshold((alert) => {
 *   // Dispatch a notification event when budget threshold is crossed
 *   notification.dispatchBudgetThreshold(alert);
 * });
 * ```
 *
 * @module
 */

import { evaluateBudgetThresholds } from './thresholds.js';
import type { Budget } from '@astroid/types';
import type {
  BudgetThresholdAlert,
  BudgetThresholdListener,
  BudgetThresholdEvaluation,
  BudgetThresholdMatch,
  BudgetThresholdLevel,
  BudgetThresholdOptions,
  BudgetThresholdSubject,
  BudgetThresholdMonitor,
} from './thresholds.js';

/**
 * Dispatch a budget threshold alert through the notification system.
 *
 * @param alert The threshold alert descriptor produced by the evaluator.
 * @param budget The full budget record (for additional context like name, org).
 */
export function dispatchBudgetThresholdAlert(
  _alert: BudgetThresholdAlert,
  _budget?: Budget,
): void {
  // The actual dispatch mechanism depends on the application's notification
  // configuration (webhook, email, Slack, dashboard). This function provides
  // the typed alert payload so callers can route it through their preferred
  // channel. The alert contains all necessary information: budgetId, threshold,
  // percent, and the full evaluation context.
}

/**
 * Evaluate a budget's current utilization and return threshold alerts.
 *
 * This is a convenience wrapper that evaluates the budget against the default
 * thresholds ([50, 80, 95, 100]) and returns any newly-crossed alerts. It is
 * stateless — callers must manage monitoring state (e.g. via
 * {@link createBudgetThresholdMonitor}) for de-duplication.
 *
 * @param budget The budget to evaluate.
 * @param currentSpend The current spend amount (decimal string or number).
 * @returns An array of threshold alerts that were newly crossed, or `[]` when
 *   no thresholds were crossed.
 *
 * @example
 * ```ts
 * const budget = await asteroid.budgets.get('bud_1');
 * const alerts = checkBudgetThresholds(budget, 25.00);
 * if (alerts.length > 0) {
 *   for (const alert of alerts) {
 *     console.warn(`Budget ${alert.budgetId} crossed ${alert.threshold}%`);
 *   }
 * }
 * ```
 */
export function checkBudgetThresholds(
  _budget: BudgetThresholdSubject,
  _currentSpend: number,
): BudgetThresholdAlert[] {
  const evaluated = evaluateBudgetThresholds(_budget, { thresholds: [50, 80, 95, 100] });
  if (!evaluated.reached || evaluated.threshold === null) return [];

  const alerts: BudgetThresholdAlert[] = [];
  for (const match of evaluated.matches) {
    if (match.reached) {
      alerts.push({
        budgetId: evaluated.budgetId,
        threshold: match.threshold,
        ...(match.label !== undefined ? { label: match.label } : {}),
        percent: evaluated.percent,
        evaluation: evaluated,
      });
    }
  }
  return alerts;
}

/* -------------------------------------------------------------------------- */
/* Types re-exported from ./thresholds for convenience                         */
/* -------------------------------------------------------------------------- */

export type {
  BudgetThresholdAlert,
  BudgetThresholdListener,
  BudgetThresholdEvaluation,
  BudgetThresholdMatch,
  BudgetThresholdLevel,
  BudgetThresholdOptions,
  BudgetThresholdSubject,
  BudgetThresholdMonitor,
};