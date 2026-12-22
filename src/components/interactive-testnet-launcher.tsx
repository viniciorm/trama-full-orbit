'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { isWalletModalCancelled, useWallet } from './wallet-provider';

function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function InteractiveTestnetLauncher() {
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
        err instanceof Error ? err.message : 'No se pudo conectar la billetera.'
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
          : 'No se pudo obtener USDC de prueba en Stellar Testnet.'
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
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1 text-[11px] font-semibold text-[#D97706]">
            <Sparkles className="h-3.5 w-3.5" />
            Experiencia B · Flujo interactivo
          </span>
          <span className="text-[11px] font-medium text-[#64748B]">
            Stellar Testnet
          </span>
        </div>

        <h2 className="font-heading mt-3 text-xl font-bold text-[#0F172A]">
          Probar con mi propia cuenta
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
          Crea un acuerdo nuevo, compártelo por enlace con una segunda sesión y
          ejecuta custodia real en dólares digitales de prueba sin costo.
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
            <div className="flex-1">
              <p className="text-xs font-semibold text-[#0F172A]">
                Activa tu cuenta con Passkey (o conecta wallet)
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {session
                  ? `Conectada (${
                      session.accountType === 'smart_c'
                        ? 'Passkey · 0 XLM'
                        : 'Wallet G...'
                    }): ${shortAddress(session.address)}`
                  : 'Usa huella, Face ID o PIN sin extensiones ni XLM, o billetera Stellar (Varial/Freighter, Albedo, xBull, LOBSTR, Hana).'}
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
            <div className="flex-1">
              <p className="text-xs font-semibold text-[#0F172A]">
                Activa saldo USDC de prueba en 1 clic
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {session && readiness
                  ? `Saldo disponible: ${usdcNum.toFixed(2)} USDC (${
                      readiness.hasUsdcTrustline
                        ? 'recepción habilitada'
                        : 'pendiente de activar'
                    })`
                  : 'El asistente integrado habilita tu cuenta y entrega USDC gratuitos de prueba.'}
              </p>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] text-xs font-bold text-[#059669]">
              3
            </span>
            <div className="flex-1">
              <p className="text-xs font-semibold text-[#0F172A]">
                Crea el acuerdo y libera por hitos en 1 firma
              </p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Comparte el enlace con el prestador, deposita custodia, valida PIN/QR
                y aprueba+libera pagos con comprobantes auditables.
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
              <Wallet className="h-4 w-4 shrink-0" />
              1. Crear o ingresar con Passkey (0 XLM)
            </button>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <Link
                href="/nuevo?role=client"
                data-testid="experience-b-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#047857]"
              >
                Contratar servicio (Contratante)
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/nuevo?role=provider"
                data-testid="experience-b-provider-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#059669]" />
                Enviar propuesta (Fotógrafo / Prestador)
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
                {busyAction || 'Activar cuenta y obtener +5.00 USDC de prueba'}
              </button>
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2 text-xs text-[#047857]">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Cuenta lista para operar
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
                Crear acuerdo como Contratante
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/nuevo?role=provider"
                data-testid="experience-b-provider-create-link"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:bg-[#F8FAF9]"
              >
                <Camera className="h-4 w-4 shrink-0 text-[#059669]" />
                Crear propuesta como Fotógrafo
              </Link>
            </div>
          </div>
        )}

        {localError && (
          <p role="alert" className="rounded-lg bg-red-50 p-2 text-[11px] text-red-700">
            {localError}
          </p>
        )}
      </div>
    </div>
  );
}
