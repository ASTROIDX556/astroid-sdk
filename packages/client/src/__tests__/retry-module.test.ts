import { describe, expect, it } from 'vitest';
import {
  backoffDelay,
  computeRetryDelay,
  createRetryMiddleware,
  isRetryableStatus,
  resolveRetryOptions,
  retryMiddleware,
  type RetryConfig,
} from '../retry.js';

const CONFIG: RetryConfig = { maxRetries: 3, baseDelayMs: 100, maxDelayMs: 1_000 };

describe('@astroid/client retry module', () => {
  it('exposes the retry policy primitives from a single entry point', () => {
    expect(typeof backoffDelay).toBe('function');
    expect(typeof isRetryableStatus).toBe('function');
    expect(typeof computeRetryDelay).toBe('function');
    expect(typeof createRetryMiddleware).toBe('function');
    expect(retryMiddleware).toBe(createRetryMiddleware);
  });

  it('classifies transient statuses only', () => {
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(500)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(504)).toBe(true);
    expect(isRetryableStatus(400)).toBe(false);
    expect(isRetryableStatus(401)).toBe(false);
  });

  it('honours Retry-After on 429 responses', () => {
    expect(computeRetryDelay(1, CONFIG, 429, 0.05)).toBe(50);
    // Retry-After is capped at maxDelayMs.
    expect(computeRetryDelay(1, CONFIG, 429, 5)).toBe(1_000);
  });

  it('falls back to full-jitter exponential backoff', () => {
    expect(computeRetryDelay(1, CONFIG, 503, undefined, () => 0.5)).toBe(50);
    expect(computeRetryDelay(2, CONFIG, 503, undefined, () => 0.5)).toBe(100);
    expect(computeRetryDelay(10, CONFIG, 503, undefined, () => 1)).toBe(1_000);
  });
});

describe('resolveRetryOptions', () => {
  it('maps retries, minTimeout, maxTimeout and factor to core retry options', () => {
    expect(
      resolveRetryOptions({ retries: 4, minTimeout: 100, maxTimeout: 2_000, factor: 3 }),
    ).toEqual({
      maxRetries: 4,
      baseDelayMs: 100,
      maxDelayMs: 2_000,
      backoffFactor: 3,
    });
  });

  it('omits fields that were not supplied and preserves retryable statuses and jitter', () => {
    expect(resolveRetryOptions({ retryableStatuses: [429, 503], jitter: false })).toEqual({
      retryableStatuses: [429, 503],
      jitter: false,
    });
    expect(resolveRetryOptions({})).toEqual({});
  });

  it('prefers canonical shorthand names over aliases', () => {
    expect(
      resolveRetryOptions({
        retries: 5,
        maxRetries: 1,
        minTimeout: 50,
        baseDelay: 10,
        baseDelayMs: 20,
        retryDelay: 30,
        maxTimeout: 500,
        maxDelay: 100,
        maxDelayMs: 200,
        backoffFactor: 2.5,
        factor: 9,
        retryableStatuses: [429],
        retryableStatusCodes: [500],
      }),
    ).toEqual({
      maxRetries: 5,
      baseDelayMs: 50,
      maxDelayMs: 500,
      backoffFactor: 2.5,
      retryableStatuses: [429],
    });
  });
});
