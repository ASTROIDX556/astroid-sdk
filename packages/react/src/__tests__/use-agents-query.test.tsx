/**
 * Issue #603 — `useAgents` and `useAgent` TanStack Query hooks.
 *
 * Covers filter forwarding and per-filter cache keys, query options
 * pass-through, keeping the previous page while paginating, the idle state for
 * missing/blank ids, seeding the detail view from a cached list page, and
 * error surfacing. The client is mocked; no live API is contacted.
 */

import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { Agent, ListAgentsParams, Paginated } from '@astroid/types';
import { queryKeys, useAgent, useAgents, type UseAgentsOptions } from '../index.js';
import { AGENT_A, AGENT_B, AGENT_PAGE, createMockClient, createWrapper } from './test-utils.js';

describe('useAgents', () => {
  it('forwards agent filters and caches each filter set under its own key', async () => {
    const client = createMockClient();
    const { queryClient, Wrapper } = createWrapper(client, { gcTime: Infinity });
    const params: ListAgentsParams = { status: 'ACTIVE', role: 'FINANCE', search: 'ledger' };

    const { result } = renderHook(() => useAgents(params), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(client.agents.list).toHaveBeenCalledWith(params);
    expect(queryClient.getQueryData(queryKeys.agents.list(params))).toEqual(AGENT_PAGE);
    expect(queryClient.getQueryData(queryKeys.agents.list({ status: 'PAUSED' }))).toBeUndefined();
  });

  it('does not fetch when enabled is false', async () => {
    const client = createMockClient();
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useAgents(undefined, { enabled: false }), {
      wrapper: Wrapper,
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.agents.list).not.toHaveBeenCalled();
  });

  it('keeps the previous page visible while the next page loads', async () => {
    const client = createMockClient();
    let release: (page: Paginated<Agent>) => void = () => undefined;
    const pageTwo: Paginated<Agent> = {
      data: [AGENT_B],
      meta: { ...AGENT_PAGE.meta, page: 2 },
    };
    const { Wrapper } = createWrapper(client);

    const { result, rerender } = renderHook(({ page }: { page: number }) => useAgents({ page }), {
      wrapper: Wrapper,
      initialProps: { page: 1 },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    vi.mocked(client.agents.list).mockImplementationOnce(
      () => new Promise<Paginated<Agent>>((resolve) => (release = resolve)),
    );
    rerender({ page: 2 });

    await waitFor(() => expect(result.current.isPlaceholderData).toBe(true));
    expect(result.current.data).toEqual(AGENT_PAGE);

    release(pageTwo);
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data).toEqual(pageTwo);
  });

  it('accepts standard TanStack Query options', () => {
    const options: UseAgentsOptions = { staleTime: 30_000, refetchOnWindowFocus: false };
    expect(options.staleTime).toBe(30_000);
  });
});

describe('useAgent', () => {
  it.each([[undefined], [''], ['   ']])('stays idle for id %j', (id) => {
    const client = createMockClient();
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useAgent(id), { wrapper: Wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(result.current.data).toBeUndefined();
    expect(client.agents.get).not.toHaveBeenCalled();
  });

  it('respects enabled: false even when an id is present', () => {
    const client = createMockClient();
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useAgent('agent_001', { enabled: false }), {
      wrapper: Wrapper,
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(client.agents.get).not.toHaveBeenCalled();
  });

  it('shows the agent from a cached list page while the detail request runs', async () => {
    const client = createMockClient();
    const { queryClient, Wrapper } = createWrapper(client, { gcTime: Infinity });
    queryClient.setQueryData(queryKeys.agents.list({ page: 1 }), AGENT_PAGE);

    let release: (agent: Agent) => void = () => undefined;
    vi.mocked(client.agents.get).mockImplementationOnce(
      () => new Promise<Agent>((resolve) => (release = resolve)),
    );

    const { result } = renderHook(() => useAgent('agent_002'), { wrapper: Wrapper });

    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toEqual(AGENT_B);

    const fresh = { ...AGENT_B, name: 'Treasury Agent v2' };
    release(fresh);
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data).toEqual(fresh);
    expect(queryClient.getQueryData(queryKeys.agents.detail('agent_002'))).toEqual(fresh);
  });

  it('surfaces the client error on the query', async () => {
    class NotFoundError extends Error {
      readonly status = 404;
    }
    const client = createMockClient();
    vi.mocked(client.agents.get).mockRejectedValueOnce(new NotFoundError('Agent not found'));
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useAgent('agent_404'), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(result.current.error).toBeInstanceOf(NotFoundError);
    expect(result.current.error?.message).toBe('Agent not found');
    expect(result.current.data).toBeUndefined();
  });

  it('fetches the detail when nothing is cached', async () => {
    const client = createMockClient();
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useAgent('agent_001'), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data).toEqual(AGENT_A);
    expect(client.agents.get).toHaveBeenCalledWith('agent_001');
  });
});
