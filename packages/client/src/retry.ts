/**
 * `@astroid/client` — modular retry policy.
 *
 * A single import point for every piece of the SDK's retry behaviour:
 *
 * - {@link backoffDelay} — exponential backoff with full jitter.
 * - {@link isRetryableStatus} — the transient-status predicate (`429` and any
 *   `5xx`; never other `4xx`).
 * - {@link computeRetryDelay} — combines the two and honours `Retry-After` on
 *   `429` responses.
 * - {@link createRetryMiddleware} — the middleware that configures the
 *   transport's per-request retry policy.
 *
 * Keeping these in one module makes the policy easy to unit-test in isolation
 * and to reuse outside the transport (for example around Stellar Horizon calls
 * made directly by an agent runtime).
 *
 * @module
 */

import type { BackoffStrategy, RetryOptions } from '@astroid/core';

export {
  backoffDelay,
  isRetryableStatus,
  parseRetryAfter,
  sleep,
  type RetryOptions,
  type RetryConfig,
  type RetryMiddlewareOptions,
} from '@astroid/core';

/**
 * Flat retry shorthand accepted by {@link AstroidClientConfig}.
 *
 * Each field is normalised into the core {@link RetryOptions} shape. Longer
 * names win when more than one alias of the same setting is supplied.
 */
export interface RetryShorthandOptions {
  /** Maximum retries after the first attempt (canonical shorthand). */
  retries?: number;
  /** Alias for `retries`. */
  maxRetries?: number;
  /** Base delay in ms (legacy alias). */
  retryDelay?: number;
  /** Minimum/base backoff delay in ms. */
  minTimeout?: number;
  /** Alias for `minTimeout`. */
  baseDelay?: number;
  /** Alias for `minTimeout`. */
  baseDelayMs?: number;
  /** Alias for `minTimeout`. */
  initialDelayMs?: number;
  /** Maximum backoff delay in ms. */
  maxTimeout?: number;
  /** Alias for `maxTimeout`. */
  maxDelay?: number;
  /** Alias for `maxTimeout`. */
  maxDelayMs?: number;
  /** Exponential growth factor between retries. */
  backoffFactor?: number;
  /** Alias for `backoffFactor`. */
  factor?: number;
  /** HTTP statuses that should be retried. */
  retryableStatuses?: number[];
  /** Alias for `retryableStatuses`. */
  retryableStatusCodes?: number[];
  /** Apply full jitter to backoff delays. */
  jitter?: boolean;
  /** Optional custom backoff strategy. */
  backoffStrategy?: BackoffStrategy;
}

/**
 * Resolve the flat retry shorthand (`retries`, `minTimeout`, `maxTimeout`,
 * `factor`, …) into the core {@link RetryOptions} block.
 *
 * Only supplied fields are included, so the result can be merged over an
 * existing retry config without clobbering defaults. Canonical names win over
 * their aliases (`retries` > `maxRetries`, `minTimeout` > `baseDelay` >
 * `baseDelayMs` > `retryDelay`, `maxTimeout` > `maxDelay` > `maxDelayMs`,
 * `backoffFactor` > `factor`, `retryableStatuses` > `retryableStatusCodes`).
 *
 * @param options Flat shorthand options.
 * @returns A partial {@link RetryOptions} block.
 *
 * @example
 * ```ts
 * resolveRetryOptions({ retries: 3, minTimeout: 100, maxTimeout: 2_000, factor: 2 });
 * // => { maxRetries: 3, baseDelayMs: 100, maxDelayMs: 2000, backoffFactor: 2 }
 * ```
 */
export function resolveRetryOptions(options: RetryShorthandOptions): RetryOptions {
  const retry: RetryOptions = {};

  const maxRetries = options.retries ?? options.maxRetries;
  if (maxRetries !== undefined) retry.maxRetries = maxRetries;

  const baseDelayMs =
    options.minTimeout ??
    options.baseDelay ??
    options.baseDelayMs ??
    options.initialDelayMs ??
    options.retryDelay;
  if (baseDelayMs !== undefined) retry.baseDelayMs = baseDelayMs;

  const maxDelayMs = options.maxTimeout ?? options.maxDelay ?? options.maxDelayMs;
  if (maxDelayMs !== undefined) retry.maxDelayMs = maxDelayMs;

  const backoffFactor = options.backoffFactor ?? options.factor;
  if (backoffFactor !== undefined) retry.backoffFactor = backoffFactor;

  const retryableStatuses = options.retryableStatuses ?? options.retryableStatusCodes;
  if (retryableStatuses !== undefined) retry.retryableStatuses = retryableStatuses;

  if (options.jitter !== undefined) retry.jitter = options.jitter;
  if (options.backoffStrategy !== undefined) retry.backoffStrategy = options.backoffStrategy;

  return retry;
}


export {
  createRetryMiddleware,
  retryMiddleware,
  computeRetryDelay,
  type RetryMiddlewareConfig,
} from './middleware/retry.js';
