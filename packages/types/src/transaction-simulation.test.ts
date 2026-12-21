import { describe, it, expect } from 'vitest';
import {
  TransactionSimulationRequestSchema,
  TransactionSimulationResultSchema,
  TransactionSimulationOutcomeSchema,
  TransactionResourceEstimateSchema,
  TransactionSimulationPolicyEvaluationSchema,
  TransactionSimulationPolicyViolationSchema,
  TransactionSimulationDiagnosticsSchema,
  TransactionFeeBumpSuggestionSchema,
  TransactionFeeEstimateSchema,
  TransactionSimulationRemoteResultSchema,
  validateTransactionSimulationRequest,
  validateTransactionSimulationResult,
  validateTransactionSimulationOutcome,
  validateTransactionResourceEstimate,
  validateTransactionSimulationPolicyEvaluation,
  validateTransactionSimulationDiagnostics,
  validateTransactionFeeBumpSuggestion,
  validateTransactionFeeEstimate,
  validateTransactionSimulationRemoteResult,
  type InferredTransactionSimulationRequest,
  type InferredTransactionSimulationResult,
  type InferredTransactionSimulationOutcome,
  type InferredTransactionResourceEstimate,
  type InferredTransactionSimulationPolicyEvaluation,
  type InferredTransactionSimulationPolicyViolation,
  type InferredTransactionSimulationDiagnostics,
  type InferredTransactionFeeBumpSuggestion,
  type InferredTransactionFeeEstimate,
  type InferredTransactionSimulationRemoteResult,
} from './schemas.js';

describe('Transaction simulation Zod schemas — request', () => {
  const validRequest = {
    transactionXdr: 'AAAA...',
    networkPassphrase: 'Testnet',
    walletId: 'wlt_1',
    agentId: 'agt_1',
    metadata: { runId: 'run_1' },
  };

  it('accepts a valid simulation request', () => {
    const result = TransactionSimulationRequestSchema.safeParse(validRequest);
    expect(result.success).toBe(true);
    if (result.success) {
      const req: InferredTransactionSimulationRequest = result.data;
      expect(req.transactionXdr).toBe('AAAA...');
    }
  });

  it('rejects missing transactionXdr', () => {
    const result = TransactionSimulationRequestSchema.safeParse({
      networkPassphrase: 'Testnet',
    });
    expect(result.success).toBe(false);
  });

  it('rejects empty transactionXdr', () => {
    const result = TransactionSimulationRequestSchema.safeParse({
      transactionXdr: '',
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-string transactionXdr', () => {
    const result = TransactionSimulationRequestSchema.safeParse({
      transactionXdr: 123,
    });
    expect(result.success).toBe(false);
  });
});

describe('Transaction simulation Zod schemas — result', () => {
  const validResult = {
    success: true,
    feeCharged: '500',
    resultXdr: 'AAAA...',
    diagnostics: {
      code: 'tx_succeeded',
      message: 'Transaction successful',
    },
    policyCompliance: {
      compliant: true,
      violations: [],
    },
  };

  it('accepts a valid simulation result', () => {
    const result = TransactionSimulationResultSchema.safeParse(validResult);
    expect(result.success).toBe(true);
    if (result.success) {
      const res: InferredTransactionSimulationResult = result.data;
      expect(res.success).toBe(true);
      expect(res.feeCharged).toBe('500');
    }
  });

  it('rejects missing feeCharged', () => {
    const result = TransactionSimulationResultSchema.safeParse({ success: true });
    expect(result.success).toBe(false);
  });

  it('rejects non-string feeCharged', () => {
    const result = TransactionSimulationResultSchema.safeParse({
      success: true,
      feeCharged: 123,
    });
    expect(result.success).toBe(false);
  });
});

describe('Transaction simulation Zod schemas — outcome', () => {
  const validOutcome = {
    viable: true,
    valid: true,
    operationCount: 3,
    baseFee: 100,
    estimatedFee: 300,
  };

  it('accepts a valid simulation outcome', () => {
    const result = TransactionSimulationOutcomeSchema.safeParse(validOutcome);
    expect(result.success).toBe(true);
    if (result.success) {
      const outcome: InferredTransactionSimulationOutcome = result.data;
      expect(outcome.viable).toBe(true);
      expect(outcome.operationCount).toBe(3);
    }
  });

  it('rejects missing operationCount', () => {
    const result = TransactionSimulationOutcomeSchema.safeParse({
      viable: true,
      valid: true,
      baseFee: 100,
      estimatedFee: 300,
    });
    expect(result.success).toBe(false);
  });

  it('rejects zero operationCount', () => {
    const result = TransactionSimulationOutcomeSchema.safeParse({
      viable: true,
      valid: true,
      operationCount: 0,
      baseFee: 100,
      estimatedFee: 300,
    });
    expect(result.success).toBe(false);
  });
});

describe('Transaction simulation Zod schemas — resource estimate', () => {
  const validEstimate = {
    cpuInstructions: 1_000_000,
    memoryBytes: 4_096,
    readBytes: 512,
    writeBytes: 256,
    readEntries: 10,
    writeEntries: 5,
    resourceFee: 50,
    transactionSizeBytes: 200,
  };

  it('accepts a valid resource estimate', () => {
    const result = TransactionResourceEstimateSchema.safeParse(validEstimate);
    expect(result.success).toBe(true);
    if (result.success) {
      const estimate: InferredTransactionResourceEstimate = result.data;
      expect(estimate.cpuInstructions).toBe(1_000_000);
    }
  });

  it('accepts minimal estimate (all optional)', () => {
    const result = TransactionResourceEstimateSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

describe('Transaction simulation Zod schemas — policy evaluation', () => {
  const validEvaluation = {
    policyId: 'pol_1',
    allowed: true,
    passed: true,
    violations: [],
    requiredApprovals: ['owner'],
    risk: {
      score: 0.2,
      band: 'LOW',
      factors: [],
    },
    budgetImpact: [],
    explanation: 'All checks passed',
  };

  it('accepts a valid policy evaluation', () => {
    const result = TransactionSimulationPolicyEvaluationSchema.safeParse(validEvaluation);
    expect(result.success).toBe(true);
    if (result.success) {
      const evalResult: InferredTransactionSimulationPolicyEvaluation = result.data;
      expect(evalResult.allowed).toBe(true);
      expect(evalResult.risk?.band).toBe('LOW');
    }
  });

  it('rejects out-of-range risk score', () => {
    const result = TransactionSimulationPolicyEvaluationSchema.safeParse({
      ...validEvaluation,
      risk: { ...validEvaluation.risk, score: 1.5 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid risk band', () => {
    const result = TransactionSimulationPolicyEvaluationSchema.safeParse({
      ...validEvaluation,
      risk: { ...validEvaluation.risk, band: 'INVALID' },
    });
    expect(result.success).toBe(false);
  });
});

describe('Transaction simulation Zod schemas — policy violation', () => {
  const validViolation = {
    policyId: 'pol_1',
    policyName: 'Max Amount',
    policyType: 'MAX_AMOUNT',
    message: 'Transfer amount exceeds limit',
    limit: 500,
    actual: '750',
  };

  it('accepts a valid policy violation', () => {
    const result = TransactionSimulationPolicyViolationSchema.safeParse(validViolation);
    expect(result.success).toBe(true);
    if (result.success) {
      const violation: InferredTransactionSimulationPolicyViolation = result.data;
      expect(violation.policyId).toBe('pol_1');
      expect(violation.limit).toBe(500);
    }
  });

  it('accepts string limit and actual', () => {
    const result = TransactionSimulationPolicyViolationSchema.safeParse({
      policyId: 'pol_1',
      message: 'Test',
      limit: '500',
      actual: '750',
    });
    expect(result.success).toBe(true);
  });
});

describe('Transaction simulation Zod schemas — diagnostics', () => {
  const validDiagnostics = {
    stellarCode: 'tx_failed',
    operationCode: 'op_underfunded',
    operationResultCodes: ['op_underfunded', 'tx_failed'],
    failedOperationIndex: 0,
    detail: 'Insufficient funds for operation 0',
  };

  it('accepts valid diagnostics', () => {
    const result = TransactionSimulationDiagnosticsSchema.safeParse(validDiagnostics);
    expect(result.success).toBe(true);
    if (result.success) {
      const diag: InferredTransactionSimulationDiagnostics = result.data;
      expect(diag.stellarCode).toBe('tx_failed');
    }
  });

  it('accepts minimal diagnostics (all optional)', () => {
    const result = TransactionSimulationDiagnosticsSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});

describe('Transaction simulation Zod schemas — fee bump suggestion', () => {
  const validSuggestion = {
    required: true,
    suggestedFee: 1000,
    suggestedBaseFee: 333,
    suggestedFeeSource: 'G...',
    reason: 'Insufficient fee',
  };

  it('accepts valid fee bump suggestion', () => {
    const result = TransactionFeeBumpSuggestionSchema.safeParse(validSuggestion);
    expect(result.success).toBe(true);
    if (result.success) {
      const suggestion: InferredTransactionFeeBumpSuggestion = result.data;
      expect(suggestion.required).toBe(true);
      expect(suggestion.suggestedFee).toBe(1000);
    }
  });

  it('accepts minimal suggestion (only required)', () => {
    const result = TransactionFeeBumpSuggestionSchema.safeParse({ required: true });
    expect(result.success).toBe(true);
  });
});

describe('Transaction simulation Zod schemas — fee estimate', () => {
  const validEstimate = {
    operationCount: 4,
    baseFee: 100,
    minFee: 400,
    recommendedBaseFee: 120,
    recommendedFee: 480,
    bufferPercentage: 20,
    networkState: 'normal',
    live: true,
  };

  it('accepts valid fee estimate', () => {
    const result = TransactionFeeEstimateSchema.safeParse(validEstimate);
    expect(result.success).toBe(true);
    if (result.success) {
      const estimate: InferredTransactionFeeEstimate = result.data;
      expect(estimate.operationCount).toBe(4);
      expect(estimate.networkState).toBe('normal');
    }
  });

  it('rejects zero operationCount', () => {
    const result = TransactionFeeEstimateSchema.safeParse({
      ...validEstimate,
      operationCount: 0,
    });
    expect(result.success).toBe(false);
  });

  it('rejects negative buffer percentage', () => {
    const result = TransactionFeeEstimateSchema.safeParse({
      ...validEstimate,
      bufferPercentage: -5,
    });
    expect(result.success).toBe(false);
  });
});

describe('Transaction simulation Zod schemas — remote result', () => {
  const validRemote = {
    performed: true,
    success: true,
    status: 'success',
    estimatedFee: 300,
  };

  it('accepts valid remote result', () => {
    const result = TransactionSimulationRemoteResultSchema.safeParse(validRemote);
    expect(result.success).toBe(true);
    if (result.success) {
      const remote: InferredTransactionSimulationRemoteResult = result.data;
      expect(remote.performed).toBe(true);
      expect(remote.success).toBe(true);
    }
  });

  it('rejects remote result without performed', () => {
    const result = TransactionSimulationRemoteResultSchema.safeParse({
      success: true,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.includes('performed'))).toBe(true);
    }
  });

  it('accepts remote result with performed', () => {
    const result = TransactionSimulationRemoteResultSchema.safeParse({
      performed: true,
      success: true,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.performed).toBe(true);
    }
  });

  it('rejects missing success', () => {
    const result = TransactionSimulationRemoteResultSchema.safeParse({ performed: true });
    expect(result.success).toBe(false);
  });
});

describe('Transaction simulation Zod schemas — validation helpers', () => {
  it('validateTransactionSimulationRequest works for valid request', () => {
    const result = validateTransactionSimulationRequest({
      transactionXdr: 'AAAA...',
      networkPassphrase: 'Testnet',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.transactionXdr).toBe('AAAA...');
    }
  });

  it('validateTransactionSimulationRequest returns error for invalid input', () => {
    const result = validateTransactionSimulationRequest({});
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.length).toBeGreaterThan(0);
    }
  });

  it('validateTransactionSimulationResult works for valid result', () => {
    const result = validateTransactionSimulationResult({
      success: true,
      feeCharged: '500',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.feeCharged).toBe('500');
    }
  });

  it('validateTransactionSimulationOutcome works for valid outcome', () => {
    const result = validateTransactionSimulationOutcome({
      viable: true,
      valid: true,
      operationCount: 3,
      baseFee: 100,
      estimatedFee: 300,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.viable).toBe(true);
    }
  });

  it('validateTransactionResourceEstimate works for valid estimate', () => {
    const result = validateTransactionResourceEstimate({
      cpuInstructions: 1_000_000,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.cpuInstructions).toBe(1_000_000);
    }
  });

  it('validateTransactionSimulationPolicyEvaluation works for valid evaluation', () => {
    const result = validateTransactionSimulationPolicyEvaluation({
      policyId: 'pol_1',
      allowed: true,
      passed: true,
      violations: [],
      requiredApprovals: ['owner'],
      risk: { score: 0.2, band: 'LOW', factors: [] },
      budgetImpact: [],
      explanation: 'Passed',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.allowed).toBe(true);
    }
  });

  it('validateTransactionSimulationDiagnostics works for valid diagnostics', () => {
    const result = validateTransactionSimulationDiagnostics({
      stellarCode: 'tx_failed',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.stellarCode).toBe('tx_failed');
    }
  });

  it('validateTransactionFeeBumpSuggestion works for valid suggestion', () => {
    const result = validateTransactionFeeBumpSuggestion({
      required: true,
      suggestedFee: 1000,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.required).toBe(true);
    }
  });

  it('validateTransactionFeeEstimate works for valid estimate', () => {
    const result = validateTransactionFeeEstimate({
      operationCount: 4,
      baseFee: 100,
      minFee: 400,
      recommendedBaseFee: 120,
      recommendedFee: 480,
      bufferPercentage: 20,
      networkState: 'normal',
      live: true,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.operationCount).toBe(4);
    }
  });

  it('validateTransactionSimulationRemoteResult works for valid remote result', () => {
    const result = validateTransactionSimulationRemoteResult({
      performed: true,
      success: true,
      status: 'success',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.performed).toBe(true);
    }
  });
});