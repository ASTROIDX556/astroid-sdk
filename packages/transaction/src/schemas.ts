/**
 * Runtime schemas for transaction construction and simulation requests.
 *
 * Stellar amounts are limited to seven decimal places, and public keys are
 * checksum-validated before a builder or simulation endpoint can use them.
 *
 * @module
 */

import { Account, Networks } from '@stellar/stellar-base';
import { ValidationError } from '@astroid/errors';
import { AssetDescriptorSchema } from '@astroid/types';
import { z } from 'zod';

import { decodeTransactionXDR } from './decoder.js';
import {
  isValidAssetIdentifier,
  isValidMemoId,
  isValidStellarPublicKey,
  isValidXdr,
} from './validate.js';

const stellarAmountPattern = /^\d+(?:\.\d{1,7})?$/;
const memoHashPattern = /^[0-9a-fA-F]{64}$/;

function isPositiveStellarAmount(value: string | number): boolean {
  const text = String(value).trim();
  if (!stellarAmountPattern.test(text)) return false;
  const [whole, fraction = ''] = text.split('.');
  return BigInt(`${whole}${fraction}`) > 0n;
}

function validFee(value: string | number): boolean {
  const fee = Number(value);
  return Number.isSafeInteger(fee) && fee >= 100 && fee <= 10_000_000;
}

const buildOptionsShape = {
  source: z.custom<Account>((value) => value instanceof Account, {
    message: 'source must be a stellar-base Account instance',
  }),
  networkPassphrase: z.enum([Networks.PUBLIC, Networks.TESTNET, Networks.FUTURENET]),
  fee: z.union([z.string(), z.number()]).refine(validFee, {
    message: 'fee must be an integer from 100 to 10000000 stroops',
  }).optional(),
  timeout: z.number().int().positive().optional(),
  memoText: z.string().optional(),
  memoHash: z.string().regex(memoHashPattern, 'memoHash must be 64 hexadecimal characters').optional(),
  memoReturn: z.string().regex(memoHashPattern, 'memoReturn must be 64 hexadecimal characters').optional(),
  memoId: z.union([z.string(), z.number(), z.bigint()]).refine(isValidMemoId, {
    message: 'memoId must be an unsigned 64-bit integer',
  }).optional(),
};

/** Schema for common Stellar transaction construction options. */
export const TransactionBuildOptionsSchema = z
  .object(buildOptionsShape)
  .passthrough()
  .superRefine((options, context) => {
    const memoCount = [options.memoText, options.memoHash, options.memoReturn, options.memoId].filter(
      (value) => value !== undefined,
    ).length;
    if (memoCount > 1) {
      context.addIssue({
        code: 'custom',
        path: ['memoText'],
        message: 'At most one memo may be supplied',
      });
    }
    if (
      options.memoText !== undefined &&
      new TextEncoder().encode(options.memoText).byteLength > 28
    ) {
      context.addIssue({
        code: 'custom',
        path: ['memoText'],
        message: 'memoText must be 28 UTF-8 bytes or fewer',
      });
    }
  });

const assetIdentifierSchema = z.string().trim().refine(
  (asset) =>
    isValidAssetIdentifier(asset) &&
    (asset.toUpperCase() === 'XLM' || asset.includes(':')),
  { message: 'asset must be XLM or CODE:ISSUER with a valid issuer' },
);

const issuedAssetDescriptorSchema = AssetDescriptorSchema.superRefine((asset, context) => {
  if (asset.type === 'issued' && !isValidStellarPublicKey(asset.issuer)) {
    context.addIssue({
      code: 'custom',
      path: ['issuer'],
      message: 'issuer must be a valid Stellar public key',
    });
  }
});

/** Schema for a standard payment transaction build request. */
export const PaymentTransactionInputSchema = z
  .object({
    ...buildOptionsShape,
    destination: z.string().trim().refine(isValidStellarPublicKey, {
      message: 'destination must be a valid Stellar public key',
    }),
    asset: assetIdentifierSchema,
    amount: z.union([z.string(), z.number()]).refine(isPositiveStellarAmount, {
      message: 'amount must be positive and have at most seven decimal places',
    }),
  })
  .passthrough();

/** Schema for a descriptor-based payment transaction build request. */
export const AssetPaymentTransactionInputSchema = z
  .object({
    ...buildOptionsShape,
    destination: z.string().trim().refine(isValidStellarPublicKey, {
      message: 'destination must be a valid Stellar public key',
    }),
    asset: z.union([assetIdentifierSchema, issuedAssetDescriptorSchema]),
    amount: z.union([z.string(), z.number()]).refine(isPositiveStellarAmount, {
      message: 'amount must be positive and have at most seven decimal places',
    }),
  })
  .passthrough();

const simulationRequestBaseSchema = z.object({
  transactionXdr: z.string().trim().min(1, 'transactionXdr is required').refine(isValidXdr, {
    message: 'transactionXdr must be canonical base64-encoded XDR',
  }),
  networkPassphrase: z.string().trim().min(1).optional(),
  walletId: z.string().trim().min(1).optional(),
  agentId: z.string().trim().min(1).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** Schema for a remote transaction simulation request. */
export const TransactionSimulationRequestSchema = simulationRequestBaseSchema.superRefine(
  (request, context) => {
    try {
      decodeTransactionXDR(request.transactionXdr, request.networkPassphrase ?? Networks.PUBLIC);
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['transactionXdr'],
        message: 'transactionXdr must contain a valid Stellar transaction envelope',
      });
    }
  },
);

/** Inferred common options type from {@link TransactionBuildOptionsSchema}. */
export type TransactionBuildOptionsInput = z.infer<typeof TransactionBuildOptionsSchema>;

/** Inferred payment build DTO from {@link PaymentTransactionInputSchema}. */
export type PaymentTransactionInput = z.infer<typeof PaymentTransactionInputSchema>;

/** Inferred descriptor-based payment DTO from {@link AssetPaymentTransactionInputSchema}. */
export type AssetPaymentTransactionInput = z.infer<typeof AssetPaymentTransactionInputSchema>;

/** Inferred remote simulation request type from {@link TransactionSimulationRequestSchema}. */
export type TransactionSimulationRequestInput = z.infer<
  typeof TransactionSimulationRequestSchema
>;

function assertValidPayload<T extends z.ZodType>(
  schema: T,
  value: unknown,
  action: string,
): asserts value is z.input<T> {
  const result = schema.safeParse(value);
  if (result.success) return;

  const issues = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)',
    message: issue.message,
  }));
  const first = issues[0];
  const field = first?.field ?? '(root)';
  throw new ValidationError(
    `Transaction validation failed (${action}): ${field} ${first?.message ?? 'is invalid'}.`,
    {
      code: 'INVALID_TRANSACTION_INPUT',
      details: { field, issues },
      cause: result.error,
    },
  );
}

/**
 * Assert that common transaction build options pass runtime validation.
 *
 * @param options Untrusted transaction construction options.
 * @throws {ValidationError} With the invalid field in `details.field`.
 */
export function assertValidTransactionBuildOptions(options: unknown): asserts options {
  assertValidPayload(TransactionBuildOptionsSchema, options, 'build');
}

/**
 * Assert that a payment build request passes runtime validation.
 *
 * @param options Untrusted payment options.
 * @throws {ValidationError} With the invalid field in `details.field`.
 */
export function assertValidPaymentTransactionInput(options: unknown): asserts options {
  assertValidPayload(PaymentTransactionInputSchema, options, 'payment');
}

/**
 * Assert that a descriptor-based payment request passes runtime validation.
 *
 * @param options Untrusted payment options.
 * @throws {ValidationError} With the invalid field in `details.field`.
 */
export function assertValidAssetPaymentTransactionInput(options: unknown): asserts options {
  assertValidPayload(AssetPaymentTransactionInputSchema, options, 'asset payment');
}

/**
 * Validate and return a remote simulation request.
 *
 * @param request Untrusted remote simulation payload.
 * @returns The validated simulation request.
 * @throws {ValidationError} With the invalid field in `details.field`.
 */
export function parseTransactionSimulationRequest(
  request: unknown,
): TransactionSimulationRequestInput {
  const result = TransactionSimulationRequestSchema.safeParse(request);
  if (result.success) return result.data;

  const issues = result.error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)',
    message: issue.message,
  }));
  const first = issues[0];
  const field = first?.field ?? '(root)';
  throw new ValidationError(
    `Transaction validation failed (simulation): ${field} ${first?.message ?? 'is invalid'}.`,
    {
      code: 'INVALID_TRANSACTION_INPUT',
      details: { field, issues },
      cause: result.error,
    },
  );
}
