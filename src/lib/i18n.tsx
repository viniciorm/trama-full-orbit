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
export type TramaViewMode = 'simple' | 'advanced';

const LOCALE_STORAGE_KEY = 'trama:locale:v1';
const CURRENCY_STORAGE_KEY = 'trama:ref-currency:v1';
const VIEW_MODE_STORAGE_KEY = 'trama:view-mode:v1';

export function resolveInitialViewMode(
  searchString: string | null | undefined,
  savedStorageValue: string | null | undefined
): TramaViewMode {
  if (searchString) {
    const clean = searchString.startsWith('?')
      ? searchString.slice(1)
      : searchString;
    const param = new URLSearchParams(clean).get('view')?.toLowerCase().trim();
    if (param === 'advanced' || param === 'audit') {
      return 'advanced';
    }
    if (param === 'simple') {
      return 'simple';
    }
  }
  if (savedStorageValue === 'advanced') {
    return 'advanced';
  }
  return 'simple';
}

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

export interface RecoverableErrorInput {
  code?: string;
  message?: string;
  retryable?: boolean;
  fundsSafeVerified?: boolean;
  diagnosticRef?: string;
  technicalDetail?: string;
}

export interface TranslatedRecoverableError {
  title: string;
  detail: string;
  canTopupTestnetUsdc?: boolean;
  canSafeRetry?: boolean;
  diagnosticRef?: string;
  technicalDetail?: string;
}

/**
 * Translates technical, wallet, Passkey, relayer, and domain errors into clear,
 * human-understandable recovery instructions in Spanish or English.
 * Never exposes internal stroops/Factory/XDR jargon in the primary message,
 * and asserts fund safety ONLY when `fundsSafeVerified === true`.
 */
export function translateRecoverableError(
  rawError: unknown,
  locale: TramaLocale,
  meta?: RecoverableErrorInput | null
): TranslatedRecoverableError {
  const errMeta =
    typeof (rawError as { errorMeta?: unknown })?.errorMeta === 'object' &&
    (rawError as { errorMeta?: RecoverableErrorInput | null }).errorMeta
      ? (rawError as { errorMeta: RecoverableErrorInput }).errorMeta
      : null;
  const effectiveMeta = meta || errMeta;
  const rawMsg =
    effectiveMeta?.message ||
    (rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : '');
  const errCode =
    typeof (rawError as { code?: unknown })?.code === 'string'
      ? (rawError as { code: string }).code
      : '';
  const codeUpper = (effectiveMeta?.code || errCode).toUpperCase();
  const upper = `${codeUpper} ${rawMsg}`.toUpperCase();
  const fundsSafeVerified = Boolean(effectiveMeta?.fundsSafeVerified);
  const diagRef =
    effectiveMeta?.diagnosticRef ||
    (typeof (rawError as { diagnosticRef?: unknown })?.diagnosticRef === 'string'
      ? (rawError as { diagnosticRef: string }).diagnosticRef
      : undefined);
  const techDetail = effectiveMeta?.technicalDetail;

  if (
    codeUpper === 'NETWORK_FEE_TEMPORARILY_HIGH' ||
    codeUpper === 'FEE_BUMP_CEILING_EXCEEDED' ||
    codeUpper === 'FACTORY_DEPLOY_FEE_CAP_EXCEEDED' ||
    codeUpper === 'RELAYER_FEE_CAP_EXCEEDED' ||
    upper.includes('TECHO DINÁMICO DE SEGURIDAD') ||
    upper.includes('TARIFA DE DESPLIEGUE FACTORY') ||
    upper.includes('FEE_CAP_EXCEEDED')
  ) {
    if (locale === 'en') {
      return {
        title: 'Network processing costs temporarily elevated',
        detail: fundsSafeVerified
          ? 'Network processing costs are temporarily higher than expected. Your funds are safe, and you can try again.'
          : 'Network processing costs are temporarily higher than expected. Verify the current agreement status above and try again.',
        canSafeRetry: meta?.retryable !== false,
        diagnosticRef: diagRef,
        technicalDetail: techDetail,
      };
    }
    return {
      title: 'Costo de procesamiento temporalmente elevado',
      detail: fundsSafeVerified
        ? 'El costo de procesamiento de la red ha aumentado temporalmente. Tus fondos están seguros y puedes volver a intentarlo.'
        : 'El costo de procesamiento de la red ha aumentado temporalmente. Verifica el estado actual del acuerdo arriba y vuelve a intentarlo.',
      canSafeRetry: meta?.retryable !== false,
      diagnosticRef: diagRef,
      technicalDetail: techDetail,
    };
  }

  if (codeUpper === 'ESCROW_ALREADY_FUNDED_ONCHAIN') {
    return locale === 'en'
      ? {
          title: 'Escrow deposit already confirmed on Stellar Testnet',
          detail:
            'The protected escrow contract already holds the full agreed USDC amount. Refreshing the agreement workspace so you can continue without duplicating the deposit.',
          canSafeRetry: false,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'El depósito en custodia ya está confirmado en Stellar Testnet',
          detail:
            'El contrato de custodia protegida ya registra el monto completo en USDC. Actualiza el acuerdo para continuar con el siguiente paso sin duplicar el depósito.',
          canSafeRetry: false,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        };
  }

  if (codeUpper === 'USDC_EGRESS_VOUCHER_REQUIRED') {
    return locale === 'en'
      ? {
          title: 'Sponsored withdrawal reserved for active agreement participants',
          detail:
            'Free gasless USDC withdrawals are enabled automatically once your account has funded an escrow or received a milestone payout in TRAMA.',
        }
      : {
          title: 'Retiro patrocinado reservado para cuentas con acuerdos activos',
          detail:
            'El patrocinio gratuito de retiros de USDC se habilita automáticamente cuando tu cuenta fondea una custodia o recibe un pago por hitos en TRAMA.',
        };
  }

  if (codeUpper === 'DESTINATION_USDC_TRUSTLINE_MISSING') {
    return locale === 'en'
      ? {
          title: 'Recipient Stellar account has not enabled USDC reception',
          detail:
            'The destination G... account lacks a Stellar Testnet USDC trustline. Enable USDC on the recipient wallet first (or send to a TRAMA Smart Account C...) before signing.',
        }
      : {
          title: 'La cuenta destino aún no tiene habilitada la recepción de USDC',
          detail:
            'La cuenta clásica G... destinataria no posee línea de confianza (trustline) para USDC en Stellar Testnet. Habilita USDC en la cuenta destino antes de firmar.',
        };
  }

  if (codeUpper === 'DESTINATION_ACCOUNT_NOT_FOUND') {
    return locale === 'en'
      ? {
          title: 'Destination Stellar account does not exist on Testnet yet',
          detail:
            'Verify the G... recipient address or initialize it on Stellar Testnet before requesting a withdrawal.',
        }
      : {
          title: 'La cuenta Stellar destino aún no existe en Testnet',
          detail:
            'Verifica que la dirección G... esté bien escrita y activada en Stellar Testnet antes de retirar.',
        };
  }

  if (
    codeUpper === 'INVALID_DESTINATION_ADDRESS' ||
    codeUpper === 'SELF_TRANSFER_REDUNDANT' ||
    codeUpper === 'USDC_EGRESS_AMOUNT_TOO_SMALL' ||
    codeUpper === 'INVALID_USDC_AMOUNT'
  ) {
    return locale === 'en'
      ? {
          title: 'Check recipient address and withdrawal amount',
          detail:
            codeUpper === 'SELF_TRANSFER_REDUNDANT'
              ? 'The destination address matches your own active account. Enter a different external G... or C... Stellar address.'
              : codeUpper === 'USDC_EGRESS_AMOUNT_TOO_SMALL'
                ? 'Sponsored USDC withdrawals require a minimum amount of 0.01 USDC.'
                : 'Enter a valid external Stellar address (G... or C...) and an amount of at least 0.01 USDC.',
        }
      : {
          title: 'Revisa la dirección destino y el monto a retirar',
          detail:
            codeUpper === 'SELF_TRANSFER_REDUNDANT'
              ? 'La dirección destino coincide con tu propia cuenta actual. Ingresa una cuenta externa G... o C... distinta.'
              : codeUpper === 'USDC_EGRESS_AMOUNT_TOO_SMALL'
                ? 'El retiro patrocinado de USDC requiere un monto mínimo de 0.01 USDC.'
                : 'Ingresa una dirección Stellar externa válida (G... o C...) y un monto desde 0.01 USDC.',
        };
  }

  if (codeUpper === 'PASSKEY_CREDENTIAL_REVOKED_OR_INVALID') {
    return locale === 'en'
      ? {
          title: 'Active Passkey credential is no longer authorized on-chain',
          detail:
            'This credential was revoked or does not match the Smart Account signers. Reconnect using a currently authorized Passkey before signing.',
        }
      : {
          title: 'La credencial Passkey activa ya no está autorizada en la cuenta',
          detail:
            'Esta credencial fue revocada o no figura entre los dispositivos activos de la Smart Account. Reconecta con una Passkey vigente antes de firmar.',
        };
  }

  if (
    (codeUpper === 'INSUFFICIENT_USDC_BALANCE' ||
      upper.includes('SALDO USDC INSUFICIENTE')) &&
    (upper.includes('RETIRO') || upper.includes('SOLICITADO:'))
  ) {
    return locale === 'en'
      ? {
          title: 'Withdrawal amount exceeds available USDC balance',
          detail:
            'Enter an amount less than or equal to your available account balance before requesting authorization.',
        }
      : {
          title: 'El monto solicitado supera tu saldo USDC disponible',
          detail:
            'Ingresa un monto menor o igual al saldo disponible en tu cuenta antes de solicitar la firma.',
        };
  }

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
    codeUpper === 'MILESTONE_NOT_ELIGIBLE_FOR_EXTENSION' ||
    codeUpper === 'AGREEMENT_NOT_ACCEPTED_YET' ||
    codeUpper === 'AGREEMENT_ALREADY_CLOSED' ||
    codeUpper === 'AGREEMENT_IN_DISPUTE'
  ) {
    return locale === 'en'
      ? {
          title: 'Deadline extension is no longer available for this milestone',
          detail:
            'Extensions can only be requested while a milestone is still pending delivery on an active, bilaterally accepted agreement.',
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'La prórroga de plazo ya no aplica para este hito',
          detail:
            'Solo es posible solicitar o aprobar prórrogas en hitos pendientes de entrega dentro de un acuerdo activo aceptado por ambas partes.',
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        };
  }

  if (codeUpper === 'CHECKIN_ALREADY_COMPLETED_OR_CLOSED') {
    return locale === 'en'
      ? {
          title: 'On-site Check-in was already completed',
          detail:
            'The venue PIN and QR code are no longer needed because the check-in milestone has already been recorded.',
        }
      : {
          title: 'El Check-in presencial ya fue completado',
          detail:
            'El PIN y código QR de recinto ya no son necesarios porque el hito de llegada ya quedó registrado.',
        };
  }

  if (
    codeUpper === 'WALLET_NOT_FOUND_ONCHAIN' ||
    codeUpper === 'WALLET_NOT_FOUND' ||
    upper.includes('NOT FOUND ON-CHAIN FOR CREDENTIAL')
  ) {
    return locale === 'en'
      ? {
          title: 'Passkey account not yet activated on this device',
          detail:
            'This Passkey was created in deferred mode on another browser or device before its first on-chain operation. Open TRAMA on the device where you created it, or select an active Passkey.',
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'Cuenta Passkey aún no activada en la red desde este dispositivo',
          detail:
            'Esta Passkey se creó en modo diferido en otro navegador o dispositivo antes de su primera operación on-chain. Abre TRAMA en el navegador donde la creaste o selecciona una Passkey activa.',
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        };
  }

  if (
    codeUpper === 'WALLET_PROVENANCE_UNVERIFIED' ||
    codeUpper === 'WALLET_OWNERSHIP_UNVERIFIED' ||
    codeUpper === 'CREDENTIAL_NOT_FOUND'
  ) {
    return locale === 'en'
      ? {
          title: 'Could not verify Passkey account state',
          detail:
            'Soroban RPC is still synchronizing or a different Passkey was selected. Click "Sign in with existing Passkey" again and choose the Passkey linked to your TRAMA account.',
          canSafeRetry: true,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'No se pudo verificar la procedencia de la Passkey seleccionada',
          detail:
            'Soroban RPC aún está sincronizando o seleccionaste una Passkey distinta. Pulsa nuevamente "Ingresar con Passkey existente" y elige la Passkey vinculada a tu cuenta TRAMA.',
          canSafeRetry: true,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        };
  }

  if (
    codeUpper === 'OZ_RELAYER_REJECTED' ||
    upper.includes('ERROR(AUTH, INVALIDINPUT)') ||
    upper.includes('SIGNED AUTH ENTRY VALIDATION FAILED')
  ) {
    return locale === 'en'
      ? {
          title: 'Passkey authorization expired before network confirmation',
          detail: fundsSafeVerified
            ? 'The authorization window expired before Stellar Testnet processed it. Your funds are safe — click Try again to generate a fresh authorization.'
            : 'The authorization window expired before confirmation. Click Try again so TRAMA reconciles the agreement state and generates a fresh authorization.',
          canSafeRetry: true,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'La autorización de seguridad expiró antes de confirmarse en la red',
          detail: fundsSafeVerified
            ? 'La ventana temporal de la firma expiró antes de procesarse en Stellar Testnet. Tus fondos están seguros — pulsa Reintentar para generar una autorización fresca.'
            : 'La ventana temporal de la firma expiró antes de confirmarse. Pulsa Reintentar para que TRAMA reconcilie el acuerdo y genere una autorización fresca.',
          canSafeRetry: true,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        };
  }

  if (
    codeUpper === 'INVALID_RECOVERY_BUNDLE_CODE' ||
    upper.includes('INVALID_RECOVERY_BUNDLE_CODE') ||
    upper.includes('CÓDIGO DE ASOCIACIÓN DE RESPALDO')
  ) {
    return locale === 'en'
      ? {
          title: 'Invalid backup Passkey recovery code',
          detail:
            'Verify that you copied the complete backup association code generated from your primary device and try again.',
        }
      : {
          title: 'Código de respaldo Passkey no válido',
          detail:
            'Verifica que copiaste completo el código de asociación generado desde tu dispositivo principal e inténtalo nuevamente.',
        };
  }

  if (
    codeUpper === 'INVALID_BASE64URL_ENCODING' ||
    upper.includes('INVALID_BASE64URL_ENCODING') ||
    upper.includes("FAILED TO EXECUTE 'ATOB'") ||
    upper.includes('NOT CORRECTLY ENCODED')
  ) {
    return locale === 'en'
      ? {
          title: 'Invalid Passkey verification payload',
          detail:
            'The security credential or verification code could not be decoded. Retry the Passkey confirmation on your device.',
          canSafeRetry: true,
        }
      : {
          title: 'Formato inválido en los datos de verificación Passkey',
          detail:
            'No se pudo decodificar la credencial o el código de verificación recibido. Vuelve a confirmar la acción con tu Passkey.',
          canSafeRetry: true,
        };
  }

  if (
    codeUpper === 'WEBAUTHN_CHALLENGE_MISMATCH' ||
    codeUpper === 'INVALID_WEBAUTHN_P256_SIGNATURE' ||
    codeUpper === 'CHALLENGE_EXPIRED' ||
    codeUpper === 'INVALID_CHALLENGE_MAC' ||
    upper.includes('WEBAUTHN_CHALLENGE_MISMATCH') ||
    upper.includes('CHALLENGE_EXPIRED') ||
    upper.includes('DESAFÍO DE VERIFICACIÓN EXPIRÓ')
  ) {
    return locale === 'en'
      ? {
          title: 'Passkey security challenge expired or did not match',
          detail:
            'No changes were made. Click the action button again to request a fresh Passkey confirmation on your device.',
          canSafeRetry: true,
        }
      : {
          title: 'La solicitud de confirmación con Passkey expiró o no coincide',
          detail:
            'No se realizó ningún cambio. Pulsa nuevamente el botón para solicitar una confirmación fresca en tu dispositivo.',
          canSafeRetry: true,
        };
  }

  if (
    codeUpper === 'WEBAUTHN_RPID_MISMATCH' ||
    codeUpper === 'WEBAUTHN_ORIGIN_MISMATCH' ||
    upper.includes('WEBAUTHN_RPID_MISMATCH') ||
    upper.includes('WEBAUTHN_ORIGIN_MISMATCH')
  ) {
    return locale === 'en'
      ? {
          title: 'Passkey domain does not match this site',
          detail:
            'Make sure you are accessing TRAMA from its official domain (trama-full-orbit.vercel.app) using a Passkey created on the same domain.',
        }
      : {
          title: 'El dominio de la Passkey no coincide con este sitio',
          detail:
            'Asegúrate de abrir TRAMA desde su dirección oficial (trama-full-orbit.vercel.app) y usar una Passkey creada en ese mismo dominio.',
        };
  }

  if (
    codeUpper === 'WEBAUTHN_USER_VERIFICATION_REQUIRED' ||
    upper.includes('WEBAUTHN_USER_VERIFICATION_REQUIRED')
  ) {
    return locale === 'en'
      ? {
          title: 'Biometric or device PIN verification required',
          detail:
            'Confirm the prompt using your device fingerprint, Face ID, or screen-lock PIN to authorize this action.',
          canSafeRetry: true,
        }
      : {
          title: 'Se requiere huella, Face ID o PIN del dispositivo',
          detail:
            'Confirma el aviso en pantalla usando tu huella, Face ID o PIN de bloqueo del dispositivo para autorizar esta acción.',
          canSafeRetry: true,
        };
  }

  if (
    codeUpper === 'WEBAUTHN_SIGNER_NOT_AUTHORIZED_ONCHAIN' ||
    codeUpper === 'SMART_ACCOUNT_NOT_DEPLOYED' ||
    codeUpper === 'SMART_ACCOUNT_LAZY_DEPLOY_PAYLOAD_REQUIRED' ||
    upper.includes('WEBAUTHN_SIGNER_NOT_AUTHORIZED_ONCHAIN') ||
    upper.includes('SMART_ACCOUNT_LAZY_DEPLOY_PAYLOAD_REQUIRED')
  ) {
    return locale === 'en'
      ? {
          title: 'Selected Passkey does not match the active account',
          detail:
            'Reconnect your Passkey account from the top bar so TRAMA uses the credential linked to this agreement role, then try again.',
        }
      : {
          title: 'La Passkey seleccionada no corresponde a la cuenta activa',
          detail:
            'Vuelve a conectar tu cuenta Passkey desde la barra superior para sincronizar la credencial asociada a este rol e inténtalo nuevamente.',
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
          detail: fundsSafeVerified
            ? 'TRAMA paused new sponsored operations briefly to protect active escrows. Your funds are safe, and you can try again in a moment.'
            : 'TRAMA paused new sponsored operations briefly to protect active escrows. Funded agreements remain protected and can settle normally; wait a moment before retrying.',
          canSafeRetry: meta?.retryable !== false,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'Protección temporal de patrocinio activa',
          detail: fundsSafeVerified
            ? 'TRAMA pausó momentáneamente nuevas solicitudes para proteger los acuerdos activos. Tus fondos están seguros y puedes volver a intentarlo en unos segundos.'
            : 'TRAMA pausó momentáneamente nuevas solicitudes para proteger los acuerdos activos. Los acuerdos financiados siguen resguardados; espera unos segundos y reintenta.',
          canSafeRetry: meta?.retryable !== false,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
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
    upper.includes('TIMEOUT') ||
    upper.includes('502') ||
    upper.includes('503') ||
    upper.includes('504')
  ) {
    return locale === 'en'
      ? {
          title: 'Temporary network delay contacting Stellar Testnet',
          detail: fundsSafeVerified
            ? 'A temporary network delay occurred before sending any transaction. Your funds are safe, and you can try again.'
            : 'Check your connection and retry safely — TRAMA will reconcile the current agreement state first so no operation is duplicated.',
          canSafeRetry: true,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        }
      : {
          title: 'Demora temporal de conexión con Stellar Testnet',
          detail: fundsSafeVerified
            ? 'Ocurrió una demora temporal de red antes de enviar la operación. Tus fondos están seguros y puedes volver a intentarlo.'
            : 'Revisa tu conexión y pulsa Reintentar — TRAMA verificará primero el estado actual del acuerdo para no duplicar ninguna operación.',
          canSafeRetry: true,
          diagnosticRef: diagRef,
          technicalDetail: techDetail,
        };
  }

  return locale === 'en'
    ? {
        title: 'We could not complete that step',
        detail:
          rawMsg ||
          'Please verify your active role and account connection, then try again.',
        canSafeRetry: Boolean(meta?.retryable),
        diagnosticRef: diagRef,
        technicalDetail: techDetail,
      }
    : {
        title: 'No pudimos completar este paso',
        detail:
          rawMsg ||
          'Verifica tu sesión activa y los datos ingresados e inténtalo nuevamente.',
        canSafeRetry: Boolean(meta?.retryable),
        diagnosticRef: diagRef,
        technicalDetail: techDetail,
      };
}

interface I18nContextValue {
  locale: TramaLocale;
  setLocale: (next: TramaLocale) => void;
  currency: ReferenceCurrencyCode;
  setCurrency: (next: ReferenceCurrencyCode) => void;
  viewMode: TramaViewMode;
  isAdvancedView: boolean;
  setViewMode: (next: TramaViewMode) => void;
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
  const [viewMode, setViewModeState] = useState<TramaViewMode>('simple');
  const [fxSnapshot, setFxSnapshot] = useState<MultiCurrencyFxSnapshot | null>(
    null
  );
  const [configuredPlatformFeeBps, setConfiguredPlatformFeeBps] =
    useState<number>(0);

  // Restore saved locale, currency & progressive disclosure viewMode (`?view=advanced` overrides)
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

    const syncViewFromLocation = () => {
      const savedView = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      const resolved = resolveInitialViewMode(
        window.location.search,
        savedView
      );
      setViewModeState(resolved);
      const urlParam = new URLSearchParams(window.location.search).get('view');
      if (urlParam === 'advanced' || urlParam === 'audit' || urlParam === 'simple') {
        window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, resolved);
      }
    };
    syncViewFromLocation();
    window.addEventListener('popstate', syncViewFromLocation);
    return () => {
      window.removeEventListener('popstate', syncViewFromLocation);
    };
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.title =
        locale === 'en'
          ? 'TRAMA — Trust in Every Milestone | Protected Milestone Payments'
          : 'TRAMA — Trust in Every Milestone | Acuerdos y Pagos Protegidos';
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

  const setViewMode = useCallback((next: TramaViewMode) => {
    setViewModeState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
      try {
        const url = new URL(window.location.href);
        if (next === 'advanced') {
          url.searchParams.set('view', 'advanced');
        } else {
          url.searchParams.delete('view');
        }
        window.history.replaceState(
          window.history.state,
          '',
          `${url.pathname}${url.search}${url.hash}`
        );
      } catch {
        // Ignore history errors in restricted test sandboxes
      }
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
  const isAdvancedView = viewMode === 'advanced';

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      currency,
      setCurrency,
      viewMode,
      isAdvancedView,
      setViewMode,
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
      isAdvancedView,
      locale,
      setCurrency,
      setLocale,
      setViewMode,
      t,
      viewMode,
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
