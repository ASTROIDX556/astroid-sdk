/**
 * Issue #602 — agent create / get / list with input sanitization.
 *
 * `fetch` is mocked under a real `HttpClient`, so these tests exercise the
 * whole request path (URL, method, body, envelope unwrapping, typed errors)
 * without touching a live API.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpClient } from '@astroid/core';
import { NotFoundError, RateLimitError } from '@astroid/errors';
import type { Agent } from '@astroid/types';

import {
  AgentResource,
  AstroidValidationError,
  createAgent,
  getAgent,
  listAgents,
  sanitizeAgentId,
  sanitizeCreateAgentParams,
  sanitizeListAgentsParams,
} from '../index.js';

const BASE_URL = 'https://api.test.astroid.dev/v1';

const AGENT: Agent = {
  id: 'agt_1',
  organizationId: 'org_1',
  name: 'Treasury bot',
  role: 'FINANCE',
  status: 'ACTIVE',
  capabilities: ['transfer'],
  metadata: {},
  createdAt: '2026-12-20T10:00:00.000Z',
  updatedAt: '2026-12-20T10:00:00.000Z',
};

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

/** An HttpClient whose transport is a mocked `fetch`, with retries disabled. */
function setup(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const res of responses) fetchMock.mockResolvedValueOnce(res);
  const http = new HttpClient({
    apiKey: 'sk_test_123',
    baseUrl: BASE_URL,
    fetch: fetchMock,
    retry: false,
  });
  return { http, fetchMock };
}

/** The URL and init of the n-th fetch call. */
function call(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, n = 0) {
  const [input, init] = fetchMock.mock.calls[n] ?? [];
  const url = new URL(typeof input === 'string' ? input : String((input as Request).url ?? input));
  return { url, init: init ?? {} };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createAgent', () => {
  it('POSTs a sanitized payload to /agents and returns the created agent', async () => {
    const { http, fetchMock } = setup(jsonResponse(201, { success: true, data: AGENT }));

    const agent = await createAgent(http, {
      name: '  Treasury bot\t',
      description: ' Pays invoices \n',
      capabilities: [' transfer ', 'transfer'],
      initialBudget: { currency: ' USDC ', amount: ' 500.00 ' },
      ...({ injected: 'drop me' } as object),
    });

    expect(agent).toEqual(AGENT);
    const { url, init } = call(fetchMock);
    expect(init.method).toBe('POST');
    expect(url.pathname.endsWith('/agents')).toBe(true);
    expect(JSON.parse(String(init.body))).toEqual({
      name: 'Treasury bot',
      description: 'Pays invoices',
      capabilities: ['transfer'],
      initialBudget: { currency: 'USDC', amount: '500.00' },
    });
  });

  it('rejects malformed input locally without calling fetch', async () => {
    const { http, fetchMock } = setup();
    await expect(
      createAgent(http, {
        name: '   ',
        capabilities: ['trade'],
        initialBudget: { currency: 'USDC', amount: '1' },
      }),
    ).rejects.toBeInstanceOf(AstroidValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces API failures as typed errors', async () => {
    const { http } = setup(
      jsonResponse(
        429,
        { success: false, error: { code: 'RATE_LIMITED', message: 'Slow down' } },
        { 'retry-after': '3' },
      ),
    );
    await expect(
      createAgent(http, {
        name: 'Bot',
        capabilities: ['trade'],
        initialBudget: { currency: 'USDC', amount: '1' },
      }),
    ).rejects.toBeInstanceOf(RateLimitError);
  });
});

describe('getAgent', () => {
  it('GETs /agents/:id with a trimmed id', async () => {
    const { http, fetchMock } = setup(jsonResponse(200, { success: true, data: AGENT }));

    await expect(getAgent(http, '  agt_1 ')).resolves.toEqual(AGENT);
    const { url, init } = call(fetchMock);
    expect(init.method ?? 'GET').toBe('GET');
    expect(url.pathname.endsWith('/agents/agt_1')).toBe(true);
  });

  it.each([
    ['blank', '   '],
    ['a dot-segment', '..'],
    ['a control character', 'agt_\u00001'],
    ['a non-string', 42 as unknown as string],
  ])('rejects %s id without calling fetch', async (_label, id) => {
    const { http, fetchMock } = setup();
    await expect(getAgent(http, id)).rejects.toBeInstanceOf(AstroidValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps a 404 to NotFoundError', async () => {
    const { http } = setup(
      jsonResponse(404, { success: false, error: { code: 'NOT_FOUND', message: 'No agent' } }),
    );
    await expect(getAgent(http, 'agt_missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('is also available as AgentResource#getAgent', async () => {
    const { http } = setup(jsonResponse(200, { success: true, data: AGENT }));
    await expect(new AgentResource(http).getAgent('agt_1')).resolves.toEqual(AGENT);
  });
});

describe('listAgents', () => {
  it('GETs /agents with trimmed filters and drops blank ones', async () => {
    const { http, fetchMock } = setup(
      jsonResponse(200, {
        success: true,
        data: [AGENT],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      }),
    );

    const page = await listAgents(http, {
      search: '  bot ',
      tag: '   ',
      status: 'ACTIVE',
      limit: 10,
    });

    expect(page.data).toEqual([AGENT]);
    expect(page.meta.total).toBe(1);
    const { url } = call(fetchMock);
    expect(url.pathname.endsWith('/agents')).toBe(true);
    expect(url.searchParams.get('search')).toBe('bot');
    expect(url.searchParams.has('tag')).toBe(false);
    expect(url.searchParams.get('status')).toBe('ACTIVE');
    expect(url.searchParams.get('limit')).toBe('10');
  });

  it('works with no filters', async () => {
    const { http, fetchMock } = setup(jsonResponse(200, { success: true, data: [] }));
    await expect(listAgents(http)).resolves.toMatchObject({ data: [] });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('rejects an invalid status filter without calling fetch', async () => {
    const { http, fetchMock } = setup();
    await expect(
      listAgents(http, { status: 'SLEEPING' as unknown as 'ACTIVE' }),
    ).rejects.toBeInstanceOf(AstroidValidationError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('sanitizers', () => {
  it('sanitizeAgentId trims and returns the id', () => {
    expect(sanitizeAgentId(' agt_9 ')).toBe('agt_9');
    expect(sanitizeAgentId('agt/special')).toBe('agt/special');
    expect(() => sanitizeAgentId('.')).toThrow(AstroidValidationError);
  });

  it('sanitizeCreateAgentParams does not mutate its input', () => {
    const input = {
      name: ' Bot ',
      capabilities: ['a', 'a'],
      initialBudget: { currency: 'XLM', amount: '1' },
    };
    const snapshot = structuredClone(input);
    const out = sanitizeCreateAgentParams(input);
    expect(input).toEqual(snapshot);
    expect(out).toEqual({
      name: 'Bot',
      capabilities: ['a'],
      initialBudget: { currency: 'XLM', amount: '1' },
    });
  });

  it('sanitizeListAgentsParams keeps numbers and enums untouched', () => {
    expect(sanitizeListAgentsParams({ page: 2, order: 'asc', search: '\tx\n' })).toEqual({
      page: 2,
      order: 'asc',
      search: 'x',
    });
  });
});
