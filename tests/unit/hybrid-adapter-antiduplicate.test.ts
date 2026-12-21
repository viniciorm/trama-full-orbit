import * as StellarSdk from '@stellar/stellar-sdk';
import { describe, expect, it, vi } from 'vitest';
import { TrustlessWorkNetworkError } from '@trustless-work/escrow-js';
import { HybridTrustlessWorkV2Adapter } from '@/adapters/escrow/hybrid-trustless-work-adapter';
import type { TrustlessWorkMultiReleaseV2Adapter } from '@/adapters/escrow/trustless-work-v2-adapter';

function buildSignedDummyInvokeXdr(
  signerKp: StellarSdk.Keypair,
  contractId: string,
  fnName = 'approve_milestones'
): { signedXdr: string; txHash: string } {
  const account = new StellarSdk.Account(signerKp.publicKey(), '100');
  const contract = new StellarSdk.Contract(contractId);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: '10000',
    networkPassphrase: StellarSdk.Networks.TESTNET,
  })
    .addOperation(contract.call(fnName))
    .setTimeout(60)
    .build();
  tx.sign(signerKp);
  return {
    signedXdr: tx.toXDR(),
    txHash: Buffer.from(tx.hash()).toString('hex'),
  };
}

describe('HybridTrustlessWorkV2Adapter anti-duplicate & indexer-lag protection', () => {
  const sampleContractId =
    'CCPM7QD37PQLMQBECTCAJQBLKOLDPJEEYWZGS33Y2GE7EVVANNXGQ2EC';

  it('does NOT retry or invoke Soroban RPC write when SDK returns STELLAR_TX_SUBMITTED_INDEXER_LAGGING', async () => {
    const signer = StellarSdk.Keypair.random();
    const { signedXdr, txHash } = buildSignedDummyInvokeXdr(
      signer,
      sampleContractId
    );

    const sorobanSubmitSpy = vi.fn();
    const mockSorobanEngine = {
      findTransactionOnChain: vi.fn().mockResolvedValue({ status: 'NOT_FOUND' }),
      shouldSponsorGasForSigner: vi.fn().mockResolvedValue(false),
      waitForExistingTransactionOnChain: vi.fn().mockResolvedValue({
        status: 'SUCCESS',
        ledger: 6321999,
      }),
      readUsdcContractBalanceStroops: vi.fn().mockResolvedValue(6500000n),
      submitSignedTransaction: sorobanSubmitSpy,
    } as unknown as TrustlessWorkMultiReleaseV2Adapter;

    const sendTxSpy = vi.fn().mockResolvedValue({
      txHash,
      ledger: 0,
      code: 'STELLAR_TX_SUBMITTED_INDEXER_LAGGING',
    });

    const prevKey = process.env.TRUSTLESS_WORK_API_KEY;
    process.env.TRUSTLESS_WORK_API_KEY = 'tw_unit_test_dummy_key';

    try {
      const adapter = new HybridTrustlessWorkV2Adapter(mockSorobanEngine);
      vi.spyOn(
        adapter as unknown as { getSdkClient: () => unknown },
        'getSdkClient'
      ).mockReturnValue({
        rest: { sendTransaction: sendTxSpy },
      });

      const receipt = await adapter.submitSignedTransaction({
        signedXdr,
        contractId: sampleContractId,
        expectedSigner: signer.publicKey(),
        operationType: 'milestone_approve',
      });

      expect(sendTxSpy).toHaveBeenCalledTimes(1);
      expect(sorobanSubmitSpy).not.toHaveBeenCalled();
      expect(receipt.txHash).toBe(txHash);
      expect(receipt.ledger).toBe(6321999);
      expect(receipt.indexerLagging).toBe(true);
      expect(receipt.routeUsed).toBe('trustless-work-sdk-v2');
    } finally {
      if (prevKey === undefined) delete process.env.TRUSTLESS_WORK_API_KEY;
      else process.env.TRUSTLESS_WORK_API_KEY = prevKey;
    }
  });

  it('checks Soroban RPC on network timeout and NEVER auto-executes a second Soroban RPC write', async () => {
    const signer = StellarSdk.Keypair.random();
    const { signedXdr } = buildSignedDummyInvokeXdr(signer, sampleContractId);

    const sorobanSubmitSpy = vi.fn();
    const mockSorobanEngine = {
      findTransactionOnChain: vi.fn().mockResolvedValue({ status: 'NOT_FOUND' }),
      shouldSponsorGasForSigner: vi.fn().mockResolvedValue(false),
      waitForExistingTransactionOnChain: vi
        .fn()
        .mockResolvedValue({ status: 'NOT_FOUND' }),
      readUsdcContractBalanceStroops: vi.fn().mockResolvedValue(10000000n),
      submitSignedTransaction: sorobanSubmitSpy,
    } as unknown as TrustlessWorkMultiReleaseV2Adapter;

    const sendTxSpy = vi
      .fn()
      .mockRejectedValue(
        new TrustlessWorkNetworkError('Gateway Timeout', 504)
      );

    const prevKey = process.env.TRUSTLESS_WORK_API_KEY;
    process.env.TRUSTLESS_WORK_API_KEY = 'tw_unit_test_dummy_key';

    try {
      const adapter = new HybridTrustlessWorkV2Adapter(mockSorobanEngine);
      vi.spyOn(
        adapter as unknown as { getSdkClient: () => unknown },
        'getSdkClient'
      ).mockReturnValue({
        rest: { sendTransaction: sendTxSpy },
      });

      await expect(
        adapter.submitSignedTransaction({
          signedXdr,
          contractId: sampleContractId,
          expectedSigner: signer.publicKey(),
          operationType: 'milestone_approve',
        })
      ).rejects.toThrow(/Error de red/);

      expect(sendTxSpy).toHaveBeenCalledTimes(1);
      // Must have checked read-only Soroban RPC first and NEVER executed a second write!
      expect(
        mockSorobanEngine.waitForExistingTransactionOnChain
      ).toHaveBeenCalledTimes(1);
      expect(sorobanSubmitSpy).not.toHaveBeenCalled();
    } finally {
      if (prevKey === undefined) delete process.env.TRUSTLESS_WORK_API_KEY;
      else process.env.TRUSTLESS_WORK_API_KEY = prevKey;
    }
  });

  it('recovers without duplicate broadcast if SDK timed out AFTER Stellar already confirmed the tx', async () => {
    const signer = StellarSdk.Keypair.random();
    const { signedXdr, txHash } = buildSignedDummyInvokeXdr(
      signer,
      sampleContractId,
      'release_funds'
    );

    const sorobanSubmitSpy = vi.fn();
    const mockSorobanEngine = {
      findTransactionOnChain: vi.fn().mockResolvedValue({ status: 'NOT_FOUND' }),
      shouldSponsorGasForSigner: vi.fn().mockResolvedValue(false),
      waitForExistingTransactionOnChain: vi.fn().mockResolvedValue({
        status: 'SUCCESS',
        ledger: 6322005,
      }),
      readUsdcContractBalanceStroops: vi.fn().mockResolvedValue(6000000n),
      submitSignedTransaction: sorobanSubmitSpy,
    } as unknown as TrustlessWorkMultiReleaseV2Adapter;

    const sendTxSpy = vi
      .fn()
      .mockRejectedValue(
        new TrustlessWorkNetworkError('Socket hang up after broadcast', 502)
      );

    const prevKey = process.env.TRUSTLESS_WORK_API_KEY;
    process.env.TRUSTLESS_WORK_API_KEY = 'tw_unit_test_dummy_key';

    try {
      const adapter = new HybridTrustlessWorkV2Adapter(mockSorobanEngine);
      vi.spyOn(
        adapter as unknown as { getSdkClient: () => unknown },
        'getSdkClient'
      ).mockReturnValue({
        rest: { sendTransaction: sendTxSpy },
      });

      const receipt = await adapter.submitSignedTransaction({
        signedXdr,
        contractId: sampleContractId,
        expectedSigner: signer.publicKey(),
        operationType: 'milestone_release',
      });

      expect(receipt.txHash).toBe(txHash);
      expect(receipt.alreadyConfirmedOnChain).toBe(true);
      expect(sorobanSubmitSpy).not.toHaveBeenCalled();
    } finally {
      if (prevKey === undefined) delete process.env.TRUSTLESS_WORK_API_KEY;
      else process.env.TRUSTLESS_WORK_API_KEY = prevKey;
    }
  });

  it('blocks spoofed XDR when signed Soroban function does not match expected operationType', async () => {
    const signer = StellarSdk.Keypair.random();
    // Attacker signs approve_milestones but submits claiming operationType = fund_escrow
    const { signedXdr } = buildSignedDummyInvokeXdr(
      signer,
      sampleContractId,
      'approve_milestones'
    );

    const mockSorobanEngine = {
      findTransactionOnChain: vi.fn(),
      shouldSponsorGasForSigner: vi.fn(),
      submitSignedTransaction: vi.fn(),
    } as unknown as TrustlessWorkMultiReleaseV2Adapter;

    const adapter = new HybridTrustlessWorkV2Adapter(mockSorobanEngine);
    await expect(
      adapter.submitSignedTransaction({
        signedXdr,
        contractId: sampleContractId,
        expectedSigner: signer.publicKey(),
        operationType: 'fund_escrow',
      })
    ).rejects.toThrow(/no corresponde a la operación autorizada/);
  });
});
