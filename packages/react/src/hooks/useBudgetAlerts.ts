import { useCallback } from 'react';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { queryKeys } from '../query-keys.js';
import { useAstroidClient } from '../hooks.js';
import type {
  BudgetAlert,
  BudgetUtilization,
  ListBudgetAlertsParams,
  Paginated,
} from '@astroid/types';

/** Centralized query key factory for budget alerts. */
export const budgetAlertKeys = {
  all: (budgetId: string) => ['astroid', 'budgets', budgetId, 'alerts'] as const,
  list: (budgetId: string, params?: ListBudgetAlertsParams) =>
    queryKeys.budgets.alerts(budgetId, params),
} as const;

/**
 * Utilization threshold status reported by {@link useBudgetAlerts}.
 *
 * - `'normal'` — below the warning threshold (or no utilization data yet).
 * - `'warning'` — at or above `warningThreshold` but below `exceededThreshold`.
 * - `'exceeded'` — at or above `exceededThreshold`.
 */
export type BudgetAlertThresholdStatus = 'normal' | 'warning' | 'exceeded';

/** Options for the {@link useBudgetAlerts} hook. */
export interface UseBudgetAlertsOptions {
  /**
   * Polling interval in milliseconds. Set to `false` (the default) or `0` to
   * disable polling. When specified, polling automatically pauses when the window/tab
   * loses focus.
   */
  refetchInterval?: number | false;
  /**
   * Alias for `refetchInterval` for consistency with other polling hooks.
   */
  interval?: number;
  /**
   * Whether the query should run. Defaults to `true`. When `false` or when `budgetId`
   * is falsy/empty, the query is disabled.
   */
  enabled?: boolean;
  /**
   * How long fetched data remains fresh in milliseconds before background refetching.
   */
  staleTime?: number;
  /**
   * Utilization percentage at which {@link BudgetAlertThresholdStatus} becomes
   * `'warning'`. Defaults to `80`. Must be a finite number greater than 0.
   */
  warningThreshold?: number;
  /**
   * Utilization percentage at which {@link BudgetAlertThresholdStatus} becomes
   * `'exceeded'`. Defaults to `100`. Must be a finite number greater than 0.
   */
  exceededThreshold?: number;
}

/**
 * Result returned by {@link useBudgetAlerts}.
 *
 * Extends the alerts query result with the budget's utilization ratio, a
 * threshold status bucket, and a `refetch` control that refreshes both the
 * alerts and the utilization snapshot.
 */
export type UseBudgetAlertsResult = UseQueryResult<Paginated<BudgetAlert>, Error> & {
  /** Fraction of the budget consumed (`0`–`1+`); `0` when no data is available. */
  utilizationRatio: number;
  /** Threshold bucket derived from the utilization snapshot. */
  thresholdStatus: BudgetAlertThresholdStatus;
  /** Refetch both the alerts list and the utilization snapshot. */
  refetch: UseQueryResult<Paginated<BudgetAlert>, Error>['refetch'];
};

/** Validate a developer-supplied threshold: finite and greater than 0. */
function assertThreshold(
  name: 'warningThreshold' | 'exceededThreshold',
  value: number,
): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`useBudgetAlerts: "${name}" must be a finite number greater than 0.`);
  }
}

/** Percent consumed (`0`–`100+`) from a utilization snapshot. */
function computeUtilizationPercent(snapshot: BudgetUtilization | undefined): number {
  if (!snapshot) return 0;
  if (typeof snapshot.percent === 'number' && Number.isFinite(snapshot.percent)) {
    return Math.max(0, snapshot.percent);
  }
  if (typeof snapshot.utilization === 'number' && Number.isFinite(snapshot.utilization)) {
    return Math.max(0, snapshot.utilization * 100);
  }
  const limit = Number(snapshot.limit);
  const spent = Number(snapshot.spent);
  if (Number.isFinite(limit) && Number.isFinite(spent) && limit > 0) {
    return Math.max(0, (spent / limit) * 100);
  }
  return 0;
}

/** Fraction consumed (`0`–`1+`) from a utilization snapshot. */
function computeUtilizationRatio(snapshot: BudgetUtilization | undefined): number {
  return computeUtilizationPercent(snapshot) / 100;
}

/** Bucket the utilization snapshot into a threshold status. */
function classifyThresholdStatus(
  snapshot: BudgetUtilization | undefined,
  warningThreshold: number,
  exceededThreshold: number,
): BudgetAlertThresholdStatus {
  if (!snapshot) return 'normal';
  const limit = Number(snapshot.limit);
  const spent = Number(snapshot.spent);
  if (Number.isFinite(limit) && Number.isFinite(spent) && limit === 0 && spent > 0) {
    return 'exceeded';
  }
  const percent = computeUtilizationPercent(snapshot);
  if (percent >= exceededThreshold) return 'exceeded';
  if (percent >= warningThreshold) return 'warning';
  return 'normal';
}

/**
 * Fetch budget threshold alerts and utilization risk for a given budget.
 *
 * Backed by `astroid.budgets.listAlerts(budgetId, params)` and
 * `astroid.budgets.utilization(budgetId)` through TanStack Query. Alongside the
 * alert subscriptions query result, the hook returns:
 *
 * - `utilizationRatio` — fraction of the budget consumed (`0`–`1+`).
 * - `thresholdStatus` — `'normal'`, `'warning'` or `'exceeded'`, derived from
 *   the utilization snapshot and the configurable thresholds.
 * - `refetch` — refreshes both the alerts and the utilization snapshot.
 *
 * @param budgetId The budget ID to fetch alerts for.
 * @param params Optional list filters (e.g. channel, active state, pagination).
 * @param options Optional query options (polling interval, enabled flag, stale time, thresholds).
 * @returns A TanStack Query result containing a {@link Paginated} list of
 *   {@link BudgetAlert}, plus `utilizationRatio`, `thresholdStatus` and `refetch`.
 *
 * @example
 * ```tsx
 * const {
 *   data,
 *   isLoading,
 *   isError,
 *   utilizationRatio,
 *   thresholdStatus,
 *   refetch,
 * } = useBudgetAlerts('bud_123', { limit: 10 }, {
 *   refetchInterval: 5000,
 *   warningThreshold: 80,
 *   exceededThreshold: 100,
 * });
 *
 * if (thresholdStatus === 'exceeded') {
 *   return <Alert severity="critical" onRetry={refetch}>Budget exhausted</Alert>;
 * }
 * console.log(`${Math.round(utilizationRatio * 100)}% used`, data?.data.length);
 * ```
 */
export function useBudgetAlerts(
  budgetId: string | undefined,
  params?: ListBudgetAlertsParams,
  options: UseBudgetAlertsOptions = {},
): UseBudgetAlertsResult {
  const astroid = useAstroidClient();
  const {
    enabled = true,
    refetchInterval,
    interval,
    staleTime,
    warningThreshold = 80,
    exceededThreshold = 100,
  } = options;

  assertThreshold('warningThreshold', warningThreshold);
  assertThreshold('exceededThreshold', exceededThreshold);

  const effectiveInterval = refetchInterval ?? interval ?? false;
  const isQueryEnabled = Boolean(budgetId) && enabled;

  const alertsQuery = useQuery<Paginated<BudgetAlert>, Error>({
    queryKey: budgetAlertKeys.list(budgetId ?? '', params),
    queryFn: () => astroid.budgets.listAlerts(budgetId as string, params),
    enabled: isQueryEnabled,
    refetchInterval: effectiveInterval,
    staleTime,
  });

  const utilizationQuery = useQuery<BudgetUtilization, Error>({
    queryKey: queryKeys.budgets.utilization(budgetId ?? ''),
    queryFn: () => astroid.budgets.utilization(budgetId as string),
    enabled: isQueryEnabled,
    refetchInterval: effectiveInterval,
    staleTime,
  });

  const refetch = useCallback(async () => {
    const [alertsResult] = await Promise.all([
      alertsQuery.refetch(),
      utilizationQuery.refetch(),
    ]);
    return alertsResult;
  }, [alertsQuery.refetch, utilizationQuery.refetch]);

  return {
    ...alertsQuery,
    refetch,
    utilizationRatio: computeUtilizationRatio(utilizationQuery.data),
    thresholdStatus: classifyThresholdStatus(
      utilizationQuery.data,
      warningThreshold,
      exceededThreshold,
    ),
  };
}

export function useBudgetAlertSubscriptions(
  budgetId: string | undefined,
  params?: ListBudgetAlertsParams,
  options: UseBudgetAlertsOptions = {},
): UseBudgetAlertsResult {
  return useBudgetAlerts(budgetId, params, options);
}

/**
 * Fetch configured budget threshold alerts using the threshold-oriented API name.
 *
 * The hook shares the alert query key and cache with {@link useBudgetAlerts},
 * so threshold mutations invalidate both views consistently.
 *
 * @param budgetId Budget whose thresholds should be fetched, or `undefined` to disable.
 * @param params Optional status/channel filters and pagination.
 * @param options Optional polling, enabled, threshold and cache freshness controls.
 * @returns A TanStack Query result containing the configured threshold alerts.
 */
export function useBudgetThresholds(
  budgetId: string | undefined,
  params?: ListBudgetAlertsParams,
  options: UseBudgetAlertsOptions = {},
): UseBudgetAlertsResult {
  return useBudgetAlerts(budgetId, params, options);
}
