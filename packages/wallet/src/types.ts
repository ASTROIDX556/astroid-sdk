/** TypeScript DTOs inferred from wallet delegation validation schemas. @module */

import type { z } from 'zod';
import type {
  CreateWalletDelegationSchema,
  RevokeWalletDelegationSchema,
  WalletDelegationSchema,
  WalletDelegationStatusQuerySchema,
  WalletDelegationStatusResponseSchema,
  WalletDelegationStatusSchema,
} from './schemas.js';

/** Request DTO for granting scoped access to a wallet. */
export type CreateWalletDelegationInput = z.infer<typeof CreateWalletDelegationSchema>;

/** Request DTO for revoking a wallet delegation. */
export type RevokeWalletDelegationInput = z.infer<typeof RevokeWalletDelegationSchema>;

/** Query DTO for reading a wallet delegation's status. */
export type WalletDelegationStatusQuery = z.infer<typeof WalletDelegationStatusQuerySchema>;

/** Lifecycle status of a wallet delegation. */
export type WalletDelegationStatus = z.infer<typeof WalletDelegationStatusSchema>;

/** Wallet delegation response DTO. */
export type WalletDelegation = z.infer<typeof WalletDelegationSchema>;

/** Wallet delegation status response DTO. */
export type WalletDelegationStatusResponse = z.infer<
  typeof WalletDelegationStatusResponseSchema
>;