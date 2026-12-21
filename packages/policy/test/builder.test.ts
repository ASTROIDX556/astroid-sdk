import { describe, expect, it } from 'vitest';
import {
  PolicySimulationBuilder,
  simulationParams,
} from '../src/index.js';

describe('PolicySimulationBuilder public API', () => {
  it('exports a chainable builder and assembles a typed payload', () => {
    const params = PolicySimulationBuilder.create()
      .forAgent('agt_1')
      .withAsset('USDC')
      .withAmount('250.00')
      .toRecipient('GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW')
      .withSpentInWindow('100')
      .withPolicyIds('pol_1', 'pol_2')
      .build();

    expect(params).toMatchObject({
      agentId: 'agt_1',
      asset: 'USDC',
      amount: '250.00',
      recipientAddress: 'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW',
      spentInWindow: '100',
      policyIds: ['pol_1', 'pol_2'],
    });
  });

  it('exposes the factory and rejects malformed required values', () => {
    expect(simulationParams()).toBeInstanceOf(PolicySimulationBuilder);
    expect(() => simulationParams().withAmount('-1')).toThrow();
  });
});
