/**
 * Input sanitization for the agent resource methods (issue #602).
 *
 * Validation (`./validation.ts`, `./schemas.ts`) decides whether input is
 * *acceptable*; sanitization decides what is actually *sent*. Every agent
 * request runs both, in this order:
 *
 * 1. validate the caller's raw input (field-addressed error messages);
 * 2. sanitize it into a canonical wire payload — strings trimmed, control
 *    characters removed, blank optional values and unknown keys dropped;
 * 3. re-check the sanitized payload against the Zod wire contract.
 *
 * The SDK stays thin: no business rules live here, only normalization that
 * makes requests deterministic and keeps stray whitespace or control
 * characters out of URLs, query strings and persisted names.
 *
 * @module
 */

import { normalizeCreateAgentDto } from '@astroid/types';
import type { CreateAgentParams, ListAgentsParams } from '@astroid/types';
import { AstroidValidationError } from './errors.js';

/** C0/C1 control characters (tabs and newlines included) — never valid in ids or names. */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/g;

/** Non-global twin of {@link CONTROL_CHARACTERS}, safe for repeated `.test()` calls. */
// eslint-disable-next-line no-control-regex
const HAS_CONTROL_CHARACTER = /[\u0000-\u001F\u007F-\u009F]/;

/** Remove control characters and surrounding whitespace from a string. */
function cleanString(value: string): string {
  return value.replace(CONTROL_CHARACTERS, ' ').trim();
}

/**
 * Sanitize an agent id before it is placed in a request path.
 *
 * Trims surrounding whitespace and rejects ids carrying control characters or
 * dot-segments (`.` / `..`), which could otherwise alter the request path even
 * after percent-encoding. Other characters are left to `encodeURIComponent`.
 *
 * @param agentId - The id as supplied by the caller (already known to be a string).
 * @returns The trimmed id, safe to percent-encode into `/agents/:id`.
 * @throws {AstroidValidationError} When the id is blank, holds control
 *   characters, or is a dot-segment.
 *
 * @example
 * ```ts
 * sanitizeAgentId('  agt_123 '); // 'agt_123'
 * sanitizeAgentId('..');         // throws AstroidValidationError
 * ```
 */
export function sanitizeAgentId(agentId: string): string {
  const trimmed = agentId.trim();
  if (
    trimmed === '' ||
    HAS_CONTROL_CHARACTER.test(trimmed) ||
    trimmed === '.' ||
    trimmed === '..'
  ) {
    throw new AstroidValidationError(
      'Agent validation failed: "agentId" must be a non-empty id without control characters or dot-segments.',
      { field: 'agentId', received: agentId },
    );
  }
  return trimmed;
}

/**
 * Build the canonical `POST /agents` payload from already-validated params.
 *
 * Trims every string, strips control characters from the display name and
 * description, drops blank capabilities and repeated capabilities, and drops
 * keys that are not part of {@link CreateAgentParams} so stray properties never
 * reach the API. `metadata` is forwarded as-is (it is free-form JSON).
 *
 * @param params - Creation params that passed `validateCreateAgentParams`.
 * @returns A new, sanitized params object; the input is not mutated.
 *
 * @example
 * ```ts
 * sanitizeCreateAgentParams({
 *   name: '  Treasury bot\n',
 *   capabilities: ['transfer', ' transfer ', ''],
 *   initialBudget: { currency: ' USDC ', amount: ' 100.00 ' },
 * });
 * // → { name: 'Treasury bot', capabilities: ['transfer'],
 * //     initialBudget: { currency: 'USDC', amount: '100.00' } }
 * ```
 */
export function sanitizeCreateAgentParams(params: CreateAgentParams): CreateAgentParams {
  const normalized = normalizeCreateAgentDto(params);
  const sanitized: CreateAgentParams = {
    ...normalized,
    name: cleanString(normalized.name),
    capabilities: [...new Set(normalized.capabilities)],
  };
  if (sanitized.description !== undefined) {
    sanitized.description = cleanString(sanitized.description);
  }
  if (sanitized.primaryWalletId !== undefined) {
    sanitized.primaryWalletId = sanitized.primaryWalletId.trim();
  }
  return sanitized;
}

/** String-valued filters on {@link ListAgentsParams} that are trimmed before sending. */
const STRING_LIST_FILTERS = ['cursor', 'tag', 'search', 'from', 'to'] as const;

/**
 * Normalize list filters before they are validated and serialized.
 *
 * Trims free-text filters (`search`, `tag`, `cursor`, `from`, `to`), removes
 * control characters from them, and drops any that end up blank — a blank
 * `search` would otherwise be sent as `search=` and match nothing. Limits are
 * clamped to the supported range, and unsupported order values are omitted.
 *
 * @param params - The caller's list filters.
 * @returns A new params object; the input is not mutated.
 *
 * @example
 * ```ts
 * sanitizeListAgentsParams({ search: '  bot ', tag: '   ', limit: 10 });
 * // → { search: 'bot', limit: 10 }
 * ```
 */
export function sanitizeListAgentsParams<T extends Partial<ListAgentsParams>>(params: T): T {
  const sanitized: Record<string, unknown> = { ...params };
  if (sanitized['order'] !== 'asc' && sanitized['order'] !== 'desc') {
    delete sanitized['order'];
  }
  if (sanitized['limit'] !== undefined) {
    const limit = sanitized['limit'];
    if (typeof limit === 'number') {
      if (Number.isFinite(limit)) {
        sanitized['limit'] = Math.min(200, Math.max(1, Math.floor(limit)));
      } else {
        delete sanitized['limit'];
      }
    }
  }
  for (const key of STRING_LIST_FILTERS) {
    const value = sanitized[key];
    if (typeof value === 'string') {
      const cleaned = cleanString(value);
      if (cleaned === '') {
        delete sanitized[key];
      } else {
        sanitized[key] = cleaned;
      }
    }
  }
  const limit = sanitized['limit'];
  if (typeof limit === 'number') {
    if (!Number.isFinite(limit)) {
      delete sanitized['limit'];
    } else {
      sanitized['limit'] = Math.min(200, Math.max(1, Math.floor(limit)));
    }
  }
  const order = sanitized['order'];
  if (order !== undefined && order !== 'asc' && order !== 'desc') {
    delete sanitized['order'];
  }
  for (const [key, value] of Object.entries(sanitized)) {
    if (value === undefined) delete sanitized[key];
  }
  if (sanitized.order !== undefined && sanitized.order !== 'asc' && sanitized.order !== 'desc') {
    delete sanitized.order;
  }
  return sanitized as T;
}
