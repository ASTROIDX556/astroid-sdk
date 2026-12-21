/**
 * Runtime type guards for core Astroid entities (issue #601).
 *
 * TypeScript types disappear at runtime, so data that crosses a trust boundary
 * — an HTTP response, a webhook body, a message on a queue, a value read back
 * from storage — has to be checked before it can be treated as an
 * {@link Agent}, {@link Wallet} or {@link Budget}. These guards accept
 * `unknown`, never throw, and narrow the value for TypeScript's control flow.
 *
 * They are deliberately dependency-free structural checks (no Zod) so they are
 * cheap enough to run on every response. Required fields and enum members are
 * verified; optional fields are only checked when present, and free-form JSON
 * (`metadata`) is only checked to be an object. For full schema validation with
 * error messages, use the Zod schemas in `./schemas.ts`.
 *
 * @example
 * ```ts
 * import { isAgent, isWallet, isBudget } from '@astroid/types';
 *
 * const body: unknown = await res.json();
 * if (isAgent(body.data)) {
 *   console.log(body.data.status); // narrowed to Agent
 * }
 * ```
 *
 * @module
 */

import type { AssetBalance, Agent, Budget, Wallet, WalletBalance } from './entities.js';
import { BudgetPeriod, StellarNetwork, WalletStatus, WalletType } from './enums.js';
import { isAgentEntity } from './agent.js';
import { AgentSchema, BudgetSchema, WalletSchema } from './schemas.js';

/* -------------------------------------------------------------------------- */
/* Primitive helpers                                                           */
/* -------------------------------------------------------------------------- */

type UnknownRecord = Record<string, unknown>;

/** Whether `value` is a non-null, non-array object. */
function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether an optional field is absent, `null`, or a string. */
function isOptionalNullableString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === 'string';
}

/** Whether `value` is a decimal string such as `"100"`, `"-0.5"` or `"1000.0000000"`. */
function isDecimalString(value: unknown): value is string {
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value);
}

/** Every value of a `const` enum object, as a readonly string list. */
function enumValues(enumObject: Record<string, string>): readonly string[] {
  return Object.freeze(Object.values(enumObject));
}

const WALLET_TYPE_VALUES = enumValues(WalletType);
const WALLET_STATUS_VALUES = enumValues(WalletStatus);
const STELLAR_NETWORK_VALUES = enumValues(StellarNetwork);
const BUDGET_PERIOD_VALUES = enumValues(BudgetPeriod);

/* -------------------------------------------------------------------------- */
/* Enum guards                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Runtime type guard: whether `value` is a valid {@link WalletType}.
 *
 * @example
 * ```ts
 * isWalletType('TREASURY'); // true
 * isWalletType('treasury'); // false — values are case-sensitive
 * ```
 */
export function isWalletType(value: unknown): value is WalletType {
  return typeof value === 'string' && WALLET_TYPE_VALUES.includes(value);
}

/**
 * Runtime type guard: whether `value` is a valid {@link WalletStatus}.
 *
 * @example
 * ```ts
 * isWalletStatus('FROZEN'); // true
 * ```
 */
export function isWalletStatus(value: unknown): value is WalletStatus {
  return typeof value === 'string' && WALLET_STATUS_VALUES.includes(value);
}

/**
 * Runtime type guard: whether `value` is a valid {@link StellarNetwork}.
 *
 * @example
 * ```ts
 * isStellarNetwork('TESTNET'); // true
 * ```
 */
export function isStellarNetwork(value: unknown): value is StellarNetwork {
  return typeof value === 'string' && STELLAR_NETWORK_VALUES.includes(value);
}

/**
 * Runtime type guard: whether `value` is a valid {@link BudgetPeriod}.
 *
 * @example
 * ```ts
 * isBudgetPeriod('MONTHLY'); // true
 * ```
 */
export function isBudgetPeriod(value: unknown): value is BudgetPeriod {
  return typeof value === 'string' && BUDGET_PERIOD_VALUES.includes(value);
}

/* -------------------------------------------------------------------------- */
/* Entity guards                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Runtime type guard for an {@link Agent} deserialized from JSON.
 *
 * Checks the required identity, role, status, capability and timestamp fields,
 * that `metadata` is an object, and that optional nullable fields are strings
 * when present.
 *
 * @param value - Any value, typically a parsed API response body.
 * @returns `true` when `value` has the shape of an {@link Agent}.
 *
 * @example
 * ```ts
 * if (!isAgent(payload)) throw new TypeError('Expected an agent');
 * payload.capabilities; // string[]
 * ```
 */
export function isAgent(value: unknown): value is Agent {
  if (!isAgentEntity(value)) return false;
  const v = value as unknown as UnknownRecord;
  return (
    isRecord(v['metadata']) &&
    isOptionalNullableString(v['primaryWalletId']) &&
    isOptionalNullableString(v['description']) &&
    isOptionalNullableString(v['provider']) &&
    isOptionalNullableString(v['model']) &&
    isOptionalNullableString(v['deletedAt'])
  );
}

/**
 * Runtime type guard for a {@link Wallet} deserialized from JSON.
 *
 * Checks the required identity fields, the Stellar address, and that
 * `walletType`, `network` and `status` are known enum members.
 *
 * @param value - Any value, typically a parsed API response body.
 * @returns `true` when `value` has the shape of a {@link Wallet}.
 *
 * @example
 * ```ts
 * const wallets = (body.data as unknown[]).filter(isWallet);
 * ```
 */
export function isWallet(value: unknown): value is Wallet {
  if (!isRecord(value)) return false;
  return (
    typeof value['id'] === 'string' &&
    typeof value['organizationId'] === 'string' &&
    typeof value['stellarAddress'] === 'string' &&
    value['stellarAddress'].length > 0 &&
    isWalletType(value['walletType']) &&
    isStellarNetwork(value['network']) &&
    isWalletStatus(value['status']) &&
    typeof value['createdAt'] === 'string' &&
    typeof value['updatedAt'] === 'string' &&
    isOptionalNullableString(value['agentId']) &&
    isOptionalNullableString(value['label']) &&
    isOptionalNullableString(value['deletedAt'])
  );
}

/**
 * Zod-backed runtime type guard for an {@link Agent} API DTO.
 *
 * Validates the full entity shape with {@link AgentSchema}, including enum
 * values and ISO-8601 timestamps, and narrows the value to {@link Agent}.
 *
 * @param value - Any value, typically a parsed API response body.
 * @returns `true` when `value` matches the Agent DTO schema.
 *
 * @example
 * ```ts
 * const body: unknown = await res.json();
 * if (isAgentDto(body.data)) console.log(body.data.status);
 * ```
 */
export function isAgentDto(value: unknown): value is Agent {
  return AgentSchema.safeParse(value).success;
}

/**
 * Zod-backed runtime type guard for a {@link Wallet} API DTO.
 *
 * Validates the full entity shape with {@link WalletSchema}, including enum
 * values and ISO-8601 timestamps, and narrows the value to {@link Wallet}.
 *
 * @param value - Any value, typically a parsed API response body.
 * @returns `true` when `value` matches the Wallet DTO schema.
 */
export function isWalletDto(value: unknown): value is Wallet {
  return WalletSchema.safeParse(value).success;
}

/**
 * Zod-backed runtime type guard for a {@link Budget} API DTO.
 *
 * Validates the full entity shape with {@link BudgetSchema}, including the
 * budget period enum and ISO-8601 timestamps, and narrows the value to
 * {@link Budget}.
 *
 * @param value - Any value, typically a parsed API response body.
 * @returns `true` when `value` matches the Budget DTO schema.
 *
 * @example
 * ```ts
 * if (isBudgetDto(payload)) {
 *   console.log(`${payload.spent} / ${payload.limitAmount} ${payload.currency}`);
 * }
 * ```
 */
export function isBudgetDto(value: unknown): value is Budget {
  return BudgetSchema.safeParse(value).success;
}

/**
 * Runtime type guard for a single {@link AssetBalance} line.
 *
 * @example
 * ```ts
 * isAssetBalance({ asset: 'XLM', balance: '10.5' }); // true
 * ```
 */
export function isAssetBalance(value: unknown): value is AssetBalance {
  if (!isRecord(value)) return false;
  return (
    typeof value['asset'] === 'string' &&
    isDecimalString(value['balance']) &&
    isOptionalNullableString(value['issuer'])
  );
}

/**
 * Runtime type guard for a {@link WalletBalance} snapshot.
 *
 * @example
 * ```ts
 * if (isWalletBalance(body.data)) {
 *   body.data.balances.forEach((b) => console.log(b.asset, b.balance));
 * }
 * ```
 */
export function isWalletBalance(value: unknown): value is WalletBalance {
  if (!isRecord(value)) return false;
  return (
    typeof value['walletId'] === 'string' &&
    typeof value['stellarAddress'] === 'string' &&
    isStellarNetwork(value['network']) &&
    Array.isArray(value['balances']) &&
    value['balances'].every(isAssetBalance) &&
    typeof value['updatedAt'] === 'string'
  );
}

/**
 * Runtime type guard for a {@link Budget} deserialized from JSON.
 *
 * Checks the required identity fields, that `limitAmount`, `spent` and
 * `remaining` are decimal strings, that `period` is a known
 * {@link BudgetPeriod}, and the boolean flags and timestamps.
 *
 * @param value - Any value, typically a parsed API response body.
 * @returns `true` when `value` has the shape of a {@link Budget}.
 *
 * @example
 * ```ts
 * if (isBudget(payload) && payload.enabled) {
 *   console.log(`${payload.spent} / ${payload.limitAmount} ${payload.currency}`);
 * }
 * ```
 */
export function isBudget(value: unknown): value is Budget {
  if (!isRecord(value)) return false;
  return (
    typeof value['id'] === 'string' &&
    typeof value['organizationId'] === 'string' &&
    typeof value['name'] === 'string' &&
    typeof value['currency'] === 'string' &&
    isDecimalString(value['limitAmount']) &&
    isDecimalString(value['spent']) &&
    isDecimalString(value['remaining']) &&
    isBudgetPeriod(value['period']) &&
    typeof value['periodStart'] === 'string' &&
    typeof value['rollover'] === 'boolean' &&
    typeof value['enabled'] === 'boolean' &&
    typeof value['createdAt'] === 'string' &&
    typeof value['updatedAt'] === 'string' &&
    isOptionalNullableString(value['parentBudgetId']) &&
    isOptionalNullableString(value['agentId']) &&
    isOptionalNullableString(value['deletedAt'])
  );
}

/* -------------------------------------------------------------------------- */
/* Collection + assertion helpers                                              */
/* -------------------------------------------------------------------------- */

/**
 * Whether `value` is an array whose every element passes `guard`.
 *
 * @example
 * ```ts
 * if (isArrayOf(body.data, isAgent)) {
 *   body.data; // Agent[]
 * }
 * ```
 */
export function isArrayOf<T>(value: unknown, guard: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every((item) => guard(item));
}

/**
 * Assert that `value` passes `guard`, throwing a `TypeError` naming `label`
 * otherwise. Useful at trust boundaries where a malformed payload is a bug.
 *
 * @throws {TypeError} When `value` does not pass `guard`.
 *
 * @example
 * ```ts
 * const agent = assertType(body.data, isAgent, 'Agent');
 * ```
 */
export function assertType<T>(
  value: unknown,
  guard: (item: unknown) => item is T,
  label: string,
): T {
  if (!guard(value)) {
    throw new TypeError(`Value is not a valid ${label}.`);
  }
  return value;
}
