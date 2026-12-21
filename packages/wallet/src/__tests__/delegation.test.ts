import { ValidationError } from '@astroid/errors';
import { describe, expect, it, vi } from 'vitest';
import { WalletResource } from '../index.js';
import {
  CreateWalletDelegationSchema,
  RevokeWalletDelegationSchema,
  WalletDelegationStatusQuerySchema,
} from '../schemas.js';

const delegation = {
  id: 'dlg_1',
  walletId: 'wlt_1',
  delegatee: 'agt_1',
  scopes: ['wallet:sign'],
  status: 'ACTIVE',
};

function resource() {
  const client = {
    post: vi.fn(async () => ({ data: delegation })),
    get: vi.fn(async () => ({ data: { delegationId: 'dlg_1', status: 'ACTIVE' } })),
  };
  return { wallet: new WalletResource(client as never), client };
}

describe('wallet delegation validation', () => {
  it('accepts valid create, revoke, and status payloads', () => {
    expect(
      CreateWalletDelegationSchema.parse({ delegatee: 'agt_1', scopes: ['wallet:sign'] }),
    ).toEqual({ delegatee: 'agt_1', scopes: ['wallet:sign'] });
    expect(RevokeWalletDelegationSchema.parse({ delegationId: 'dlg_1' })).toEqual({
      delegationId: 'dlg_1',
    });
    expect(WalletDelegationStatusQuerySchema.parse({ delegationId: 'dlg_1' })).toEqual({
      delegationId: 'dlg_1',
    });
  });

  it('rejects malformed or unknown delegation fields descriptively', () => {
    const invalid = CreateWalletDelegationSchema.safeParse({ delegatee: '', scopes: [], extra: true });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.error.issues.map((issue) => issue.path.join('.'))).toContain('delegatee');
    }
    expect(() => RevokeWalletDelegationSchema.parse({ delegationId: '' })).toThrow();
    expect(() => WalletDelegationStatusQuerySchema.parse({})).toThrow();
  });

  it('validates creation before dispatch and parses a valid response', async () => {
    const { wallet, client } = resource();
    await expect(
      wallet.createDelegation('wlt_1', { delegatee: '', scopes: [] }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(client.post).not.toHaveBeenCalled();

    await expect(
      wallet.createDelegation('wlt_1', { delegatee: 'agt_1', scopes: ['wallet:sign'] }),
    ).resolves.toMatchObject({ id: 'dlg_1', status: 'ACTIVE' });
    expect(client.post).toHaveBeenCalledOnce();
  });

  it('validates revoke and status query inputs before dispatch', async () => {
    const { wallet, client } = resource();
    await expect(wallet.revokeDelegation('wlt_1', { delegationId: '' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(wallet.getDelegationStatus('wlt_1', { delegationId: '' })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(client.post).not.toHaveBeenCalled();
    expect(client.get).not.toHaveBeenCalled();
  });

  it('dispatches valid revoke and status requests and validates their responses', async () => {
    const { wallet, client } = resource();
    await expect(
      wallet.revokeDelegation('wlt_1', { delegationId: 'dlg_1', reason: 'Signer rotated' }),
    ).resolves.toMatchObject({ status: 'ACTIVE' });
    await expect(
      wallet.getDelegationStatus('wlt_1', { delegationId: 'dlg_1' }),
    ).resolves.toEqual({ delegationId: 'dlg_1', status: 'ACTIVE' });

    expect(client.post).toHaveBeenCalledWith(
      '/wallets/wlt_1/delegations/dlg_1/revoke',
      { reason: 'Signer rotated' },
      undefined,
    );
    expect(client.get).toHaveBeenCalledWith(
      '/wallets/wlt_1/delegations/dlg_1',
      expect.any(Object),
    );
  });
});