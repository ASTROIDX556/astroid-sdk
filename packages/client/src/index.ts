/**
 * `@astroid/client` — the main SDK entry point.
 *
 * ```ts
 * import { Astroid } from '@astroid/client';
 *
 * const astroid = new Astroid({ apiKey: process.env.ASTROID_API_KEY! });
 *
 * // Resource namespaces:
 * const wallet = await astroid.wallets.create({ label: 'Ops', walletType: 'CUSTODIAL' });
 *
 * // AI-native intent:
 * const result = await astroid.ai.requestPayment({
 *   intent: 'Purchase OpenAI credits',
 *   amount: 150,
 *   asset: 'USDC',
 * });
 * ```
 *
 * The client owns a single {@link HttpClient} and hands it to every resource, so
 * a runtime token refresh (via {@link Astroid.setAccessToken}) is seen by all of
 * them at once.
 *
 * @packageDocumentation
 */

import {
  HttpClient,
  SDK_VERSION,
  type AstroidClientConfig as CoreClientConfig,
  type AstroidResponse,
  type BackoffStrategy,
  type Middleware,
  type QueryValue,
  type RequestOptions,
  type RequestOptionsExtras,
  type RetryOptions,
  type RetryConfig,
} from '@astroid/core';
import type { PaginatedResponse, PaginationParams, ResponseMeta } from '@astroid/types';
import {
  extractNextCursor,
  extractPaginationCursors,
  extractPrevCursor,
  serializePaginationParams,
} from './pagination.js';
import { buildFilterQuery, buildListQuery } from './filters.js';
import type { CommonListFilters } from './filters.js';
import { createCorrelationMiddleware } from './middleware/correlation.js';
import { createRateLimiterMiddleware } from './middleware/rate-limiter.js';
import { createLoggingMiddleware, type LoggingMiddlewareOptions } from './middleware/logging.js';
import { createErrorParserMiddleware } from './error-parser-middleware.js';
import {
  createDebugLogger,
  createInterceptorMiddleware,
  type DebugLoggerOptions,
  type ErrorInterceptor,
  type RequestInterceptor,
  type ResponseInterceptor,
} from './interceptors.js';
import { AgentResource } from '@astroid/agent';
import { AnalyticsResource } from '@astroid/analytics';
import { AuthResource, SessionManager, createSessionMiddleware } from '@astroid/auth';
import { BudgetResource } from '@astroid/budget';
import { NotificationResource } from '@astroid/notification';
import { PolicyResource } from '@astroid/policy';
import { TransactionResource } from '@astroid/transaction';
import { WalletResource } from '@astroid/wallet';
import { WebhookResource } from '@astroid/webhook';
import type {
  AuthTokens,
  EventHandlerMap,
  PaymentIntent,
  PaymentIntentResult,
  WebhookEventEnvelope,
  WebhookEventName,
} from '@astroid/types';
import { createErrorTranslatorMiddleware } from './middleware/error.js';
import { createTokenRefreshInterceptor } from './token-refresh.js';

/**
 * Configuration accepted by `new Astroid({ ... })`.
 *
 * Extends the core client config with shorthand retry options
 * (`retries` / `minTimeout` / `maxTimeout` / `backoffFactor` (`factor`) /
 * `retryableStatuses` / `jitter`) for convenience. Each is merged into the
 * `retry` block, so the full {@link RetryOptions} surface (and the resolved
 * {@link RetryConfig}) remains available for advanced use.
 */
export interface AstroidClientConfig extends CoreClientConfig {
  /** Maximum number of retries after the first attempt (shorthand for `retry.maxRetries`). */
  retries?: number;
  /** Maximum number of retries after the first attempt (alias for `retries` / `retry.maxRetries`). */
  maxRetries?: number;
  /**
   * Minimum (base) backoff delay in ms before the first retry — the delay grows
   * exponentially from here (shorthand for `retry.baseDelayMs`).
   */
  minTimeout?: number;
  /** Base backoff delay in ms before the first retry (alias for `minTimeout` / `retry.baseDelayMs`). */
  baseDelay?: number;
  /** Base backoff delay in ms before the first retry (alias for `minTimeout` / `retry.baseDelayMs`). */
  baseDelayMs?: number;
  /** Base backoff delay in ms before the first retry (alias for `baseDelayMs` / `retry.initialDelayMs`). */
  initialDelayMs?: number;
  /**
   * Maximum backoff delay in ms for any single retry (shorthand for
   * `retry.maxDelayMs`).
   */
  maxTimeout?: number;
  /** Maximum backoff delay in ms for any single retry (alias for `maxTimeout` / `retry.maxDelayMs`). */
  maxDelay?: number;
  /** Maximum backoff delay in ms for any single retry (alias for `maxTimeout` / `retry.maxDelayMs`). */
  maxDelayMs?: number;
  /**
   * HTTP statuses that should be retried (shorthand for
   * `retry.retryableStatuses`). Defaults to `[408, 429, 500, 502, 503, 504]`.
   */
  retryableStatuses?: number[];
  /**
   * HTTP status codes that should be retried (alias for `retryableStatuses` /
   * `retry.retryableStatusCodes`). Defaults to `[408, 429, 500, 502, 503, 504]`.
   */
  retryableStatusCodes?: number[];
  /**
   * Exponential growth factor applied between retries — the uncapped delay for
   * retry `n` is `retry.baseDelayMs * backoffFactor^(n-1)` (shorthand for
   * `retry.backoffFactor`). Defaults to `2`; use `1` for a constant delay and
   * values above `2` to back off more aggressively.
   */
  backoffFactor?: number;
  /**
   * Exponential growth factor applied between retries (alias for
   * {@link AstroidClientConfig.backoffFactor} / `retry.backoffFactor`).
   * Defaults to `2`.
   */
  factor?: number;
  /**
   * Apply full jitter to each backoff delay (shorthand for `retry.jitter`).
   * Default `true`; set to `false` for deterministic delays.
   */
  jitter?: boolean;
  /** Optional custom delay strategy; returned delays are capped at maxDelayMs. */
  backoffStrategy?: BackoffStrategy;
  /**
   * Base retry delay in ms. Legacy alias for {@link AstroidClientConfig.minTimeout}.
   * @deprecated Prefer `minTimeout` or `baseDelay`.
   */
  retryDelay?: number;
  /**
   * Configurable retry policy for transient errors (408, 429, 5xx gateway errors,
   * and transport timeouts).
   * Alias for `retry`.
   */
  retryPolicy?: boolean | Partial<RetryConfig>;
  /**
   * Configurable retry policy (alias for `retry`).
   */
  retryOptions?: boolean | Partial<RetryConfig>;
  /** Request/response logging hooks with automatic header redaction. */
  logging?: LoggingMiddlewareOptions;
  /**
   * Request interceptors executed, in order, before each request is dispatched.
   * Each interceptor receives a mutable {@link RequestConfig} and may return a
   * replacement config to rewrite the URL, method, headers, or body.
   */
  requestInterceptors?: RequestInterceptor[];
  /**
   * Response interceptors executed, in order, as each response is received.
   * Each interceptor receives a mutable {@link ResponseConfig} and may return a
   * replacement config to transform the response.
   */
  responseInterceptors?: ResponseInterceptor[];
  /**
   * Error interceptors executed, in order, when a request fails. Each receives
   * the error and the failed request's options, and may return a replacement
   * error or return nothing to keep the current one.
   */
  errorInterceptors?: ErrorInterceptor[];
  /**
   * Enable the built-in debug logger. Pass `true` for defaults or a
   * {@link DebugLoggerOptions} object to tune the log sink, body inclusion, and
   * header redaction.
   */
  debug?: boolean | DebugLoggerOptions;
  /**
   * Custom correlation/tracing headers applied to every outbound request
   * (issue #255). Shorthand for the core `tracingHeaders` option: use this to
   * stamp a fixed deployment- or tenant-level `X-Correlation-ID`, or to set the
   * `X-Request-ID` / `X-Astroid-Correlation-ID` header names with static values.
   * Per-request `options.headers`, `options.correlationId` and
   * `options.requestId` always take precedence.
   */
  tracingHeaders?: Record<string, string>;
}

/**
 * Alias for {@link AstroidClientConfig} using the conventional `ClientOptions`
 * name. Accepts the full retry surface (`retry`, `retries`, `retryDelay`) in
 * addition to the core transport options.
 */
export type ClientOptions = AstroidClientConfig;

/**
 * Configuration options interface for {@link AstroidClient} (issue #214).
 * Alias for {@link AstroidClientConfig}.
 */
export type AstroidClientOptions = AstroidClientConfig;

/**
 * Configuration options interface for {@link AstroidHttpClient} (issue #374).
 * Alias for {@link AstroidClientConfig}.
 */
export type AstroidHttpClientConfig = AstroidClientConfig;

/**
 * Options interface for {@link AstroidHttpClient} (issue #374).
 * Alias for {@link AstroidClientOptions}.
 */
export type AstroidHttpClientOptions = AstroidClientConfig;

/** The AI-native namespace: express intents, not low-level transfers. */
export class AiResource {
  constructor(private readonly client: HttpClient) {}

  /**
   * Submit a high-level financial intent. The backend orchestrates the whole
   * workflow — proposal, policy evaluation, risk scoring, transaction — and
   * returns a {@link PaymentIntentResult} whose `outcome` says what happened
   * (`executed`, `pending_approval`, `simulated`, or `rejected`), always with a
   * human-readable `explanation`.
   *
   * Set `simulateOnly: true` to force AI Simulation Mode (nothing is created).
   */
  async requestPayment(
    intent: PaymentIntent,
    options?: RequestOptionsExtras,
  ): Promise<PaymentIntentResult> {
    const res = await this.client.post<PaymentIntentResult>('/ai/request-payment', intent, options);
    return res.data;
  }

  /**
   * Simulate an intent without creating anything. Convenience wrapper over
   * {@link AiResource.requestPayment} with `simulateOnly` forced on.
   */
  async simulatePayment(
    intent: Omit<PaymentIntent, 'simulateOnly'>,
    options?: RequestOptionsExtras,
  ): Promise<PaymentIntentResult> {
    return this.requestPayment({ ...intent, simulateOnly: true }, options);
  }
}

/** A listener for a specific event name, typed via {@link EventHandlerMap}. */
export type EventListener<K extends WebhookEventName> = EventHandlerMap[K];

/** Unsubscribe function returned by {@link Astroid.on}. */
export type Unsubscribe = () => void;

/**
 * A plugin extends the client at construction time. It receives the fully-built
 * {@link Astroid} instance and may register middleware, attach event listeners,
 * or hang extra helpers off it. Return value is ignored.
 */
export interface AstroidPlugin {
  name: string;
  install(client: Astroid): void;
}

/**
 * A minimal, fully-typed event emitter over the platform's webhook event names.
 * The client uses this so application code can react to events it feeds in
 * (e.g. from a webhook handler or a websocket) with the same names the backend
 * emits: `astroid.on('transaction.completed', tx => ...)`.
 */
class TypedEmitter {
  private readonly listeners = new Map<WebhookEventName, Set<(...args: never[]) => void>>();

  on<K extends WebhookEventName>(event: K, listener: EventListener<K>): Unsubscribe {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as (...args: never[]) => void);
    return () => this.off(event, listener);
  }

  once<K extends WebhookEventName>(event: K, listener: EventListener<K>): Unsubscribe {
    const wrapped = ((data, envelope) => {
      off();
      (listener as (d: unknown, e: unknown) => void)(data, envelope);
    }) as EventListener<K>;
    const off = this.on(event, wrapped);
    return off;
  }

  off<K extends WebhookEventName>(event: K, listener: EventListener<K>): void {
    this.listeners.get(event)?.delete(listener as (...args: never[]) => void);
  }

  emit<K extends WebhookEventName>(event: WebhookEventEnvelope<K>): void {
    const set = this.listeners.get(event.event);
    if (!set) return;
    for (const listener of [...set]) {
      (listener as (d: unknown, e: unknown) => void)(event.data, event);
    }
  }

  removeAll(event?: WebhookEventName): void {
    if (event) this.listeners.delete(event);
    else this.listeners.clear();
  }
}

/** Remove the first occurrence of `item` from `list`, reporting whether it was present. */
function removeFrom<T>(list: T[], item: T): boolean {
  const index = list.indexOf(item);
  if (index === -1) return false;
  list.splice(index, 1);
  return true;
}

/**
 * The Astroid SDK client. Construct once and reuse; it is safe to share across
 * requests. Each resource namespace shares the one underlying {@link HttpClient},
 * so a token refresh or middleware registration is seen by all of them at once.
 */
export class Astroid {
  /** The SDK version, for diagnostics. */
  static readonly version = SDK_VERSION;

  /** The shared low-level HTTP client (escape hatch for un-wrapped calls). */
  readonly http: HttpClient;

  readonly sessionManager: SessionManager;
  readonly auth: AuthResource;
  readonly wallets: WalletResource;
  readonly agents: AgentResource;
  readonly policies: PolicyResource;
  readonly budgets: BudgetResource;
  readonly transactions: TransactionResource;
  readonly notifications: NotificationResource;
  readonly analytics: AnalyticsResource;
  readonly webhooks: WebhookResource;
  readonly ai: AiResource;

  private readonly emitter = new TypedEmitter();
  private readonly plugins: AstroidPlugin[] = [];
  private readonly requestInterceptors: RequestInterceptor[] = [];
  private readonly responseInterceptors: ResponseInterceptor[] = [];
  private readonly errorInterceptors: ErrorInterceptor[] = [];

  constructor(config: AstroidClientConfig | HttpClient) {
    this.http = config instanceof HttpClient ? config : new HttpClient(normalizeConfig(config));

    const authConfig = this.http.config.auth;

    // If accessToken is a dynamic function, extract it as a token provider.
    const dynamicTokenProvider =
      !(config instanceof HttpClient) && typeof config.accessToken === 'function'
        ? config.accessToken
        : undefined;

    this.sessionManager = new SessionManager({
      accessToken: typeof authConfig.accessToken === 'string' ? authConfig.accessToken : undefined,
      refreshToken: authConfig.refreshToken,
      onTokenUpdate: authConfig.onTokenUpdate,
      // Issue #237: surface authentication failures (refresh failures,
      // exhausted refresh tokens, escalated 401s) to the application after
      // the session manager has cleared the invalid credentials.
      onAuthFailure: authConfig.onAuthFailure,
    });

    this.auth = new AuthResource(this.http, this.sessionManager);
    this.wallets = new WalletResource(this.http);
    this.agents = new AgentResource(this.http);
    this.policies = new PolicyResource(this.http);
    this.budgets = new BudgetResource(this.http);
    this.transactions = new TransactionResource(this.http);
    this.notifications = new NotificationResource(this.http);
    this.analytics = new AnalyticsResource(this.http);
    this.webhooks = new WebhookResource(this.http);
    this.ai = new AiResource(this.http);

    // Structured error translation: map Horizon and API error payloads to typed domain exceptions
    // (e.g. op_low_reserve → InsufficientFundsError, POLICY_VIOLATION → PolicyViolationError).
    // Installed by default so consumers get high-fidelity errors without manual middleware wiring.
    this.use(createErrorTranslatorMiddleware());

    // Token refresh interceptor (issue #103): a single-flight refresh shared
    // by all concurrent 401s, plus a middleware that queues requests issued
    // while a refresh is in flight so they don't race it with a stale token.
    const refreshTokens = async (refreshToken: string): Promise<AuthTokens> => {
      try {
        const res = await this.http.post<AuthTokens>('/auth/refresh', { refreshToken });
        this.setAccessToken(res.data.accessToken);
        return res.data;
      } catch (error) {
        this.setAccessToken(undefined);
        throw error;
      }
    };

    this.use(createSessionMiddleware(this.sessionManager, refreshTokens));

    const tokenRefresh = createTokenRefreshInterceptor({
      sessionManager: this.sessionManager,
      refresh: refreshTokens,
    });
    this.use(tokenRefresh.middleware);
    this.http.set401Handler(tokenRefresh.handleUnauthorized);

    // Wire up the dynamic token provider (called before every request;
    // the HttpClient deduplicates concurrent calls automatically).
    if (dynamicTokenProvider) {
      this.http.setTokenProvider(dynamicTokenProvider);
    }

    // Token-bucket rate limiting: throttle and queue outbound requests when
    // configured so agents never trip API gateway rate limits mid-workflow.
    const clientConfig = config instanceof HttpClient ? undefined : config;
    if (clientConfig?.rateLimit) {
      this.http.use(createRateLimiterMiddleware(clientConfig.rateLimit));
    }

    // Correlation ID + telemetry: every outbound request carries a
    // X-Astroid-Correlation-ID header and fires onRequest/onResponse hooks.
    // Static tracing headers from the config are honoured as defaults and are
    // overridden by per-request options.
    this.http.use(
      createCorrelationMiddleware(clientConfig?.telemetry, clientConfig?.tracingHeaders),
    );

    // Request/response logging with header redaction (opt-in via config).
    if (clientConfig?.logging) {
      this.http.use(createLoggingMiddleware(clientConfig.logging));
    }

    // Pluggable request/response interceptors. When `debug` is enabled the
    // built-in debug logger interceptors are appended so callers get visibility
    // without wiring them by hand.
    const debugInterceptors =
      clientConfig?.debug === true
        ? createDebugLogger()
        : clientConfig?.debug && typeof clientConfig.debug === 'object'
          ? createDebugLogger(clientConfig.debug)
          : undefined;
    this.requestInterceptors.push(
      ...(clientConfig?.requestInterceptors ?? []),
      ...(debugInterceptors ? [debugInterceptors.requestInterceptor] : []),
    );
    this.responseInterceptors.push(
      ...(clientConfig?.responseInterceptors ?? []),
      ...(debugInterceptors ? [debugInterceptors.responseInterceptor] : []),
    );
    this.errorInterceptors.push(...(clientConfig?.errorInterceptors ?? []));
    // Errors thrown by the middleware pipeline bypass `onError`, so error
    // interceptors wrap `request()` itself to see every failure.
    const request = this.http.request.bind(this.http);
    this.http.request = async <TData>(options: RequestOptions) => {
      try {
        return await request<TData>(options);
      } catch (err) {
        let current: unknown = err;
        for (const interceptor of [...this.errorInterceptors]) {
          const next = await interceptor(current, options);
          if (next !== undefined) current = next;
        }
        throw current;
      }
    };
    // Always registered: the interceptor arrays are live, so interceptors added
    // later via `addRequestInterceptor` and friends take effect immediately.
    this.http.use(
      createInterceptorMiddleware({
        requestInterceptors: this.requestInterceptors,
        responseInterceptors: this.responseInterceptors,
      }),
    );

    // Auto-register the error parser middleware so all responses are routed
    // through the rich error mapping layer.
    this.http.use(createErrorParserMiddleware());
  }

  /** Register a request/response middleware. Returns `this` for chaining. */
  use(middleware: Middleware): this {
    this.http.use(middleware);
    return this;
  }

  /**
   * Add a request interceptor. It runs after the interceptors already
   * registered, before each request is dispatched. Returns `this` for chaining.
   *
   * @example
   * ```ts
   * astroid.addRequestInterceptor((config) => ({
   *   ...config,
   *   headers: { ...config.headers, 'x-correlation-id': crypto.randomUUID() },
   * }));
   * ```
   */
  addRequestInterceptor(interceptor: RequestInterceptor): this {
    this.requestInterceptors.push(interceptor);
    return this;
  }

  /**
   * Remove a request interceptor previously added by reference.
   *
   * @returns `true` when the interceptor was registered and has been removed.
   */
  removeRequestInterceptor(interceptor: RequestInterceptor): boolean {
    return removeFrom(this.requestInterceptors, interceptor);
  }

  /** Add a response interceptor. Returns `this` for chaining. */
  addResponseInterceptor(interceptor: ResponseInterceptor): this {
    this.responseInterceptors.push(interceptor);
    return this;
  }

  /**
   * Remove a response interceptor previously added by reference.
   *
   * @returns `true` when the interceptor was registered and has been removed.
   */
  removeResponseInterceptor(interceptor: ResponseInterceptor): boolean {
    return removeFrom(this.responseInterceptors, interceptor);
  }

  /** Add an error interceptor. Returns `this` for chaining. */
  addErrorInterceptor(interceptor: ErrorInterceptor): this {
    this.errorInterceptors.push(interceptor);
    return this;
  }

  /**
   * Remove an error interceptor previously added by reference.
   *
   * @returns `true` when the interceptor was registered and has been removed.
   */
  removeErrorInterceptor(interceptor: ErrorInterceptor): boolean {
    return removeFrom(this.errorInterceptors, interceptor);
  }

  /**
   * Install a plugin. The plugin's `install` is invoked immediately with this
   * client, so it can register middleware, attach listeners, or add helpers.
   * Returns `this` for chaining.
   */
  register(plugin: AstroidPlugin): this {
    this.plugins.push(plugin);
    plugin.install(this);
    return this;
  }

  /** The names of every installed plugin, in install order. */
  get installedPlugins(): readonly string[] {
    return this.plugins.map((p) => p.name);
  }

  /* -------------------------------- events -------------------------------- */

  /**
   * Subscribe to an event. Returns an unsubscribe function.
   *
   * ```ts
   * const off = astroid.on('transaction.completed', (tx) => console.log(tx.id));
   * // later: off();
   * ```
   *
   * The client does not open its own connection — feed it events from your
   * webhook handler (after {@link WebhookResource.constructEvent}) or a stream
   * via {@link Astroid.emit}, and they fan out to your typed listeners.
   */
  on<K extends WebhookEventName>(event: K, listener: EventListener<K>): Unsubscribe {
    return this.emitter.on(event, listener);
  }

  /** Subscribe to the next occurrence of an event only. */
  once<K extends WebhookEventName>(event: K, listener: EventListener<K>): Unsubscribe {
    return this.emitter.once(event, listener);
  }

  /** Remove a previously-registered listener. */
  off<K extends WebhookEventName>(event: K, listener: EventListener<K>): void {
    this.emitter.off(event, listener);
  }

  /** Dispatch an event envelope to all matching listeners. */
  emit<K extends WebhookEventName>(event: WebhookEventEnvelope<K>): void {
    this.emitter.emit(event);
  }

  /** Remove all listeners for one event, or (with no argument) for every event. */
  removeAllListeners(event?: WebhookEventName): void {
    this.emitter.removeAll(event);
  }

  /**
   * Update the bearer access token at runtime (e.g. after a refresh). All
   * resource namespaces pick it up immediately because they share one client.
   */
  setAccessToken(accessToken: string | undefined): void {
    this.http.setAccessToken(accessToken);
  }

  /**
   * Merge pagination parameters with arbitrary query parameters into a single
   * serialisable record, ready to pass as the `query` option of any request.
   *
   * Pagination fields (`cursor`, `limit`, `order`, `page`) are normalized via
   * {@link serializePaginationParams} — `limit` is clamped into `[1, 200]`,
   * empty cursors and invalid `order` values are dropped — while every other
   * key passes through untouched.
   */
  buildQuery(params: PaginationParams & Record<string, QueryValue>): Record<string, QueryValue> {
    const { cursor, limit, order, page, ...rest } = params;
    return {
      ...rest,
      ...serializePaginationParams(
        cursor !== undefined || limit !== undefined || order !== undefined || page !== undefined
          ? { cursor, limit, order, page }
          : undefined,
      ),
    };
  }

  /**
   * Merge list filters (pagination + common filters) onto an optional base
   * query without mutating either input. Filter values win over colliding
   * base keys. Ready to pass as the `query` option of any request.
   *
   * ```ts
   * astroid.http.get('/agents', {
   *   query: astroid.buildListQuery({ status: 'ACTIVE', limit: 50 }),
   * });
   * ```
   */
  buildListQuery(
    filters?: CommonListFilters | null,
    baseQuery?: Record<string, QueryValue> | null,
  ): Record<string, QueryValue> {
    return buildListQuery(filters, baseQuery);
  }

  /**
   * Serialize list filters to a query-parameter record (pure, no mutation).
   */
  buildFilterQuery(filters?: CommonListFilters | null): Record<string, QueryValue> {
    return buildFilterQuery(filters);
  }

  /**
   * Extract the `next_cursor` pagination cursor from response headers.
   *
   * Returns `null` when the header is missing, empty, or malformed — never throws.
   */
  getNextCursor(
    headers: Headers | Record<string, string | string[] | null | undefined> | null | undefined,
  ): string | null {
    return extractNextCursor(headers);
  }

  /**
   * Extract the `prev_cursor` pagination cursor from response headers.
   *
   * Returns `null` when the header is missing, empty, or malformed — never throws.
   */
  getPrevCursor(
    headers: Headers | Record<string, string | string[] | null | undefined> | null | undefined,
  ): string | null {
    return extractPrevCursor(headers);
  }

  /**
   * Extract both `next_cursor` / `prev_cursor` cursors from response headers.
   */
  getPaginationCursors(
    headers: Headers | Record<string, string | string[] | null | undefined> | null | undefined,
  ): {
    nextCursor: string | null;
    prevCursor: string | null;
  } {
    return extractPaginationCursors(headers);
  }
  /**
   * Issue an arbitrary request through the underlying HTTP client, applying
   * authentication, middlewares, retries with backoff, and error mapping.
   */
  request<TData>(options: RequestOptions): Promise<AstroidResponse<TData>> {
    return this.http.request<TData>(options);
  }

  /**
   * Convenience wrapper to issue a GET request through the client with retries.
   */
  get<TData>(
    path: string,
    options?: Omit<RequestOptions, 'method' | 'path'>,
  ): Promise<AstroidResponse<TData>> {
    return this.http.get<TData>(path, options);
  }

  /**
   * Convenience wrapper to issue a POST request through the client.
   */
  post<TData>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'path' | 'body'>,
  ): Promise<AstroidResponse<TData>> {
    return this.http.post<TData>(path, body, options);
  }

  /**
   * Convenience wrapper to issue a PUT request through the client.
   */
  put<TData>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'path' | 'body'>,
  ): Promise<AstroidResponse<TData>> {
    return this.http.put<TData>(path, body, options);
  }

  /**
   * Convenience wrapper to issue a PATCH request through the client.
   */
  patch<TData>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions, 'method' | 'path' | 'body'>,
  ): Promise<AstroidResponse<TData>> {
    return this.http.patch<TData>(path, body, options);
  }

  /**
   * Convenience wrapper to issue a DELETE request through the client.
   */
  delete<TData>(
    path: string,
    options?: Omit<RequestOptions, 'method' | 'path'>,
  ): Promise<AstroidResponse<TData>> {
    return this.http.delete<TData>(path, options);
  }
}

export default Astroid;
export type { BackoffStrategy, BackoffStrategyContext } from '@astroid/core';
export { Astroid as AstroidClient, Astroid as AstroidHttpClient, HttpClient };

/**
 * Normalise the flat retry shorthand options
 * (`retries` / `minTimeout` / `maxTimeout` / `backoffFactor` (`factor`) /
 * `retryableStatuses` / `jitter`) into a single core `retry` block, merging
 * with any explicit `retry` object.
 *
 * Shorthand keys win over the corresponding `retry.*` field; `retry: false`
 * always disables retries. When no shorthand is supplied the config is returned
 * untouched so core defaults apply.
 */
function normalizeConfig(config: AstroidClientConfig): CoreClientConfig {
  const {
    retries,
    maxRetries,
    retryDelay,
    minTimeout,
    baseDelay,
    baseDelayMs: customBaseDelayMs,
    initialDelayMs,
    maxTimeout,
    maxDelay,
    maxDelayMs: customMaxDelayMs,
    backoffFactor,
    factor,
    retryableStatuses,
    retryableStatusCodes,
    jitter,
    backoffStrategy,
    retry,
    retryPolicy,
    retryOptions,
    ...rest
  } = config;

  const shorthand: RetryOptions = {};
  const resolvedRetries = retries ?? maxRetries;
  if (resolvedRetries !== undefined) shorthand.maxRetries = resolvedRetries;
  const resolvedBaseDelay =
    minTimeout ?? baseDelay ?? customBaseDelayMs ?? initialDelayMs ?? retryDelay;
  if (resolvedBaseDelay !== undefined) shorthand.baseDelayMs = resolvedBaseDelay;
  const resolvedMaxDelay = maxTimeout ?? maxDelay ?? customMaxDelayMs;
  if (resolvedMaxDelay !== undefined) shorthand.maxDelayMs = resolvedMaxDelay;
  const resolvedBackoffFactor = backoffFactor ?? factor;
  if (resolvedBackoffFactor !== undefined) shorthand.backoffFactor = resolvedBackoffFactor;
  const resolvedStatuses = retryableStatuses ?? retryableStatusCodes;
  if (resolvedStatuses !== undefined) shorthand.retryableStatuses = resolvedStatuses;
  if (jitter !== undefined) shorthand.jitter = jitter;
  if (backoffStrategy !== undefined) shorthand.backoffStrategy = backoffStrategy;

  const rawRetry = retry ?? retryPolicy ?? retryOptions;

  // Nothing to merge, or retries explicitly disabled: leave the config as-is.
  if (rawRetry === false) {
    return {
      ...rest,
      retry: false,
    };
  }

  if (
    Object.keys(shorthand).length === 0 &&
    (rawRetry === undefined || typeof rawRetry === 'boolean')
  ) {
    return config;
  }

  const baseRetry: Partial<RetryConfig> = rawRetry && typeof rawRetry === 'object' ? rawRetry : {};
  return {
    ...rest,
    retry: { ...baseRetry, ...shorthand },
  };
}

// Re-export the resource classes and their param types so consumers can name
// them without reaching into individual packages.
export {
  AuthResource,
  SessionManager,
  createSessionMiddleware,
  parseJwt,
  isTokenExpired,
  getTokenExpiration,
  type TokenStorage,
  type SessionManagerConfig,
  type AuthFailureCallback,
} from '@astroid/auth';
export {
  WalletResource,
  fetchWalletBalancesBatch,
  type WalletListParams,
  type BatchWalletBalancesOptions,
  type BatchWalletBalancesResult,
  type BatchClientLike,
} from '@astroid/wallet';
export { PolicyResource, type PolicyListParams } from '@astroid/policy';
export { BudgetResource, type BudgetListParams } from '@astroid/budget';
export { TransactionResource, type ProposalListParams } from '@astroid/transaction';
export { NotificationResource } from '@astroid/notification';
export { AnalyticsResource } from '@astroid/analytics';
export {
  WebhookResource,
  WebhookSignatureError,
  type WebhookListParams,
  type ConstructEventOptions,
} from '@astroid/webhook';

// Convenience re-exports of the most-used types and errors.
export {
  createRetryMiddleware,
  retryMiddleware,
  backoffDelay,
  isRetryableStatus,
  parseRetryAfter,
  sleep,
  DEFAULT_RETRYABLE_STATUSES,
  DEFAULT_TIMEOUT_MS,
  AstroidTimeoutError,
  type Middleware,
  type RateLimitConfig,
  type RetryOptions,
  type RetryConfig,
  type RetryMiddlewareOptions,
} from '@astroid/core';
// Retry policy helpers from the modular `retry` entry point. `createRetryMiddleware`
// and `retryMiddleware` are already re-exported above; these add the pieces the
// retry module owns directly.
export { computeRetryDelay, type RetryMiddlewareConfig } from './retry.js';
export {
  createRateLimiterMiddleware,
  rateLimiterMiddleware,
  type RateLimitMiddlewareOptions,
} from './middleware/rate-limiter.js';
export * from '@astroid/types';
export {
  AstroidError,
  AuthenticationError,
  AuthorizationError,
  ForbiddenError,
  ValidationError,
  NotFoundError,
  ConflictError,
  PolicyViolationError,
  BudgetExceededError,
  ApprovalRequiredError,
  RateLimitError,
  NetworkError,
  InternalServerError,
  ServerError,
  isAstroidError,
  isTimeoutError,
} from '@astroid/errors';
export {
  InsufficientFundsError,
  AstroidPolicyViolationError,
  AstroidInsufficientFundsError,
  AstroidApiError,
  AstroidValidationError,
  AstroidNetworkError,
} from '@astroid/errors';
// Typed API exception surface (issue #373): the full set of specialized error
// classes, the `unknown`-narrowing guards for `catch` blocks, and the
// status/body → typed-error mappers used by the fetch wrapper. Surfacing them
// here means agent runtimes can catch specific financial or authorization
// failures (`RateLimitError`, `InsufficientFundsError`, …) without inspecting
// raw strings or reaching into `@astroid/errors` directly.
export {
  // Specialized classes not covered above. Note: the base `ApiError` *class*
  // is intentionally not re-exported under that name — `ApiError` already
  // refers to the API error-envelope DTO from `@astroid/types` (star-exported
  // above). Use `AstroidApiError` (exported above) for the class.
  ApiRateLimitError,
  TransactionSimulationError,
  // Runtime type guards — narrow `catch (err: unknown)` without `instanceof`.
  isAuthenticationError,
  isForbiddenError,
  isValidationError,
  isNotFoundError,
  isConflictError,
  isPolicyViolationError,
  isInsufficientFundsError,
  isRateLimitError,
  isApiRateLimitError,
  isNetworkError,
  isServerError,
  // Error construction and HTTP-status mapping helpers.
  fromApiError,
  fromStatus,
  fromErrorResponse,
  toNetworkError,
  mapStatusToError,
  errorClassForCode,
  errorClassForStatus,
  codeForStatus,
  statusCodeToCode,
  setIncludeStackInErrors,
  getIncludeStackInErrors,
  // Supporting types.
  type AstroidErrorOptions,
  type SerializedAstroidError,
  type NormalizeErrorContext,
} from '@astroid/errors';
// Centralized Stellar domain errors and mapping (issue #253).
export {
  InsufficientBalanceError,
  TrustlineMissingError,
  StellarAuthError,
  SequenceConflictError,
  TransactionExpiredError,
  StellarMalformedError,
  StellarNetworkError,
  mapStellarError,
  extractStellarResultCodes,
  errorClassForStellarCode,
  isStellarError,
} from '@astroid/errors';
export {
  createErrorTranslatorMiddleware,
  errorTranslatorMiddleware,
  errorMiddleware,
  translateErrorBody,
} from './middleware/error.js';
export {
  createCorrelationMiddleware,
  correlationMiddleware,
  CORRELATION_ID_HEADER,
  REQUEST_ID_HEADER,
  X_CORRELATION_ID_HEADER,
  type CorrelationTracingConfig,
} from './middleware/correlation.js';

// Re-export telemetry types for consumers
export {
  type TelemetryHooks,
  type TelemetryRequestInfo,
  type TelemetryResponseInfo,
} from '@astroid/core';

// Error response parser — re-exports so consumers can parse raw responses
// without reaching into internal modules.
export {
  StellarHorizonError,
  parseErrorResponse,
  parseErrorBody,
  type ParsedError,
  type ApiErrorEnvelope,
} from './errors.js';
export { createErrorParserMiddleware } from './error-parser-middleware.js';
// removed duplicate export of createCorrelationMiddleware

// Pluggable request/response interceptors and the built-in debug logger.
export {
  createInterceptorMiddleware,
  createDebugLogger,
  redactDebugHeaders,
  type RequestConfig,
  type ResponseConfig,
  type RequestInterceptor,
  type ResponseInterceptor,
  type ErrorInterceptor,
  type InterceptorOptions,
  type DebugLogger,
  type DebugLoggerOptions,
} from './interceptors.js';

// Token refresh interceptor — single-flight refresh + request queueing.
export {
  createTokenRefreshInterceptor,
  type TokenRefreshInterceptor,
  type TokenRefreshInterceptorOptions,
  type UnauthorizedHandler,
} from './token-refresh.js';

// Standardized query-parameter serialization (issue #264): strings, numbers,
// booleans, Dates (ISO), arrays and nested objects; null/undefined omitted.
export {
  serializeQuery,
  type QueryParams,
  type QueryParamValue,
  type QueryParamScalar,
  type QueryArrayFormat,
  type SerializeQueryOptions,
} from './query.js';



// Shared auto-pagination helpers — cursor (keyset) iteration for any list
// endpoint, plus query-parameter builders for standalone list requests.
export type { PaginationParams, PaginatedResponse, ResponseMeta };
export {
  paginateCursor,
  normalizeCursorPage,
  MAX_CURSOR_PAGES,
  type CursorPage,
  type CursorPageFetcher,
  type PaginateCursorOptions,
} from './pagination.js';
export {
  buildPaginationQuery,
  buildPaginationQueryString,
  serializePaginationParams,
  unwrapPaginatedResponse,
  clampPaginationLimit,
  normalizePaginationCursor,
  normalizePaginationOrder,
  resolvePaginationParams,
  extractPaginationCursors,
  extractNextCursor,
  extractPrevCursor,
  hasNextPage,
  hasPrevPage,
  normalizePaginatedResponse,
  MIN_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  DEFAULT_PAGE_LIMIT,
  DEFAULT_PAGE_ORDER,
  DEFAULT_PAGINATION_PARAMS,
  type PaginationCursors,
  type PaginationHeadersInput,
} from './pagination.js';

// Typed list-filter builders and cursor-iteration helpers: pagination
// (`limit`, `cursor`, `order`/`direction`) plus common filters (`search`,
// `status`, `asset`, `walletId`, `agentId`, date ranges, `sort`).
export {
  buildFilterQuery,
  buildListQuery,
  buildListQueryString,
  normalizeSortDirection,
  normalizeFilterString,
  normalizeFilterDate,
  normalizeStatusFilter,
  parsePaginatedResponse,
  iterateCursorPages,
  collectCursorPages,
  MAX_LIST_PAGES,
  type SortDirection,
  type CursorPaginationInput,
  type SearchFilter,
  type SortingFilter,
  type DateRangeFilter,
  type StatusFilter,
  type EntityScopeFilter,
  type CommonListFilters,
  type ListQueryParams,
  type ListPageFetcher,
  type IterateCursorPagesOptions,
} from './filters.js';
