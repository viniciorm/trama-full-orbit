'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  WalletModalCancelledError,
  type SmartAccountRuleSummary,
  type WalletSession,
  type WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';
import { compositeWalletAuthAdapter } from '@/adapters/wallet/composite-wallet-auth-adapter';

export interface AccountReadiness {
  address: string;
  accountType?: 'classic_g' | 'smart_c';
  existsOnNetwork: boolean;
  xlmBalance: string;
  hasUsdcTrustline: boolean;
  usdcBalance: string;
}

interface WalletContextValue {
  session: WalletSession | null;
  readiness: AccountReadiness | null;
  loadingReadiness: boolean;
  busyAction: string | null;
  connect: () => Promise<WalletSession>;
  createPasskeyAccount: (nickname?: string) => Promise<WalletSession>;
  connectExistingPasskey: (options?: {
    credentialId?: string;
    contractId?: string;
    recoveryBundleCode?: string;
  }) => Promise<WalletSession>;
  connectClassicWallet: () => Promise<WalletSession>;
  openSecurityModal: () => void;
  disconnect: () => Promise<void>;
  refreshReadiness: (addr?: string) => Promise<void>;
  signTransaction: (unsignedXdr: string) => Promise<string>;
  signSorobanAuthEntries: (params: {
    authEntriesXdr: string[];
    expectedAddress?: string;
    expirationLedger?: number;
  }) => Promise<string[]>;
  signWebAuthnChallenge: (params: {
    challengeBase64Url: string;
    expectedAddress?: string;
    rpId?: string;
  }) => Promise<WebAuthnOffChainProof>;
  prepareTestnetAccount: (targetUsdc?: string) => Promise<void>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function isWalletModalCancelled(error: unknown): boolean {
  return (
    error instanceof WalletModalCancelledError ||
    (error instanceof Error && error.name === 'WalletModalCancelledError')
  );
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<WalletSession | null>(null);
  const [readiness, setReadiness] = useState<AccountReadiness | null>(null);
  const [loadingReadiness, setLoadingReadiness] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // User-First Access Modal state
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState('Mi dispositivo principal');
  const [showRecoveryImport, setShowRecoveryImport] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [modalBusy, setModalBusy] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const pendingConnectResolver = useRef<{
    resolve: (s: WalletSession) => void;
    reject: (e: Error) => void;
  } | null>(null);

  // Account Security, Multi-Device Recovery & Gasless Withdrawal Modal state
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [rulesList, setRulesList] = useState<SmartAccountRuleSummary[]>([]);
  const [loadingRules, setLoadingRules] = useState(false);
  const [backupNickname, setBackupNickname] = useState('Dispositivo de respaldo');
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState<string | null>(
    null
  );
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [withdrawDest, setWithdrawDest] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('0.25');
  const [securityBusy, setSecurityBusy] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securitySuccess, setSecuritySuccess] = useState<string | null>(null);

  const refreshReadiness = useCallback(
    async (explicitAddr?: string) => {
      const addr = explicitAddr ?? session?.address;
      if (!addr) {
        setReadiness(null);
        return;
      }
      setLoadingReadiness(true);
      try {
        const res = await fetch(
          `/api/testnet/account?address=${encodeURIComponent(addr)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { readiness: AccountReadiness };
          setReadiness(data.readiness);
        }
      } finally {
        setLoadingReadiness(false);
      }
    },
    [session?.address]
  );

  useEffect(() => {
    compositeWalletAuthAdapter.getRestoredSession().then((restored) => {
      if (restored) {
        setSession(restored);
        void refreshReadiness(restored.address);
      }
    });
  }, [refreshReadiness]);

  const closeAccessModalAsCancelled = useCallback(() => {
    setAccessModalOpen(false);
    setModalBusy(null);
    setModalError(null);
    if (pendingConnectResolver.current) {
      const pending = pendingConnectResolver.current;
      pendingConnectResolver.current = null;
      pending.reject(new WalletModalCancelledError());
    }
  }, []);

  const finishAccessModalSuccess = useCallback(
    async (connected: WalletSession) => {
      setSession(connected);
      setAccessModalOpen(false);
      setModalBusy(null);
      setModalError(null);
      await refreshReadiness(connected.address);
      if (pendingConnectResolver.current) {
        const pending = pendingConnectResolver.current;
        pendingConnectResolver.current = null;
        pending.resolve(connected);
      }
      return connected;
    },
    [refreshReadiness]
  );

  const createPasskeyAccount = useCallback(
    async (nickname?: string) => {
      setModalError(null);
      setModalBusy('Creando tu cuenta protegida con Passkey (0 XLM requeridos)...');
      try {
        const connected = await compositeWalletAuthAdapter.createPasskeyAccount(
          nickname || passkeyLabel
        );
        return await finishAccessModalSuccess(connected);
      } catch (err) {
        setModalBusy(null);
        if (!isWalletModalCancelled(err)) {
          setModalError(
            err instanceof Error
              ? err.message
              : 'No se pudo crear la cuenta Passkey.'
          );
        }
        throw err;
      }
    },
    [finishAccessModalSuccess, passkeyLabel]
  );

  const connectExistingPasskey = useCallback(
    async (options?: {
      credentialId?: string;
      contractId?: string;
      recoveryBundleCode?: string;
    }) => {
      setModalError(null);
      setModalBusy('Verificando tu Passkey contra Stellar Soroban RPC...');
      try {
        const connected =
          await compositeWalletAuthAdapter.connectExistingPasskey(options);
        return await finishAccessModalSuccess(connected);
      } catch (err) {
        setModalBusy(null);
        if (!isWalletModalCancelled(err)) {
          setModalError(
            err instanceof Error
              ? err.message
              : 'No se encontró una cuenta Passkey asociada en este dispositivo.'
          );
        }
        throw err;
      }
    },
    [finishAccessModalSuccess]
  );

  const connectClassicWallet = useCallback(async () => {
    setModalError(null);
    setModalBusy('Abriendo selector de billeteras Stellar...');
    try {
      const connected = await compositeWalletAuthAdapter.connectClassicWallet();
      return await finishAccessModalSuccess(connected);
    } catch (err) {
      setModalBusy(null);
      if (!isWalletModalCancelled(err)) {
        setModalError(
          err instanceof Error
            ? err.message
            : 'No se pudo conectar la billetera Stellar.'
        );
      }
      throw err;
    }
  }, [finishAccessModalSuccess]);

  const connect = useCallback(async () => {
    if (typeof window !== 'undefined' && window.__TRAMA_E2E_WALLET__) {
      const connected = await compositeWalletAuthAdapter.connectClassicWallet();
      setSession(connected);
      await refreshReadiness(connected.address);
      return connected;
    }
    setModalError(null);
    setModalBusy(null);
    setAccessModalOpen(true);
    return new Promise<WalletSession>((resolve, reject) => {
      pendingConnectResolver.current = { resolve, reject };
    });
  }, [refreshReadiness]);

  const disconnect = useCallback(async () => {
    await compositeWalletAuthAdapter.disconnect();
    setSession(null);
    setReadiness(null);
    setSecurityModalOpen(false);
  }, []);

  const signTransaction = useCallback(
    async (unsignedXdr: string) => {
      if (!session) {
        throw new Error('Conecta tu cuenta antes de confirmar esta operación.');
      }
      return compositeWalletAuthAdapter.signTransaction(
        unsignedXdr,
        session.address
      );
    },
    [session]
  );

  const signSorobanAuthEntries = useCallback(
    async (params: {
      authEntriesXdr: string[];
      expectedAddress?: string;
      expirationLedger?: number;
    }) => {
      const targetAddr = params.expectedAddress || session?.address;
      if (!targetAddr) {
        throw new Error('Conecta tu cuenta Passkey antes de autorizar.');
      }
      return compositeWalletAuthAdapter.signSorobanAuthEntries({
        authEntriesXdr: params.authEntriesXdr,
        expectedAddress: targetAddr,
        expirationLedger: params.expirationLedger,
      });
    },
    [session?.address]
  );

  const signWebAuthnChallenge = useCallback(
    async (params: {
      challengeBase64Url: string;
      expectedAddress?: string;
      rpId?: string;
    }) => {
      const targetAddr = params.expectedAddress || session?.address;
      if (!targetAddr) {
        throw new Error('Conecta tu cuenta Passkey antes de verificar.');
      }
      return compositeWalletAuthAdapter.signWebAuthnChallenge({
        challengeBase64Url: params.challengeBase64Url,
        expectedAddress: targetAddr,
        rpId: params.rpId,
      });
    },
    [session?.address]
  );

  const prepareTestnetAccount = useCallback(
    async (targetUsdc?: string) => {
      if (!session) {
        throw new Error('Conecta primero tu cuenta.');
      }
      const requestedNum = targetUsdc ? Number(targetUsdc) : 0;
      const isSmartAccount = session.address.startsWith('C');
      setBusyAction(
        targetUsdc
          ? 'Acreditando USDC de prueba en Stellar Testnet (sin valor real)...'
          : 'Habilitando recepción de USDC en Stellar Testnet...'
      );
      try {
        if (isSmartAccount) {
          const topRes = await fetch('/api/testnet/account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'testnet_treasury_topup',
              address: session.address,
              targetUsdcAmount: targetUsdc || '5',
            }),
          });
          const topBody = await topRes.json();
          if (!topRes.ok) {
            throw new Error(
              topBody.error?.message ||
                'No se pudo acreditar USDC de prueba en la Smart Account.'
            );
          }
          if (topBody.readiness) {
            setReadiness(topBody.readiness);
          } else {
            await refreshReadiness(session.address);
          }
          return;
        }

        if (targetUsdc && requestedNum > 20) {
          if (!readiness?.hasUsdcTrustline) {
            const trustPrep = await fetch('/api/testnet/account', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'prepare_trustline',
                address: session.address,
              }),
            });
            const trustBody = await trustPrep.json();
            if (!trustPrep.ok) {
              throw new Error(
                trustBody.error?.message ||
                  'No se pudo preparar la habilitación de USDC en Testnet.'
              );
            }
            const signedTrustXdr =
              await compositeWalletAuthAdapter.signTransaction(
                trustBody.unsignedXdr,
                session.address
              );
            const trustSub = await fetch('/api/testnet/account', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'submit_classic_tx',
                address: session.address,
                signedXdr: signedTrustXdr,
              }),
            });
            const trustSubBody = await trustSub.json();
            if (!trustSub.ok) {
              throw new Error(
                trustSubBody.error?.message ||
                  'No se pudo activar la recepción de USDC en Testnet.'
              );
            }
          }

          setBusyAction(
            `Transfiriendo ${requestedNum.toFixed(2)} USDC de prueba desde tesorería aislada Testnet...`
          );
          const topRes = await fetch('/api/testnet/account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'testnet_treasury_topup',
              address: session.address,
              targetUsdcAmount: String(requestedNum),
            }),
          });
          const topBody = await topRes.json();
          if (!topRes.ok) {
            throw new Error(
              topBody.error?.message ||
                'No se pudo acreditar el monto solicitado en Testnet.'
            );
          }
          if (topBody.readiness) {
            setReadiness(topBody.readiness);
          } else {
            await refreshReadiness(session.address);
          }
          return;
        }

        const prepRes = await fetch('/api/testnet/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: targetUsdc ? 'prepare_usdc_swap' : 'prepare_trustline',
            address: session.address,
            targetUsdcAmount: targetUsdc,
          }),
        });
        const prepBody = await prepRes.json();
        if (!prepRes.ok) {
          throw new Error(
            prepBody.error?.message || 'No se pudo preparar la cuenta en Testnet.'
          );
        }

        const signedXdr = await compositeWalletAuthAdapter.signTransaction(
          prepBody.unsignedXdr,
          session.address
        );

        const subRes = await fetch('/api/testnet/account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_classic_tx',
            address: session.address,
            signedXdr,
          }),
        });
        const subBody = await subRes.json();
        if (!subRes.ok) {
          throw new Error(
            subBody.error?.message || 'Falló el envío de preparación en Testnet.'
          );
        }
        if (subBody.readiness) {
          setReadiness(subBody.readiness);
        } else {
          await refreshReadiness(session.address);
        }
      } finally {
        setBusyAction(null);
      }
    },
    [readiness?.hasUsdcTrustline, refreshReadiness, session]
  );

  const loadRulesForCurrentSmartAccount = useCallback(async () => {
    if (!session || session.accountType !== 'smart_c') return;
    setLoadingRules(true);
    try {
      const rules = await compositeWalletAuthAdapter.listOnChainRules(
        session.address
      );
      setRulesList(rules);
    } finally {
      setLoadingRules(false);
    }
  }, [session]);

  const openSecurityModal = useCallback(() => {
    setSecurityError(null);
    setSecuritySuccess(null);
    setGeneratedRecoveryCode(null);
    setSecurityModalOpen(true);
    void loadRulesForCurrentSmartAccount();
  }, [loadRulesForCurrentSmartAccount]);

  const handleAddBackupPasskey = async () => {
    setSecurityError(null);
    setSecuritySuccess(null);
    setSecurityBusy('Registrando Passkey de respaldo en tu Smart Account...');
    try {
      const res = await compositeWalletAuthAdapter.addBackupPasskey(
        backupNickname
      );
      setGeneratedRecoveryCode(res.recoveryBundleCode);
      setSecuritySuccess(
        `Passkey de respaldo vinculada en Regla #${res.contextRuleId} (verificada on-chain).`
      );
      await loadRulesForCurrentSmartAccount();
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setSecurityError(
          err instanceof Error
            ? err.message
            : 'No se pudo agregar la Passkey de respaldo.'
        );
      }
    } finally {
      setSecurityBusy(null);
    }
  };

  const handleRevokeRule = async (ruleId: number) => {
    setSecurityError(null);
    setSecuritySuccess(null);
    setSecurityBusy(`Revocando Regla #${ruleId} en Soroban...`);
    try {
      const txHash = await compositeWalletAuthAdapter.revokeContextRule(ruleId);
      setSecuritySuccess(
        `Regla #${ruleId} revocada on-chain (Tx: ${txHash.slice(0, 10)}…).`
      );
      await loadRulesForCurrentSmartAccount();
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setSecurityError(
          err instanceof Error ? err.message : 'No se pudo revocar la credencial.'
        );
      }
    } finally {
      setSecurityBusy(null);
    }
  };

  const handleGaslessUsdcWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityError(null);
    setSecuritySuccess(null);
    const amt = Number(withdrawAmount);
    if (!withdrawDest.trim() || !Number.isFinite(amt) || amt <= 0) {
      setSecurityError('Ingresa una dirección Stellar destino y un monto válido.');
      return;
    }
    setSecurityBusy('Autorizando transferencia USDC sin comisión XLM...');
    try {
      const txHash = await compositeWalletAuthAdapter.transferUsdcGasless(
        withdrawDest.trim(),
        amt
      );
      setSecuritySuccess(
        `Envío de ${amt.toFixed(2)} USDC confirmado sin XLM (Tx: ${txHash.slice(0, 12)}…).`
      );
      await refreshReadiness();
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        setSecurityError(
          err instanceof Error
            ? err.message
            : 'Error al transferir USDC desde la Smart Account.'
        );
      }
    } finally {
      setSecurityBusy(null);
    }
  };

  return (
    <WalletContext.Provider
      value={{
        session,
        readiness,
        loadingReadiness,
        busyAction,
        connect,
        createPasskeyAccount,
        connectExistingPasskey,
        connectClassicWallet,
        openSecurityModal,
        disconnect,
        refreshReadiness,
        signTransaction,
        signSorobanAuthEntries,
        signWebAuthnChallenge,
        prepareTestnetAccount,
      }}
    >
      {children}

      {/* User-First Account Access Modal (Passkeys Primary + Stellar Wallets Kit Secondary) */}
      {accessModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="trama-access-modal-title"
          data-testid="user-first-access-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                  <Fingerprint className="h-3.5 w-3.5 shrink-0" />
                  Sin extensiones · Sin XLM · No custodial
                </span>
                <h2
                  id="trama-access-modal-title"
                  className="font-heading mt-2 text-xl font-bold text-[#0F172A]"
                >
                  Accede a tu cuenta en TRAMA
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Usa la huella, Face ID o PIN de tu dispositivo mediante Passkey (recomendado), o conecta una billetera Stellar existente.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar ventana de acceso"
                onClick={closeAccessModalAsCancelled}
                className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3">
              {/* Primary Option 1: Create New Passkey Smart Account */}
              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5]/60 p-4">
                <label
                  htmlFor="passkey-device-label"
                  className="block text-xs font-bold text-[#0F172A]"
                >
                  Crear cuenta nueva con Passkey (Recomendado)
                </label>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  Despliega una Smart Account personal en Stellar Testnet con comisiones patrocinadas ($0 XLM).
                </p>
                <input
                  id="passkey-device-label"
                  type="text"
                  value={passkeyLabel}
                  onChange={(e) => setPasskeyLabel(e.target.value)}
                  placeholder="Ej: Mi celular o Notebook"
                  data-testid="input-passkey-label"
                  className="mt-2.5 min-h-[40px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#0F172A]"
                />
                <button
                  type="button"
                  disabled={Boolean(modalBusy)}
                  onClick={() =>
                    void createPasskeyAccount(passkeyLabel).catch(() => {})
                  }
                  data-testid="modal-create-passkey-btn"
                  className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#047857] disabled:opacity-60"
                >
                  <Fingerprint className="h-4 w-4 shrink-0" />
                  Crear cuenta con Passkey (Huella / Face ID / PIN)
                </button>
              </div>

              {/* Primary Option 2: Sign in with existing Passkey / Multi-device recovery */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                <p className="text-xs font-bold text-[#0F172A]">
                  Ya tengo una cuenta Passkey
                </p>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  Accede con tu Passkey sincronizada (iCloud / Google / 1Password) o desde un dispositivo de respaldo vinculado.
                </p>
                <button
                  type="button"
                  disabled={Boolean(modalBusy)}
                  onClick={() =>
                    void connectExistingPasskey().catch(() => {})
                  }
                  data-testid="modal-connect-passkey-btn"
                  className="mt-2.5 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#059669] bg-white px-4 py-2 text-xs font-semibold text-[#047857] transition hover:bg-[#ECFDF5] disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4 shrink-0" />
                  Ingresar con Passkey existente
                </button>

                <button
                  type="button"
                  onClick={() => setShowRecoveryImport((v) => !v)}
                  data-testid="toggle-recovery-bundle-btn"
                  className="mt-2 text-[11px] font-semibold text-[#059669] hover:underline"
                >
                  {showRecoveryImport
                    ? 'Ocultar código de respaldo entre dispositivos'
                    : '¿Usas una Passkey de respaldo de otro ecosistema? Importar código'}
                </button>

                {showRecoveryImport && (
                  <div className="mt-2 space-y-2">
                    <label
                      htmlFor="recovery-bundle-input"
                      className="block text-[11px] font-semibold text-[#475569]"
                    >
                      Código público de asociación de respaldo (sin claves privadas)
                    </label>
                    <textarea
                      id="recovery-bundle-input"
                      rows={2}
                      value={recoveryCodeInput}
                      onChange={(e) => setRecoveryCodeInput(e.target.value)}
                      placeholder="Pega aquí el código generado al vincular tu Passkey de respaldo..."
                      data-testid="input-recovery-bundle"
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2 font-mono text-[11px] text-[#0F172A]"
                    />
                    <button
                      type="button"
                      disabled={Boolean(modalBusy) || !recoveryCodeInput.trim()}
                      onClick={() =>
                        void connectExistingPasskey({
                          recoveryBundleCode: recoveryCodeInput.trim(),
                        }).catch(() => {})
                      }
                      data-testid="modal-connect-recovery-bundle-btn"
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
                    >
                      Verificar y recuperar acceso con Passkey de respaldo
                    </button>
                  </div>
                )}
              </div>

              {/* Secondary Option: Traditional Web3 Stellar Wallet */}
              <div className="border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  disabled={Boolean(modalBusy)}
                  onClick={() => void connectClassicWallet().catch(() => {})}
                  data-testid="modal-connect-classic-wallet-btn"
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] transition hover:border-[#0F172A] hover:text-[#0F172A] disabled:opacity-60"
                >
                  <Wallet className="h-4 w-4 shrink-0" />
                  Opción Web3: Conectar billetera Stellar (G...)
                </button>
              </div>

              {modalBusy && (
                <p
                  aria-live="polite"
                  className="rounded-lg bg-[#ECFDF5] p-2.5 text-center text-xs font-semibold text-[#047857]"
                >
                  {modalBusy}
                </p>
              )}

              {modalError && (
                <p
                  role="alert"
                  data-testid="access-modal-error"
                  className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700"
                >
                  {modalError}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Smart Account Security, Multi-Device Backup Passkey & Gasless USDC Withdrawal Modal */}
      {securityModalOpen && session?.accountType === 'smart_c' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="trama-security-modal-title"
          data-testid="smart-account-security-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Smart Account OpenZeppelin v0.8.0 · 0 XLM
                </span>
                <h2
                  id="trama-security-modal-title"
                  className="font-heading mt-2 text-lg font-bold text-[#0F172A]"
                >
                  Seguridad, Respaldo y Retiro de Fondos
                </h2>
                <p className="mt-0.5 break-all font-mono text-[11px] text-[#64748B]">
                  {session.address}
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar panel de seguridad"
                onClick={() => setSecurityModalOpen(false)}
                className="rounded-lg border border-[#E2E8F0] p-1.5 text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Active Context Rules on Soroban */}
            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
              <p className="text-xs font-bold text-[#0F172A]">
                Credenciales Passkey autorizadas on-chain ({rulesList.length})
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Verificadas en tiempo real contra Soroban RPC. Cada regla opera en modo 1-de-1 independiente para evitar bloqueos por pérdida de dispositivo.
              </p>

              {loadingRules ? (
                <p className="mt-2 text-xs text-[#64748B]">
                  Consultando reglas en Soroban RPC...
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {rulesList.map((rule) => (
                    <div
                      key={rule.contextRuleId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A]">
                          Regla #{rule.contextRuleId} · {rule.name}
                          {rule.isCurrentDeviceRule && (
                            <span className="ml-2 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#059669]">
                              Activa aquí
                            </span>
                          )}
                        </p>
                        <p className="break-all font-mono text-[10px] text-[#64748B]">
                          Credencial: {rule.credentialIds[0]?.slice(0, 18)}…
                        </p>
                      </div>
                      {!rule.isCurrentDeviceRule && rulesList.length > 1 && (
                        <button
                          type="button"
                          disabled={Boolean(securityBusy)}
                          onClick={() => void handleRevokeRule(rule.contextRuleId)}
                          data-testid={`revoke-rule-${rule.contextRuleId}-btn`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revocar
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Enroll Secondary Backup Passkey (`Rule 1+`) */}
              <div className="mt-3 border-t border-[#E2E8F0] pt-3">
                <label
                  htmlFor="backup-passkey-name"
                  className="block text-[11px] font-semibold text-[#475569]"
                >
                  Vincular Passkey de respaldo adicional (llave USB o segundo dispositivo)
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="backup-passkey-name"
                    type="text"
                    value={backupNickname}
                    onChange={(e) => setBackupNickname(e.target.value)}
                    className="min-h-[38px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={Boolean(securityBusy)}
                    onClick={() => void handleAddBackupPasskey()}
                    data-testid="add-backup-passkey-btn"
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Agregar respaldo
                  </button>
                </div>

                {generatedRecoveryCode && (
                  <div className="mt-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                    <p className="text-[11px] font-bold text-[#047857]">
                      Código público de asociación para tu dispositivo de respaldo:
                    </p>
                    <p className="mt-1 break-all font-mono text-[10px] text-[#0F172A]" data-testid="generated-recovery-bundle-code">
                      {generatedRecoveryCode}
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(generatedRecoveryCode);
                        setCopiedRecovery(true);
                        setTimeout(() => setCopiedRecovery(false), 2000);
                      }}
                      className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#059669] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#047857]"
                    >
                      {copiedRecovery ? (
                        <>
                          <Check className="h-3 w-3" /> Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copiar código de respaldo
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Gasless USDC Withdrawal (`USDC_SAC.transfer` with 0 XLM) */}
            <form
              onSubmit={handleGaslessUsdcWithdraw}
              className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4"
            >
              <p className="text-xs font-bold text-[#0F172A]">
                Enviar o retirar USDC (Comisión de red patrocinada · 0 XLM)
              </p>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                <div className="min-w-0 sm:col-span-2">
                  <label
                    htmlFor="withdraw-dest"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Dirección Stellar destino (G... o C...)
                  </label>
                  <input
                    id="withdraw-dest"
                    type="text"
                    value={withdrawDest}
                    onChange={(e) => setWithdrawDest(e.target.value)}
                    placeholder="G... o C..."
                    data-testid="input-withdraw-dest"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="withdraw-amount"
                    className="block text-[11px] font-semibold text-[#475569]"
                  >
                    Monto (USDC)
                  </label>
                  <input
                    id="withdraw-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(e.target.value)}
                    data-testid="input-withdraw-amount"
                    className="tabular-nums mt-1 min-h-[38px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={Boolean(securityBusy)}
                data-testid="submit-gasless-withdraw-btn"
                className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" />
                Autorizar envío de USDC con Passkey
              </button>
            </form>

            {securityBusy && (
              <p
                aria-live="polite"
                className="mt-3 rounded-lg bg-[#ECFDF5] p-2.5 text-center text-xs font-semibold text-[#047857]"
              >
                {securityBusy}
              </p>
            )}
            {securityError && (
              <p
                role="alert"
                className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-700"
              >
                {securityError}
              </p>
            )}
            {securitySuccess && (
              <p
                aria-live="polite"
                data-testid="security-modal-success"
                className="mt-3 rounded-lg bg-[#ECFDF5] p-2.5 text-xs font-semibold text-[#047857]"
              >
                {securitySuccess}
              </p>
            )}
          </div>
        </div>
      )}
    </WalletContext.Provider>
  );
}

export function useWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used inside WalletProvider');
  }
  return ctx;
}
