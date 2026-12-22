/**
 * Issue #601 — runtime type guards for agents, wallets and budgets.
 */

import { describe, it, expect } from 'vitest';
import {
  assertType,
  isAgent,
  isAgentDto,
  isArrayOf,
  isAssetBalance,
  isBudget,
  isBudgetDto,
  isBudgetPeriod,
  isWalletDto,
  isStellarNetwork,
  isWallet,
  isWalletBalance,
  isWalletStatus,
  isWalletType,
  type Agent,
  type Budget,
  type Wallet,
  type WalletBalance,
} from '../index.js';

const NOW = '2026-12-20T10:00:00.000Z';

const agent: Agent = {
  id: 'agt_000000000001',
  organizationId: 'org_1',
  primaryWalletId: null,
  name: 'Treasury bot',
  description: 'Pays invoices',
  provider: 'anthropic',
  model: null,
  role: 'FINANCE',
  status: 'ACTIVE',
  capabilities: ['transfer'],
  metadata: { team: 'ops' },
  createdAt: NOW,
  updatedAt: NOW,
};

const wallet: Wallet = {
  id: 'wal_000000000001',
  organizationId: 'org_1',
  agentId: 'agt_000000000001',
  stellarAddress: 'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW',
  label: null,
  walletType: 'AGENT',
  network: 'TESTNET',
  status: 'ACTIVE',
  createdAt: NOW,
  updatedAt: NOW,
};

const budget: Budget = {
  id: 'bud_000000000001',
  organizationId: 'org_1',
  parentBudgetId: null,
  agentId: 'agt_000000000001',
  name: 'Monthly ops',
  currency: 'USDC',
  limitAmount: '1000.00',
  spent: '250.5',
  remaining: '749.50',
  period: 'MONTHLY',
  periodStart: NOW,
  rollover: false,
  enabled: true,
  createdAt: NOW,
  updatedAt: NOW,
};

const balance: WalletBalance = {
  walletId: wallet.id,
  stellarAddress: wallet.stellarAddress,
  network: 'PUBLIC',
  balances: [
    { asset: 'XLM', balance: '10.5000000' },
    { asset: 'USDC', balance: '3', issuer: 'GISSUER' },
  ],
  updatedAt: NOW,
};

const NON_OBJECTS: unknown[] = [null, undefined, 0, 'agent', true, [], () => undefined];

describe('enum guards', () => {
  it('accept every enum member and reject everything else', () => {
    for (const v of ['AGENT', 'TREASURY', 'ESCROW', 'SHARED', 'PERSONAL']) {
      expect(isWalletType(v)).toBe(true);
    }
    for (const v of ['ACTIVE', 'FROZEN', 'PAUSED', 'ARCHIVED']) {
      expect(isWalletStatus(v)).toBe(true);
    }
    for (const v of ['TESTNET', 'PUBLIC', 'FUTURENET']) {
      expect(isStellarNetwork(v)).toBe(true);
    }
    for (const v of ['ONE_TIME', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']) {
      expect(isBudgetPeriod(v)).toBe(true);
    }
    for (const bad of ['treasury', 'MAINNET', '', 1, null, undefined]) {
      expect(isWalletType(bad)).toBe(false);
      expect(isWalletStatus(bad)).toBe(false);
      expect(isStellarNetwork(bad)).toBe(false);
      expect(isBudgetPeriod(bad)).toBe(false);
    }
  });
});

describe('isAgent', () => {
  it('accepts a well-formed agent', () => {
    expect(isAgent(agent)).toBe(true);
    expect(isAgent(JSON.parse(JSON.stringify(agent)))).toBe(true);
  });

  it.each(NON_OBJECTS)('rejects non-object %s', (value) => {
    expect(isAgent(value)).toBe(false);
  });

  it.each([
    ['id', 42],
    ['role', 'CEO'],
    ['status', 'active'],
    ['capabilities', ['ok', 1]],
    ['metadata', null],
    ['metadata', ['tag']],
    ['primaryWalletId', 7],
    ['description', {}],
    ['createdAt', undefined],
  ])('rejects an agent with an invalid %s', (field, bad) => {
    expect(isAgent({ ...agent, [field]: bad })).toBe(false);
  });

  it('narrows unknown to Agent', () => {
    const value: unknown = agent;
    if (isAgent(value)) {
      const caps: string[] = value.capabilities;
      expect(caps).toEqual(['transfer']);
    } else {
      throw new Error('expected an agent');
    }
  });
});

describe('Zod DTO guards', () => {
  it('accept valid Agent, Wallet and Budget payloads', () => {
    expect(isAgentDto(agent)).toBe(true);
    expect(isWalletDto(wallet)).toBe(true);
    expect(isBudgetDto(budget)).toBe(true);
  });

  it('reject payloads with missing required fields or invalid formats', () => {
    expect(isAgentDto({ ...agent, id: undefined })).toBe(false);
    expect(isAgentDto({ ...agent, createdAt: 'not-a-date' })).toBe(false);
    expect(isWalletDto({ ...wallet, walletType: 'HOT' })).toBe(false);
    expect(isBudgetDto({ ...budget, period: 'BIWEEKLY' })).toBe(false);
    expect(isBudgetDto({ ...budget, limitAmount: 1000 })).toBe(false);
  });

  it('narrows unknown payloads to the matching entity type', () => {
    const value: unknown = budget;
    if (!isBudgetDto(value)) throw new Error('expected a budget DTO');
    const remaining: string = value.remaining;
    expect(remaining).toBe('749.50');
  });
});

describe('isWallet', () => {
  it('accepts a well-formed wallet', () => {
    expect(isWallet(wallet)).toBe(true);
    const { agentId: _a, label: _l, ...minimal } = wallet;
    expect(isWallet(minimal)).toBe(true);
  });

  it.each(NON_OBJECTS)('rejects non-object %s', (value) => {
    expect(isWallet(value)).toBe(false);
  });

  it.each([
    ['stellarAddress', ''],
    ['stellarAddress', undefined],
    ['walletType', 'HOT'],
    ['network', 'MAINNET'],
    ['status', 'DELETED'],
    ['agentId', 1],
    ['updatedAt', 0],
  ])('rejects a wallet with an invalid %s', (field, bad) => {
    expect(isWallet({ ...wallet, [field]: bad })).toBe(false);
  });

  it('does not accept an agent or a budget', () => {
    expect(isWallet(agent)).toBe(false);
    expect(isWallet(budget)).toBe(false);
  });
});

describe('isWalletBalance / isAssetBalance', () => {
  it('accepts a well-formed balance snapshot', () => {
    expect(isWalletBalance(balance)).toBe(true);
    expect(isWalletBalance({ ...balance, balances: [] })).toBe(true);
  });

  it('rejects a snapshot with a malformed line', () => {
    expect(isWalletBalance({ ...balance, balances: [{ asset: 'XLM', balance: 10 }] })).toBe(false);
    expect(isWalletBalance({ ...balance, balances: 'none' })).toBe(false);
    expect(isWalletBalance({ ...balance, network: 'X' })).toBe(false);
  });

  it('validates decimal strings on asset balances', () => {
    expect(isAssetBalance({ asset: 'XLM', balance: '1.25' })).toBe(true);
    expect(isAssetBalance({ asset: 'XLM', balance: '-0.5' })).toBe(true);
    expect(isAssetBalance({ asset: 'XLM', balance: '1e5' })).toBe(false);
    expect(isAssetBalance({ asset: 'XLM', balance: 'abc' })).toBe(false);
    expect(isAssetBalance({ asset: 'XLM', balance: '1', issuer: 5 })).toBe(false);
  });
});

describe('isBudget', () => {
  it('accepts a well-formed budget', () => {
    expect(isBudget(budget)).toBe(true);
  });

  it.each(NON_OBJECTS)('rejects non-object %s', (value) => {
    expect(isBudget(value)).toBe(false);
  });

  it.each([
    ['limitAmount', 1000],
    ['limitAmount', '1,000'],
    ['spent', undefined],
    ['remaining', 'lots'],
    ['period', 'HOURLY'],
    ['rollover', 'false'],
    ['enabled', 1],
    ['parentBudgetId', 3],
    ['periodStart', null],
  ])('rejects a budget with an invalid %s', (field, bad) => {
    expect(isBudget({ ...budget, [field]: bad })).toBe(false);
  });

  it('does not accept a wallet or an agent', () => {
    expect(isBudget(wallet)).toBe(false);
    expect(isBudget(agent)).toBe(false);
  });
});

describe('isArrayOf / assertType', () => {
  it('checks every element', () => {
    expect(isArrayOf([agent, agent], isAgent)).toBe(true);
    expect(isArrayOf([], isBudget)).toBe(true);
    expect(isArrayOf([agent, wallet], isAgent)).toBe(false);
    expect(isArrayOf({ 0: agent }, isAgent)).toBe(false);
  });

  it('returns the narrowed value or throws a TypeError', () => {
    expect(assertType(budget, isBudget, 'Budget')).toBe(budget);
    expect(() => assertType({}, isWallet, 'Wallet')).toThrow(
      new TypeError('Value is not a valid Wallet.'),
    );
  });
});
