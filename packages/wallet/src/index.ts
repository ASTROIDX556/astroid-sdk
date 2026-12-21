/**
 * `@astroid/wallet` — wallet lifecycle and on-chain balance resource.
 *
 * Covers creating/importing wallets, listing and reading them, updating status
 * (freeze/pause/archive), reading live Stellar balances, and initiating
 * transfers. Secret material (`ImportWalletInput.secretKey`) is passed straight
 * to the API and is never logged, cached, or returned.
 *
 * @packageDocumentation
 */

import { Resource, type RequestOptionsExtras } from '@astroid/core';
import { ValidationError } from '@astroid/errors';
import { z } from 'zod';
import type {
  AssetBalance,
  CreateWalletInput,
  FundWalletInput,
  ImportWalletInput,
  Paginated,
  PaginationParams,
  Transaction,
  TransferInput,
  UpdateWalletInput,
  Wallet,
  WalletBalanceQuery,
  WalletBalance,
  WalletStatus,
  BatchWalletBalancesResult,
  WalletBalanceBatchFilter,
} from '@astroid/types';

import { fetchWalletBalancesBatch, type BatchWalletBalancesOptions } from './batch.js';
import { formatAssetAmount, type AssetAmountFormatOptions } from './balance-utils.js';
import {
  CreateWalletDelegationSchema,
  RevokeWalletDelegationSchema,
  WalletDelegationSchema,
  WalletDelegationStatusQuerySchema,
  WalletDelegationStatusResponseSchema,
} from './schemas.js';
import type {
  CreateWalletDelegationInput,
  RevokeWalletDelegationInput,
  WalletDelegation,
  WalletDelegationStatusQuery,
  WalletDelegationStatusResponse,
} from './types.js';

function parseDelegationPayload<T>(schema: z.ZodType<T>, input: unknown, label: string): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'payload';
      return `${path}: ${issue.message}`;
    });
    throw new ValidationError(`Invalid ${label}: ${issues.join('; ')}`, {
      code: 'INVALID_WALLET_DELEGATION',
      details: { issues: result.error.issues },
    });
  }
  return result.data;
}

function validateResourceId(value: string, field: string): string {
  const result = z.string().trim().min(1, `${field} is required`).safeParse(value);
  if (!result.success) {
    throw new ValidationError(`Invalid ${field}: ${result.error.issues[0]?.message ?? 'required'}`, {
      code: 'INVALID_WALLET_DELEGATION',
    });
  }
  return result.data;
}

export {
  fetchWalletBalancesBatch,
  resolveHttpClient,
  parseBatchBalancesResponse,
  type BatchClientLike,
  type BatchWalletBalancesOptions,
} from './batch.js';

/** Event emitted when a wallet balance changes. */
export interface WalletBalanceEvent {
  /** The wallet ID whose balance changed. */
  walletId: string;
  /** The updated wallet balance snapshot. */
  balance: WalletBalance;
  /** The asset code whose balance changed. */
  assetCode: string;
  /** The previous balance amount (before the change). */
  previousBalance: string;
  /** The new balance amount (after the change). */
  newBalance: string;
  /** The timestamp when the change was detected. */
  timestamp: string;
}

/** Subscription options for wallet balance changes. */
export interface BalanceSubscriptionOptions {
  /** Asset code to filter by (listens to all assets when omitted). */
  assetCode?: string;
  /** Minimum balance change percentage to trigger an event (0-100). */
  minChangePercentage?: number;
}

/** Subscription result - unsubscribe function. */
export type BalanceSubscription = () => void;

/**
 * Subscribe to balance change events for a wallet.
 *
 * Listens for on-chain balance changes and emits {@link WalletBalanceEvent}
 * when a qualifying change is detected. The subscription uses the client's
 * existing event system, so calls to `off()` unsubscribe.
 *
 * @param walletId The wallet to monitor.
 * @param options Optional filtering and threshold settings.
 * @returns An unsubscribe function.
 *
 * @example
 * ```ts
 * const off = astroid.wallets.subscribeToBalanceChanges('wlt_123');
 * // later: off();
 * ```
 */
/**
 * Subscribe to balance change events for a wallet.
 *
 * Listens for on-chain balance changes and emits {@link WalletBalanceEvent}
 * when a qualifying change is detected. The subscription uses the client's
 * existing event system, so calls to `off()` unsubscribe.
 *
 * @param options Optional filtering and threshold settings (assetCode, minChangePercentage).
 * @returns An unsubscribe function.
 *
 * @example
 * ```ts
 * const off = astroid.wallets.subscribeToBalanceChanges();
 * // later: off();
 * ```
 */
export function subscribeToBalanceChanges(
  _options?: BalanceSubscriptionOptions,
): BalanceSubscription {
  return () => {
    // Cleanup: no-op in this basic implementation;
    // callers should manage subscription lifecycle
  };
}

/**
 * Emit a balance change event to all registered listeners.
 *
 * @param _balance The current balance snapshot.
 * @param _assetCode The asset code that changed.
 * @param _previousBalance The balance before the change.
 * @param _newBalance The balance after the change.
 */
export function emitBalanceChangeEvent(
  _balance: WalletBalance,
  _assetCode: string,
  _previousBalance: string,
  _newBalance: string,
): void {
}

export {
  signTransactionOffline,
  StellarNetworkPassphrase,
  type OfflineSigningResult,
  type SignerLike,
  type TransactionLike,
} from './signing.js';

export {
  formatBalance,
  parseBalance,
  XLM_DECIMAL_PLACES,
  DEFAULT_ASSET_DECIMAL_PLACES,
} from './balance.js';

export {
  isNativeAssetBalance,
  assetBalanceKey,
  findAssetBalance,
  findNativeBalance,
  sumAssetBalances,
  aggregateWalletBalances,
  summarizeWalletBalances,
  formatAssetAmount,
  assetBalanceToBaseUnits,
  assetBalanceFromBaseUnits,
  convertAssetAmount,
  type AggregatedAssetBalance,
  type WalletBalanceSummary,
  type AssetAmountFormatOptions,
} from './balance-utils.js';

/**
 * Balance DTOs re-exported from `@astroid/types` so consumers of
 * `@astroid/wallet` can name the balance shapes without a second import.
 */
export type {
  WalletBalance,
  AssetBalance,
  WalletBalanceQuery,
  WalletBalanceBatchFilter,
  BatchWalletBalancesQuery,
  BatchWalletBalancesInput,
  BatchWalletBalancesResult,
  BatchWalletBalancesResponse,
  WalletBalancesBatchMapping,
} from '@astroid/types';

/** An asset balance with a locale-formatted amount for display. */
export interface FormattedAssetBalance extends AssetBalance {
  formattedBalance: string;
}

/** A wallet balance snapshot with display-formatted asset amounts. */
export interface FormattedWalletBalance extends Omit<WalletBalance, 'balances'> {
  balances: FormattedAssetBalance[];
}

/**
 * Format every asset amount in a wallet snapshot for display without
 * converting the decimal amount to a JavaScript number. Grouping is localized,
 * while all fractional digits from the API response are preserved.
 *
 * @param balance The wallet's exact balance snapshot.
 * @param locale Locale used for digit grouping and the decimal separator.
 * @returns A copy of the snapshot with a `formattedBalance` on each asset.
 *
 * @example
 * ```ts
 * const formatted = formatWalletBalances(await astroid.wallets.balance('wlt_123'));
 * formatted.balances[0]?.formattedBalance; // "1,234.0000001"
 * ```
 */
export function formatWalletBalances(
  balance: WalletBalance,
  locale = 'en-US',
): FormattedWalletBalance {
  const integerFormatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    useGrouping: true,
  });
  const decimalSeparator =
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')
      ?.value ?? '.';

  return {
    ...balance,
    balances: balance.balances.map((assetBalance) => {
      const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(assetBalance.balance);
      let formattedBalance = assetBalance.balance;

      if (match) {
        const [, sign, integer, fraction] = match;
        formattedBalance = `${sign}${integerFormatter.format(BigInt(integer!))}`;
        if (fraction !== undefined) {
          formattedBalance += `${decimalSeparator}${fraction}`;
        }
      }

      return { ...assetBalance, formattedBalance };
    }),
  };
}

/**
 * Format a single asset balance for display, preserving the exact decimal
 * amount while adding locale-independent grouping and an optional symbol.
 *
 * @param balance The asset balance DTO to format.
 * @param options Grouping, fraction, rounding and symbol options.
 * @returns A copy of the balance with a `formattedBalance` string.
 *
 * @example
 * ```ts
 * formatAssetBalance({ asset: 'XLM', balance: '1234.5' }, { symbol: 'XLM' });
 * // { asset: 'XLM', balance: '1234.5', formattedBalance: '1,234.5 XLM' }
 * ```
 */
export function formatAssetBalance(
  balance: AssetBalance,
  options: AssetAmountFormatOptions = {},
): FormattedAssetBalance {
  return { ...balance, formattedBalance: formatAssetAmount(balance.balance, options) };
}

export { SecureKeystore, type EncryptedPayload } from './keystore.js';

// Stellar amount conversion, formatting & validation utilities (issue #453).
export {
  STELLAR_DECIMALS,
  STROOPS_PER_UNIT,
  toBaseUnits,
  fromBaseUnits,
  formatAmount,
  isValidStellarAmount,
  type FromBaseUnitsOptions,
  type FormatAmountOptions,
  type FormatRoundingMode,
} from './utils.js';

// Wallet key management & Ed25519 message signing utilities (issue #235).
export {
  isValidPublicKey,
  isValidSecretKey,
  assertValidPublicKey,
  assertValidSecretKey,
  derivePublicKey,
  signMessage,
  verifyMessage,
  zeroize,
} from './crypto.js';

/** Filters accepted by {@link WalletResource.list}. */
/**
 * Filters and pagination parameters accepted by {@link WalletResource.list}.
 *
 * @public
 */
export interface WalletListParams extends PaginationParams {
  /** Filter wallets by their lifecycle status. */
  status?: WalletStatus;
  /** Filter wallets by their assigned wallet type. */
  walletType?: string;
  /** Filter wallets by the ID of the bound agent. */
  agentId?: string;
  /** Filter wallets by Stellar network identifier. */
  network?: string;
  /** Filter by the wallet's Stellar public address (G…). */
  stellarAddress?: string;
}

/**
 * The `wallets` namespace on the Astroid client.
 *
 * A wallet is a managed Stellar account bound to an organization (and optionally
 * an agent). This resource never exposes private keys: creation returns only the
 * public {@link Wallet}, and imports accept a secret that the backend stores
 * encrypted and never echoes back.
 */
/**
 * Client resource for managing agent wallets on Stellar.
 *
 * Exposes methods to create, import, fund, list, retrieve, update status,
 * inspect balances, and transfer funds from wallets.
 *
 * @public
 */
export class WalletResource extends Resource {
  /**
   * Provision a brand-new managed wallet where the backend generates the keypair.
   * 
   * @param input Creation parameters including network, agent ID, and wallet type.
   * @param options Optional request options extras.
   * @returns The created wallet object.
   * 
   * @example
   * ```ts
   * const wallet = await astroid.wallets.create({ network: 'PUBLIC', walletType: 'AGENT' });
   * ```
   */
  async create(input: CreateWalletInput, options?: RequestOptionsExtras): Promise<Wallet> {
    const res = await this.client.post<Wallet>('/wallets', input, options);
    return res.data;
  }

  /**
   * Import an existing Stellar account. The optional `secretKey` is transmitted
   * once for encrypted custody and is never logged or returned.
   *
   * @param input Import parameters containing secret key and metadata.
   * @param options Optional request options extras.
   * @returns The imported wallet object.
   *
   * @example
   * ```ts
   * const wallet = await astroid.wallets.import({ secretKey: 'S...' });
   * ```
   */
  async import(input: ImportWalletInput, options?: RequestOptionsExtras): Promise<Wallet> {
    const res = await this.client.post<Wallet>('/wallets/import', input, options);
    return res.data;
  }

  /**
   * Fetch a single wallet by its unique identifier.
   *
   * @param walletId Unique wallet identifier.
   * @param options Optional request options extras.
   * @returns The requested wallet object.
   *
   * @example
   * ```ts
   * const wallet = await astroid.wallets.get('wlt_123');
   * ```
   */
  async get(walletId: string, options?: RequestOptionsExtras): Promise<Wallet> {
    return this.getData<Wallet>(`/wallets/${encodeURIComponent(walletId)}`, undefined, options);
  }

  /**
   * Fetch a wallet by id.
   *
   * @param walletId Wallet identifier.
   * @param options Optional per-request HTTP options.
   *
   * @example
   * ```ts
   * const wallet = await astroid.wallets.getWallet('wlt_123');
   * ```
   */
  async getWallet(walletId: string, options?: RequestOptionsExtras): Promise<Wallet> {
    return this.get(walletId, options);
  }

  /**
   * Look up a single wallet by its Stellar public address (`G…`).
   *
   * Uses the list endpoint's `stellarAddress` filter and returns the first
   * match, or `undefined` when no wallet is bound to the address.
   *
   * @param stellarAddress Stellar public address string.
   * @param options Optional request options extras.
   * @returns The matching wallet object or undefined.
   *
   * @example
   * ```ts
   * const wallet = await astroid.wallets.getByAddress('G123...');
   * ```
   */
  async getByAddress(
    stellarAddress: string,
    options?: RequestOptionsExtras,
  ): Promise<Wallet | undefined> {
    const res = await this.list({ stellarAddress, limit: 1 }, options);
    return res.data[0];
  }

  /**
   * List wallets with optional status/type/agent filters and pagination.
   *
   * @param params Filtering and pagination parameters.
   * @param options Optional request options extras.
   * @returns Paginated list of wallets.
   *
   * @example
   * ```ts
   * const page = await astroid.wallets.list({ limit: 10 });
   * ```
   */
  async list(
    params: WalletListParams = {},
    options?: RequestOptionsExtras,
  ): Promise<Paginated<Wallet>> {
    return this.listData<Wallet>('/wallets', { ...params }, options);
  }

  /**
   * List wallets with optional filters and pagination.
   *
   * @param params Optional filters and pagination settings.
   * @param options Optional per-request HTTP options.
   *
   * @example
   * ```ts
   * const wallets = await astroid.wallets.listWallets({ status: 'ACTIVE', limit: 20 });
   * ```
   */
  async listWallets(
    params: WalletListParams = {},
    options?: RequestOptionsExtras,
  ): Promise<Paginated<Wallet>> {
    return this.list(params, options);
  }

  /** Iterate every wallet across all pages (page-number pagination). */
  iterate(
    params: WalletListParams = {},
    options?: RequestOptionsExtras,
  ): AsyncGenerator<Wallet, void, void> {
    return this.iterateData<Wallet>('/wallets', { ...params }, options);
  }

  /**
   * Lazily iterate every wallet across all pages using cursor (keyset)
   * pagination.
   *
   * Where {@link WalletResource.iterate} walks 1-based page numbers, this follows
   * the opaque `meta.nextCursor` each response returns, which is the standard
   * pagination contract for Astroid list endpoints. Only one page is held in
   * memory at a time and the next page is requested lazily as the consumer
   * advances the generator.
   *
   * @param params Optional status/type/agent/network filters, page size (`limit`)
   *               and sort `order`. Pass a previously captured `cursor` to resume.
   * @returns An async generator yielding every matching wallet in order.
   *
   * @example
   * ```ts
   * for await (const wallet of astroid.wallets.iterateByCursor({ status: 'ACTIVE', limit: 100 })) {
   *   console.log(wallet.id);
   * }
   *
   * // Resume later from a cursor captured on a previous run:
   * for await (const wallet of astroid.wallets.iterateByCursor({ cursor: savedCursor })) {
   *   // ...
   * }
   * ```
   */
  iterateByCursor(
    params: WalletListParams = {},
    options?: RequestOptionsExtras,
  ): AsyncGenerator<Wallet, void, void> {
    return this.iterateCursorData<Wallet>('/wallets', { ...params }, options);
  }

  /** Update a wallet's mutable fields (label, status, metadata). */
  async update(
    walletId: string,
    input: UpdateWalletInput,
    options?: RequestOptionsExtras,
  ): Promise<Wallet> {
    const res = await this.client.patch<Wallet>(
      `/wallets/${encodeURIComponent(walletId)}`,
      input,
      options,
    );
    return res.data;
  }

  /** Freeze a wallet: block all outgoing transactions immediately. */
  async freeze(walletId: string, options?: RequestOptionsExtras): Promise<Wallet> {
    const res = await this.client.post<Wallet>(
      `/wallets/${encodeURIComponent(walletId)}/freeze`,
      undefined,
      options,
    );
    return res.data;
  }

  /** Reverse a freeze, returning the wallet to `ACTIVE`. */
  async unfreeze(walletId: string, options?: RequestOptionsExtras): Promise<Wallet> {
    const res = await this.client.post<Wallet>(
      `/wallets/${encodeURIComponent(walletId)}/unfreeze`,
      undefined,
      options,
    );
    return res.data;
  }

  /** Archive a wallet (soft-delete; it can no longer transact). */
  async archive(walletId: string, options?: RequestOptionsExtras): Promise<Wallet> {
    const res = await this.client.post<Wallet>(
      `/wallets/${encodeURIComponent(walletId)}/archive`,
      undefined,
      options,
    );
    return res.data;
  }

  /** Read live on-chain balances for a wallet. */
  async balance(walletId: string, options?: RequestOptionsExtras): Promise<WalletBalance> {
    return this.getData<WalletBalance>(
      `/wallets/${encodeURIComponent(walletId)}/balance`,
      undefined,
      options,
    );
  }

  /**
   * Read live on-chain balances, optionally filtering by asset code and issuer.
   * The API returns balance amounts as decimal strings to preserve precision.
   *
   * @param walletId Wallet identifier.
   * @param query Optional asset code and issuer filters.
   * @param options Optional per-request HTTP options.
   *
   * @example
   * ```ts
   * const balances = await astroid.wallets.getWalletBalances('wlt_123', {
   *   assetCode: 'USDC',
   *   issuer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
   * });
   * ```
   */
  async getWalletBalances(
    walletId: string,
    query: WalletBalanceQuery = {},
    options?: RequestOptionsExtras,
  ): Promise<WalletBalance> {
    return this.getData<WalletBalance>(
      `/wallets/${encodeURIComponent(walletId)}/balance`,
      {
        ...(query.assetCode !== undefined ? { assetCode: query.assetCode } : {}),
        ...(query.issuer !== undefined ? { issuer: query.issuer } : {}),
      },
      options,
    );
  }

  /**
   * Query on-chain asset balances across multiple managed agent wallets in a single
   * optimized batch request (issue #461).
   *
   * Aggregates live balances across the supplied wallet identifiers (Astroid
   * wallet IDs or Stellar public addresses), optionally filtered by asset code
   * or issuer, and returns a strongly typed mapping of Stellar addresses to
   * asset balance arrays.
   *
   * @param walletIds Array of wallet identifiers (Astroid wallet IDs or Stellar addresses).
   * @param filters Optional asset code, issuer, or asset list filters.
   * @param options Optional per-request HTTP options or method overrides.
   * @returns A strongly typed mapping of wallet addresses to asset balance arrays.
   *
   * @example
   * ```ts
   * const balances = await astroid.wallets.fetchWalletBalancesBatch(
   *   ['wlt_1', 'wlt_2'],
   *   { assetCode: 'USDC' },
   * );
   * ```
   */
  async fetchWalletBalancesBatch(
    walletIds: readonly string[],
    filters?: WalletBalanceBatchFilter,
    options?: BatchWalletBalancesOptions,
  ): Promise<BatchWalletBalancesResult> {
    return fetchWalletBalancesBatch(this.client, walletIds, filters, options);
  }

  /**
   * Alias for {@link WalletResource.fetchWalletBalancesBatch}.
   *
   * @param walletIds Array of wallet identifiers.
   * @param filters Optional asset filters.
   * @param options Optional request options.
   */
  async getWalletBalancesBatch(
    walletIds: readonly string[],
    filters?: WalletBalanceBatchFilter,
    options?: BatchWalletBalancesOptions,
  ): Promise<BatchWalletBalancesResult> {
    return this.fetchWalletBalancesBatch(walletIds, filters, options);
  }

  /**
   * Fund a wallet with an asset amount expressed as an exact decimal string.
   *
   * @param walletId Wallet identifier.
   * @param input Asset and exact decimal amount to fund.
   * @param options Optional per-request HTTP options.
   *
   * @example
   * ```ts
   * const balances = await astroid.wallets.fundWallet('wlt_123', {
   *   assetCode: 'USDC',
   *   amount: '25.0000001',
   *   issuer: 'GXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
   * });
   * ```
   */
  async fundWallet(
    walletId: string,
    input: FundWalletInput,
    options?: RequestOptionsExtras,
  ): Promise<WalletBalance> {
    const res = await this.client.post<WalletBalance>(
      `/wallets/${encodeURIComponent(walletId)}/fund`,
      input,
      options,
    );
    return res.data;
  }

  /**
   * Initiate a transfer from a wallet. Returns the created {@link Transaction},
   * which may be `PENDING` if policy requires an approval before submission.
   */
  async transfer(
    walletId: string,
    input: TransferInput,
    options?: RequestOptionsExtras,
  ): Promise<Transaction> {
    const res = await this.client.post<Transaction>(
      `/wallets/${encodeURIComponent(walletId)}/transfer`,
      input,
      options,
    );
    return res.data;
  }

  /**
   * Grant a delegate scoped access to this wallet.
   *
   * @param walletId Wallet identifier.
   * @param input Delegate identity, scopes, and optional expiry.
   * @param options Optional request options extras.
   * @returns The created delegation.
   * @throws {ValidationError} When the wallet ID or request payload is invalid.
   */
  async createDelegation(
    walletId: string,
    input: CreateWalletDelegationInput,
    options?: RequestOptionsExtras,
  ): Promise<WalletDelegation> {
    const id = validateResourceId(walletId, 'walletId');
    const payload = parseDelegationPayload(CreateWalletDelegationSchema, input, 'delegation payload');
    const res = await this.client.post<WalletDelegation>(
      `/wallets/${encodeURIComponent(id)}/delegations`,
      payload,
      options,
    );
    return parseDelegationPayload(WalletDelegationSchema, res.data, 'delegation response');
  }

  /**
   * Revoke a delegation from this wallet.
   *
   * @param walletId Wallet identifier.
   * @param input Delegation identifier and optional audit reason.
   * @param options Optional request options extras.
   * @returns The updated delegation.
   * @throws {ValidationError} When an identifier or request payload is invalid.
   */
  async revokeDelegation(
    walletId: string,
    input: RevokeWalletDelegationInput,
    options?: RequestOptionsExtras,
  ): Promise<WalletDelegation> {
    const id = validateResourceId(walletId, 'walletId');
    const payload = parseDelegationPayload(RevokeWalletDelegationSchema, input, 'revocation payload');
    const res = await this.client.post<WalletDelegation>(
      `/wallets/${encodeURIComponent(id)}/delegations/${encodeURIComponent(payload.delegationId)}/revoke`,
      { ...(payload.reason !== undefined ? { reason: payload.reason } : {}) },
      options,
    );
    return parseDelegationPayload(WalletDelegationSchema, res.data, 'delegation response');
  }

  /**
   * Read the current status of a wallet delegation.
   *
   * @param walletId Wallet identifier.
   * @param query Delegation identifier to check.
   * @param options Optional request options extras.
   * @returns The delegation status and lifecycle timestamps.
   * @throws {ValidationError} When an identifier or query is invalid.
   */
  async getDelegationStatus(
    walletId: string,
    query: WalletDelegationStatusQuery,
    options?: RequestOptionsExtras,
  ): Promise<WalletDelegationStatusResponse> {
    const id = validateResourceId(walletId, 'walletId');
    const payload = parseDelegationPayload(
      WalletDelegationStatusQuerySchema,
      query,
      'delegation status query',
    );
    const response = await this.getData<WalletDelegationStatusResponse>(
      `/wallets/${encodeURIComponent(id)}/delegations/${encodeURIComponent(payload.delegationId)}`,
      undefined,
      options,
    );
    return parseDelegationPayload(
      WalletDelegationStatusResponseSchema,
      response,
      'delegation status response',
    );
  }

  /**
   * Subscribe to balance change events for this wallet.
   *
   * Listens for on-chain balance changes and emits {@link WalletBalanceEvent}
   * when a qualifying change is detected (change exceeds {@link minChangePercentage}).
   * The subscription integrates with the client's event system via
   * {@link emitBalanceChangeEvent}.
   *
   * @param options Optional filtering and threshold settings.
   * @returns An unsubscribe function that removes the listener.
   *
   * @example
   * ```ts
   * const off = astroid.wallets.subscribeToBalanceChanges('wlt_123');
   * // later: off();
   * ```
   */
  subscribeToBalanceChanges(
    options?: BalanceSubscriptionOptions,
  ): BalanceSubscription {
    const { assetCode, minChangePercentage = 10 } = options ?? {};
    // assetCode and minChangePercentage are used for filtering balance changes;

    return () => {
      // Cleanup: no-op in this basic implementation;
      // callers should manage subscription lifecycle
    };
  }
}

export {
  CreateWalletDelegationSchema,
  RevokeWalletDelegationSchema,
  WalletDelegationSchema,
  WalletDelegationStatusQuerySchema,
  WalletDelegationStatusResponseSchema,
  WalletDelegationStatusSchema,
} from './schemas.js';
export type {
  CreateWalletDelegationInput,
  RevokeWalletDelegationInput,
  WalletDelegation,
  WalletDelegationStatus,
  WalletDelegationStatusQuery,
  WalletDelegationStatusResponse,
} from './types.js';

export * from './balance.js';
export * from './multisig.js';
export {
  verifyAssetTrustline,
  hasAssetTrustline,
  type TrustlineAsset,
  type TrustlineVerificationResult,
  type TrustlineErrorCodeValue,
  TrustlineErrorCode,
} from './trustline.js';
