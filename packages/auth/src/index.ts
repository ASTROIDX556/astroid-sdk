/**
 * `@astroid/auth` — authentication and developer-credential resource.
 *
 * Wraps the Astroid auth endpoints: registration, password login, token
 * refresh, the current session, sessions management, passkeys, and API keys.
 * On a successful login/refresh the resource pushes the new access token into
 * the shared {@link HttpClient} so subsequent calls are authenticated.
 *
 * @packageDocumentation
 */

import type { HttpClient, RequestOptionsExtras } from '@astroid/core';
import type {
  ApiKey,
  ApiKeyWithSecret,
  AuthSession,
  AuthTokens,
  CreateApiKeyInput,
  LoginInput,
  PasskeyRegisterInput,
  PasskeyVerifyInput,
  RefreshInput,
  RegisterInput,
  Session,
} from '@astroid/types';
import type { SessionManager } from './session.js';

export type { TokenStorage, TokenStorageAdapter } from './token-storage.js';
export type {
  TokenStorage as KeyedTokenStorage,
  TokenStorageAdapter as KeyedTokenStorageAdapter,
} from './token-storage.js';
export { MemoryTokenStorage } from './token-storage.js';
export type { TokenStorageAdapter as LegacyTokenStorageAdapter } from './storage.js';
export { InMemoryTokenStorage } from './storage.js';
export type {
  SessionAuthMode,
  SessionManagerConfig,
  JwtPayload,
  AuthFailureCallback,
  AuthFailureEvent,
  AuthFailureReason,
} from './session.js';
export { parseJwt, getTokenExpiration, isTokenExpired, SessionManager } from './session.js';
export {
  decodeSessionToken,
  hasRole,
  type DecodedSessionToken,
  type SessionTokenPayload,
} from './jwt.js';
export {
  isValidScopeString,
  matchScope,
  validateScope,
  validateScopes,
  extractScopes,
  hasScope,
  hasAnyScope,
  assertScope,
  requireScope,
  type ApiKeyPermissionSource,
  type ScopeInspectionSource,
  type ScopeCheckOptions,
} from './scopes.js';
export { wireSessionToHttpClient, createSessionMiddleware } from './auth.js';
export { RefreshManager, createRefreshManager, wireRefreshManagerToHttpClient } from './refresh.js';
export type { RefreshManagerConfig } from './refresh.js';

/** Challenge for challenge-response authentication. */
export interface Challenge {
  /** Random nonce value. */
  nonce: string;
  /** Timestamp when the challenge was generated (ISO-8601). */
  timestamp: string;
}

/** Generate a new challenge for authentication. */
export function generateChallenge(): Challenge {
  const nonce = Math.random().toString(36).substring(2, 32);
  const timestamp = new Date().toISOString();
  return { nonce, timestamp };
}

/** Verify a challenge response signature.
 *
 * Validates that the challenge nonce and timestamp are still fresh.
 *
 * @param challenge The original challenge.
 * @param responseNonce The nonce provided in the response (should match challenge.nonce).
 * @param responseTimestamp The timestamp from the response (should be within allowed skew of challenge.timestamp).
 * @param allowedSkewSeconds Maximum age of the response timestamp in seconds (default: 300).
 * @returns `true` when the challenge response is valid and fresh, `false` otherwise.
 */
export function verifyChallengeResponse(
  challenge: Challenge,
  responseNonce: string,
  responseTimestamp: string,
  allowedSkewSeconds = 300,
): boolean {
  if (challenge.nonce !== responseNonce) {
    return false;
  }
  const challengeTime = new Date(challenge.timestamp).getTime();
  const responseTime = new Date(responseTimestamp).getTime();
  const now = Date.now();
  // Check that the response timestamp is not in the future and within the allowed skew
  return (
    responseTime <= now + allowedSkewSeconds * 1000 &&
    responseTime >= now - allowedSkewSeconds * 1000 &&
    responseTime >= challengeTime - allowedSkewSeconds * 1000 &&
    responseTime <= challengeTime + allowedSkewSeconds * 1000
  );
}

/** The full result of a login/register: tokens plus the resolved session. */
export interface AuthResult extends AuthTokens {
  session?: AuthSession;
}

/**
 * The `auth` namespace on the Astroid client.
 *
 * Unlike list-style resources this class talks to the {@link HttpClient}
 * directly: auth flows manage tokens and sessions rather than paginated
 * collections. After `register`, `login`, `refresh`, or `passkeyVerify`, the
 * returned access token is set on the client automatically.
 */
export class AuthResource {
  private readonly client: HttpClient;
  readonly sessionManager?: SessionManager;

  constructor(client: HttpClient, sessionManager?: SessionManager) {
    this.client = client;
    this.sessionManager = sessionManager;
  }

  /** Create a new organization and its first owner, returning auth tokens. */
  async register(input: RegisterInput, options?: RequestOptionsExtras): Promise<AuthResult> {
    const res = await this.client.post<AuthResult>('/auth/register', input, options);
    await this.adoptToken(res.data);
    return res.data;
  }

  /** Log in with email + password. Sets the access token on the client. */
  async login(input: LoginInput, options?: RequestOptionsExtras): Promise<AuthResult> {
    const res = await this.client.post<AuthResult>('/auth/login', input, options);
    await this.adoptToken(res.data);
    return res.data;
  }

  /** Exchange a refresh token for a fresh access token. */
  async refresh(input: RefreshInput, options?: RequestOptionsExtras): Promise<AuthTokens> {
    const res = await this.client.post<AuthTokens>('/auth/refresh', input, options);
    await this.adoptToken(res.data);
    return res.data;
  }

  /** Revoke the current session server-side and clear the local token. */
  async logout(options?: RequestOptionsExtras): Promise<void> {
    try {
      await this.client.post<void>('/auth/logout', undefined, options);
    } finally {
      this.client.setAccessToken(undefined);
      await this.sessionManager?.clearTokens();
    }
  }

  /** The currently authenticated user, organization, and session. */
  async me(options?: RequestOptionsExtras): Promise<AuthSession> {
    const res = await this.client.get<AuthSession>('/auth/me', options);
    return res.data;
  }

  /* ------------------------------- passkeys ------------------------------- */

  /**
   * Begin passkey (WebAuthn) registration; returns the creation options to pass
   * to the browser's `navigator.credentials.create`.
   */
  async passkeyRegister(
    input: PasskeyRegisterInput,
    options?: RequestOptionsExtras,
  ): Promise<Record<string, unknown>> {
    const res = await this.client.post<Record<string, unknown>>(
      '/auth/passkey/register',
      input,
      options,
    );
    return res.data;
  }

  /** Complete passkey authentication; sets the access token on success. */
  async passkeyVerify(
    input: PasskeyVerifyInput,
    options?: RequestOptionsExtras,
  ): Promise<AuthResult> {
    const res = await this.client.post<AuthResult>('/auth/passkey/verify', input, options);
    await this.adoptToken(res.data);
    return res.data;
  }

  /* ------------------------------- sessions ------------------------------- */

  /** List the current user's active sessions. */
  async listSessions(options?: RequestOptionsExtras): Promise<Session[]> {
    const res = await this.client.get<Session[]>('/auth/sessions', options);
    return res.data ?? [];
  }

  /** Revoke a single session by id. */
  async revokeSession(sessionId: string, options?: RequestOptionsExtras): Promise<void> {
    await this.client.delete<void>(`/auth/sessions/${encodeURIComponent(sessionId)}`, options);
  }

  /** Revoke every session except the current one. */
  async revokeOtherSessions(options?: RequestOptionsExtras): Promise<void> {
    await this.client.post<void>('/auth/sessions/revoke-others', undefined, options);
  }

  /* ------------------------------- API keys ------------------------------- */

  /** List the organization's API keys (secrets are never returned here). */
  async listApiKeys(options?: RequestOptionsExtras): Promise<ApiKey[]> {
    const res = await this.client.get<ApiKey[]>('/auth/api-keys', options);
    return res.data ?? [];
  }

  /**
   * Create an API key. The plaintext `key` is returned exactly once — persist
   * it now; it cannot be retrieved again.
   */
  async createApiKey(
    input: CreateApiKeyInput,
    options?: RequestOptionsExtras,
  ): Promise<ApiKeyWithSecret> {
    const res = await this.client.post<ApiKeyWithSecret>('/auth/api-keys', input, options);
    return res.data;
  }

  /** Revoke an API key by id. */
  async revokeApiKey(apiKeyId: string, options?: RequestOptionsExtras): Promise<void> {
    await this.client.delete<void>(`/auth/api-keys/${encodeURIComponent(apiKeyId)}`, options);
  }

  /** Push a freshly-issued access token onto the shared client, if present. */
  private async adoptToken(tokens: Partial<AuthTokens> | undefined): Promise<void> {
    if (tokens?.accessToken) {
      this.client.setAccessToken(tokens.accessToken);
      if (this.sessionManager) {
        await this.sessionManager.setTokens({
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        });
      }
    }
  }
}
