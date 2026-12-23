'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  VERIFIED_REFLECTOR_CURRENCIES,
  type FxCurrencyQuote,
  type MultiCurrencyFxSnapshot,
  type ReferenceCurrencyCode,
} from '@/core/ports/fx-rate-port';

export type TramaLocale = 'es' | 'en';

const LOCALE_STORAGE_KEY = 'trama:locale:v1';
const CURRENCY_STORAGE_KEY = 'trama:ref-currency:v1';

export const CURRENCY_METADATA: Record<
  ReferenceCurrencyCode,
  {
    symbol: string;
    decimals: number;
    labelEs: string;
    labelEn: string;
    localeFormat: string;
  }
> = {
  CLP: {
    symbol: '$',
    decimals: 0,
    labelEs: 'CLP · Peso chileno',
    labelEn: 'CLP · Chilean Peso',
    localeFormat: 'es-CL',
  },
  USD: {
    symbol: 'US$',
    decimals: 2,
    labelEs: 'USD · Dólar estadounidense',
    labelEn: 'USD · US Dollar',
    localeFormat: 'en-US',
  },
  EUR: {
    symbol: '€',
    decimals: 2,
    labelEs: 'EUR · Euro',
    labelEn: 'EUR · Euro',
    localeFormat: 'de-DE',
  },
  ARS: {
    symbol: 'AR$',
    decimals: 0,
    labelEs: 'ARS · Peso argentino',
    labelEn: 'ARS · Argentine Peso',
    localeFormat: 'es-AR',
  },
  BRL: {
    symbol: 'R$',
    decimals: 2,
    labelEs: 'BRL · Real brasileño',
    labelEn: 'BRL · Brazilian Real',
    localeFormat: 'pt-BR',
  },
  MXN: {
    symbol: 'MX$',
    decimals: 2,
    labelEs: 'MXN · Peso mexicano',
    labelEn: 'MXN · Mexican Peso',
    localeFormat: 'es-MX',
  },
  COP: {
    symbol: 'CO$',
    decimals: 0,
    labelEs: 'COP · Peso colombiano',
    labelEn: 'COP · Colombian Peso',
    localeFormat: 'es-CO',
  },
  PEN: {
    symbol: 'S/',
    decimals: 2,
    labelEs: 'PEN · Sol peruano',
    labelEn: 'PEN · Peruvian Sol',
    localeFormat: 'es-PE',
  },
};

export function formatReferenceCurrencyAmount(
  usdcAmount: number | string,
  currency: ReferenceCurrencyCode,
  fxSnapshot: MultiCurrencyFxSnapshot | null,
  locale: TramaLocale
): string | null {
  const num =
    typeof usdcAmount === 'number' ? usdcAmount : Number(usdcAmount || 0);
  if (!Number.isFinite(num) || num < 0) return null;
  const quote = fxSnapshot?.quotes?.[currency];
  if (!quote || !Number.isFinite(quote.unitsPerUsd) || quote.unitsPerUsd <= 0) {
    return null;
  }
  const meta = CURRENCY_METADATA[currency];
  const converted = num * quote.unitsPerUsd;
  const formatted = converted.toLocaleString(meta.localeFormat, {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  });
  const refWord = locale === 'en' ? 'ref.' : 'ref.';
  return `≈ ${meta.symbol}${formatted} ${currency} ${refWord}`;
}

/**
 * Translates technical, wallet, Passkey, relayer, and domain errors into clear,
 * human-understandable recovery instructions in Spanish or English.
 */
export function translateRecoverableError(
  rawError: unknown,
  locale: TramaLocale
): { title: string; detail: string; canTopupTestnetUsdc?: boolean } {
  const rawMsg =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : '';
  const upper = rawMsg.toUpperCase();

  if (
    upper.includes('INSUFFICIENT_USDC_BALANCE') ||
    upper.includes('SALDO USDC INSUFICIENTE')
  ) {
    return locale === 'en'
      ? {
          title: 'Insufficient Testnet USDC balance to fund escrow',
          detail:
            'Your account needs free Testnet USDC before locking funds in escrow. Click "Get free Testnet USDC" to top up your test balance in one step and retry.',
          canTopupTestnetUsdc: true,
        }
      : {
          title: 'Saldo USDC de prueba insuficiente para activar la custodia',
          detail:
            'Tu cuenta necesita USDC gratuitos de Stellar Testnet antes de depositar la custodia. Usa el botón "Obtener USDC de prueba" para acreditar saldo en un clic y vuelve a intentar.',
          canTopupTestnetUsdc: true,
        };
  }

  if (
    upper.includes('TRUSTLINE_MISSING') ||
    upper.includes('TRUSTLINE') ||
    upper.includes('HABILITADO USDC')
  ) {
    return locale === 'en'
      ? {
          title: 'USDC reception not yet enabled on account',
          detail:
            'Enable USDC reception on your Stellar Testnet account using the one-click Testnet helper button, then continue.',
          canTopupTestnetUsdc: true,
        }
      : {
          title: 'Recepción de USDC aún no habilitada en la cuenta',
          detail:
            'Activa la recepción de USDC en un clic con el asistente de Stellar Testnet y vuelve a confirmar la acción.',
          canTopupTestnetUsdc: true,
        };
  }

  if (
    upper.includes('NOTALLOWEDERROR') ||
    upper.includes('CANCELADA') ||
    upper.includes('CANCELLED') ||
    upper.includes('ABORT')
  ) {
    return locale === 'en'
      ? {
          title: 'Passkey or wallet confirmation was cancelled',
          detail:
            'No funds were moved and nothing changed. Whenever you are ready, click the action button again and complete the biometric/PIN prompt on your device.',
        }
      : {
          title: 'Confirmación con Passkey o billetera cancelada',
          detail:
            'No se realizó ningún cargo ni movimiento de fondos. Cuando estés listo, vuelve a pulsar el botón y confirma con huella, Face ID o PIN de tu dispositivo.',
        };
  }

  if (upper.includes('CHECKIN_LOCKED_OUT')) {
    return locale === 'en'
      ? {
          title: 'Too many failed venue PIN/QR attempts (10-minute safety pause)',
          detail:
            'To protect the agreement against brute-force guessing, check-in is paused for 10 minutes. Ask the client to verify the 6-digit PIN shown on their screen.',
        }
      : {
          title: 'Pausa preventiva de 10 minutos por intentos fallidos de PIN/QR',
          detail:
            'Para proteger el acuerdo frente a adivinación del código presencial, espera 10 minutos y verifica con el contratante el PIN de 6 dígitos vigente.',
        };
  }

  if (upper.includes('INVALID_CHECKIN_CODE') || upper.includes('NO COINCIDE CON EL EVENTO')) {
    return locale === 'en'
      ? {
          title: 'Venue PIN or QR token does not match',
          detail:
            'Check that you selected the right mode (6-digit PIN vs. QR token) and ask the contracting client to display their active Check-in credential.',
        }
      : {
          title: 'El código PIN o QR ingresado no coincide',
          detail:
            'Verifica si seleccionaste el modo correcto (PIN de 6 dígitos o Token QR) y solicita al contratante mostrar su credencial de Check-in en pantalla.',
        };
  }

  if (upper.includes('SELF_DEALING_FORBIDDEN')) {
    return locale === 'en'
      ? {
          title: 'A different account must accept as counterparty',
          detail:
            'The client and the service provider cannot be the exact same account. Open the invitation link in an incognito window/second device (or switch roles in Guided Demo) to accept.',
        }
      : {
          title: 'La contraparte debe aceptar desde una cuenta distinta',
          detail:
            'Contratante y prestador no pueden ser la misma cuenta. Abre el enlace de invitación en otra sesión o dispositivo (o cambia de rol en la Demo Guiada) para aceptar.',
        };
  }

  if (
    upper.includes('SETTLEMENT_RESERVE_UNAVAILABLE') ||
    upper.includes('CIRCUIT_BREAKER') ||
    upper.includes('SPONSORSHIP_LIMIT') ||
    upper.includes('429')
  ) {
    return locale === 'en'
      ? {
          title: 'Sponsorship protection limit temporarily active',
          detail:
            'TRAMA paused new sponsored operations briefly to protect active escrows. Funded agreements remain protected and can settle normally; wait a moment before retrying.',
        }
      : {
          title: 'Protección temporal de patrocinio activa',
          detail:
            'TRAMA pausó momentáneamente nuevas solicitudes para proteger los acuerdos activos. Los fondos en custodia siguen 100% resguardados; espera unos segundos y reintenta.',
        };
  }

  if (
    upper.includes('AGREEMENT_NOT_FOUND') ||
    upper.includes('NO SE ENCONTRÓ EL ACUERDO')
  ) {
    return locale === 'en'
      ? {
          title: 'Requested agreement not found',
          detail:
            'Verify that the private invitation link is complete, or return to the home page to start a new agreement or Guided Demo.',
        }
      : {
          title: 'No se encontró el acuerdo solicitado',
          detail:
            'Verifica que el enlace privado de invitación esté completo, o vuelve al inicio para crear un acuerdo nuevo o iniciar la Demo Guiada.',
        };
  }

  if (
    upper.includes('FETCH') ||
    upper.includes('NETWORK') ||
    upper.includes('TIMEOUT')
  ) {
    return locale === 'en'
      ? {
          title: 'Temporary network delay contacting Stellar Testnet',
          detail:
            'Check your internet connection and refresh the agreement status before retrying so no action is repeated unnecessarily.',
        }
      : {
          title: 'Demora temporal de conexión con Stellar Testnet',
          detail:
            'Revisa tu conexión y actualiza el estado del acuerdo antes de reintentar para confirmar si la operación anterior llegó a registrarse.',
        };
  }

  return locale === 'en'
    ? {
        title: 'We could not complete that step',
        detail:
          rawMsg ||
          'Please verify your active role and account connection, then try again.',
      }
    : {
        title: 'No pudimos completar este paso',
        detail:
          rawMsg ||
          'Verifica tu sesión activa y los datos ingresados e inténtalo nuevamente.',
      };
}

interface I18nContextValue {
  locale: TramaLocale;
  setLocale: (next: TramaLocale) => void;
  currency: ReferenceCurrencyCode;
  setCurrency: (next: ReferenceCurrencyCode) => void;
  fxSnapshot: MultiCurrencyFxSnapshot | null;
  activeQuote: FxCurrencyQuote | null;
  configuredPlatformFeeBps: number;
  formatRef: (usdcAmount: number | string) => string | null;
  t: <T>(esVal: T, enVal: T) => T;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function TramaI18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<TramaLocale>('es');
  const [currency, setCurrencyState] = useState<ReferenceCurrencyCode>('CLP');
  const [fxSnapshot, setFxSnapshot] = useState<MultiCurrencyFxSnapshot | null>(
    null
  );
  const [configuredPlatformFeeBps, setConfiguredPlatformFeeBps] =
    useState<number>(0);

  // Restore saved locale & currency independently, or detect browser language initially
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedLocale = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (savedLocale === 'es' || savedLocale === 'en') {
      setLocaleState(savedLocale);
    } else if (
      typeof navigator !== 'undefined' &&
      navigator.language?.toLowerCase().startsWith('en')
    ) {
      setLocaleState('en');
    }

    const savedCurrency = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (
      savedCurrency &&
      (VERIFIED_REFLECTOR_CURRENCIES as readonly string[]).includes(
        savedCurrency
      )
    ) {
      setCurrencyState(savedCurrency as ReferenceCurrencyCode);
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/fx')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) {
          if (data?.fxSnapshot) {
            setFxSnapshot(data.fxSnapshot as MultiCurrencyFxSnapshot);
          }
          if (typeof data?.configuredFeePolicy?.bps === 'number') {
            setConfiguredPlatformFeeBps(data.configuredFeePolicy.bps);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const setLocale = useCallback((next: TramaLocale) => {
    setLocaleState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    }
  }, []);

  const setCurrency = useCallback((next: ReferenceCurrencyCode) => {
    setCurrencyState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
    }
  }, []);

  const t = useCallback(
    <T,>(esVal: T, enVal: T): T => (locale === 'en' ? enVal : esVal),
    [locale]
  );

  const formatRef = useCallback(
    (usdcAmount: number | string) =>
      formatReferenceCurrencyAmount(usdcAmount, currency, fxSnapshot, locale),
    [currency, fxSnapshot, locale]
  );

  const activeQuote = fxSnapshot?.quotes?.[currency] ?? null;

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      currency,
      setCurrency,
      fxSnapshot,
      activeQuote,
      configuredPlatformFeeBps,
      formatRef,
      t,
    }),
    [
      activeQuote,
      configuredPlatformFeeBps,
      currency,
      formatRef,
      fxSnapshot,
      locale,
      setCurrency,
      setLocale,
      t,
    ]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTramaI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useTramaI18n must be used within TramaI18nProvider');
  }
  return ctx;
}
