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
  Download,
  Fingerprint,
  KeyRound,
  Send,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { SmartBriefTemplateId } from '@/core/domain/smart-brief-templates';
import {
  WalletModalCancelledError,
  type SmartAccountRuleSummary,
  type WalletSession,
  type WebAuthnOffChainProof,
} from '@/core/ports/wallet-auth-port';
import { compositeWalletAuthAdapter } from '@/adapters/wallet/composite-wallet-auth-adapter';
import type {
  GuidedDemoRole,
  StoredGuidedDemoSession,
} from '@/adapters/wallet/testnet-sandbox-wallet-adapter';
import {
  translateRecoverableError,
  useTramaI18n,
} from '@/lib/i18n';
import { useAccessibleModal } from './use-accessible-modal';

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
  activeGuidedDemo: StoredGuidedDemoSession | null;
  connect: () => Promise<WalletSession>;
  createPasskeyAccount: (nickname?: string) => Promise<WalletSession>;
  connectExistingPasskey: (options?: {
    credentialId?: string;
    contractId?: string;
    recoveryBundleCode?: string;
  }) => Promise<WalletSession>;
  connectClassicWallet: () => Promise<WalletSession>;
  startGuidedDemo: (options?: {
    initialRole?: GuidedDemoRole;
    templateId?: SmartBriefTemplateId;
    isReset?: boolean;
  }) => Promise<StoredGuidedDemoSession>;
  switchGuidedDemoRole: (role: GuidedDemoRole) => Promise<WalletSession>;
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
  const { locale, isAdvancedView, formatRef, t } = useTramaI18n();
  const [session, setSession] = useState<WalletSession | null>(null);
  const [activeGuidedDemo, setActiveGuidedDemo] =
    useState<StoredGuidedDemoSession | null>(null);
  const [readiness, setReadiness] = useState<AccountReadiness | null>(null);
  const [loadingReadiness, setLoadingReadiness] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // User-First Access Modal state
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState('');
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
  const [backupNickname, setBackupNickname] = useState('');
  const [generatedRecoveryCode, setGeneratedRecoveryCode] = useState<
    string | null
  >(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [copiedModalAddress, setCopiedModalAddress] = useState(false);
  const [voucherStatus, setVoucherStatus] = useState<{
    remainingVouchers: number;
    totalGranted: number;
    circuitBreakerLevel: string;
  } | null>(null);
  const [pendingWithdrawSummary, setPendingWithdrawSummary] = useState<{
    destinationAddress: string;
    destinationKind: 'classic_g' | 'smart_c';
    requiresMemoWarning: boolean;
    amountUsdc: string;
    availableBalanceUsdc: string;
    remainingVouchers: number;
  } | null>(null);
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
      setActiveGuidedDemo(compositeWalletAuthAdapter.getActiveGuidedDemoMeta());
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

  const closeSecurityModal = useCallback(() => {
    setPendingWithdrawSummary(null);
    setSecurityModalOpen(false);
  }, []);

  const handleSecurityModalEscape = useCallback(() => {
    if (pendingWithdrawSummary) {
      setPendingWithdrawSummary(null);
      return;
    }
    closeSecurityModal();
  }, [closeSecurityModal, pendingWithdrawSummary]);

  const accessModalRef = useAccessibleModal<HTMLDivElement>({
    isOpen: accessModalOpen,
    onClose: closeAccessModalAsCancelled,
  });

  const securityModalRef = useAccessibleModal<HTMLDivElement>({
    isOpen: Boolean(securityModalOpen && session?.accountType === 'smart_c'),
    onClose: handleSecurityModalEscape,
  });

  const handleDownloadRecoveryBundleTxt = useCallback(
    (bundleCode: string) => {
      if (typeof window === 'undefined') return;
      const addrHint = session?.address ? session.address.slice(0, 10) : 'account';
      const content = [
        'TRAMA — Public Backup Device Association Bundle (Zero Private Keys)',
        `Generated (UTC): ${new Date().toISOString()}`,
        `Account: ${session?.address || ''}`,
        '',
        bundleCode,
        '',
      ].join('\n');
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `trama-backup-code-${addrHint.toLowerCase()}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },
    [session?.address]
  );

  const finishAccessModalSuccess = useCallback(
    async (connected: WalletSession) => {
      setSession(connected);
      setActiveGuidedDemo(compositeWalletAuthAdapter.getActiveGuidedDemoMeta());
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
      setModalBusy(
        t(
          'Creando tu cuenta protegida con Passkey (0 XLM requeridos)...',
          'Creating your Passkey-protected account (0 XLM required)...'
        )
      );
      try {
        const defaultName = t('Mi dispositivo principal', 'My primary device');
        const connected = await compositeWalletAuthAdapter.createPasskeyAccount(
          (nickname || passkeyLabel).trim() || defaultName
        );
        return await finishAccessModalSuccess(connected);
      } catch (err) {
        setModalBusy(null);
        if (!isWalletModalCancelled(err)) {
          const translated = translateRecoverableError(err, locale);
          setModalError(`${translated.title}: ${translated.detail}`);
        }
        throw err;
      }
    },
    [finishAccessModalSuccess, locale, passkeyLabel, t]
  );

  const connectExistingPasskey = useCallback(
    async (options?: {
      credentialId?: string;
      contractId?: string;
      recoveryBundleCode?: string;
    }) => {
      setModalError(null);
      setModalBusy(
        t(
          'Verificando tu Passkey contra Stellar Soroban RPC...',
          'Verifying your Passkey against Stellar Soroban RPC...'
        )
      );
      try {
        const connected =
          await compositeWalletAuthAdapter.connectExistingPasskey(options);
        return await finishAccessModalSuccess(connected);
      } catch (err) {
        setModalBusy(null);
        if (!isWalletModalCancelled(err)) {
          const translated = translateRecoverableError(err, locale);
          setModalError(`${translated.title}: ${translated.detail}`);
        }
        throw err;
      }
    },
    [finishAccessModalSuccess, locale, t]
  );

  const connectClassicWallet = useCallback(async () => {
    setModalError(null);
    setModalBusy(
      t(
        'Abriendo selector de billeteras Stellar...',
        'Opening Stellar wallet selector...'
      )
    );
    try {
      const connected = await compositeWalletAuthAdapter.connectClassicWallet();
      return await finishAccessModalSuccess(connected);
    } catch (err) {
        setModalBusy(null);
        if (!isWalletModalCancelled(err)) {
          const translated = translateRecoverableError(err, locale);
          setModalError(`${translated.title}: ${translated.detail}`);
        }
        throw err;
      }
  }, [finishAccessModalSuccess, locale, t]);

  const startGuidedDemo = useCallback(
    async (options?: {
      initialRole?: GuidedDemoRole;
      templateId?: SmartBriefTemplateId;
      isReset?: boolean;
    }) => {
      setBusyAction(
        t(
          'Preparando entorno aislado de Demo Guiada en Stellar Testnet...',
          'Provisioning isolated Guided Demo accounts on Stellar Testnet...'
        )
      );
      try {
        const result = await compositeWalletAuthAdapter.startGuidedDemo({
          initialRole: options?.initialRole || 'client',
          templateId: options?.templateId || 'event_photography',
          locale,
          isReset: options?.isReset,
        });
        setSession(result.walletSession);
        setActiveGuidedDemo(result.sandbox);
        await refreshReadiness(result.walletSession.address);
        return result.sandbox;
      } finally {
        setBusyAction(null);
      }
    },
    [locale, refreshReadiness, t]
  );

  const switchGuidedDemoRole = useCallback(
    async (role: GuidedDemoRole) => {
      const nextSession =
        await compositeWalletAuthAdapter.switchGuidedDemoRole(role);
      setSession(nextSession);
      setActiveGuidedDemo(compositeWalletAuthAdapter.getActiveGuidedDemoMeta());
      await refreshReadiness(nextSession.address);
      return nextSession;
    },
    [refreshReadiness]
  );

  const connect = useCallback(async () => {
    if (typeof window !== 'undefined' && window.__TRAMA_E2E_WALLET__) {
      const connected = await compositeWalletAuthAdapter.connectClassicWallet();
      setSession(connected);
      setActiveGuidedDemo(null);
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
    setActiveGuidedDemo(null);
    setReadiness(null);
    setSecurityModalOpen(false);
  }, []);

  const signTransaction = useCallback(
    async (unsignedXdr: string) => {
      if (!session) {
        throw new Error(
          t(
            'Conecta tu cuenta antes de confirmar esta operación.',
            'Connect your account before confirming this operation.'
          )
        );
      }
      return compositeWalletAuthAdapter.signTransaction(
        unsignedXdr,
        session.address
      );
    },
    [session, t]
  );

  const signSorobanAuthEntries = useCallback(
    async (params: {
      authEntriesXdr: string[];
      expectedAddress?: string;
      expirationLedger?: number;
    }) => {
      const targetAddr = params.expectedAddress || session?.address;
      if (!targetAddr) {
        throw new Error(
          t(
            'Conecta tu cuenta Passkey antes de autorizar.',
            'Connect your Passkey account before authorizing.'
          )
        );
      }
      return compositeWalletAuthAdapter.signSorobanAuthEntries({
        authEntriesXdr: params.authEntriesXdr,
        expectedAddress: targetAddr,
        expirationLedger: params.expirationLedger,
      });
    },
    [session?.address, t]
  );

  const signWebAuthnChallenge = useCallback(
    async (params: {
      challengeBase64Url: string;
      expectedAddress?: string;
      rpId?: string;
    }) => {
      const targetAddr = params.expectedAddress || session?.address;
      if (!targetAddr) {
        throw new Error(
          t(
            'Conecta tu cuenta Passkey antes de verificar.',
            'Connect your Passkey account before verifying.'
          )
        );
      }
      return compositeWalletAuthAdapter.signWebAuthnChallenge({
        challengeBase64Url: params.challengeBase64Url,
        expectedAddress: targetAddr,
        rpId: params.rpId,
      });
    },
    [session?.address, t]
  );

  const prepareTestnetAccount = useCallback(
    async (targetUsdc?: string) => {
      if (!session) {
        throw new Error(
          t('Conecta primero tu cuenta.', 'Connect your account first.')
        );
      }
      const requestedNum = targetUsdc ? Number(targetUsdc) : 0;
      const isSmartAccount = session.address.startsWith('C');
      const isSandbox = session.providerKind === 'testnet_judge_sandbox';
      setBusyAction(
        targetUsdc
          ? t(
              'Acreditando USDC de prueba en Stellar Testnet (sin valor real)...',
              'Crediting free Testnet USDC on Stellar Testnet (no real money)...'
            )
          : t(
              'Habilitando recepción de USDC en Stellar Testnet...',
              'Enabling USDC reception on Stellar Testnet...'
            )
      );
      try {
        if (isSmartAccount || isSandbox) {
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
                t(
                  'No se pudo acreditar USDC de prueba en la cuenta.',
                  'Could not credit Testnet USDC to account.'
                )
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
                  t(
                    'No se pudo preparar la habilitación de USDC en Testnet.',
                    'Could not prepare USDC activation on Testnet.'
                  )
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
                  t(
                    'No se pudo activar la recepción de USDC en Testnet.',
                    'Could not enable USDC reception on Testnet.'
                  )
              );
            }
          }

          setBusyAction(
            t(
              `Transfiriendo ${requestedNum.toFixed(2)} USDC de prueba desde tesorería aislada Testnet...`,
              `Transferring ${requestedNum.toFixed(2)} Testnet USDC from isolated Testnet treasury...`
            )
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
                t(
                  'No se pudo acreditar el monto solicitado en Testnet.',
                  'Could not credit requested Testnet USDC amount.'
                )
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
            prepBody.error?.message ||
              t(
                'No se pudo preparar la cuenta en Testnet.',
                'Could not prepare account on Testnet.'
              )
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
            subBody.error?.message ||
              t(
                'Falló el envío de preparación en Testnet.',
                'Testnet account preparation failed.'
              )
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
    [readiness?.hasUsdcTrustline, refreshReadiness, session, t]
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

  const loadVoucherStatusForCurrentSmartAccount = useCallback(async () => {
    if (!session || session.accountType !== 'smart_c') return;
    try {
      const res = await fetch(
        `/api/relayer?action=voucher_status&contractId=${encodeURIComponent(
          session.address
        )}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const body = (await res.json()) as {
          remainingVouchers?: number;
          totalGranted?: number;
          circuitBreakerLevel?: string;
        };
        if (typeof body.remainingVouchers === 'number') {
          setVoucherStatus({
            remainingVouchers: body.remainingVouchers,
            totalGranted: body.totalGranted ?? 0,
            circuitBreakerLevel: body.circuitBreakerLevel ?? 'OK',
          });
        }
      }
    } catch {
      // Best-effort quota indicator; authoritative preflight runs on submit
    }
  }, [session]);

  const openSecurityModal = useCallback(() => {
    setSecurityError(null);
    setSecuritySuccess(null);
    setGeneratedRecoveryCode(null);
    setPendingWithdrawSummary(null);
    setCopiedModalAddress(false);
    setSecurityModalOpen(true);
    void loadRulesForCurrentSmartAccount();
    void loadVoucherStatusForCurrentSmartAccount();
  }, [
    loadRulesForCurrentSmartAccount,
    loadVoucherStatusForCurrentSmartAccount,
  ]);

  const handleAddBackupPasskey = async () => {
    setSecurityError(null);
    setSecuritySuccess(null);
    setSecurityBusy(
      t(
        'Registrando Passkey de respaldo en tu Smart Account...',
        'Enrolling backup Passkey on your Smart Account...'
      )
    );
    try {
      const res = await compositeWalletAuthAdapter.addBackupPasskey(
        backupNickname.trim() || t('Dispositivo de respaldo', 'Backup device')
      );
      setGeneratedRecoveryCode(res.recoveryBundleCode);
      setSecuritySuccess(
        t(
          `Passkey de respaldo vinculada en Regla #${res.contextRuleId} (verificada on-chain).`,
          `Backup Passkey enrolled in Rule #${res.contextRuleId} (verified on-chain).`
        )
      );
      await loadRulesForCurrentSmartAccount();
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        const translated = translateRecoverableError(err, locale);
        setSecurityError(`${translated.title}: ${translated.detail}`);
      }
    } finally {
      setSecurityBusy(null);
    }
  };

  const handleRevokeRule = async (ruleId: number) => {
    setSecurityError(null);
    setSecuritySuccess(null);
    setSecurityBusy(
      t(
        `Revocando Regla #${ruleId} en Soroban...`,
        `Revoking Rule #${ruleId} on Soroban...`
      )
    );
    try {
      const txHash = await compositeWalletAuthAdapter.revokeContextRule(ruleId);
      setSecuritySuccess(
        t(
          `Regla #${ruleId} revocada on-chain (Tx: ${txHash.slice(0, 10)}…).`,
          `Rule #${ruleId} revoked on-chain (Tx: ${txHash.slice(0, 10)}…).`
        )
      );
      await loadRulesForCurrentSmartAccount();
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        const translated = translateRecoverableError(err, locale);
        setSecurityError(`${translated.title}: ${translated.detail}`);
      }
    } finally {
      setSecurityBusy(null);
    }
  };

  const handleReviewGaslessUsdcWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityError(null);
    setSecuritySuccess(null);
    const cleanDest = withdrawDest.trim();
    const amt = Number(withdrawAmount);
    if (!cleanDest || !Number.isFinite(amt) || amt <= 0) {
      setSecurityError(
        t(
          'Ingresa una dirección Stellar destino y un monto válido.',
          'Enter a valid destination Stellar address and USDC amount.'
        )
      );
      return;
    }
    if (!session || session.accountType !== 'smart_c') {
      return;
    }
    setSecurityBusy(
      t(
        'Verificando elegibilidad de patrocinio, saldo y cuenta destino...',
        'Verifying sponsorship eligibility, balance, and recipient account...'
      )
    );
    try {
      const preflightUrl = `/api/relayer?action=preflight_usdc_egress&contractId=${encodeURIComponent(
        session.address
      )}&destination=${encodeURIComponent(cleanDest)}&amountUsdc=${encodeURIComponent(
        String(withdrawAmount).trim()
      )}${
        session.credentialId
          ? `&credentialId=${encodeURIComponent(session.credentialId)}`
          : ''
      }`;
      const preflightRes = await fetch(preflightUrl, { cache: 'no-store' });
      const preflightBody = (await preflightRes.json().catch(() => ({}))) as {
        eligible?: boolean;
        code?: string;
        message?: string;
        destinationAddress?: string;
        destinationKind?: 'classic_g' | 'smart_c';
        requiresMemoWarning?: boolean;
        amountUsdc?: string;
        availableBalanceUsdc?: string;
        remainingVouchers?: number;
      };
      if (!preflightRes.ok || !preflightBody.eligible) {
        const preflightErr = Object.assign(
          new Error(
            preflightBody.message ||
              t(
                'Esta transferencia no cumple los requisitos de patrocinio.',
                'This transfer does not meet sponsorship requirements.'
              )
          ),
          {
            code: preflightBody.code || 'USDC_EGRESS_PREFLIGHT_REJECTED',
            errorMeta: {
              code: preflightBody.code || 'USDC_EGRESS_PREFLIGHT_REJECTED',
              message: preflightBody.message,
              fundsSafeVerified: true,
              retryable: false,
            },
          }
        );
        throw preflightErr;
      }

      setPendingWithdrawSummary({
        destinationAddress: preflightBody.destinationAddress || cleanDest,
        destinationKind: preflightBody.destinationKind || 'classic_g',
        requiresMemoWarning: Boolean(preflightBody.requiresMemoWarning),
        amountUsdc: preflightBody.amountUsdc || amt.toFixed(2),
        availableBalanceUsdc:
          preflightBody.availableBalanceUsdc || readiness?.usdcBalance || '0.00',
        remainingVouchers: preflightBody.remainingVouchers ?? 1,
      });
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        const translated = translateRecoverableError(err, locale);
        setSecurityError(`${translated.title}: ${translated.detail}`);
      }
    } finally {
      setSecurityBusy(null);
    }
  };

  const handleConfirmGaslessUsdcWithdraw = async () => {
    const summarySnapshot = pendingWithdrawSummary;
    if (!summarySnapshot) return;
    setSecurityError(null);
    setSecuritySuccess(null);
    const targetDest = summarySnapshot.destinationAddress;
    const exactAmountUsdc = summarySnapshot.amountUsdc;
    setSecurityBusy(
      t(
        'Autoriza el retiro con tu Passkey (comisión de red cubierta por TRAMA)...',
        'Authorize withdrawal with your Passkey (network fee covered by TRAMA)...'
      )
    );
    try {
      // Pass immutable string snapshot from Pre-Sign Summary (zero float conversion or background state drift)
      const txHash = await compositeWalletAuthAdapter.transferUsdcGasless(
        targetDest,
        exactAmountUsdc
      );
      setPendingWithdrawSummary(null);
      setSecuritySuccess(
        t(
          `Retiro de ${exactAmountUsdc} USDC confirmado sin XLM (Tx: ${txHash.slice(0, 12)}…).`,
          `Withdrawal of ${exactAmountUsdc} USDC confirmed with 0 XLM (Tx: ${txHash.slice(0, 12)}…).`
        )
      );
      await Promise.allSettled([
        refreshReadiness(),
        loadVoucherStatusForCurrentSmartAccount(),
      ]);
    } catch (err) {
      if (!isWalletModalCancelled(err)) {
        const translated = translateRecoverableError(err, locale);
        setSecurityError(`${translated.title}: ${translated.detail}`);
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
        activeGuidedDemo,
        connect,
        createPasskeyAccount,
        connectExistingPasskey,
        connectClassicWallet,
        startGuidedDemo,
        switchGuidedDemoRole,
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
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAccessModalAsCancelled();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={accessModalRef}
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                  <Fingerprint className="h-3.5 w-3.5 shrink-0" />
                  {isAdvancedView
                    ? t(
                        'Sin extensiones · Sin XLM · No custodial',
                        'No extensions · No XLM needed · Non-custodial'
                      )
                    : t(
                        'Sin extensiones · Costo de red $0 · Control personal',
                        'No extensions · $0 network cost · Personal control'
                      )}
                </span>
                <h2
                  id="trama-access-modal-title"
                  className="font-heading mt-2 text-xl font-bold text-[#0F172A]"
                >
                  {t('Accede a tu cuenta en TRAMA', 'Sign in to TRAMA')}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  {isAdvancedView
                    ? t(
                        'Usa la huella, Face ID o PIN de tu dispositivo mediante Passkey (Smart Account C...), o conecta una billetera Stellar existente (G...).',
                        'Use your device fingerprint, Face ID, or PIN via Passkey (Smart Account C...), or connect an existing Stellar wallet (G...).'
                      )
                    : t(
                        'Usa la huella, Face ID o PIN de tu teléfono o computador para crear tu cuenta personal o volver a entrar en segundos.',
                        'Use your phone or computer fingerprint, Face ID, or PIN to create your personal account or sign back in within seconds.'
                      )}
                </p>
              </div>
              <button
                type="button"
                aria-label={t('Cerrar ventana de acceso', 'Close sign-in dialog')}
                onClick={closeAccessModalAsCancelled}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#CBD5E1] p-1.5 text-[#475569] hover:text-[#0F172A]"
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
                  {t(
                    'Crear cuenta nueva con este dispositivo (Recomendado)',
                    'Create new account on this device (Recommended)'
                  )}
                </label>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  {isAdvancedView
                    ? t(
                        'Prepara tu cuenta inteligente personal al instante (Lazy Deploy seguro · Comisión de red cubierta por TRAMA).',
                        'Prepares your personal Smart Account instantly (safe Lazy Deploy · Network fee covered by TRAMA).'
                      )
                    : t(
                        'Tu cuenta queda protegida por tu dispositivo y TRAMA cubre el costo técnico de la red ($0).',
                        'Your account is protected by your device and TRAMA covers network processing costs ($0).'
                      )}
                </p>
                <input
                  id="passkey-device-label"
                  type="text"
                  value={passkeyLabel}
                  onChange={(e) => setPasskeyLabel(e.target.value)}
                  placeholder={t(
                    'Ej: Mi celular o Notebook',
                    'e.g., My phone or Laptop'
                  )}
                  data-testid="input-passkey-label"
                  className="mt-2.5 min-h-[42px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#0F172A]"
                />
                <button
                  type="button"
                  disabled={Boolean(modalBusy)}
                  onClick={() =>
                    void createPasskeyAccount(passkeyLabel).catch(() => {})
                  }
                  data-testid="modal-create-passkey-btn"
                  className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#047857] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-60"
                >
                  <Fingerprint className="h-4 w-4 shrink-0" />
                  {t(
                    'Crear cuenta con Passkey (Huella / Face ID / PIN)',
                    'Create Passkey Account (Fingerprint / Face ID / PIN)'
                  )}
                </button>
              </div>

              {/* Primary Option 2: Sign in with existing Passkey */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
                <p className="text-xs font-bold text-[#0F172A]">
                  {t(
                    'Ya tengo una cuenta en TRAMA',
                    'I already have a TRAMA account'
                  )}
                </p>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  {t(
                    'Accede con tu Passkey guardada o sincronizada (Google, iCloud, Windows o gestor de contraseñas).',
                    'Sign in with your saved or synced Passkey (Google, iCloud, Windows, or password manager).'
                  )}
                </p>
                <button
                  type="button"
                  disabled={Boolean(modalBusy)}
                  onClick={() =>
                    void connectExistingPasskey().catch(() => {})
                  }
                  data-testid="modal-connect-passkey-btn"
                  className="mt-2.5 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#047857] bg-white px-4 py-2 text-xs font-semibold text-[#047857] transition hover:bg-[#ECFDF5] disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4 shrink-0" />
                  {t('Ingresar con mi Passkey', 'Sign in with existing Passkey')}
                </button>
              </div>

              {/* Progressive Disclosure: Secondary Options (Backup Code Import + Web3 Stellar Wallet) */}
              <details
                data-testid="other-signin-options-details"
                open={isAdvancedView || showRecoveryImport}
                className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs"
              >
                <summary className="cursor-pointer font-semibold text-[#475569] hover:text-[#0F172A]">
                  {t(
                    'Otras opciones de acceso (Billetera Stellar o código de respaldo)',
                    'Other sign-in options (Stellar Wallet or backup code)'
                  )}
                </summary>

                <div className="mt-3 space-y-3">
                  <div>
                    <button
                      type="button"
                      disabled={Boolean(modalBusy)}
                      onClick={() => void connectClassicWallet().catch(() => {})}
                      data-testid="modal-connect-classic-wallet-btn"
                      className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-[#F8FAF9] px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:border-[#047857] hover:bg-white disabled:opacity-60"
                    >
                      <Wallet className="h-4 w-4 shrink-0 text-[#047857]" />
                      {t(
                        'Opción Web3: Conectar billetera Stellar (G...)',
                        'Web3 Option: Connect Stellar Wallet (G...)'
                      )}
                    </button>
                    <p className="mt-1 text-center text-[10px] text-[#475569]">
                      {t(
                        'Compatible con Freighter, Albedo (móvil/web), xBull, LOBSTR, Hana y Rabet.',
                        'Compatible with Freighter, Albedo (mobile/web), xBull, LOBSTR, Hana & Rabet.'
                      )}
                    </p>
                  </div>

                  <div className="border-t border-[#E2E8F0] pt-2.5">
                    <button
                      type="button"
                      onClick={() => setShowRecoveryImport((v) => !v)}
                      data-testid="toggle-recovery-bundle-btn"
                      className="text-[11px] font-semibold text-[#047857] hover:underline"
                    >
                      {showRecoveryImport
                        ? t(
                            'Ocultar código de respaldo entre dispositivos',
                            'Hide cross-device backup code'
                          )
                        : t(
                            '¿Vinculaste un dispositivo de respaldo distinto? Importar código',
                            'Enrolled a separate backup device? Import backup code'
                          )}
                    </button>

                    {showRecoveryImport && (
                      <div className="mt-2 space-y-2">
                        <label
                          htmlFor="recovery-bundle-input"
                          className="block text-[11px] font-semibold text-[#475569]"
                        >
                          {t(
                            'Código público de respaldo (no contiene claves privadas)',
                            'Public backup association code (contains zero private keys)'
                          )}
                        </label>
                        <textarea
                          id="recovery-bundle-input"
                          rows={2}
                          value={recoveryCodeInput}
                          onChange={(e) => setRecoveryCodeInput(e.target.value)}
                          placeholder={t(
                            'Pega aquí el código o contenido del archivo .txt de respaldo...',
                            'Paste the backup code generated when enrolling your backup device...'
                          )}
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
                          {t(
                            'Verificar y recuperar acceso con dispositivo de respaldo',
                            'Verify & recover access with backup device'
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </details>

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
                  className="rounded-lg bg-red-50 p-2.5 text-xs font-medium text-red-800"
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
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSecurityModal();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-xs"
        >
          <div
            ref={securityModalRef}
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#047857]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  {isAdvancedView
                    ? t(
                        'Smart Account OpenZeppelin v0.8.0 · Comisión de red cubierta por TRAMA',
                        'OpenZeppelin v0.8.0 Smart Account · Network fee covered by TRAMA'
                      )
                    : t(
                        'Cuenta personal protegida · Costo de red cubierto por TRAMA ($0)',
                        'Protected personal account · Network cost covered by TRAMA ($0)'
                      )}
                </span>
                <h2
                  id="trama-security-modal-title"
                  className="font-heading mt-2 text-lg font-bold text-[#0F172A]"
                >
                  {t(
                    'Seguridad, Dispositivos de Respaldo y Retiro',
                    'Security, Backup Devices & USDC Withdrawal'
                  )}
                </h2>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] px-3 py-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#475569]">
                      {t('Dirección de tu cuenta', 'Your account address')}
                    </span>
                    <p
                      data-testid="security-modal-account-address"
                      className="break-all font-mono text-[11px] font-semibold text-[#0F172A]"
                    >
                      {isAdvancedView
                        ? session.address
                        : `${session.address.slice(0, 8)}…${session.address.slice(-6)}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="security-modal-copy-address-btn"
                    aria-label={t(
                      `Copiar dirección completa ${session.address}`,
                      `Copy full address ${session.address}`
                    )}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(session.address);
                        setCopiedModalAddress(true);
                        window.setTimeout(
                          () => setCopiedModalAddress(false),
                          2200
                        );
                      } catch {
                        // Ignore clipboard restriction
                      }
                    }}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#0F172A] hover:border-[#047857] hover:text-[#047857]"
                  >
                    {copiedModalAddress ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#047857]" />
                        <span aria-live="polite" className="text-[#047857]">
                          {t('Copiada', 'Copied')}
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-[#475569]" />
                        <span>{t('Copiar dirección', 'Copy address')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <button
                type="button"
                aria-label={t('Cerrar panel de seguridad', 'Close security panel')}
                onClick={closeSecurityModal}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#CBD5E1] p-1.5 text-[#475569] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Active Context Rules on Soroban */}
            <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4">
              <p className="text-xs font-bold text-[#0F172A]">
                {t(
                  `Dispositivos autorizados (${rulesList.length})`,
                  `Authorized devices (${rulesList.length})`
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-[#475569]">
                {t(
                  'Agrega un segundo dispositivo o llave USB de respaldo para conservar siempre el acceso aunque pierdas tu equipo principal.',
                  'Enroll a second device or USB security key as backup so you always retain access even if your primary device is lost.'
                )}
              </p>

              {loadingRules ? (
                <p className="mt-2 text-xs text-[#475569]">
                  {t(
                    'Consultando dispositivos vinculados...',
                    'Checking enrolled devices...'
                  )}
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
                          {isAdvancedView
                            ? `${t('Regla', 'Rule')} #${rule.contextRuleId} · ${rule.name}`
                            : rule.name}
                          {rule.isCurrentDeviceRule && (
                            <span className="ml-2 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-bold text-[#047857]">
                              {t('Activo aquí', 'Active here')}
                            </span>
                          )}
                        </p>
                        {isAdvancedView && (
                          <p className="break-all font-mono text-[10px] text-[#475569]">
                            {t('Credencial', 'Credential')}:{' '}
                            {rule.credentialIds[0]?.slice(0, 18)}…
                          </p>
                        )}
                      </div>
                      {!rule.isCurrentDeviceRule && rulesList.length > 1 && (
                        <button
                          type="button"
                          disabled={Boolean(securityBusy)}
                          onClick={() => void handleRevokeRule(rule.contextRuleId)}
                          data-testid={`revoke-rule-${rule.contextRuleId}-btn`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {t('Revocar', 'Revoke')}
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
                  {t(
                    'Vincular dispositivo adicional de respaldo (llave USB o segundo equipo)',
                    'Enroll additional backup device (USB security key or second device)'
                  )}
                </label>
                <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="backup-passkey-name"
                    type="text"
                    value={backupNickname}
                    onChange={(e) => setBackupNickname(e.target.value)}
                    placeholder={t('Dispositivo de respaldo', 'Backup device')}
                    className="min-h-[40px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={Boolean(securityBusy)}
                    onClick={() => void handleAddBackupPasskey()}
                    data-testid="add-backup-passkey-btn"
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {t('Agregar respaldo', 'Add backup')}
                  </button>
                </div>

                {generatedRecoveryCode && (
                  <div className="mt-3 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] p-3">
                    <p className="text-[11px] font-bold text-[#047857]">
                      {t(
                        'Guarda este código de asociación para tu dispositivo de respaldo:',
                        'Save this association code for your backup device:'
                      )}
                    </p>
                    <p
                      className="mt-1 break-all font-mono text-[10px] text-[#0F172A]"
                      data-testid="generated-recovery-bundle-code"
                    >
                      {generatedRecoveryCode}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(generatedRecoveryCode);
                          setCopiedRecovery(true);
                          setTimeout(() => setCopiedRecovery(false), 2000);
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#047857] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#047857]"
                      >
                        {copiedRecovery ? (
                          <>
                            <Check className="h-3 w-3" /> {t('Copiado', 'Copied')}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />{' '}
                            {t('Copiar código', 'Copy code')}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadRecoveryBundleTxt(generatedRecoveryCode)
                        }
                        data-testid="download-recovery-bundle-btn"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-md bg-[#047857] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#065F46]"
                      >
                        <Download className="h-3 w-3" />
                        {t('Guardar archivo .txt', 'Download .txt backup')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Gasless USDC Withdrawal (`USDC_SAC.transfer` with 0 XLM + Mandatory Pre-Sign Financial Summary) */}
            <form
              onSubmit={handleReviewGaslessUsdcWithdraw}
              className="mt-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAF9] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0F172A]">
                  {t(
                    'Enviar o retirar dólares digitales USDC (Costo de red $0)',
                    'Send or withdraw digital dollars USDC ($0 network fee)'
                  )}
                </p>
                {voucherStatus && (
                  <span
                    data-testid="withdraw-voucher-quota-badge"
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      voucherStatus.remainingVouchers > 0
                        ? 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                        : 'border border-[#CBD5E1] bg-white text-[#475569]'
                    }`}
                  >
                    {t(
                      `Retiros patrocinados disponibles: ${voucherStatus.remainingVouchers}`,
                      `Sponsored withdrawals available: ${voucherStatus.remainingVouchers}`
                    )}
                  </span>
                )}
              </div>
              <p
                data-testid="withdraw-memo-warning"
                className="mt-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] text-[#92400E]"
              >
                {t(
                  'Importante: envía únicamente a cuentas personales Stellar (G... o C...) que no exijan etiqueta MEMO obligatoria de un exchange centralizado.',
                  'Important: send strictly to personal Stellar accounts (G... or C...) that do not require a centralized exchange MEMO tag.'
                )}
              </p>

              {!pendingWithdrawSummary ? (
                <>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                    <div className="min-w-0 sm:col-span-2">
                      <label
                        htmlFor="withdraw-dest"
                        className="block text-[11px] font-semibold text-[#475569]"
                      >
                        {t(
                          'Cuenta Stellar destino (G... o C...)',
                          'Destination Stellar account (G... or C...)'
                        )}
                      </label>
                      <input
                        id="withdraw-dest"
                        type="text"
                        value={withdrawDest}
                        onChange={(e) => setWithdrawDest(e.target.value)}
                        placeholder="G... / C..."
                        data-testid="input-withdraw-dest"
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div className="min-w-0">
                      <label
                        htmlFor="withdraw-amount"
                        className="block text-[11px] font-semibold text-[#475569]"
                      >
                        {t('Monto (USDC)', 'Amount (USDC)')}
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
                    {t(
                      'Revisar resumen de retiro antes de firmar',
                      'Review withdrawal summary before signing'
                    )}
                  </button>
                </>
              ) : (
                <div
                  role="region"
                  aria-labelledby="withdraw-presign-heading"
                  data-testid="withdraw-presign-summary"
                  className="mt-3 space-y-2.5 rounded-xl border-2 border-[#047857] bg-white p-3.5 text-xs shadow-xs"
                >
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#047857]">
                      {t(
                        'Resumen financiero obligatorio antes de retirar',
                        'Mandatory financial summary before withdrawing'
                      )}
                    </p>
                    <h3
                      id="withdraw-presign-heading"
                      className="font-heading mt-0.5 text-sm font-bold text-[#0F172A]"
                    >
                      {t(
                        `Confirmar envío de ${pendingWithdrawSummary.amountUsdc} USDC`,
                        `Confirm transfer of ${pendingWithdrawSummary.amountUsdc} USDC`
                      )}
                    </h3>
                  </div>

                  <dl className="space-y-1.5 border-y border-[#E2E8F0] py-2.5 text-[11px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#475569]">
                        {t('Red:', 'Network:')}
                      </dt>
                      <dd
                        data-testid="withdraw-presign-network"
                        className="text-right font-semibold text-[#0F172A]"
                      >
                        {t(
                          'Stellar Testnet · USDC de prueba (sin valor real)',
                          'Stellar Testnet · Test USDC (no real value)'
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#475569]">
                        {t('Monto a retirar:', 'Withdrawal amount:')}
                      </dt>
                      <dd
                        data-testid="withdraw-presign-amount"
                        className="tabular-nums text-right font-bold text-[#047857]"
                      >
                        {pendingWithdrawSummary.amountUsdc} USDC
                        {formatRef(pendingWithdrawSummary.amountUsdc) && (
                          <span className="block text-[10px] font-normal text-[#475569]">
                            {formatRef(pendingWithdrawSummary.amountUsdc)}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <dt className="text-[#475569]">
                        {t('Destinatario:', 'Recipient:')} (
                        {pendingWithdrawSummary.destinationKind === 'classic_g'
                          ? t('Cuenta Stellar G...', 'Classic Stellar G...')
                          : t('Smart Account C...', 'Smart Account C...')}
                        )
                      </dt>
                      <dd
                        data-testid="withdraw-presign-recipient"
                        className="break-all rounded-md bg-[#F8FAF9] px-2 py-1 font-mono text-[10px] font-semibold text-[#0F172A]"
                      >
                        {pendingWithdrawSummary.destinationAddress}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#475569]">
                        {t('Comisión:', 'Fee:')}
                      </dt>
                      <dd
                        data-testid="withdraw-presign-fee"
                        className="text-right font-semibold text-[#047857]"
                      >
                        {t(
                          '0% transferencia · Red cubierta por TRAMA ($0 / 0 XLM)',
                          '0% transfer · Network covered by TRAMA ($0 / 0 XLM)'
                        )}
                      </dd>
                    </div>
                  </dl>

                  {pendingWithdrawSummary.requiresMemoWarning && (
                    <p
                      data-testid="withdraw-presign-memo-notice"
                      className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2 text-[11px] font-medium text-[#92400E]"
                    >
                      {t(
                        'Aviso MEMO (cuenta G...): esta transferencia Soroban SEP-41 no incluye etiqueta MEMO. Confirma que la dirección pertenece a una billetera personal y no a un depósito compartido de exchange que exija MEMO.',
                        'MEMO notice (G... account): this Soroban SEP-41 transfer does not carry a MEMO tag. Confirm the destination is a personal wallet and not a shared exchange deposit address requiring a MEMO.'
                      )}
                    </p>
                  )}

                  <p
                    data-testid="withdraw-presign-irreversibility-warning"
                    className="rounded-lg border border-red-200 bg-red-50 p-2 text-[11px] font-semibold text-red-900"
                  >
                    {t(
                      'Advertencia de irreversibilidad: una vez autorizada con tu Passkey y confirmada en Stellar Testnet, esta transferencia es definitiva y no puede revertirse.',
                      'Irreversibility warning: once authorized with your Passkey and confirmed on Stellar Testnet, this transfer is final and cannot be reversed.'
                    )}
                  </p>

                  <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                    <button
                      type="button"
                      disabled={Boolean(securityBusy)}
                      onClick={() => setPendingWithdrawSummary(null)}
                      data-testid="cancel-withdraw-presign-btn"
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#475569] hover:bg-[#F8FAF9] disabled:opacity-50"
                    >
                      {t('Cancelar / Editar', 'Cancel / Edit')}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(securityBusy)}
                      onClick={() => void handleConfirmGaslessUsdcWithdraw()}
                      data-testid="confirm-withdraw-presign-btn"
                      className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#047857] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#065F46] disabled:opacity-60"
                    >
                      <Fingerprint className="h-3.5 w-3.5 shrink-0" />
                      {t(
                        'Confirmar retiro y firmar con Passkey',
                        'Confirm withdrawal & sign with Passkey'
                      )}
                    </button>
                  </div>
                </div>
              )}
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
                data-testid="security-modal-error"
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
