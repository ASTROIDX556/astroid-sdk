/**
 * Issue #700 — retry and exponential backoff wrapper configuration.
 *
 * Verifies that retry attempts preserve correlation IDs and request headers,
 * and that retry exhaustion surfaces the final error after the configured
 * number of attempts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Astroid } from '../index.js';

const CORRELATION_HEADER = 'x-correlation-id';
const REQUEST_ID_HEADER = 'x-request-id';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('Issue #700 — retry header and backoff configuration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('preserves auth, correlation ID, request ID and custom headers across retries', async () => {
    const captured: Record<string, string>[] = [];
    let attempts = 0;

    const mockFetch = vi.fn().mockImplementation(async (_url: string | URL, opts?: RequestInit) => {
      captured.push({ ...((opts?.headers as Record<string, string>) ?? {}) });
      attempts++;
      if (attempts < 3) {
        return jsonResponse({ error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } }, 503);
      }
      return jsonResponse({ data: { id: 'w1' } });
    });

    const client = new Astroid({
      apiKey: 'sk_test_retry_headers',
      baseUrl: 'https://api.test/v1',
      fetch: mockFetch as unknown as typeof fetch,
      retries: 2,
      minTimeout: 10,
      maxTimeout: 50,
      factor: 2,
      jitter: false,
    });

    const promise = client.http.get('/wallets/w1', {
      correlationId: 'corr-retry-123',
      requestId: 'req-retry-123',
      headers: { 'x-custom-header': 'keep-me' },
    });
    await vi.runAllTimersAsync();
    const response = await promise;

    expect(response.status).toBe(200);
    expect(attempts).toBe(3);
    expect(captured).toHaveLength(3);

    for (const headers of captured) {
      expect(headers['authorization']).toBe('Bearer sk_test_retry_headers');
      expect(headers[CORRELATION_HEADER]).toBe('corr-retry-123');
      expect(headers[REQUEST_ID_HEADER]).toBe('req-retry-123');
      expect(headers['x-custom-header']).toBe('keep-me');
    }
    expect(new Set(captured.map((headers) => headers[CORRELATION_HEADER])).size).toBe(1);
  });

  it('exhausts retries and throws after the configured attempt count, preserving headers', async () => {
    const captured: Record<string, string>[] = [];
    let attempts = 0;

    const mockFetch = vi.fn().mockImplementation(async (_url: string | URL, opts?: RequestInit) => {
      captured.push({ ...((opts?.headers as Record<string, string>) ?? {}) });
      attempts++;
      return jsonResponse({ error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } }, 503);
    });

    const client = new Astroid({
      apiKey: 'sk_test_retry_exhaust',
      baseUrl: 'https://api.test/v1',
      fetch: mockFetch as unknown as typeof fetch,
      retries: 2,
      minTimeout: 10,
      maxTimeout: 50,
      factor: 2,
      jitter: false,
    });

    const promise = client.http.get('/wallets/w1', { correlationId: 'corr-exhaust' });
    const expectation = expect(promise).rejects.toThrow();
    await vi.runAllTimersAsync();
    await expectation;

    // 1 initial attempt + 2 retries.
    expect(attempts).toBe(3);
    expect(captured.every((headers) => headers[CORRELATION_HEADER] === 'corr-exhaust')).toBe(true);
  });

  it('applies factor-based exponential delays between retries', async () => {
    let attempts = 0;
    const mockFetch = vi.fn().mockImplementation(async () => {
      attempts++;
      if (attempts < 3) {
        return jsonResponse({ error: { code: 'SERVICE_UNAVAILABLE', message: 'down' } }, 503);
      }
      return jsonResponse({ data: { ok: true } });
    });

    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    const client = new Astroid({
      apiKey: 'sk_test_retry_delays',
      baseUrl: 'https://api.test/v1',
      fetch: mockFetch as unknown as typeof fetch,
      retries: 2,
      minTimeout: 10,
      maxTimeout: 25,
      factor: 3,
      jitter: false,
    });

    const promise = client.http.get('/wallets/w1');
    await vi.runAllTimersAsync();
    await promise;

    expect(attempts).toBe(3);
    const delays = setTimeoutSpy.mock.calls
      .map((call) => call[1])
      .filter((delay): delay is number => typeof delay === 'number' && delay > 0);
    // Attempt 1 delay: 10ms; attempt 2: 10 * 3 = 30ms capped at 25ms.
    expect(delays).toContain(10);
    expect(delays).toContain(25);
  });
});
