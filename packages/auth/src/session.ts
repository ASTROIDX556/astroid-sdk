/**
 * Session management and automatic token refresh for `@astroid/auth`.
 *
 * @packageDocumentation
 */

import { AuthenticationError } from '@astroid/errors';
import type { AuthFailureEvent, AuthFailureReason, AuthTokens } from '@astroid/types';
import type { HttpClient, Middleware, PreparedRequest } from '@astroid/core';

import type { TokenStorage, TokenStorageAdapter } from './token-storage.js';
import type { TokenStorageAdapter as LegacyTokenStorageAdapter } from './storage.js';

// Re-exported so `@astroid/auth` consumers can name the failure-event types
// without reaching into `@astroid/types` (issue #237).
export type { AuthFailureEvent, AuthFailureReason };

// The storage shapes live in `./token-storage.js` (issue #433); re-exported
// here so existing `import { type TokenStorage } from './session.js'` paths
// keep working.
export type { TokenStorage, TokenStorageAdapter } from './token-storage.js';

/**
 * Authentication strategy a {@link SessionManager} operates in:
 *
 * - `'jwt'` — a bearer access/refresh token pair with automatic refresh.
 * - `'apiKey'` — a long-lived API key sent as a header (no refresh cycle).
 */
export type SessionAuthMode = 'jwt' | 'apiKey';

/** Callback fired when authentication fails and stored credentials are cleared. */
export type AuthFailureCallback = (event: AuthFailureEvent) => void | Promise<void>;

/** Options for constructing a {@link SessionManager}. */
export interface SessionManagerConfig {
  /** Authentication strategy. Inferred when omitted (see {@link SessionManager.mode}). */
  mode?: SessionAuthMode;
  accessToken?: string;
  refreshToken?: string;
  /** Long-lived API key used in `'apiKey'` mode. */
  apiKey?: string;
  /** Header that carries the API key. Defaults to `'x-api-key'`. */
  apiKeyHeader?: string;
  /**
   * Token persistence backend. Accepts either a `Storage`-compatible object
   * (e.g. `localStorage`) or a {@link TokenStorageAdapter} / {@link MemoryTokenStorage}.
   */
  storage?: TokenStorage | TokenStorageAdapter;
  /** Backward-compatible single-token adapter from the original storage API. */
  tokenStorage?: LegacyTokenStorageAdapter;
  storageKeyPrefix?: string;
  bufferSeconds?: number;
  onTokenUpdate?: (tokens: AuthTokens) => void | Promise<void>;
  /**
   * Fired whenever authentication fails and stored credentials are cleared
   * (issue #237): a failed refresh, a missing/expired refresh token, or a
   * `401 Unauthorized` escalation. Callback errors are swallowed so they can
   * never break the auth flow.
   */
  onAuthFailure?: AuthFailureCallback;
  /**
   * Fired when the session can no longer be renewed — a failed refresh, a
   * missing/expired refresh token, or a `401 Unauthorized` escalation.
   *
   * Unlike {@link SessionManagerConfig.onAuthFailure}, this callback carries no
   * payload: it is the "your session is over, send the user back to the login
   * screen" hook. It runs after the credentials have been cleared, and its
   * errors are swallowed so a failing listener can never break the auth flow.
   */
  onSessionExpired?: () => void | Promise<void>;
}

/** Standard JWT payload claims. */
export interface JwtPayload {
  exp?: number;
  iat?: number;
  sub?: string;
  [key: string]: unknown;
}

/**
 * Decode a base64 / base64url string without external dependencies.
 */
function decodeBase64(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  if (typeof atob === 'function') {
    return atob(base64);
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(base64, 'base64').toString('utf-8');
  }
  throw new Error('No base64 decoding environment available');
}

/**
 * Parse a JWT string and extract its decoded payload object.
 * Returns null if the token is malformed or unparseable.
 */
export function parseJwt(token: string | undefined): JwtPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payloadJson = decodeBase64(parts[1]!);
    return JSON.parse(payloadJson) as JwtPayload;
  } catch {
    return null;
  }
}

/**
 * Extract the expiration timestamp (`exp` in seconds) from a JWT token.
 * Returns null if the claim is missing or unparseable.
 */
export function getTokenExpiration(token: string | undefined): number | null {
  if (!token) return null;
  const payload = parseJwt(token);
  return typeof payload?.exp === 'number' ? payload.exp : null;
}

/**
 * Check if a token is expired or close to expiration (within bufferSeconds).
 */
export function isTokenExpired(token: string | undefined, bufferSeconds = 30): boolean {
  if (!token) return true;
  const exp = getTokenExpiration(token);
  if (exp === null) return false;
  const now = Math.floor(Date.now() / 1000);
  return now + bufferSeconds >= exp;
}

/** Whether `storage` implements the token-oriented adapter shape. */
function isTokenStorageAdapter(
  storage: TokenStorage | TokenStorageAdapter,
): storage is TokenStorageAdapter {
  return typeof (storage as TokenStorageAdapter).getToken === 'function';
}

/**
 * Normalize either accepted storage shape to {@link TokenStorageAdapter} so the
 * session manager has a single, awaitable contract internally.
 *
 * A `Storage`-compatible object (e.g. `localStorage`) is wrapped once at
 * construction time; adapter implementations (such as `MemoryTokenStorage`) are
 * used as-is.
 */
function toTokenStorageAdapter(storage: TokenStorage | TokenStorageAdapter): TokenStorageAdapter {
  if (isTokenStorageAdapter(storage)) return storage;
  return {
    async getToken(key) {
      return (await storage.getItem(key)) ?? null;
    },
    async setToken(key, value) {
      await storage.setItem(key, value);
    },
    async removeToken(key) {
      await storage.removeItem(key);
    },
  };
}

/**
 * Manages token lifecycles, persistence, and concurrent token refresh queuing.
 */
export class SessionManager {
  private accessToken?: string;
  private refreshToken?: string;
  private apiKey?: string;
  private readonly storage?: TokenStorageAdapter;
  private readonly tokenStorage?: LegacyTokenStorageAdapter;
  private readonly prefix: string;
  private readonly bufferSeconds: number;
  private readonly authMode: SessionAuthMode;
  private readonly apiKeyHeader: string;
  private readonly onTokenUpdate?: (tokens: AuthTokens) => void | Promise<void>;
  private readonly onAuthFailure?: AuthFailureCallback;
  private readonly onSessionExpired?: () => void | Promise<void>;
  private activeRefreshPromise: Promise<AuthTokens> | null = null;

  constructor(config: SessionManagerConfig = {}) {
    this.accessToken = config.accessToken;
    this.refreshToken = config.refreshToken;
    this.apiKey = config.apiKey;
    this.storage = config.storage ? toTokenStorageAdapter(config.storage) : undefined;
    this.tokenStorage = config.tokenStorage;
    this.prefix = config.storageKeyPrefix ?? 'astroid_auth_';
    this.bufferSeconds = config.bufferSeconds ?? 30;
    this.apiKeyHeader = config.apiKeyHeader ?? 'x-api-key';
    // Infer the mode when not explicit: an API key without bearer tokens means
    // key-based auth, otherwise default to the JWT flow.
    this.authMode = config.mode ?? (config.apiKey && !config.accessToken ? 'apiKey' : 'jwt');
    this.onTokenUpdate = config.onTokenUpdate;
    this.onAuthFailure = config.onAuthFailure;
    this.onSessionExpired = config.onSessionExpired;
  }

  /** The authentication strategy this session operates in. */
  get mode(): SessionAuthMode {
    return this.authMode;
  }

  /** The active access token. */
  getAccessToken(): string | undefined {
    return this.accessToken;
  }

  /** The active refresh token. */
  getRefreshToken(): string | undefined {
    return this.refreshToken;
  }

  /** The configured API key (only meaningful in `'apiKey'` mode). */
  getApiKey(): string | undefined {
    return this.apiKey;
  }

  /**
   * Adopt a long-lived API key, persist it when a storage backend is
   * configured, and switch the session into `'apiKey'` mode.
   */
  async setApiKey(apiKey: string): Promise<void> {
    if (typeof apiKey !== 'string' || apiKey.trim() === '') {
      throw new AuthenticationError('API key must be a non-empty string', {
        code: 'UNAUTHORIZED',
        status: 401,
      });
    }
    this.apiKey = apiKey;
    if (this.storage) {
      try {
        await this.storage.setToken(`${this.prefix}api_key`, apiKey);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('Failed to persist API key to storage:', err);
      }
    }
  }

  /**
   * The outbound auth header for the current credentials, or `undefined` when
   * the session is unauthenticated.
   *
   * In `'apiKey'` mode returns `{ 'x-api-key': key }` (header name configurable
   * via {@link SessionManagerConfig.apiKeyHeader}); in `'jwt'` mode returns
   * `{ authorization: 'Bearer <accessToken>' }`.
   */
  getAuthHeaders(): Record<string, string> | undefined {
    if (this.authMode === 'apiKey') {
      return this.apiKey ? { [this.apiKeyHeader]: this.apiKey } : undefined;
    }
    return this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : undefined;
  }

  /**
   * Return a copy of `headers` with the session's auth header merged in.
   * Headers are left untouched when the session is unauthenticated.
   */
  applyAuthHeaders(headers: Record<string, string> = {}): Record<string, string> {
    const auth = this.getAuthHeaders();
    return auth ? { ...headers, ...auth } : { ...headers };
  }

  /**
   * Whether the session currently holds usable credentials.
   *
   * API-key sessions are authenticated while a key is present. JWT sessions
   * are authenticated only while an access token is present and unexpired.
   */
  isAuthenticated(): boolean {
    if (this.authMode === 'apiKey') return this.apiKey !== undefined && this.apiKey !== '';
    return this.accessToken !== undefined && !isTokenExpired(this.accessToken, 0);
  }

  /**
   * Throw an {@link AuthenticationError} unless the session is authenticated.
   *
   * @throws {AuthenticationError} With code `UNAUTHENTICATED` when no
   *   credentials exist, or `TOKEN_EXPIRED` when the access token has lapsed.
   */
  assertAuthenticated(): void {
    if (this.isAuthenticated()) return;
    if (this.authMode === 'apiKey') {
      throw new AuthenticationError('No API key is configured for this session', {
        code: 'UNAUTHENTICATED',
        status: 401,
      });
    }
    if (!this.accessToken) {
      throw new AuthenticationError('No access token is configured for this session', {
        code: 'UNAUTHENTICATED',
        status: 401,
      });
    }
    throw new AuthenticationError('Access token has expired', {
      code: 'TOKEN_EXPIRED',
      status: 401,
    });
  }

  /**
   * Update active tokens and persist them to storage if configured.
   */
  async setTokens(tokens: { accessToken: string; refreshToken?: string }): Promise<void> {
    this.accessToken = tokens.accessToken;
    if (tokens.refreshToken !== undefined) {
      this.refreshToken = tokens.refreshToken;
    }

    if (this.storage) {
      try {
        await this.storage.setToken(`${this.prefix}access_token`, tokens.accessToken);
        if (tokens.refreshToken) {
          await this.storage.setToken(`${this.prefix}refresh_token`, tokens.refreshToken);
        }
      } catch (err) {
        // Storage quota exceptions should not crash token adoption
        // eslint-disable-next-line no-console
        console.warn('Failed to persist tokens to storage:', err);
      }
    }

    if (this.tokenStorage) {
      try {
        await this.tokenStorage.setToken(tokens.accessToken);
      } catch (err) {
        console.warn('Failed to persist access token to token storage:', err);
      }
    }

    if (this.onTokenUpdate) {
      try {
        const exp = getTokenExpiration(tokens.accessToken);
        const now = Math.floor(Date.now() / 1000);
        const expiresIn = exp ? Math.max(0, exp - now) : 3600;
        await this.onTokenUpdate({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken ?? this.refreshToken ?? '',
          expiresIn,
          tokenType: 'Bearer',
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('Failed to execute onTokenUpdate callback:', err);
      }
    }
  }

  /**
   * Clear active credentials from memory and storage securely.
   */
  async clearTokens(): Promise<void> {
    this.accessToken = undefined;
    this.refreshToken = undefined;

    if (this.storage) {
      try {
        await this.storage.removeToken(`${this.prefix}access_token`);
        await this.storage.removeToken(`${this.prefix}refresh_token`);
        await this.storage.removeToken(`${this.prefix}api_key`);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('Failed to clear tokens from storage:', err);
      }
    }

    if (this.tokenStorage) {
      try {
        await this.tokenStorage.clearToken();
      } catch (err) {
        console.warn('Failed to clear access token from token storage:', err);
      }
    }

  }

  async restoreFromStorage(): Promise<string | undefined> {
    if (this.storage) {
      try {
        const storedAccess = await this.storage.getToken(`${this.prefix}access_token`);
        const storedRefresh = await this.storage.getToken(`${this.prefix}refresh_token`);
        const storedApiKey = await this.storage.getToken(`${this.prefix}api_key`);
        if (storedAccess) this.accessToken = storedAccess;
        if (storedRefresh) this.refreshToken = storedRefresh;
        if (storedApiKey) this.apiKey = storedApiKey;
      } catch (err) {
        console.warn('Failed to read tokens from storage:', err);
      }
    }
    if (!this.tokenStorage) return undefined;
    if (!this.tokenStorage) return this.accessToken;
    if (this.accessToken !== undefined) return undefined;
    try {
      const token = await this.tokenStorage.getToken();
      if (!token) return undefined;
      this.accessToken = token;
      return token;
    } catch (err) {
      console.warn('Failed to read access token from token storage:', err);
      return undefined;
    }
  }

  /** Check if the current access token is expired or close to expiration. */
  isAccessTokenExpired(bufferSeconds = this.bufferSeconds): boolean {
    return isTokenExpired(this.accessToken, bufferSeconds);
  }

  /** Check if the current refresh token is expired or close to expiration. */
  isRefreshTokenExpired(bufferSeconds = this.bufferSeconds): boolean {
    return isTokenExpired(this.refreshToken, bufferSeconds);
  }

  /**
   * Clear stored credentials and emit the authentication-failure event
   * (issue #237). Runs the {@link SessionManagerConfig.onAuthFailure} callback
   * after cleanup so subscribers observe a fully-invalidated session; callback
   * errors are swallowed so they can never break the auth flow.
   */
  async handleAuthFailure(reason: AuthFailureReason, error: unknown): Promise<void> {
    await this.clearTokens();

    // The "session is over" hook runs first: it is the coarse signal a UI
    // uses to bounce the user back to the login screen.
    if (this.onSessionExpired) {
      try {
        await this.onSessionExpired();
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('Failed to execute onSessionExpired callback:', err);
      }
    }

    if (!this.onAuthFailure) return;
    const event: AuthFailureEvent = {
      reason,
      error,
      timestamp: new Date().toISOString(),
    };
    try {
      await this.onAuthFailure(event);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('Failed to execute onAuthFailure callback:', err);
    }
  }

  /**
   * Queue mechanism for concurrent refresh calls:
   * Ensures only one refresh request is executed simultaneously when multiple calls
   * encounter an expired token concurrently.
   */
  async refreshSession(
    refreshFn: (refreshToken: string) => Promise<AuthTokens>,
  ): Promise<AuthTokens> {
    if (this.authMode === 'apiKey') {
      throw new AuthenticationError('API key authentication does not support token refresh', {
        code: 'API_KEY_MODE',
        status: 401,
      });
    }

    if (this.activeRefreshPromise) {
      return this.activeRefreshPromise;
    }

    if (!this.refreshToken || this.isRefreshTokenExpired(0)) {
      await this.handleAuthFailure('refresh_token_expired', undefined);
      throw new AuthenticationError('Refresh token is missing or expired', {
        code: 'TOKEN_EXPIRED',
        status: 401,
      });
    }

    const tokenToUse = this.refreshToken;

    this.activeRefreshPromise = (async () => {
      try {
        const tokens = await refreshFn(tokenToUse);
        await this.setTokens(tokens);
        return tokens;
      } catch (err) {
        await this.handleAuthFailure('refresh_failed', err);
        if (err instanceof AuthenticationError) {
          throw err;
        }
        throw new AuthenticationError('Failed to refresh session token', {
          code: 'TOKEN_EXPIRED',
          status: 401,
          cause: err,
        });
      } finally {
        this.activeRefreshPromise = null;
      }
    })();

    return this.activeRefreshPromise;
  }

  /** True while a refresh started by {@link refreshSession} is in flight. */
  isRefreshing(): boolean {
    return this.activeRefreshPromise !== null;
  }

  /**
   * Resolve once any in-flight refresh settles; resolves immediately when
   * idle. A failed refresh is swallowed here — waiting callers surface the
   * resulting authentication error through the normal 401 path instead of
   * duplicating it for every queued request.
   */
  async waitForRefresh(): Promise<void> {
    const pending = this.activeRefreshPromise;
    if (!pending) return;
    try {
      await pending;
    } catch {
      // The failed refresh already cleared tokens; the caller's own request
      // will produce the authoritative authentication error.
    }
  }
}

/**
 * Wire a {@link SessionManager} to an {@link HttpClient} so that 401
 * responses trigger automatic token refresh and the failed request is
 * retried with the new credentials.
 *
 * ```ts
 * import { SessionManager, wireSessionToHttpClient } from '@astroid/auth';
 *
 * const session = new SessionManager({ storage: localStorage });
 * const client = new Astroid({ baseUrl, apiKey });
 * wireSessionToHttpClient(client, session, refreshFn);
 * ```
 */
export function wireSessionToHttpClient(
  client: HttpClient,
  sessionManager: SessionManager,
  refreshFn: (refreshToken: string) => Promise<AuthTokens>,
): void {
  // API-key sessions have no refresh cycle: attach the key header via
  // middleware instead of a 401 handler.
  if (sessionManager.mode === 'apiKey') {
    client.use(createSessionMiddleware(sessionManager, refreshFn));
    return;
  }

  client.set401Handler(async () => {
    try {
      await sessionManager.refreshSession(refreshFn);
      const token = sessionManager.getAccessToken();
      if (token) client.setAccessToken(token);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Creates an SDK middleware interceptor that checks for token expiration
 * and automatically triggers queued session refresh before outgoing requests.
 */
export function createSessionMiddleware(
  sessionManager: SessionManager,
  refreshFn: (refreshToken: string) => Promise<AuthTokens>,
): Middleware {
  return {
    name: 'session-auto-refresh',
    async onRequest(req: PreparedRequest): Promise<PreparedRequest> {
      // API-key sessions carry a long-lived header and never refresh.
      if (sessionManager.mode === 'apiKey') {
        const apiKey = sessionManager.getApiKey();
        return apiKey ? { ...req, headers: sessionManager.applyAuthHeaders(req.headers) } : req;
      }

      // Do not intercept authentication endpoints to prevent cyclic calls
      if (
        req.url.includes('/auth/refresh') ||
        req.url.includes('/auth/login') ||
        req.url.includes('/auth/register')
      ) {
        return req;
      }

      if (sessionManager.getRefreshToken() && sessionManager.isAccessTokenExpired()) {
        try {
          const newTokens = await sessionManager.refreshSession(refreshFn);
          return {
            ...req,
            headers: {
              ...req.headers,
              authorization: `Bearer ${newTokens.accessToken}`,
            },
          };
        } catch (err) {
          if (err instanceof AuthenticationError) {
            throw err;
          }
          throw new AuthenticationError('Session expired and token refresh failed', {
            code: 'TOKEN_EXPIRED',
            status: 401,
            cause: err,
          });
        }
      }

      return req;
    },
    async onError(error: unknown, _req: PreparedRequest): Promise<void> {
      if (error instanceof AuthenticationError && error.status === 401) {
        // Issue #237: only treat this as a new authentication failure while
        // the session still holds credentials. A refresh that just failed has
        // already cleared them and emitted `refresh_failed`, so the escalated
        // 401 must not emit a duplicate event.
        if (
          sessionManager.getAccessToken() !== undefined ||
          sessionManager.getRefreshToken() !== undefined
        ) {
          await sessionManager.handleAuthFailure('unauthorized_401', error);
        }
      }
    },
  };
}
