/** Runtime validation schemas for wallet delegation payloads. @module */

import { z } from 'zod';

/** Payload used to grant another principal scoped wallet access. */
export const CreateWalletDelegationSchema = z
  .object({
    delegatee: z.string().trim().min(1),
    scopes: z.array(z.string().trim().min(1)).min(1),
    expiresAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

/** Payload identifying a delegation to revoke, with an optional audit reason. */
export const RevokeWalletDelegationSchema = z
  .object({
    delegationId: z.string().trim().min(1),
    reason: z.string().trim().min(1).optional(),
  })
  .strict();

/** Payload identifying a delegation whose current status should be checked. */
export const WalletDelegationStatusQuerySchema = z
  .object({
    delegationId: z.string().trim().min(1),
  })
  .strict();

/** Lifecycle state reported for a wallet delegation. */
export const WalletDelegationStatusSchema = z.enum([
  'PENDING',
  'ACTIVE',
  'REVOKED',
  'EXPIRED',
]);

/** Response returned when a wallet delegation is created or revoked. */
export const WalletDelegationSchema = z
  .object({
    id: z.string().min(1),
    walletId: z.string().min(1),
    delegatee: z.string().min(1),
    scopes: z.array(z.string()),
    status: WalletDelegationStatusSchema,
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    createdAt: z.string().datetime({ offset: true }).optional(),
    updatedAt: z.string().datetime({ offset: true }).optional(),
    revokedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .passthrough();

/** Response returned by a wallet delegation status check. */
export const WalletDelegationStatusResponseSchema = z
  .object({
    delegationId: z.string().min(1),
    status: WalletDelegationStatusSchema,
    expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
    revokedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .passthrough();