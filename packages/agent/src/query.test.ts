import { describe, it, expect } from 'vitest';
import { serializeAgentQuery, createAgentQueryString } from './query.js';

describe('Agent Query Serialization', () => {
  it('should omit undefined and null values', () => {
    const query = serializeAgentQuery({
      limit: 10,
      cursor: undefined,
      search: 'trading',
    });
    expect(query).toEqual({
      limit: 10,
      search: 'trading',
    });
  });

  it('should correctly format primitives', () => {
    const query = serializeAgentQuery({
      status: 'ACTIVE',
      page: 2,
    });
    expect(query).toEqual({
      status: 'ACTIVE',
      page: 2,
    });
  });

  it('should generate a valid query string with special characters', () => {
    const queryString = createAgentQueryString({
      search: 'agent & test',
      limit: 5,
    });
    expect(queryString).toContain('search=agent+%26+test');
    expect(queryString).toContain('limit=5');
  });
});
