import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildVerifiableSettlementCertificate,
  computeSettlementDistributionSummary,
  sha256HexSync,
} from '@/core/domain/settlement-certificate';

describe('Verifiable Digital Fulfillment & Settlement Certificate (Zero PII + Partial, Full & Arbitrated Settlements)', () => {
  it('matches Node crypto SHA-256 and excludes all off-chain PII while preserving Stellar Expert & TW Viewer links', () => {
    const sample = 'TRAMA-MY7V47UI-DEEE:CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE';
    expect(sha256HexSync(sample)).toBe(
      crypto.createHash('sha256').update(sample, 'utf8').digest('hex')
    );

    const cert = buildVerifiableSettlementCertificate({
      generatedAtIso: '2026-12-28T23:00:00.000Z',
      agreement: {
        engagementId: 'TRAMA-MY7V47UI-DEEE',
        category: 'event_photography',
        status: 'dispute_resolved',
        totalAmountUsdc: '2.50',
        platformFeeBps: 0,
        clientAddress: 'GANGG7WCOYHKUBBYVQXFC3Z5LUSKE2JDJPINSJMQVK3RKVWADMGVDNGZ',
        providerAddress: 'GBZIA7JXVIO77HEDXCOW6GOF5QH65KVUWUKBVUYLZ76SILNZ23PW5WCG',
        arbiterAddress: 'GBFS3QHEDR6I5Z5OELOI53SWIUGYUK45ZV5RZ6GQFRIP2W6V6AGNP5BD',
        escrowProtocolFeeAddress:
          'GDDL743M3SOW6GN4HOAKU5ACA7QN36ERFBXNHY5BS7HOR2DPOSGMRCYF',
        agreementCommitmentHash:
          's256:fNfUeoxM2oEtOlw--aOVsQS8xhtjYvG8PRQuJLchwlc',
        escrowContractId:
          'CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE',
        createdAt: '2026-12-28T22:42:17.661Z',
      },
      milestones: [
        {
          index: 0,
          verificationType: 'checkin_pin_qr',
          amountUsdc: '1.00',
          status: 'released',
          evidenceCommitmentHash:
            's256:i-lWsthSAYs9ejC5Caw7vZKBWpxZSoplWWQRzBMKoV8',
          approvedAt: '2026-12-28T22:43:42.103Z',
          releasedAt: '2026-12-28T22:43:42.103Z',
          releasedNetAmountUsdc: '0.997',
        },
        {
          index: 1,
          verificationType: 'deliverable_evidence',
          amountUsdc: '1.50',
          status: 'resolved',
          evidenceCommitmentHash:
            's256:AU6yj5QzX5LCfx5y1SAClbCzULTjg_MJ-BJOysZY710',
          approvedAt: null,
          releasedAt: '2026-12-28T22:44:52.625Z',
          releasedNetAmountUsdc: '0.74775',
          resolvedClientGrossUsdc: '0.75',
          resolvedProviderGrossUsdc: '0.75',
          resolvedClientNetUsdc: '0.74775',
          resolvedProviderNetUsdc: '0.74775',
        },
      ],
      evidences: [
        {
          milestoneIndex: 0,
          verificationMethod: 'checkin_pin',
          sha256Commitment: 's256:i-lWsthSAYs9ejC5Caw7vZKBWpxZSoplWWQRzBMKoV8',
          integrityVerified: true,
          onChainTxHash:
            '761ea30deba916b5346aea0eea193ec4babfab265ddfdeaf82a943ff44db7e56',
        },
        {
          milestoneIndex: 1,
          verificationMethod: 'deliverable_sha256',
          sha256Commitment: 's256:AU6yj5QzX5LCfx5y1SAClbCzULTjg_MJ-BJOysZY710',
          integrityVerified: true,
          onChainTxHash:
            '4e81f5b32f1ce9325ee4b6d331aca1c52c9075f0aaaa0879c3366fa470c81721',
        },
      ],
      transactions: [
        {
          contractId: 'CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE',
          txHash:
            '74450915ce865723f6492e4dc4010e51eddc7adf376cd88e7e15d0fe2a671427',
          ledger: 6494822,
          operationType: 'fund_escrow',
          milestoneIndex: null,
          signerAddress:
            'GANGG7WCOYHKUBBYVQXFC3Z5LUSKE2JDJPINSJMQVK3RKVWADMGVDNGZ',
          amountUsdc: '2.50',
          feeSponsored: false,
          explorerUrl:
            'https://stellar.expert/explorer/testnet/tx/74450915ce865723f6492e4dc4010e51eddc7adf376cd88e7e15d0fe2a671427',
          createdAt: '2026-12-28T22:42:52.640Z',
        },
        {
          contractId: 'CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE',
          txHash:
            '952bc80d456131880cf414c12844de5d094ac5cd28f2b80d02c89d23b86b3405',
          ledger: 6494846,
          operationType: 'dispute_resolve',
          milestoneIndex: 1,
          signerAddress:
            'GBFS3QHEDR6I5Z5OELOI53SWIUGYUK45ZV5RZ6GQFRIP2W6V6AGNP5BD',
          amountUsdc: '1.50',
          feeSponsored: false,
          explorerUrl:
            'https://stellar.expert/explorer/testnet/tx/952bc80d456131880cf414c12844de5d094ac5cd28f2b80d02c89d23b86b3405',
          createdAt: '2026-12-28T22:44:52.624Z',
        },
      ],
    });

    expect(cert.settlementKind).toBe('ARBITRATED_FULL_SETTLEMENT');
    expect(cert.financialSummary.totalCommittedUsdc).toBe('2.50');
    expect(cert.financialSummary.settledGrossUsdc).toBe('2.50');
    expect(cert.financialSummary.remainingInCustodyUsdc).toBe('0.00');
    expect(cert.financialSummary.providerNetReceivedUsdc).toBe('1.74475');
    expect(cert.financialSummary.clientNetRefundedUsdc).toBe('0.74775');
    expect(cert.financialSummary.protocolAndPlatformFeesDeductedUsdc).toBe(
      '0.0075'
    );
    expect(cert.financialSummary.feePolicyRegime).toBe(
      'full_orbit_zero_trama_fee'
    );
    expect(cert.agreement.trustlessWorkViewerUrl).toBe(
      'https://viewer.trustlesswork.com/testnet/v2/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE'
    );
    expect(cert.agreement.stellarExpertContractUrl).toBe(
      'https://stellar.expert/explorer/testnet/contract/CDKE2TPWO4VT5OBTBK537ZSBQQOR7KXBVEZHRC7KSTCGQMYDJ22BQVJE'
    );
    expect(cert.onChainReceipts[0].trustlessWorkViewerUrl).toContain(
      'viewer.trustlesswork.com/testnet/v2/CDKE2TPW'
    );
    expect(cert.privacyAndIntegrity.zeroPiiIncluded).toBe(true);
    expect(cert.privacyAndIntegrity.verificationDigestSha256).toMatch(
      /^sha256:[0-9a-f]{64}$/
    );

    const rawJson = JSON.stringify(cert);
    expect(rawJson).not.toContain('clientLabel');
    expect(rawJson).not.toContain('providerLabel');
    expect(rawJson).not.toContain('deliveryUrl');
    expect(rawJson).not.toContain('checkinPin');
  });

  it('supports partial settlement certificates while remaining funds stay protected in escrow', () => {
    const partial = computeSettlementDistributionSummary({
      agreement: {
        status: 'milestone_1_released',
        totalAmountUsdc: '1.00',
        platformFeeBps: 0,
        escrowContractId:
          'CD2GK44V4WOGXLNHR3JFU4UKMETYPJY6UDO46OE5W43Z2WWUSRF3DUSY',
      },
      milestones: [
        {
          index: 0,
          verificationType: 'checkin_pin_qr',
          amountUsdc: '0.40',
          status: 'released',
          evidenceCommitmentHash: 's256:abc',
          approvedAt: '2026-12-28T20:00:00.000Z',
          releasedAt: '2026-12-28T20:00:00.000Z',
          releasedNetAmountUsdc: '0.3988',
        },
        {
          index: 1,
          verificationType: 'deliverable_evidence',
          amountUsdc: '0.60',
          status: 'pending',
          evidenceCommitmentHash: null,
          approvedAt: null,
          releasedAt: null,
          releasedNetAmountUsdc: null,
        },
      ],
    });

    expect(partial.canIssueCertificate).toBe(true);
    expect(partial.settlementKind).toBe('PARTIAL_SETTLEMENT');
    expect(partial.isFullySettled).toBe(false);
    expect(partial.settledGrossUsdc).toBe('0.40');
    expect(partial.remainingInCustodyUsdc).toBe('0.60');
    expect(partial.providerNetTotalUsdc).toBe('0.3988');
    expect(partial.clientRefundNetTotalUsdc).toBe('0.00');
    expect(partial.totalFeesDeductedUsdc).toBe('0.0012');
  });
});
