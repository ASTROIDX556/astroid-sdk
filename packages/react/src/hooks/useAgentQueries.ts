/**
 * `useAgents` / `useAgent` — read hooks for the agent resource (issue #603).
 *
 * Both wrap TanStack Query's `useQuery` around the `agents` namespace of the
 * {@link Astroid} client supplied by `<AstroidProvider>`, and cache under the
 * shared {@link queryKeys}.agents namespace so the agent mutation hooks
 * (`useCreateAgent`, `useUpdateAgent`, …) and `invalidateQueries.agents`
 * keep them fresh automatically.
 *
 * ```tsx
 * import { useAgents, useAgent } from '@astroid/react';
 *
 * function AgentTable() {
 *   const [page, setPage] = useState(1);
 *   const { data, isLoading, isPlaceholderData } = useAgents({ status: 'ACTIVE', page, limit: 25 });
 *   …
 * }
 *
 * function AgentDetail({ id }: { id: string }) {
 *   const { data: agent, isLoading, error } = useAgent(id);
 *   …
 * }
 * ```
 *
 * @module
 */

import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { Agent, ListAgentsParams, Paginated } from '@astroid/types';
import { queryKeys } from '../query-keys.js';
import { useAstroidClient } from '../hooks.js';

/**
 * TanStack Query options accepted by {@link useAgents}.
 *
 * Every `useQuery` option except the ones the hook owns (`queryKey`,
 * `queryFn`) — e.g. `enabled`, `staleTime`, `refetchInterval`,
 * `placeholderData`, `retry`.
 */
export type UseAgentsOptions = Omit<
  UseQueryOptions<
    Paginated<Agent>,
    Error,
    Paginated<Agent>,
    ReturnType<typeof queryKeys.agents.list>
  >,
  'queryKey' | 'queryFn'
>;

/**
 * TanStack Query options accepted by {@link useAgent}.
 *
 * Every `useQuery` option except `queryKey` and `queryFn`. A supplied
 * `enabled: false` is combined with the hook's own "has an id" check.
 */
export type UseAgentOptions = Omit<
  UseQueryOptions<Agent, Error, Agent, ReturnType<typeof queryKeys.agents.detail>>,
  'queryKey' | 'queryFn'
>;

/**
 * Fetch one page of agents, optionally filtered.
 *
 * - Filters and pagination (`status`, `role`, `tag`, `search`, `page`,
 *   `limit`, `cursor`, `order`, `from`, `to`) are passed to
 *   `astroid.agents.list` as-is, where they are validated and sanitized.
 * - Results are cached under `queryKeys.agents.list(params)`, so each filter
 *   combination has its own cache entry and any agent mutation refreshes it.
 * - The previous page stays on screen while the next one loads
 *   (`placeholderData: keepPreviousData`), so paginated tables don't flash
 *   empty; check `isPlaceholderData` to show a subtle loading state. Pass your
 *   own `placeholderData` to override.
 *
 * @param params  Optional filters and pagination parameters.
 * @param options Optional TanStack Query options (see {@link UseAgentsOptions}).
 * @returns A TanStack Query result whose `data` is a {@link Paginated} list of
 *   {@link Agent}s.
 *
 * @example
 * ```tsx
 * const { data, isLoading, error } = useAgents({ status: 'ACTIVE', limit: 25 });
 * if (isLoading) return <p>Loading agents…</p>;
 * if (error) return <p>{error.message}</p>;
 * return <ul>{data?.data.map((a) => <li key={a.id}>{a.name}</li>)}</ul>;
 * ```
 */
export function useAgents(
  params?: ListAgentsParams,
  options: UseAgentsOptions = {},
): UseQueryResult<Paginated<Agent>, Error> {
  const astroid = useAstroidClient();
  return useQuery({
    placeholderData: keepPreviousData,
    ...options,
    queryKey: queryKeys.agents.list(params),
    queryFn: () => astroid.agents.list(params),
  });
}

/**
 * Look up an agent in every cached agent list, so a detail view opened from a
 * list renders instantly while the authoritative detail request runs.
 */
function findAgentInCachedLists(queryClient: QueryClient, id: string): Agent | undefined {
  const lists = queryClient.getQueriesData<Paginated<Agent>>({
    queryKey: queryKeys.agents.list(),
  });
  for (const [, page] of lists) {
    const match = page?.data.find((agent) => agent.id === id);
    if (match) return match;
  }
  return undefined;
}

/**
 * Fetch a single agent by id.
 *
 * - The query stays idle (no request, `fetchStatus: 'idle'`) until a
 *   non-blank `id` is provided, so it can be called unconditionally with a
 *   route param that may not be ready yet.
 * - Results are cached under `queryKeys.agents.detail(id)`.
 * - When the agent is already present in a cached {@link useAgents} page it is
 *   shown immediately as placeholder data (`isPlaceholderData: true`) while
 *   the fresh detail request completes. Pass your own `placeholderData` to
 *   override.
 * - API failures surface as typed `@astroid/errors` instances on `error`
 *   (e.g. `NotFoundError` for an unknown id).
 *
 * @param id      The agent id, or `undefined` to keep the query idle.
 * @param options Optional TanStack Query options (see {@link UseAgentOptions}).
 * @returns A TanStack Query result whose `data` is the {@link Agent}.
 *
 * @example
 * ```tsx
 * const { data: agent, isLoading, error } = useAgent(params.agentId);
 * if (isLoading) return <Spinner />;
 * if (error) return <p>{error.message}</p>;
 * return <h1>{agent?.name}</h1>;
 * ```
 */
export function useAgent(
  id: string | undefined,
  options: UseAgentOptions = {},
): UseQueryResult<Agent, Error> {
  const astroid = useAstroidClient();
  const queryClient = useQueryClient();
  const hasId = typeof id === 'string' && id.trim().length > 0;
  const { enabled, ...rest } = options;

  return useQuery({
    placeholderData: () => (hasId ? findAgentInCachedLists(queryClient, id) : undefined),
    ...rest,
    queryKey: queryKeys.agents.detail(id ?? ''),
    queryFn: () => astroid.agents.get(id as string),
    enabled: hasId && enabled !== false,
  });
}
