'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Fingerprint,
  Sparkles,
} from 'lucide-react';
import { useTramaI18n } from '@/lib/i18n';
import { isWalletModalCancelled, useWallet } from './wallet-provider';

function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function InteractiveTestnetLauncher() {
  const { t } = useTramaI18n();
  const {
    session,
    readiness,
    busyAction,
    connect,
    prepareTestnetAccount,
  } = useWallet();
  const [localError, setLocalError] = useState<string | null>(null);

  const handleConnect = async () => {
    setLocalError(null);
    try {
      await connect();
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setLocalError(
        err instanceof Error
          ? err.message
          : t('No se pudo conectar la cuenta.', 'Could not connect account.')
      );
    }
  };

  const handleGetTestUsdc = async () => {
    setLocalError(null);
    try {
      await prepareTestnetAccount('5');
    } catch (err) {
      if (isWalletModalCancelled(err)) {
        return;
      }
      setLocalError(
        err instanceof Error
          ? err.message
          : t(
              'No se pudo obtener USDC de prueba en Stellar Testnet.',
              'Could not obtain free Testnet USDC on Stellar Testnet.'
            )
      );
    }
  };

  const usdcNum = readiness ? Number(readiness.usdcBalance) : 0;
  const isReadyWithUsdc = Boolean(
    session && readiness?.hasUsdcTrustline && usdcNum >= 1
  );

  return (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-[11px] font-semibold text-[#D97706]">
            <Fingerprint className="h-3.5 w-3.5 shrink-0" />
            {t(
              'Experiencia Real · Passkey o Wallet',
              'Real Testnet · Passkey or Wallet'
            )}
          </span>
          <span className="text-[11px] font-medium text-[#64748B]">
            Stellar Testnet
          </span>
        </div>

        <h2 className="font-heading mt-3 text-xl font-bold text-[#0F172A]">
          {t('Operar con mi propia cuenta', 'Operate with my own account')}
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
          {t(
            'Regístrate con Passkey (sin instalar extensiones ni comprar XLM) o conecta tu billetera Stellar, comparte una invitación real entre dos sesiones y liquida por hitos.',
            'Sign in with a Passkey (no browser extensions or XLM required) or connect your Stellar wallet, share an invitation across two sessions, and settle milestones.'
          )}
        </p>

        <ol className="mt-5 space-y-3.5">
          <li className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                session
                  ? 'bg-[#059669] text-white'
                  : 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
              }`}
            >
              {session ? '✓' : '1'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#0F172A]">
                {t(
                  'Accede con Passkey (o conecta wallet Stellar)',
                  'Sign in with Passkey (or connect Stellar wallet)'
                )}
              </p>
              <p className="mt-0.5 break-words text-[11px] text-[#64748B]">
                {session
                  ? `${t('Conectada', 'Connected')} (${
                      session.accountType === 'smart_c'
                        ? 'Passkey Smart Account'
                        : session.providerKind === 'testnet_judge_sandbox'
                          ? t('Demo Guiada', 'Guided Demo')
                          : 'Wallet G...'
                    }): ${shortAddress(session.address)}`
                  : t(
                      'Huella, Face ID o PIN del dispositivo con comisión de red cubierta por TRAMA.',
                      'Device fingerprint, Face ID, or PIN with network fee covered by TRAMA.'
                    )}
              </p>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                isReadyWithUsdc
                  ? 'bg-[#059669] text-white'
                  : 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
              }`}
            >
              {isReadyWithUsdc ? '✓' : '2'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#0F172A]">
                {t(
                  'Obtén USDC gratuitos de prueba en 1 clic',
                  'Get free Testnet USDC in 1 click'
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {session && readiness
                  ? `${t('Saldo disponible', 'Available balance')}: ${usdcNum.toFixed(
                      2
                    )} USDC`
                  : t(
                      'Fondos exclusivos de Stellar Testnet sin valor monetario real.',
                      'Stellar Testnet funds only — zero real monetary value.'
                    )}
              </p>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] text-xs font-bold text-[#059669]">
              3
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#0F172A]">
                {t(
                  'Elige plantilla, invita y libera en 1 firma',
                  'Pick a template, invite & release in 1 signature'
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {t(
                  'Fotografía, desarrollo de software o servicios técnicos sobre el mismo motor Trustless Work V2.',
                  'Photography, software development, or technical services on the same Trustless Work V2 engine.'
                )}
              </p>
            </div>
          </li>
        </ol>
      </div>

      <div className="mt-6 space-y-2.5 border-t border-[#E2E8F0] pt-4">
        {!session ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void handleConnect()}
              data-testid="experience-b-connect-btn"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#059669] bg-[#ECFDF5] px-4 py-2.5 text-xs font-semibold text-[#047857] transition hover:bg-[#D1FAE5]"
            >
              <Fingerprint className="h-4 w-4 shrink-0" />
              {t(
                '1. Crear o ingresar con Passkey',
                '1. Create or sign in with Passkey'
              )}
            </button>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <Link
                href="/nuevo?role=client"
                data-testid="experience-b-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#047857]"
              >
                {t(
                  'Contratar servicio (Contratante)',
                  'Hire a service (Client)'
                )}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/nuevo?role=provider"
                data-testid="experience-b-provider-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#059669]" />
                {t(
                  'Enviar propuesta (Fotógrafo / Prestador)',
                  'Send proposal (Photographer / Provider)'
                )}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {!isReadyWithUsdc ? (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => void handleGetTestUsdc()}
                data-testid="experience-b-faucet-btn"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2 text-xs font-semibold text-[#047857] transition hover:bg-[#D1FAE5] disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                {busyAction ||
                  t(
                    'Obtener +5.00 USDC de prueba',
                    'Get +5.00 free Testnet USDC'
                  )}
              </button>
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs text-[#047857]">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {t('Cuenta lista para operar', 'Account ready to transact')}
                </span>
                <span className="tabular-nums font-bold">
                  {usdcNum.toFixed(2)} USDC
                </span>
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <Link
                href="/nuevo?role=client"
                data-testid="experience-b-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#047857]"
              >
                {t(
                  'Crear acuerdo como Contratante',
                  'Create agreement as Client'
                )}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/nuevo?role=provider"
                data-testid="experience-b-provider-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#059669]" />
                {t(
                  'Crear propuesta como Prestador',
                  'Create proposal as Provider'
                )}
              </Link>
            </div>
          </div>
        )}

        {localError && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-2 text-[11px] text-red-700"
          >
            {localError}
          </p>
        )}
      </div>
    </div>
  );
}
