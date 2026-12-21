export * from './calculator.js';
export * from './budget.js';
export * from './helpers.js';
export {
  BudgetAmountSchema,
  BudgetAssetIdentifierSchema,
  BudgetThresholdActionPolicySchema,
  BudgetThresholdAssetCodeSchema,
  BudgetThresholdConfigSchema,
  BudgetThresholdLimitAmountSchema,
  BudgetThresholdPercentSchema,
  BudgetThresholdSchema,
  CreateBudgetDtoSchema,
  UpdateBudgetDtoSchema,
  CreateBudgetThresholdDtoSchema,
  UpdateBudgetThresholdDtoSchema,
  SetBudgetThresholdsDtoSchema,
  BudgetUtilizationSchema,
  parseCreateBudgetDto,
  parseUpdateBudgetDto,
  parseCreateBudgetThresholdDto,
  parseBudgetThresholdConfigDto,
  parseBudgetUtilizationDto,
  isValidCreateBudgetDto,
  isValidUpdateBudgetDto,
  isValidCreateBudgetThresholdDto,
  isValidBudgetThresholdConfigDto,
  isValidBudgetUtilizationDto,
  type BudgetThreshold,
  type BudgetThresholdActionPolicy,
  type BudgetThresholdConfig,
  type CreateBudgetDto,
  type UpdateBudgetDto,
  type CreateBudgetThresholdDto,
  type ValidatedBudgetUtilization,
} from './schemas.js';

export * from "./threshold-notifications.js";
// `metrics.ts`/`validation.ts` both define `SpendRequest`, and `metrics.ts`/
// `utils.ts` both export `calculateUtilization` with different signatures
// (spent/limit vs. BigInt-safe per-asset allocation) — re-export explicitly,
// aliasing the allocation variant, to avoid duplicate-export ambiguity.
export {
  calculateUtilization as calculateBudgetAllocation,
  calculateBudgetUtilization,
  isBudgetExceeded,
  type AssetUtilization,
  type BudgetAmount,
  type BudgetUtilizationInput,
  type BudgetUtilizationResult,
} from './utils.js';
export {
  calculateUtilization,
  isThresholdExceeded,
  estimateBurnRate,
  type SpendRequest,
  type UtilizationResult,
  type ThresholdResult,
  type BurnRateResult,
} from './metrics.js';
export {
  checkBudgetLimit,
  validateRemainingAllowance,
  validateDailyLimit,
  validateAssetSpendingCap,
  validateBudgetSpending,
  type BudgetValidationResult,
  type BudgetSpendingValidationResult,
  type SpendingLimitViolation,
  type SpendingLimitViolationType,
  type ValidateDailyLimitOptions,
  type ValidateBudgetSpendingOptions,
} from './validation.js';

export {
  DEFAULT_BUDGET_THRESHOLDS,
  createBudgetThresholdMonitor,
  evaluateBudgetThresholds,
  evaluateBudgetUtilization,
  getHighestReachedThreshold,
  normalizeBudgetThresholds,
  type BudgetThresholdAlert,
  type BudgetThresholdDefinition,
  type BudgetThresholdEvaluation,
  type BudgetThresholdInput,
  type BudgetThresholdLevel,
  type BudgetThresholdListener,
  type BudgetThresholdMatch,
  type BudgetThresholdMonitor,
  type BudgetThresholdMonitorOptions,
  type BudgetThresholdOptions,
  type BudgetThresholdSubject,
} from './thresholds.js';
export {
  DEFAULT_UTILIZATION_THRESHOLDS,
  checkBudgetUtilization,
  type BudgetStatus,
  type BudgetStatusWarning,
  type BudgetUtilizationOptions,
} from './utilization-check.js';
export {
  assertValidThresholdPercent,
  assertValidUtilizationThreshold,
  createBudgetAlert,
  deleteBudgetAlert,
  getBudgetAlert,
  isValidBudgetAlertChannel,
  listBudgetAlerts,
  subscribeToBudgetAlerts,
  updateBudgetAlert,
  BudgetAlertValidationError,
  BUDGET_ALERT_THRESHOLDS,
  type BudgetAlert,
  type BudgetAlertCallback,
  type BudgetAlertChannel,
  type BudgetAlertSubscription,
  type BudgetAlertSubscriptionOptions,
  type CreateBudgetAlertInput,
  type UpdateBudgetAlertInput,
  type ListBudgetAlertsParams,
} from './alerts.js';
export {
  BudgetClient,
  checkBudgetThreshold,
  classifyAllocation,
  deriveAllocationStatus,
  isAllocationExhausted,
  toBudgetQuery,
  DEFAULT_ALLOCATION_THRESHOLDS,
  type BudgetHttpClient,
  type BudgetThresholdCheckResult,
  type BudgetQuery,
  type BudgetRequestOptions,
  type DeriveAllocationOptions,
  type ListBudgetsParams,
} from './budget.js';
export { requestBudgetAdjustment, type BudgetAdjustmentOptions } from './adjustments.js';
export type {
  BudgetAdjustmentRequest,
  BudgetAdjustmentResponse,
  BudgetAdjustmentState,
  BudgetAdjustmentStatus,
} from '@astroid/types';
export {
  validateSimulationRequest,
  resolveBudgetWindow,
  resolveBudgetRemaining,
  isBudgetExpired,
  toBudgetCheckResult,
  type ValidateSimulationOptions,
} from './simulation.js';
export {
  getBudgetExpenditureSummary,
  assertValidExpenditureSummaryQuery,
  budgetExpenditurePath,
  isValidExpenditureThreshold,
  BudgetExpenditureValidationError,
  DEFAULT_BUDGET_EXPENDITURE_THRESHOLD_PERCENT,
  type BudgetExpenditureSummary,
  type BudgetExpenditureSummaryParams,
} from './expenditure.js';
export {
  CreateBudgetInputSchema,
  UpdateBudgetInputSchema,
  SetBudgetThresholdsInputSchema,
  BudgetThresholdResponseSchema,
  type ValidatedCreateBudgetInput,
  type ValidatedUpdateBudgetInput,
  type ValidatedSetBudgetThresholdsInput,
  type BudgetThresholdResponse,
} from './schemas.js';

import { Resource, type RequestOptionsExtras } from '@astroid/core';
import type {
  Budget,
  BudgetAlert,
  BudgetMetrics,
  BudgetExpenditureSummary,
  BudgetExpenditureSummaryParams,
  BudgetHistoryEntry,
  BudgetPeriod,
  BudgetSimulationCheckResult,
  BudgetSimulationInput,
  BudgetSimulationResult,
  BudgetUtilization,
  ConsumeBudgetInput,
  CreateBudgetAlertInput,
  CreateBudgetInput,
  ListBudgetAlertsParams,
  Paginated,
  PaginatedResponse,
  PaginationParams,
  UpdateBudgetAlertInput,
  UpdateBudgetInput,
} from '@astroid/types';
import { type BudgetHttpClient, type BudgetRequestOptions } from './budget.js';
import { validateSimulationRequest, type ValidateSimulationOptions } from './simulation.js';
import { assertValidExpenditureSummaryQuery, budgetExpenditurePath } from './expenditure.js';
import { toBudgetQuery } from './budget.js';
import {
  assertValidThresholdPercent,
  isValidBudgetAlertChannel,
  BudgetAlertValidationError,
  subscribeToBudgetAlerts,
  type BudgetAlertCallback,
  type BudgetAlertSubscription,
} from './alerts.js';
import { requestBudgetAdjustment } from './adjustments.js';
import {
  parseBudgetThresholdConfigDto,
  parseCreateBudgetDto,
  parseUpdateBudgetDto,
  type BudgetThresholdConfig,
} from './schemas.js';
import type {
  BudgetAdjustmentRequest,
  BudgetAdjustmentResponse,
  DecimalString,
} from '@astroid/types';

/** Filters accepted by {@link BudgetResource.list}. */
export interface BudgetListParams extends PaginationParams {
  period?: BudgetPeriod;
  enabled?: boolean;
  agentId?: string;
  walletId?: string;
  /** Field to sort the returned budgets by. */
  sort?: string;
}

/**
 * The `budgets` namespace on the Astroid client.
 *
 * Budgets are created against an organization/agent, consumed as transactions
 * settle, and can roll over between periods. {@link BudgetResource.consume}
 * records a draw explicitly (the transaction pipeline normally does this for
 * you); {@link BudgetResource.history} returns the audit trail.
 */
export class BudgetResource extends Resource {
  /**
   * Create a new budget.
   *
   * Budget amounts are decimal strings (e.g. `"5000.00"`) so values never
   * round-trip through IEEE-754 floats.
   *
   * @param input The budget to create (name + decimal-string `limitAmount`).
   * @returns The created {@link Budget}.
   *
   * @example
   * ```ts
   * const budget = await asteroid.budgets.create({ name: 'Q3 Ops', limitAmount: '5000.00' });
   * ```
   */
  async create(input: CreateBudgetInput): Promise<Budget> {
    const validated = parseCreateBudgetDto(input);
    const res = await this.client.post<Budget>('/budgets', validated);
    return res.data;
  }

  /**
   * Create a new budget (`createBudget` spelling).
   *
   * Identical to {@link BudgetResource.create}; provided so callers using the
   * `createBudget` / `getBudget` / `listBudgets` / `updateBudget` /
   * `getBudgetUtilization` / `resetBudget` naming don't need to guess.
   *
   * @param input The budget to create (name + decimal-string `limitAmount`).
   * @returns The created {@link Budget}.
   *
   * @example
   * ```ts
   * const budget = await asteroid.budgets.createBudget({ name: 'Q3 Ops', limitAmount: '5000.00' });
   * ```
   */
  async createBudget(input: CreateBudgetInput): Promise<Budget> {
    return this.create(input);
  }

  /**
   * Request dynamic allocation adjustment for a budget (issue #466).
   *
   * @param budgetId      The unique identifier of the budget to adjust.
   * @param amount        The adjustment amount.
   * @param justification Reason or metadata explaining the adjustment.
   * @param options       Extra request options forwarded to the transport.
   * @returns             The pending or resolved adjustment response.
   */
  async requestAdjustment(
    budgetId: string,
    amount: DecimalString | number,
    justification?: string | Record<string, unknown> | BudgetAdjustmentRequest,
    options?: RequestOptionsExtras,
  ): Promise<BudgetAdjustmentResponse> {
    return requestBudgetAdjustment(
      this.client as unknown as Parameters<typeof requestBudgetAdjustment>[0],
      budgetId,
      amount,
      justification,
      options,
    );
  }

  /**
   * Fetch a single budget by id.
   *
   * @param budgetId The budget id.
   * @param options Extra request options (timeout, signal, headers) forwarded
   *   to the HTTP client.
   * @returns The {@link Budget}.
   *
   * @example
   * ```ts
   * const budget = await asteroid.budgets.get('bud_1');
   * ```
   */
  async get(budgetId: string, options?: RequestOptionsExtras): Promise<Budget> {
    return this.getData<Budget>(`/budgets/${encodeURIComponent(budgetId)}`, undefined, options);
  }

  /**
   * List budgets, with optional period/scope filters and pagination.
   *
   * @param params Optional period/scope filters and pagination.
   * @returns A paginated list of {@link Budget} records.
   *
   * @example
   * ```ts
   * const { data } = await asteroid.budgets.list({ period: 'MONTHLY', limit: 25 });
   * ```
   */
  async list(params: BudgetListParams = {}): Promise<Paginated<Budget>> {
    return this.listData<Budget>('/budgets', { ...params });
  }

  /**
   * Iterate every budget across all pages.
   *
   * @param params Optional period/scope filters and pagination.
   *
   * @example
   * ```ts
   * for await (const b of asteroid.budgets.iterate({ enabled: true })) {
   *   console.log(b.id, b.limitAmount);
   * }
   * ```
   */
  iterate(params: BudgetListParams = {}): AsyncGenerator<Budget, void, void> {
    return this.iterateData<Budget>('/budgets', { ...params });
  }

  /**
   * Update a budget's limit, period, rollover, or enabled state.
   *
   * Spending limits are decimal strings (e.g. `"7500.00"`).
   *
   * @param budgetId The budget to update.
   * @param input The mutable budget fields.
   * @returns The updated {@link Budget}.
   *
   * @example
   * ```ts
   * const updated = await asteroid.budgets.update('bud_1', { limitAmount: '7500.00' });
   * ```
   */
  async update(budgetId: string, input: UpdateBudgetInput): Promise<Budget> {
    const validated = parseUpdateBudgetDto(input);
    const res = await this.client.patch<Budget>(
      `/budgets/${encodeURIComponent(budgetId)}`,
      validated,
    );
    return res.data;
  }

  /**
   * Configure a budget's threshold policy (limit amount, asset code, warning
   * triggers, and enforcement action policy).
   *
   * Validates `input` against {@link BudgetThresholdConfigSchema} locally
   * before dispatching the HTTP request.
   *
   * @param budgetId The budget to configure thresholds for.
   * @param input    The threshold configuration DTO.
   * @param options  Extra request options forwarded to the HTTP client.
   * @returns        The persisted {@link BudgetThresholdConfig}.
   * @throws {ValidationError} When `input` fails runtime schema validation.
   */
  async configureThreshold(
    budgetId: string,
    input: BudgetThresholdConfig,
    options?: RequestOptionsExtras,
  ): Promise<BudgetThresholdConfig> {
    const validated = parseBudgetThresholdConfigDto(input);
    const res = await this.client.post<BudgetThresholdConfig>(
      `/budgets/${encodeURIComponent(budgetId)}/thresholds`,
      validated,
      options,
    );
    return res.data;
  }

  /**
   * Update a budget's limit, period, rollover, or enabled state
   * (`updateBudget` spelling).
   *
   * Identical to {@link BudgetResource.update}.
   *
   * @param budgetId The budget to update.
   * @param input The mutable budget fields (decimal-string limits).
   * @returns The updated {@link Budget}.
   *
   * @example
   * ```ts
   * const updated = await asteroid.budgets.updateBudget('bud_1', { limitAmount: '7500.00' });
   * ```
   */
  async updateBudget(budgetId: string, input: UpdateBudgetInput): Promise<Budget> {
    return this.update(budgetId, input);
  }

  /**
   * Permanently delete a budget.
   *
   * @param budgetId The budget to delete.
   *
   * @example
   * ```ts
   * await asteroid.budgets.delete('bud_1');
   * ```
   */
  async delete(budgetId: string): Promise<void> {
    await this.client.delete<void>(`/budgets/${encodeURIComponent(budgetId)}`);
  }

  /**
   * Record a draw against a budget, returning the updated budget. Amounts are
   * decimal strings; the API rejects a draw that would exceed the remaining
   * balance unless the budget permits overage.
   *
   * @param budgetId The budget to draw from.
   * @param input The decimal-string `amount` plus optional `transactionId` / `reason`.
   * @returns The updated {@link Budget}.
   *
   * @example
   * ```ts
   * const updated = await asteroid.budgets.consume('bud_1', { amount: '25.00' });
   * ```
   */
  async consume(
    budgetId: string,
    input: ConsumeBudgetInput,
    options?: RequestOptionsExtras,
  ): Promise<Budget> {
    const res = await this.client.post<Budget>(
      `/budgets/${encodeURIComponent(budgetId)}/consume`,
      input,
      options,
    );
    return res.data;
  }

  /**
   * Reset a budget's consumption for the current period back to zero.
   *
   * @param budgetId The budget to reset.
   * @returns The reset {@link Budget}.
   *
   * @example
   * ```ts
   * const reset = await asteroid.budgets.reset('bud_1');
   * ```
   */
  async reset(budgetId: string): Promise<Budget> {
    const res = await this.client.post<Budget>(`/budgets/${encodeURIComponent(budgetId)}/reset`);
    return res.data;
  }

  /**
   * Reset a budget's consumption (`resetBudget` spelling).
   *
   * Identical to {@link BudgetResource.reset}.
   *
   * @param budgetId The budget to reset.
   * @returns The reset {@link Budget}.
   *
   * @example
   * ```ts
   * const reset = await asteroid.budgets.resetBudget('bud_1');
   * ```
   */
  async resetBudget(budgetId: string): Promise<Budget> {
    return this.reset(budgetId);
  }

  /**
   * The budget's consumption history (one entry per draw).
   *
   * @param budgetId The budget whose history to page.
   * @param params Optional pagination.
   * @returns A paginated list of {@link BudgetHistoryEntry} records.
   *
   * @example
   * ```ts
   * const { data } = await asteroid.budgets.history('bud_1', { limit: 25 });
   * ```
   */
  async history(
    budgetId: string,
    params: PaginationParams = {},
    options?: RequestOptionsExtras,
  ): Promise<Paginated<BudgetHistoryEntry>> {
    return this.listData<BudgetHistoryEntry>(
      `/budgets/${encodeURIComponent(budgetId)}/history`,
      { ...params },
      options,
    );
  }

  /**
   * Fetch a single budget by id.
   *
   * This is the fully-qualified alias of {@link BudgetResource.get} exposed for
   * callers who prefer a `getBudget`-style resource API; behaviour is identical.
   *
   * @param budgetId The budget id.
   * @returns The {@link Budget}.
   *
   * @example
   * ```ts
   * const budget = await asteroid.budgets.getBudget('bud_1');
   * ```
   */
  async getBudget(budgetId: string, options?: RequestOptionsExtras): Promise<Budget> {
    return this.getData<Budget>(`/budgets/${encodeURIComponent(budgetId)}`, undefined, options);
  }

  /**
   * List budgets, with optional period/scope filters and pagination.
   *
   * This is the fully-qualified alias of {@link BudgetResource.list} exposed for
   * callers who prefer a `listBudgets`-style resource API; behaviour is identical.
   *
   * @param params Optional period/scope filters and pagination.
   * @returns A paginated list of {@link Budget} records.
   *
   * @example
   * ```ts
   * const { data } = await asteroid.budgets.listBudgets({ agentId: 'agt_1', limit: 25 });
   * ```
   */
  async listBudgets(
    params: BudgetListParams = {},
    options?: RequestOptionsExtras,
  ): Promise<Paginated<Budget>> {
    return this.listData<Budget>('/budgets', { ...params }, options);
  }

  /**
   * Simulate a prospective spend draw against a budget **without committing it**.
   *
   * The API evaluates the request against the budget's active window, currency,
   * and remaining allowance and returns a {@link BudgetSimulationResult}. This is
   * the enforcement path agents / wallets use before executing a transaction.
   *
   * @param budgetId The budget to simulate against.
   * @param input    The prospective draw (`asset` + `amount`).
   * @returns        Whether the draw would be allowed and, if not, why.
   *
   * @example
   * ```ts
   * const result = await asteroid.budgets.simulateBudgetCheck('bud_1', {
   *   asset: 'USDC',
   *   amount: '25.00',
   * });
   * if (!result.allowed) throw new Error(result.restriction ?? 'blocked');
   * ```
   */
  async simulateBudgetCheck(
    budgetId: string,
    input: BudgetSimulationInput,
    options?: RequestOptionsExtras,
  ): Promise<BudgetSimulationResult> {
    const res = await this.client.post<BudgetSimulationResult>(
      `/budgets/${encodeURIComponent(budgetId)}/simulate`,
      input,
      options,
    );
    return res.data;
  }

  /**
   * Simulate a prospective budget allocation without committing it.
   *
   * This is the concise spelling of {@link BudgetResource.simulateBudgetCheck}
   * and uses the same typed request and response contract.
   *
   * @param budgetId The budget to simulate against.
   * @param input The prospective draw (`asset` + `amount`).
   * @param options Extra request options forwarded to the HTTP client.
   * @returns Whether the draw would be allowed and, if not, why.
   *
   * @example
   * ```ts
   * const result = await asteroid.budgets.simulateBudget('bud_1', {
   *   asset: 'USDC',
   *   amount: '25.00',
   * });
   * ```
   */
  async simulateBudget(
    budgetId: string,
    input: BudgetSimulationInput,
    options?: RequestOptionsExtras,
  ): Promise<BudgetSimulationResult> {
    return this.simulateBudgetCheck(budgetId, input, options);
  }

  /**
   * Run the full dry-run validation for a proposed spend: the request is
   * checked locally (expired budget, disabled budget, multi-asset conversion
   * and limit overflow) and then — when the local check passes — forwarded to
   * the API's simulation endpoint for the authoritative evaluation.
   *
   * The returned {@link BudgetSimulationCheckResult} carries typed violations
   * so agents can branch on machine-readable reasons instead of parsing the
   * `explanation` string.
   *
   * @param budgetId The budget to simulate against.
   * @param input    The proposed transaction parameters.
   * @param budget   Optional pre-fetched budget (skips the `get` round-trip).
   * @param options  Evaluation options (custom `now` for tests).
   * @returns        The strongly typed dry-run result.
   * @throws        Propagates API errors when the local check passes and the
   *                remote simulation call fails.
   *
   * @example
   * ```ts
   * const result = await budgets.simulateBudgetCheck('bud_1', {
   *   asset: 'USDC',
   *   amount: '250',
   * });
   * if (!result.allowed) {
   *   throw new Error(result.violations.map((v) => v.message).join('; '));
   * }
   * ```
   */
  async validateBudgetSpend(
    budgetId: string,
    input: BudgetSimulationInput & { conversionRate?: string | number },
    options: { budget?: Budget; simulation?: ValidateSimulationOptions } = {},
    requestOptions?: RequestOptionsExtras,
  ): Promise<BudgetSimulationCheckResult> {
    const budget = options.budget ?? (await this.get(budgetId, requestOptions));
    const local = validateSimulationRequest(budget, input, options.simulation);

    // A locally-rejected draw never reaches the API — the dry-run result is
    // already final and no state was mutated.
    if (!local.allowed) return local;

    const { asset, amount } = input;
    const remote = await this.simulateBudgetCheck(budgetId, { asset, amount }, requestOptions);

    // The remote decision is authoritative: if the API rejects the draw, map
    // its textual violations onto the typed shape while preserving the wire
    // counters (`remainingAfter`, `windowStart`).
    if (!remote.allowed) {
      return {
        ...local,
        allowed: false,
        wouldExceed: remote.wouldExceed || local.wouldExceed,
        afterRemaining: remote.remainingAfter,
        explanation: remote.restriction || local.explanation,
        violations: [
          ...local.violations,
          {
            reason: 'LIMIT_OVERFLOW' as const,
            message: remote.restriction ?? 'The API rejected the simulated draw.',
          },
        ],
      };
    }

    return {
      ...local,
      afterRemaining: remote.remainingAfter,
      explanation: local.explanation,
    };
  }

  /**
   * Retrieve the current utilization snapshot for a budget.
   *
   * @param budgetId The budget to inspect.
   * @returns        Limit, spending, headroom, and the 0..1 utilization ratio
   *                 for the active window (see {@link BudgetUtilization}).
   *
   * @example
   * ```ts
   * const u = await asteroid.budgets.utilization('bud_1');
   * if (u.percent >= 80) console.warn(`budget ${u.percent}% consumed`);
   * ```
   */
  async utilization(budgetId: string, options?: RequestOptionsExtras): Promise<BudgetUtilization> {
    return this.getData<BudgetUtilization>(
      `/budgets/${encodeURIComponent(budgetId)}/utilization`,
      undefined,
      options,
    );
  }

  /**
   * Retrieve the current utilization snapshot for a budget.
   *
   * This is the fully-qualified alias of {@link BudgetResource.utilization}
   * exposed for callers who prefer a `getBudgetUtilization`-style resource API;
   * behaviour is identical.
   *
   * @param budgetId The budget to inspect.
   * @returns        Limit, spending, headroom, and the 0..1 utilization ratio
   *                 for the active window (see {@link BudgetUtilization}).
   *
   * @example
   * ```ts
   * const u = await asteroid.budgets.getBudgetUtilization('bud_1');
   * if (u.state === 'critical' || u.state === 'exhausted') pauseAgent();
   * ```
   */
  async getBudgetUtilization(
    budgetId: string,
    options?: RequestOptionsExtras,
  ): Promise<BudgetUtilization> {
    return this.utilization(budgetId, options);
  }

  /**
   * Retrieve budget utilization metrics and threshold status across budgets (issue #619).
   *
   * @param params Optional query filters including threshold percentage.
   * @param options Extra request options forwarded to the HTTP client.
   * @returns Budget metrics and utilization summary.
   */
  async getBudgetMetrics(
    params: { thresholdPercent?: number; agentId?: string; walletId?: string } = {},
    options?: RequestOptionsExtras,
  ): Promise<BudgetMetrics> {
    return this.getData<BudgetMetrics>('/budgets/metrics', toBudgetQuery(params), options);
  }

  /**
   * Fetch a live expenditure summary for a budget.
   *
   * Returns the amount spent in the reporting window, the remaining headroom,
   * utilization percentages and whether a caller-supplied warning threshold has
   * been reached — all in one round trip. Time-range (`from` / `to`) and
   * `thresholdPercent` filters are validated locally before the request is sent.
   *
   * @param budgetId The budget to summarize.
   * @param params   Optional time range and warning threshold.
   * @param options  Extra request options (timeout, signal, headers).
   * @returns        The structured {@link BudgetExpenditureSummary} snapshot.
   * @throws {BudgetExpenditureValidationError} When the query is invalid — no
   *   request is issued.
   *
   * @example
   * ```ts
   * const summary = await asteroid.budgets.getBudgetExpenditureSummary('bud_1', {
   *   thresholdPercent: 80,
   * });
   * if (summary.thresholdExceeded) console.warn(summary.thresholdWarning);
   * ```
   */
  async getBudgetExpenditureSummary(
    budgetId: string,
    params: BudgetExpenditureSummaryParams = {},
    options?: RequestOptionsExtras,
  ): Promise<BudgetExpenditureSummary> {
    assertValidExpenditureSummaryQuery(budgetId, params);
    return this.getData<BudgetExpenditureSummary>(
      budgetExpenditurePath(budgetId),
      toBudgetQuery(params),
      options,
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Threshold alert subscriptions                                            */
  /* ------------------------------------------------------------------------ */

  /**
   * Create a budget threshold alert subscription.
   *
   * Fires a webhook / email / Slack / dashboard notification when spending
   * reaches `input.thresholdPercent` of the budget limit (commonly `80`).
   *
   * @param budgetId The budget to attach the alert to.
   * @param input Threshold percent, channel and destination.
   * @returns The created {@link BudgetAlert}.
   * @throws {BudgetAlertValidationError} When `input` is structurally invalid.
   *   API transport errors propagate unchanged.
   */
  async createAlert(
    budgetId: string,
    input: CreateBudgetAlertInput,
    options?: RequestOptionsExtras,
  ): Promise<BudgetAlert> {
    assertCreateAlertInput(input);
    const res = await this.client.post<BudgetAlert>(
      `/v1/budgets/${encodeURIComponent(budgetId)}/alerts`,
      input,
      options,
    );
    return res.data;
  }

  /**
   * List the threshold alerts configured on a budget.
   *
   * @param budgetId The budget whose alerts to list.
   * @param params Optional status/channel filters and pagination.
   * @returns A paginated list of {@link BudgetAlert} subscriptions.
   */
  async listAlerts(
    budgetId: string,
    params: ListBudgetAlertsParams = {},
    options?: RequestOptionsExtras,
  ): Promise<Paginated<BudgetAlert>> {
    return this.listData<BudgetAlert>(
      `/v1/budgets/${encodeURIComponent(budgetId)}/alerts`,
      { ...params },
      options,
    );
  }

  /**
   * List the threshold alerts configured on a budget.
   *
   * Paginated-response variant matching the standalone
   * `listBudgetAlerts` helper shape.
   *
   * @param budgetId The budget whose alerts to list.
   * @param params Optional status/channel filters and pagination.
   */
  async listBudgetAlerts(
    budgetId: string,
    params: ListBudgetAlertsParams = {},
    options?: RequestOptionsExtras,
  ): Promise<PaginatedResponse<BudgetAlert>> {
    const page = await this.listAlerts(budgetId, params, options);
    return { data: page.data } as PaginatedResponse<BudgetAlert>;
  }

  /**
   * Retrieve a single budget threshold alert by id.
   *
   * @param budgetId The budget id.
   * @param alertId The alert id.
   */
  async getAlert(
    budgetId: string,
    alertId: string,
    options?: RequestOptionsExtras,
  ): Promise<BudgetAlert> {
    return this.getData<BudgetAlert>(
      `/v1/budgets/${encodeURIComponent(budgetId)}/alerts/${encodeURIComponent(alertId)}`,
      undefined,
      options,
    );
  }

  /**
   * Update a budget threshold alert subscription.
   *
   * @param budgetId The budget id.
   * @param alertId The alert id.
   * @param input Updated threshold percent, channel, destination, or status.
   * @throws {BudgetAlertValidationError} When a supplied field is invalid.
   */
  async updateAlert(
    budgetId: string,
    alertId: string,
    input: UpdateBudgetAlertInput,
    options?: RequestOptionsExtras,
  ): Promise<BudgetAlert> {
    if (input.thresholdPercent !== undefined) {
      assertValidThresholdPercent(input.thresholdPercent);
    }
    if (input.channel !== undefined && !isValidBudgetAlertChannel(input.channel)) {
      throw new BudgetAlertValidationError(
        `Unknown budget alert channel "${String(input.channel)}".`,
        { channel: input.channel },
      );
    }
    const res = await this.client.patch<BudgetAlert>(
      `/v1/budgets/${encodeURIComponent(budgetId)}/alerts/${encodeURIComponent(alertId)}`,
      input,
      options,
    );
    return res.data;
  }

  /**
   * Delete a budget threshold alert subscription.
   *
   * @param budgetId The budget id.
   * @param alertId The alert id to delete.
   */
  async deleteAlert(
    budgetId: string,
    alertId: string,
    options?: RequestOptionsExtras,
  ): Promise<void> {
    await this.client.delete<void>(
      `/v1/budgets/${encodeURIComponent(budgetId)}/alerts/${encodeURIComponent(alertId)}`,
      options,
    );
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
   * @param options          Extra request options forwarded to the HTTP client.
   * @returns The active {@link BudgetAlertSubscription} containing the alert record and an `.unsubscribe()` method.
   * @throws {BudgetAlertValidationError} When parameters fail local validation.
   *
   * @example
   * ```ts
   * const sub = await astroid.budgets.subscribeToBudgetAlerts(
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
    options?: RequestOptionsExtras,
  ): Promise<BudgetAlertSubscription> {
    const mergeOptions = (opts?: BudgetRequestOptions): RequestOptionsExtras | undefined => {
      const merged = { ...options, ...(opts?.signal ? { signal: opts.signal } : {}) };
      return Object.keys(merged).length > 0 ? merged : undefined;
    };
    const http: BudgetHttpClient = {
      get: <T>(path: string, opts?: BudgetRequestOptions): Promise<T> =>
        this.client.get<T>(path, mergeOptions(opts)).then((r) => r.data),
      post: <T>(path: string, body?: unknown, opts?: BudgetRequestOptions): Promise<T> =>
        this.client.post<T>(path, body, mergeOptions(opts)).then((r) => r.data),
      patch: <T>(path: string, body?: unknown, opts?: BudgetRequestOptions): Promise<T> =>
        this.client.patch<T>(path, body, mergeOptions(opts)).then((r) => r.data),
      delete: <T>(path: string, opts?: BudgetRequestOptions): Promise<T> =>
        this.client.delete<T>(path, mergeOptions(opts)).then((r) => r.data),
    };
    return subscribeToBudgetAlerts(http, budgetId, thresholdPercent, callback, options);
  }
}

/** Channels that require a non-empty `target`. */
const TARGETED_ALERT_CHANNELS: readonly string[] = ['EMAIL', 'WEBHOOK', 'SLACK'];

/**
 * Pre-flight validation for {@link BudgetResource.createAlert}, mirroring the
 * standalone `createBudgetAlert` helper so the resource fails fast without a
 * network round-trip.
 */
function assertCreateAlertInput(input: CreateBudgetAlertInput): void {
  assertValidThresholdPercent(input.thresholdPercent);
  if (!isValidBudgetAlertChannel(input.channel)) {
    throw new BudgetAlertValidationError(
      `Unknown budget alert channel "${String(input.channel)}".`,
      {
        channel: input.channel,
      },
    );
  }
  if (
    TARGETED_ALERT_CHANNELS.includes(input.channel) &&
    (typeof input.target !== 'string' || input.target.trim() === '')
  ) {
    throw new BudgetAlertValidationError(
      `A "${input.channel}" alert requires a non-empty target.`,
      {
        channel: input.channel,
      },
    );
  }
}

/**
 * Budget DTOs re-exported from `@astroid/types` so consumers of
 * `@astroid/budget` can use the resource return types without a second import.
 */
export type {
  Budget,
  BudgetAllocationState,
  BudgetAllocationStatus,
  BudgetAllocationThresholds,
  BudgetCheckResult,
  BudgetMetrics,
  BudgetSimulationCheckResult,
  BudgetSimulationRejectionReason,
  BudgetSimulationViolation,
  BudgetSimulationResult,
  BudgetUtilization,
} from '@astroid/types';

/** Alias of {@link BudgetResource} matching the `*sResource` client naming. */
export const BudgetsResource = BudgetResource;
