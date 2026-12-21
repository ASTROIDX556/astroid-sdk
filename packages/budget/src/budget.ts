/**
 * Budget resource client and allocation-tracking helpers.
 *
 * {@link BudgetClient} is a thin, typed wrapper over the Astroid budget
 * endpoints — create, read, update, delete, consume, history and metrics — plus
 * an {@link BudgetClient.allocationStatus | allocationStatus} check that reports
 * how much of a budget's allocation is spent.
 *
 * The client talks to the API through a minimal injected {@link BudgetHttpClient}
 * transport (satisfied by `@astroid/client`), which keeps this package free of a
 * hard dependency on the HTTP layer and makes every method trivial to unit-test
 * with a mocked transport.
 *
 * The allocation helpers ({@link deriveAllocationStatus},
 * {@link classifyAllocation}, {@link isAllocationExhausted}) are pure functions
 * that work offline against a {@link Budget} you already hold.
 *
 * @module
 */

import { BudgetThresholdSchema } from '@astroid/types';
import type {
  Budget,
  BudgetAlert,
  BudgetAllocationState,
  BudgetAllocationStatus,
  BudgetAllocationThresholds,
  BudgetHistoryEntry,
  BudgetHistoryQueryParams,
  BudgetMetrics,
  BudgetSimulationRequest,
  BudgetUtilization,
  BudgetCheckResult,
  ConsumeBudgetInput,
  CreateBudgetAlertInput,
  CreateBudgetInput,
  DecimalString,
  ListBudgetAlertsParams,
  PaginatedResponse,
  PaginationParams,
  UpdateBudgetAlertInput,
  UpdateBudgetInput,
  BudgetAdjustmentRequest,
  BudgetAdjustmentResponse,
} from '@astroid/types';
import { requestBudgetAdjustment } from './adjustments.js';
import { ValidationError } from '@astroid/errors';
import { parseCreateBudgetDto, parseUpdateBudgetDto } from './schemas.js';
import {
  createBudgetAlert,
  listBudgetAlerts,
  getBudgetAlert,
  updateBudgetAlert,
  deleteBudgetAlert,
  subscribeToBudgetAlerts,
  type BudgetAlertCallback,
  type BudgetAlertSubscription,
} from './alerts.js';

/* -------------------------------------------------------------------------- */
/* Transport                                                                   */
/* -------------------------------------------------------------------------- */

/** Query parameters passed to a transport request. */
export type BudgetQuery = Record<string, string | number | boolean | undefined | null>;

/** Per-request options accepted by the transport. */
export interface BudgetRequestOptions {
  query?: BudgetQuery;
  signal?: AbortSignal;
}

/**
 * The minimal HTTP surface {@link BudgetClient} needs. `@astroid/client`'s
 * `Astroid` instance satisfies this shape; tests pass a mock.
 */
export interface BudgetHttpClient {
  get<T>(path: string, options?: BudgetRequestOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: BudgetRequestOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: BudgetRequestOptions): Promise<T>;
  delete<T>(path: string, options?: BudgetRequestOptions): Promise<T>;
}

/** Filter + pagination parameters for listing budgets. */
export interface ListBudgetsParams extends PaginationParams {
  /** Only budgets scoped to this agent. */
  agentId?: string;
  /** Only child budgets of this parent. */
  parentBudgetId?: string;
  /** Only enabled / disabled budgets. */
  enabled?: boolean;
}

/** One budget and the fields to change in a batch update. */
export interface BatchBudgetUpdateInput {
  budgetId: string;
  input: UpdateBudgetInput;
}

/* -------------------------------------------------------------------------- */
/* Query helpers                                                               */
/* -------------------------------------------------------------------------- */

/** Drop `undefined` / `null` entries so they never reach the query string. */
export function toBudgetQuery(params?: object): BudgetQuery {
  const out: BudgetQuery = {};
  if (!params) return out;
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      out[key] = value;
    } else {
      out[key] = String(value);
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Decimal helpers (shared with allocation math)                               */
/* -------------------------------------------------------------------------- */

function toNumber(value: DecimalString | number | undefined | null): number {
  if (value === undefined || value === null) return 0;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function clampFraction(n: number): number {
  if (Number.isNaN(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function formatAmount(n: number): DecimalString {
  return String(Math.max(0, Math.round(n * 1e7) / 1e7));
}

/* -------------------------------------------------------------------------- */
/* Allocation helpers                                                          */
/* -------------------------------------------------------------------------- */

/** Default thresholds used when classifying an allocation. */
export const DEFAULT_ALLOCATION_THRESHOLDS: Required<BudgetAllocationThresholds> = Object.freeze({
  warnAt: 80,
  criticalAt: 95,
});

/**
 * Bucket a utilization percentage (`0`–`100+`) into a {@link BudgetAllocationState}.
 *
 * - `>= 100` → `exhausted`
 * - `>= criticalAt` → `critical`
 * - `>= warnAt` → `warning`
 * - otherwise → `healthy`
 */
export function classifyAllocation(
  percent: number,
  thresholds: BudgetAllocationThresholds = {},
): BudgetAllocationState {
  const warnAt = thresholds.warnAt ?? DEFAULT_ALLOCATION_THRESHOLDS.warnAt;
  const criticalAt = thresholds.criticalAt ?? DEFAULT_ALLOCATION_THRESHOLDS.criticalAt;

  if (percent >= 100) return 'exhausted';
  if (percent >= criticalAt) return 'critical';
  if (percent >= warnAt) return 'warning';
  return 'healthy';
}

/** Whether the budget's own counters indicate its allocation is fully consumed. */
export function isAllocationExhausted(budget: Pick<Budget, 'limitAmount' | 'spent'>): boolean {
  const limit = toNumber(budget.limitAmount);
  if (limit <= 0) return false;
  return toNumber(budget.spent) >= limit;
}

/** Options for {@link deriveAllocationStatus}. */
export interface DeriveAllocationOptions extends BudgetAllocationThresholds {
  /**
   * A prospective spend to test against the remaining allowance. When set, the
   * returned status reflects spending *including* this amount and
   * `wouldExceed` is populated.
   */
  prospectiveSpend?: DecimalString | number;
}

/**
 * Allocation status with remaining-budget percentage and threshold flags.
 *
 * Threshold flags and state use the full-precision utilization ratio. The
 * inherited `percent` and `remainingPercentage` values are rounded for display.
 */
export interface BudgetThresholdCheckResult extends BudgetAllocationStatus {
  /** Share of the limit still available, from `0` to `100`. */
  remainingPercentage: number;
  /** Whether the warning threshold has been reached. */
  warning: boolean;
  /** Whether the critical threshold has been reached. */
  critical: boolean;
  /** Whether the allocation is exhausted or over budget. */
  exceeded: boolean;
}

/**
 * Compute a {@link BudgetAllocationStatus} from a {@link Budget} using only
 * local arithmetic — no network calls.
 *
 * @param budget  The budget to inspect.
 * @param options Threshold overrides and an optional prospective spend.
 */
export function deriveAllocationStatus(
  budget: Budget,
  options: DeriveAllocationOptions = {},
): BudgetAllocationStatus {
  const limit = toNumber(budget.limitAmount);
  const baseSpent = toNumber(budget.spent);
  const prospective = toNumber(options.prospectiveSpend);
  const spent = baseSpent + prospective;

  const utilization = limit > 0 ? clampFraction(spent / limit) : spent > 0 ? 1 : 0;
  const percent = limit > 0 ? Math.round((spent / limit) * 10000) / 100 : spent > 0 ? 100 : 0;
  const remaining = Math.max(0, limit - spent);

  const status: BudgetAllocationStatus = {
    budgetId: budget.id,
    limit: formatAmount(limit),
    spent: formatAmount(spent),
    remaining: formatAmount(remaining),
    utilization,
    percent,
    state: classifyAllocation(percent, options),
  };

  if (options.prospectiveSpend !== undefined) {
    status.wouldExceed = limit > 0 && spent > limit;
  }

  return status;
}

/**
 * Check a budget against warning and critical utilization thresholds.
 *
 * The result includes the normal allocation status, the percentage of the
 * budget that remains, and flags indicating whether the warning, critical, or
 * exhausted thresholds have been reached. Threshold values are percentages;
 * defaults are 80% warning and 95% critical.
 *
 * @param budget The shared budget entity to inspect.
 * @param thresholds Optional warning and critical percentage overrides.
 * @returns The allocation status with remaining percentage and threshold flags.
 *
 * @example
 * ```ts
 * const check = checkBudgetThreshold(budget, { warnAt: 80, criticalAt: 90 });
 * if (check.warning) notifyAgent(check.remainingPercentage);
 * if (check.exceeded) pauseSpending();
 * ```
 */
export function checkBudgetThreshold(
  budget: Budget,
  thresholds: BudgetAllocationThresholds = {},
): BudgetThresholdCheckResult {
  const status = deriveAllocationStatus(budget, thresholds);
  const warnAt = thresholds.warnAt ?? DEFAULT_ALLOCATION_THRESHOLDS.warnAt;
  const criticalAt = thresholds.criticalAt ?? DEFAULT_ALLOCATION_THRESHOLDS.criticalAt;
  const limit = toNumber(status.limit);
  const spent = toNumber(status.spent);
  const hasLimit = limit > 0;
  const percent = hasLimit ? (spent / limit) * 100 : spent > 0 ? 100 : 0;

  return {
    ...status,
    state: classifyAllocation(percent, thresholds),
    remainingPercentage: hasLimit
      ? Math.round(Math.max(0, ((limit - spent) / limit) * 100) * 100) / 100
      : 0,
    warning: percent >= warnAt,
    critical: percent >= criticalAt,
    exceeded: hasLimit ? spent >= limit : spent > 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Client                                                                      */
/* -------------------------------------------------------------------------- */

const BASE_PATH = '/v1/budgets';

/**
 * Options for {@link BudgetClient.getBudgetUtilization}: an optional abort
 * signal plus custom utilization threshold boundaries.
 */
export interface BudgetUtilizationOptions extends BudgetAllocationThresholds {
  /** Optional abort signal forwarded to the transport. */
  signal?: AbortSignal;
}

/**
 * Typed wrapper over the Astroid budget endpoints.
 *
 * @example
 * ```ts
 * import { Astroid } from '@astroid/client';
 * import { BudgetClient } from '@astroid/budget';
 *
 * const budgets = new BudgetClient(new Astroid({ apiKey }));
 * const budget = await budgets.create({ name: 'Q3 Ops', limitAmount: '5000' });
 * const status = await budgets.allocationStatus(budget.id);
 * ```
 */
export class BudgetClient {
  private readonly http: BudgetHttpClient;

  constructor(http: BudgetHttpClient) {
    this.http = http;
  }

  /**
   * Create a new budget.
   *
   * Budget amounts are decimal strings (e.g. `"5000.00"`) so values never
   * round-trip through IEEE-754 floats and lose precision.
   *
   * @param input The budget to create (name + decimal-string `limitAmount`).
   * @returns The created {@link Budget}.
   *
   * @example
   * ```ts
   * import { Astroid } from '@astroid/client';
   * import { BudgetClient } from '@astroid/budget';
   *
   * const budgets = new BudgetClient(new Astroid({ apiKey }) as any);
   * const budget = await budgets.create({ name: 'Q3 Ops', limitAmount: '5000.00' });
   * ```
   */
  async create(input: CreateBudgetInput): Promise<Budget> {
    return this.http.post<Budget>(BASE_PATH, parseCreateBudgetDto(input));
  }

  /**
   * Request a dynamic budget allocation adjustment (issue #466).
   *
   * @param budgetId      The unique identifier of the budget to adjust.
   * @param amount        The adjustment amount.
   * @param justification Justification string or metadata explaining the adjustment.
   * @param options       Optional transport options.
   * @returns             The pending or resolved adjustment response.
   */
  async requestAdjustment(
    budgetId: string,
    amount: DecimalString | number,
    justification?: string | Record<string, unknown> | BudgetAdjustmentRequest,
    options?: BudgetRequestOptions,
  ): Promise<BudgetAdjustmentResponse> {
    return requestBudgetAdjustment(this.http, budgetId, amount, justification, options);
  }

  /**
   * Create a new budget (`createBudget` spelling).
   *
   * Identical to {@link BudgetClient.create}; provided so callers using the
   * `createBudget` / `getBudget` / `listBudgets` / `updateBudget` /
   * `getBudgetUtilization` / `resetBudget` naming from the API reference
   * don't need to guess the shorthand.
   *
   * @param input The budget to create (name + decimal-string `limitAmount`).
   * @returns The created {@link Budget}.
   *
   * @example
   * ```ts
   * const budget = await budgets.createBudget({ name: 'Q3 Ops', limitAmount: '5000.00' });
   * ```
   */
  async createBudget(input: CreateBudgetInput): Promise<Budget> {
    return this.create(input);
  }

  /**
   * Retrieve a single budget by id.
   *
   * @param budgetId The budget id.
   * @returns The {@link Budget}.
   *
   * @example
   * ```ts
   * const budget = await budgets.get('bud_1');
   * ```
   */
  async get(budgetId: string, options?: { signal?: AbortSignal }): Promise<Budget> {
    return this.http.get<Budget>(`${BASE_PATH}/${encodeURIComponent(budgetId)}`, {
      ...(options?.signal ? { signal: options.signal } : {}),
    });
  }

  /**
   * Alias of {@link get} that matches the SDK's `getBudget` resource naming.
   *
   * @example
   * ```ts
   * const budget = await budgets.getBudget('bud_1');
   * ```
   */
  async getBudget(budgetId: string, options?: { signal?: AbortSignal }): Promise<Budget> {
    return this.get(budgetId, options);
  }

  /**
   * List budgets with optional filters and pagination.
   *
   * @param params Optional `agentId` / `parentBudgetId` / `enabled` filters plus pagination.
   * @returns A paginated list of {@link Budget} records.
   *
   * @example
   * ```ts
   * const page = await budgets.list({ agentId: 'agt_1', limit: 25 });
   * for (const b of page.data) console.log(b.id, b.limitAmount);
   * ```
   */
  async list(params?: ListBudgetsParams): Promise<PaginatedResponse<Budget>> {
    return this.http.get<PaginatedResponse<Budget>>(BASE_PATH, { query: toBudgetQuery(params) });
  }

  /**
   * Alias of {@link list} that matches the SDK's `listBudgets` resource naming.
   *
   * @example
   * ```ts
   * const page = await budgets.listBudgets({ agentId: 'agt_1', limit: 25 });
   * ```
   */
  async listBudgets(params?: ListBudgetsParams): Promise<PaginatedResponse<Budget>> {
    return this.list(params);
  }

  /**
   * Simulate a prospective spend against a budget before executing it.
   *
   * The server evaluates the request against the budget's limit, active
   * window and policy rules, returning whether the spend is allowed and the
   * resulting headroom.
   *
   * @example
   * ```ts
   * const result = await budgets.simulateBudgetCheck('bud_1', {
   *   asset: 'USDC',
   *   amount: '250',
   * });
   * if (!result.allowed) {
   *   throw new Error(result.explanation);
   * }
   * ```
   */
  async simulateBudgetCheck(
    budgetId: string,
    request: BudgetSimulationRequest,
  ): Promise<BudgetCheckResult> {
    return this.http.post<BudgetCheckResult>(
      `${BASE_PATH}/${encodeURIComponent(budgetId)}/simulate`,
      request,
    );
  }

  /**
   * Update an existing budget.
   *
   * @param budgetId The budget to update.
   * @param input The mutable budget fields (limit, period, rollover, enabled).
   * @returns The updated {@link Budget}.
   *
   * @example
   * ```ts
   * const updated = await budgets.update('bud_1', { limitAmount: '7500.00' });
   * ```
   */
  async update(budgetId: string, input: UpdateBudgetInput): Promise<Budget> {
    return this.http.patch<Budget>(
      `${BASE_PATH}/${encodeURIComponent(budgetId)}`,
      parseUpdateBudgetDto(input),
    );
  }

  /**
   * Alias of {@link update} that matches the SDK's `updateBudget` resource
   * naming.
   *
   * Spending limits and other monetary fields are sent as **decimal strings**
   * (e.g. `"7500.00"`) so amounts never round-trip through IEEE-754 floats and
   * lose precision.
   *
   * @param budgetId The budget to update.
   * @param input    The mutable budget fields (limit, period, rollover, enabled).
   * @returns        The updated {@link Budget}.
   *
   * @example
   * ```ts
   * const updated = await budgets.updateBudget('bud_1', { limitAmount: '7500.00' });
   * ```
   */
  async updateBudget(budgetId: string, input: UpdateBudgetInput): Promise<Budget> {
    return this.update(budgetId, input);
  }

  /** Update multiple budgets in one request. An empty batch is a no-op. */
  async batchUpdateBudgets(updates: readonly BatchBudgetUpdateInput[]): Promise<Budget[]> {
    if (!Array.isArray(updates)) {
      throw new ValidationError('updates must be an array.', {
        code: 'INVALID_BUDGET_BATCH',
      });
    }
    if (updates.length === 0) return [];

    const budgetIds = new Set<string>();
    for (const update of updates) {
      const budgetId = update?.budgetId;
      if (typeof budgetId !== 'string' || budgetId.trim() === '') {
        throw new ValidationError('Each budget update requires a non-empty budgetId.', {
          code: 'INVALID_BUDGET_BATCH',
        });
      }
      if (budgetIds.has(budgetId)) {
        throw new ValidationError(`Budget "${budgetId}" appears more than once in the batch.`, {
          code: 'INVALID_BUDGET_BATCH',
          details: { budgetId },
        });
      }
      budgetIds.add(budgetId);
    }

    return this.http.patch<Budget[]>(`${BASE_PATH}/batch`, { updates });
  }

  /** Delete a budget. */
  async delete(budgetId: string): Promise<void> {
    await this.http.delete<void>(`${BASE_PATH}/${encodeURIComponent(budgetId)}`);
  }

  /**
   * Record consumption against a budget, returning the updated budget.
   *
   * The consumed `amount` is a decimal string (e.g. `"25.00"`).
   *
   * @param budgetId The budget to draw from.
   * @param input The decimal-string `amount` plus optional `transactionId` / `reason`.
   * @returns The updated {@link Budget}.
   *
   * @example
   * ```ts
   * const updated = await budgets.consume('bud_1', { amount: '25.00' });
   * ```
   */
  async consume(budgetId: string, input: ConsumeBudgetInput): Promise<Budget> {
    return this.http.post<Budget>(`${BASE_PATH}/${encodeURIComponent(budgetId)}/consume`, input);
  }

  /**
   * Reset a budget's consumption for the current period back to zero.
   *
   * @param budgetId The budget to reset.
   * @returns The reset {@link Budget} (spent back to `"0"`).
   *
   * @example
   * ```ts
   * const reset = await budgets.reset('bud_1');
   * ```
   */
  async reset(budgetId: string): Promise<Budget> {
    return this.http.post<Budget>(`${BASE_PATH}/${encodeURIComponent(budgetId)}/reset`);
  }

  /**
   * Reset a budget's consumption (`resetBudget` spelling).
   *
   * Identical to {@link BudgetClient.reset}; provided to match the
   * `createBudget` / `getBudget` / `listBudgets` / `updateBudget` /
   * `getBudgetUtilization` / `resetBudget` resource naming.
   *
   * @param budgetId The budget to reset.
   * @returns The reset {@link Budget}.
   *
   * @example
   * ```ts
   * const reset = await budgets.resetBudget('bud_1');
   * ```
   */
  async resetBudget(budgetId: string): Promise<Budget> {
    return this.reset(budgetId);
  }

  /**
   * Page through a budget's consumption history.
   *
   * Supports keyset (`cursor`) or offset (`page`) pagination plus `from` / `to`
   * date filters, a `transactionId` filter and `minAmount` / `maxAmount` bounds.
   *
   * @param budgetId The budget whose history to page.
   * @param params Optional pagination and amount/date filters.
   * @returns A paginated list of {@link BudgetHistoryEntry} records.
   *
   * @example
   * ```ts
   * const page = await budgets.history('bud_1', { limit: 25 });
   * ```
   */
  async history(
    budgetId: string,
    params?: BudgetHistoryQueryParams,
  ): Promise<PaginatedResponse<BudgetHistoryEntry>> {
    return this.http.get<PaginatedResponse<BudgetHistoryEntry>>(
      `${BASE_PATH}/${encodeURIComponent(budgetId)}/history`,
      { query: toBudgetQuery(params) },
    );
  }

  /**
   * Fetch the server-computed metrics for a budget.
   *
   * @param budgetId The budget to inspect.
   * @returns The {@link BudgetMetrics} snapshot (utilization, spent, remaining).
   *
   * @example
   * ```ts
   * const metrics = await budgets.metrics('bud_1');
   * console.log(metrics.utilization, metrics.remaining);
   * ```
   */
  async metrics(budgetId: string): Promise<BudgetMetrics> {
    return this.http.get<BudgetMetrics>(`${BASE_PATH}/${encodeURIComponent(budgetId)}/metrics`);
  }

  /**
   * Check how much of a budget's allocation is consumed locally.
   *
   * Fetches the budget and derives a {@link BudgetAllocationStatus} locally. Pass
   * `prospectiveSpend` to test whether an upcoming charge would exceed the
   * remaining allowance.
   *
   * @param budgetId The budget to inspect.
   * @param options Threshold overrides and an optional prospective spend.
   * @returns The derived {@link BudgetAllocationStatus}.
   *
   * @example
   * ```ts
   * const status = await budgets.allocationStatus('bud_1', { prospectiveSpend: '100.00' });
   * if (status.wouldExceed) throw new Error('over budget');
   * ```
   */
  async allocationStatus(
    budgetId: string,
    options: DeriveAllocationOptions = {},
  ): Promise<BudgetAllocationStatus> {
    const budget = await this.get(budgetId);
    return deriveAllocationStatus(budget, options);
  }

  /**
   * Fetch the current utilization snapshot for a budget.
   *
   * Queries the server-side utilization endpoint, which evaluates the budget's
   * active window and returns the limit, amount spent, headroom and utilization
   * percentage as decimal-safe values (see {@link BudgetUtilization}).
   *
   * Pass `warnAt` / `criticalAt` to have the client re-bucket the returned
   * {@link BudgetUtilization.state} from its `percent` against custom threshold
   * boundaries instead of the server defaults (`80` / `95`). This is the same
   * classification used by {@link classifyAllocation}, so agents can enforce
   * their own velocity limits without a second round-trip.
   *
   * @param budgetId The budget to inspect.
   * @param options  Optional abort signal and threshold overrides.
   * @returns        The current {@link BudgetUtilization} snapshot.
   *
   * @example
   * ```ts
   * const u = await budgets.getBudgetUtilization('bud_1', { warnAt: 70 });
   * if (u.state === 'critical' || u.state === 'exhausted') pauseAgent();
   * ```
   */
  async getBudgetUtilization(
    budgetId: string,
    options: BudgetUtilizationOptions = {},
  ): Promise<BudgetUtilization> {
    const { signal, ...thresholds } = options;
    const utilization = await this.http.get<BudgetUtilization>(
      `${BASE_PATH}/${encodeURIComponent(budgetId)}/utilization`,
      signal ? { signal } : {},
    );

    if (thresholds.warnAt !== undefined || thresholds.criticalAt !== undefined) {
      return { ...utilization, state: classifyAllocation(utilization.percent, thresholds) };
    }

    return utilization;
  }

  /**
   * Create a budget threshold alert subscription.
   *
   * @param budgetId The budget to attach the alert to.
   * @param input    Threshold percentage, notification channel, and destination.
   */
  async createAlert(budgetId: string, input: CreateBudgetAlertInput): Promise<BudgetAlert> {
    return createBudgetAlert(this.http, budgetId, input);
  }

  /** Alias of {@link createAlert} for threshold-explicit naming. */
  async createThresholdAlert(
    budgetId: string,
    input: CreateBudgetAlertInput,
  ): Promise<BudgetAlert> {
    return this.createAlert(budgetId, input);
  }

  /**
   * List threshold alerts configured on a budget.
   *
   * @param budgetId The budget whose alerts to list.
   * @param params   Optional status and channel filters and pagination.
   */
  async listAlerts(
    budgetId: string,
    params?: ListBudgetAlertsParams,
  ): Promise<PaginatedResponse<BudgetAlert>> {
    return listBudgetAlerts(this.http, budgetId, params);
  }

  /** Alias of {@link listAlerts} for threshold-explicit naming. */
  async listThresholdAlerts(
    budgetId: string,
    params?: ListBudgetAlertsParams,
  ): Promise<PaginatedResponse<BudgetAlert>> {
    return this.listAlerts(budgetId, params);
  }

  /**
   * Retrieve a single budget alert by id.
   *
   * @param budgetId The budget id.
   * @param alertId  The alert id.
   */
  async getAlert(budgetId: string, alertId: string): Promise<BudgetAlert> {
    return getBudgetAlert(this.http, budgetId, alertId);
  }

  /** Alias of {@link getAlert} for threshold-explicit naming. */
  async getThresholdAlert(budgetId: string, alertId: string): Promise<BudgetAlert> {
    return this.getAlert(budgetId, alertId);
  }

  /**
   * Update a budget threshold alert subscription.
   *
   * @param budgetId The budget id.
   * @param alertId  The alert id.
   * @param input    Updated threshold percent, channel, destination, or status.
   */
  async updateAlert(
    budgetId: string,
    alertId: string,
    input: UpdateBudgetAlertInput,
  ): Promise<BudgetAlert> {
    return updateBudgetAlert(this.http, budgetId, alertId, input);
  }

  /** Alias of {@link updateAlert} for threshold-explicit naming. */
  async updateThresholdAlert(
    budgetId: string,
    alertId: string,
    input: UpdateBudgetAlertInput,
  ): Promise<BudgetAlert> {
    return this.updateAlert(budgetId, alertId, input);
  }

  /**
   * Delete a budget threshold alert subscription.
   *
   * @param budgetId The budget id.
   * @param alertId  The alert id to delete.
   */
  async deleteAlert(budgetId: string, alertId: string): Promise<void> {
    return deleteBudgetAlert(this.http, budgetId, alertId);
  }

  /** Alias of {@link deleteAlert} for threshold-explicit naming. */
  async deleteThresholdAlert(budgetId: string, alertId: string): Promise<void> {
    return this.deleteAlert(budgetId, alertId);
  }

  /**
   * Configure budget alert thresholds and validate percentage ranges.
   *
   * @param budgetId The budget id.
   * @param input    The thresholds input containing an array of percentage numbers.
   */
  async setBudgetThresholds(budgetId: string, input: { thresholds: number[] }): Promise<BudgetAlert[]> {
    if (!input || !Array.isArray(input.thresholds)) {
      throw new ValidationError('thresholds must be an array of numbers.', {
        code: 'INVALID_THRESHOLD',
      });
    }
    const thresholds: number[] = [];
    for (const t of input.thresholds) {
      const parsed = BudgetThresholdSchema.safeParse({ thresholdPercent: t });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new ValidationError(
          `Invalid budget threshold payload: ${issue?.message ?? 'thresholdPercent is invalid'}.`,
          {
            code: 'INVALID_THRESHOLD',
            details: { threshold: t, issues: parsed.error.issues },
          },
        );
      }
      thresholds.push(parsed.data.thresholdPercent);
    }
    return this.http.post<BudgetAlert[]>(`${BASE_PATH}/${encodeURIComponent(budgetId)}/thresholds`, {
      thresholds,
    });
  }

  /**
   * Fetch budget alerts with optional filters.
   *
   * @param budgetId The budget id.
   * @param params   Optional query filters for alerts.
   */
  async getBudgetAlerts(budgetId: string, params?: ListBudgetAlertsParams): Promise<BudgetAlert[]> {
    const query = toBudgetQuery({ ...params, budgetId });
    return this.http.get<BudgetAlert[]>(`${BASE_PATH}/${encodeURIComponent(budgetId)}/alerts`, { query });
  }

  /**
   * Subscribe to budget limit utilization alert milestones (issue #443).
   *
   * Registers a threshold alert (e.g. at 80% or 100% of the budget) delivering
   * to a webhook URL, email address, or dashboard notification.
   *
   * @param budgetId         The budget to monitor.
   * @param thresholdPercent Threshold percentage between 1 and 100.
   * @param callback         Webhook URL string, callback function, or subscription options.
   * @returns The active {@link BudgetAlertSubscription} containing the alert record and an `.unsubscribe()` method.
   * @throws {BudgetAlertValidationError} When parameters fail local validation.
   *
   * @example
   * ```ts
   * const sub = await budgets.subscribeToBudgetAlerts(
   *   'bud_1',
   *   80,
   *   'https://agent.example.com/api/budget-webhook'
   * );
   *
   * // To cancel subscription later:
   * await sub.unsubscribe();
   * ```
   */
  async subscribeToBudgetAlerts(
    budgetId: string,
    thresholdPercent: number,
    callback: BudgetAlertCallback,
  ): Promise<BudgetAlertSubscription> {
    return subscribeToBudgetAlerts(this.http, budgetId, thresholdPercent, callback);
  }
}
