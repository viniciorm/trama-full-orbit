import crypto from 'node:crypto';
import * as StellarSdk from '@stellar/stellar-sdk';
import { describe, expect, it } from 'vitest';
import { validateRelayerFuncAndAuthFirewall } from '@/adapters/stellar/oz-relayer-service';

const USDC_SAC = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA';

function invokeFunc(contractId: string, fn: string, args: StellarSdk.xdr.ScVal[] = []) {
  return StellarSdk.xdr.HostFunction.hostFunctionTypeInvokeContract(
    new StellarSdk.xdr.InvokeContractArgs({
      contractAddress: StellarSdk.Address.fromString(contractId).toScAddress(),
      functionName: fn,
      args,
    })
  );
}

function addressAuth(signer: string, contractId: string, fn: string, signed: boolean) {
  return new StellarSdk.xdr.SorobanAuthorizationEntry({
    credentials: StellarSdk.xdr.SorobanCredentials.sorobanCredentialsAddress(
      new StellarSdk.xdr.SorobanAddressCredentials({
        address: StellarSdk.Address.fromString(signer).toScAddress(),
        nonce: 1n,
        signatureExpirationLedger: 9_999_999,
        signature: signed
          ? StellarSdk.xdr.ScVal.scvBytes(crypto.randomBytes(64))
          : StellarSdk.xdr.ScVal.scvVoid(),
      })
    ),
    rootInvocation: new StellarSdk.xdr.SorobanAuthorizedInvocation({
      function:
        StellarSdk.xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new StellarSdk.xdr.InvokeContractArgs({
            contractAddress: StellarSdk.Address.fromString(contractId).toScAddress(),
            functionName: fn,
            args: [],
          })
        ),
      subInvocations: [],
    }),
  });
}

describe('OpenZeppelin Relayer firewall (non-custodial sponsorship & Ola 2.5 V1..V5 invariants)', () => {
  const smartAccount = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x51));
  const other = StellarSdk.Keypair.random().publicKey();

  it('rejects sourceAccount credentials (relayer can never dispose of funds)', async () => {
    const func = invokeFunc(USDC_SAC, 'transfer');
    const entry = new StellarSdk.xdr.SorobanAuthorizationEntry({
      credentials: StellarSdk.xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: addressAuth(smartAccount, USDC_SAC, 'transfer', true).rootInvocation,
    });
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [entry.toXDR('base64')],
      })
    ).rejects.toThrow(/sourceAccount/);
  });

  it('rejects invocations without any signed user authorization', async () => {
    const func = invokeFunc(USDC_SAC, 'transfer');
    await expect(
      validateRelayerFuncAndAuthFirewall({ funcXdr: func.toXDR('base64'), authEntriesXdr: [] })
    ).rejects.toThrow(/autorizaci/);
  });

  it('rejects unsigned (void) Smart Account auth entries', async () => {
    const func = invokeFunc(USDC_SAC, 'transfer');
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'transfer', false).toXDR('base64')],
      })
    ).rejects.toThrow(/firma/);
  });

  it('rejects USDC transfers whose `from` is not the signing Smart Account', async () => {
    const func = invokeFunc(USDC_SAC, 'transfer', [
      new StellarSdk.Address(other).toScVal(),
      new StellarSdk.Address(smartAccount).toScVal(),
      StellarSdk.nativeToScVal(10_000_000n, { type: 'i128' }),
    ]);
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'transfer', true).toXDR('base64')],
      })
    ).rejects.toThrow(/remitente/);
  });

  it('rejects 0-USDC or sub-0.01-USDC dust spam transfers (V2a closed)', async () => {
    const zeroFunc = invokeFunc(USDC_SAC, 'transfer', [
      new StellarSdk.Address(smartAccount).toScVal(),
      new StellarSdk.Address(other).toScVal(),
      StellarSdk.nativeToScVal(0n, { type: 'i128' }),
    ]);
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: zeroFunc.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'transfer', true).toXDR('base64')],
      })
    ).rejects.toThrow(/monto cero/);

    const dustFunc = invokeFunc(USDC_SAC, 'transfer', [
      new StellarSdk.Address(smartAccount).toScVal(),
      new StellarSdk.Address(other).toScVal(),
      StellarSdk.nativeToScVal(500n, { type: 'i128' }), // 0.00005 USDC < 0.01 USDC
    ]);
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: dustFunc.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'transfer', true).toXDR('base64')],
      })
    ).rejects.toThrow(/0\.01 USDC/);
  });

  it('rejects non-allowlisted functions (e.g. approve on USDC or arbitrary contracts)', async () => {
    const func = invokeFunc(USDC_SAC, 'approve');
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'approve', true).toXDR('base64')],
      })
    ).rejects.toThrow(/USDC SAC/);

    const randomContract = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x77));
    const func2 = invokeFunc(randomContract, 'drain');
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func2.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, randomContract, 'drain', true).toXDR('base64')],
      })
    ).rejects.toThrow(/no está permitida/);
  });

  it('rejects signer mismatch against the expected actor', async () => {
    const func = invokeFunc(USDC_SAC, 'transfer', [
      new StellarSdk.Address(smartAccount).toScVal(),
      new StellarSdk.Address(other).toScVal(),
      StellarSdk.nativeToScVal(10_000_000n, { type: 'i128' }),
    ]);
    const anotherAccount = StellarSdk.StrKey.encodeContract(Buffer.alloc(32, 0x52));
    await expect(
      validateRelayerFuncAndAuthFirewall({
        funcXdr: func.toXDR('base64'),
        authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'transfer', true).toXDR('base64')],
        expectedActorAddress: anotherAccount,
      })
    ).rejects.toThrow(/actor esperado/);
  });

  it('accepts a correctly signed >= 0.01 USDC self-transfer by the Smart Account', async () => {
    const func = invokeFunc(USDC_SAC, 'transfer', [
      new StellarSdk.Address(smartAccount).toScVal(),
      new StellarSdk.Address(other).toScVal(),
      StellarSdk.nativeToScVal(10_000_000n, { type: 'i128' }),
    ]);
    const res = await validateRelayerFuncAndAuthFirewall({
      funcXdr: func.toXDR('base64'),
      authEntriesXdr: [addressAuth(smartAccount, USDC_SAC, 'transfer', true).toXDR('base64')],
      expectedActorAddress: smartAccount,
    });
    expect(res.functionName).toBe('transfer');
    expect(res.economicKind).toBe('usdc_egress_transfer');
    expect(res.usdcTransferAmountStroops).toBe(10_000_000n);
    expect(res.authorizedSmartAccounts).toContain(smartAccount);
  });
});
