import { describe, expect, it } from 'vitest';
import { xdr } from '@stellar/stellar-base';
import {
  AstroidTransactionError,
  TransactionSimulationError,
  TransactionSubmissionError,
  normalizeTransactionError,
  parseSimulationError,
} from '../src/index.js';

describe('Transaction Error Normalization', () => {
  it('normalizes standard errors into TransactionSimulationError', () => {
    const raw = new Error('RPC failure');
    const normalized = normalizeTransactionError(raw, 'Default msg', { isSimulation: true });

    expect(normalized).toBeInstanceOf(TransactionSimulationError);
    expect(normalized.message).toBe('RPC failure');
    expect(normalized.code).toBe('SIMULATION_FAILED');
  });

  it('normalizes Horizon result codes correctly', () => {
    const horizonPayload = {
      status: 400,
      message: 'Transaction failed',
      extras: {
        result_codes: {
          transaction: 'tx_failed',
          operations: ['op_underfunded'],
        },
      },
    };

    const normalized = normalizeTransactionError(horizonPayload, 'Default', { isSimulation: false });

    expect(normalized).toBeInstanceOf(TransactionSubmissionError);
    expect(normalized.stellarCode).toBe('op_underfunded');
    expect(normalized.operationCode).toBe('op_underfunded');
    expect(normalized.operationResultCodes).toEqual(['op_underfunded']);
    expect(normalized.code).toBe('op_underfunded');
  });

  it('preserves existing AstroidTransactionError instances', () => {
    const original = new TransactionSimulationError('Custom', { code: 'CUSTOM' });
    const normalized = normalizeTransactionError(original, 'Default');

    expect(normalized).toBe(original);
  });

  it('maps nested Soroban contract failures to a typed error with a contract sub-code', () => {
    const error = parseSimulationError({
      error: { message: 'HostError: Error(Contract, #42)' },
    });

    expect(error).toBeInstanceOf(AstroidTransactionError);
    expect(error).toBeInstanceOf(TransactionSimulationError);
    expect(error.code).toBe('SOROBAN_CONTRACT_ERROR');
    expect(error.subCode).toBe('42');
    expect(error.message).toContain('contract error #42');
    expect(error.message).toContain('transaction inputs');
  });

  it('maps Horizon result codes and preserves their HTTP status', () => {
    const error = parseSimulationError(
      {
        status: 422,
        error: {
          code: 'SIMULATION_FAILED',
          message: 'Transaction failed',
          details: {
            extras: {
              result_codes: {
                transaction: 'tx_failed',
                operations: ['op_underfunded'],
              },
            },
          },
        },
      },
      { transactionXdr: 'AAAA' },
    );

    expect(error.status).toBe(422);
    expect(error.code).toBe('op_underfunded');
    expect(error.stellarCode).toBe('tx_failed');
    expect(error.operationCode).toBe('op_underfunded');
    expect(error.message).toContain('insufficient funds');
    expect(error.transactionXdr).toBe('AAAA');
  });

  it('falls back safely when the payload and its result XDR are malformed', () => {
    const error = parseSimulationError(
      { resultXdr: 'not-valid-base64' },
      { fallbackMessage: 'Simulation failed' },
    );

    expect(error).toBeInstanceOf(TransactionSimulationError);
    expect(error.code).toBe('SIMULATION_FAILED');
    expect(error.status).toBe(400);
    expect(error.message).toBe('Simulation failed');
  });

  it('decodes Stellar transaction result XDR into a machine-readable code', () => {
    const resultXdr = new xdr.TransactionResult({
      feeCharged: xdr.Int64.fromString('0'),
      result: xdr.TransactionResultResult.txInsufficientFee(),
      ext: new xdr.TransactionResultExt(0),
    }).toXDR('base64');
    const error = parseSimulationError({ resultXdr });

    expect(error.code).toBe('tx_insufficient_fee');
    expect(error.stellarCode).toBe('tx_insufficient_fee');
    expect(error.message).toContain('increase the transaction fee');
  });
});
