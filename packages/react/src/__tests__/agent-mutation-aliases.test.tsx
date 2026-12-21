/** Tests for the `use<Action>Mutation` agent hook aliases (issue #690). */

import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useCreateAgentMutation, useUpdateAgentMutation } from '../hooks/useAgentMutations.js';
import { useCreateAgentMutation as exportedCreate, useUpdateAgentMutation as exportedUpdate } from '../index.js';
import { AGENT_A, createMockClient, createWrapper } from './test-utils.js';
import type { Agent, CreateAgentParams } from '@astroid/types';

const CREATE_PARAMS: CreateAgentParams = {
  name: 'New Agent',
  capabilities: ['trade'],
  initialBudget: { currency: 'USD', amount: '100.00' },
};

describe('useCreateAgentMutation', () => {
  it('calls agents.create and invalidates agent queries', async () => {
    const client = createMockClient();
    const { queryClient, Wrapper } = createWrapper(client);
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useCreateAgentMutation(), { wrapper: Wrapper });
    result.current.mutate(CREATE_PARAMS);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.agents.create).toHaveBeenCalledWith(CREATE_PARAMS);
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: expect.arrayContaining(['astroid', 'agents']),
      }),
    );
  });

  it('surfaces a failed mutation as an error', async () => {
    const client = createMockClient();
    client.agents.create = vi.fn(async (): Promise<Agent> => {
      throw new Error('create failed');
    });
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useCreateAgentMutation(), { wrapper: Wrapper });
    result.current.mutate(CREATE_PARAMS);

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('create failed');
  });
});

describe('useUpdateAgentMutation', () => {
  it('calls agents.update with the id and params', async () => {
    const client = createMockClient();
    const { Wrapper } = createWrapper(client);

    const { result } = renderHook(() => useUpdateAgentMutation(), { wrapper: Wrapper });
    result.current.mutate({ id: AGENT_A.id, params: { name: 'Renamed' } });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.agents.update).toHaveBeenCalledWith(AGENT_A.id, { name: 'Renamed' });
  });
});

describe('agent mutation alias exports', () => {
  it('exports both hooks from the package index', () => {
    expect(exportedCreate).toBe(useCreateAgentMutation);
    expect(exportedUpdate).toBe(useUpdateAgentMutation);
  });
});
