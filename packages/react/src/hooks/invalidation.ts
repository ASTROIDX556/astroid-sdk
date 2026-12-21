/**
 * Shared cache-invalidation helpers for `@astroid/react` mutation hooks.
 *
 * Every mutation hook lets callers opt out of the built-in invalidation with
 * `invalidateOnSuccess: false`, or add extra query keys with
 * `invalidateQueries`. The helpers in this module resolve those options and
 * run the invalidation through the active TanStack Query `QueryClient`.
 *
 * @module
 */

import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * A static list of query keys, or a function that derives keys from the
 * mutation result and variables.
 */
export type InvalidationKeySource<TData, TVariables> =
  | readonly QueryKey[]
  | ((data: TData, variables: TVariables) => readonly QueryKey[]);

/**
 * Configurable invalidation options accepted by mutation hooks.
 *
 * @typeParam TData The mutation result type.
 * @typeParam TVariables The mutation variables type.
 */
export interface MutationInvalidationOptions<TData, TVariables> {
  /**
   * Whether the hook invalidates its default query keys after a successful
   * mutation. Defaults to `true`.
   */
  invalidateOnSuccess?: boolean;
  /**
   * Extra query keys to invalidate after a successful mutation. Pass an array
   * of keys, or a function that receives the mutation result and variables.
   */
  invalidateQueries?: InvalidationKeySource<TData, TVariables>;
}

/**
 * Resolve a configured invalidation source into a list of query keys.
 *
 * @param source Static key list, a key-producing function, or `undefined`.
 * @param data The mutation result passed to a function source.
 * @param variables The mutation variables passed to a function source.
 * @returns The query keys to invalidate.
 */
export function resolveInvalidationKeys<TData, TVariables>(
  source: InvalidationKeySource<TData, TVariables> | undefined,
  data: TData,
  variables: TVariables,
): readonly QueryKey[] {
  if (!source) return [];
  return typeof source === 'function' ? source(data, variables) : source;
}

/**
 * Invalidate a list of query keys in parallel.
 *
 * @param queryClient The active TanStack Query client.
 * @param keys The query keys to invalidate.
 * @returns A promise that resolves when every invalidation finishes.
 */
export async function invalidateKeys(
  queryClient: QueryClient,
  keys: readonly QueryKey[],
): Promise<void> {
  await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/**
 * Run the default and custom invalidations for a successful mutation.
 *
 * @param queryClient The active TanStack Query client.
 * @param options The hook's invalidation options.
 * @param data The mutation result.
 * @param variables The mutation variables.
 * @param defaultKeys Query keys invalidated unless `invalidateOnSuccess` is `false`.
 * @returns A promise that resolves when every invalidation finishes.
 */
export async function runMutationInvalidation<TData, TVariables>(
  queryClient: QueryClient,
  options: MutationInvalidationOptions<TData, TVariables> | undefined,
  data: TData,
  variables: TVariables,
  defaultKeys: readonly QueryKey[],
): Promise<void> {
  if (options?.invalidateOnSuccess !== false) {
    await invalidateKeys(queryClient, defaultKeys);
  }
  await invalidateKeys(
    queryClient,
    resolveInvalidationKeys(options?.invalidateQueries, data, variables),
  );
}
