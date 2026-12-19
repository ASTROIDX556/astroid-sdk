import { describe, expect, it } from 'vitest';
import { PolicySimulationBuilder, simulationParams } from '../index.js';

describe('PolicySimulationBuilder public export', () => {
  it('creates and builds a typed request', () => {
    const params = simulationParams()
      .forAgent('agt_1')
      .withAsset('USDC')
      .withAmount('250')
      .toRecipient(`G${'A'.repeat(55)}`)
      .withSpentInWindow('100')
      .build();

    expect(params).toMatchObject({
      agentId: 'agt_1',
      asset: 'USDC',
      amount: '250',
      spentInWindow: '100',
    });
  });

  it('is exported as a class', () => {
    expect(PolicySimulationBuilder.create()).toBeInstanceOf(PolicySimulationBuilder);
  });
});
