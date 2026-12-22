import { StrKey } from '@stellar/stellar-sdk';
import { DomainRuleError } from '@/core/domain/state-machine';
import type {
  RampAddressCompatibility,
  RampDirection,
  RampIndicativeQuote,
  RampPort,
  RampProviderCapabilities,
  RampQuoteRequest,
} from '@/core/ports/ramp-port';

const DEFAULT_KOYWE_CRYPTO_BASE_URL = 'https://api.koywe.com/rest';
const KOYWE_USDC_STELLAR_SYMBOL = 'USDC Stellar';

export type KoyweOrderLifecycleState =
  | 'WAITING'
  | 'PENDING'
  | 'EXECUTING'
  | 'IN_PROGRESS'
  | 'INVALID_WITHDRAWALS_DETAILS'
  | 'REJECTED'
  | 'DELIVERED';

export const KOYWE_SUPPORTED_LATAM_CORRIDORS: Record<
  RampQuoteRequest['fiatCurrency'],
  { minFiat: number; maxFiat: number; methods: string[] }
> = {
  CLP: { minFiat: 1_000, maxFiat: 8_500_000, methods: ['KHIPU', 'WIRECL'] },
  MXN: { minFiat: 500, maxFiat: 500_000, methods: ['WIREMX (SPEI)'] },
  COP: { minFiat: 50_000, maxFiat: 41_000_000, methods: ['PSE', 'BREB'] },
  PEN: { minFiat: 100, maxFiat: 30_000, methods: ['WIREPE', 'QRI_PE'] },
  ARS: { minFiat: 1_000, maxFiat: 8_500_000, methods: ['WIREAR (CVU/Alias)'] },
  BRL: { minFiat: 250, maxFiat: 45_000, methods: ['PIX'] },
};

function hasServerKoywePartnerCredentials(): boolean {
  const clientId = process.env.KOYWE_CLIENT_ID?.trim() || '';
  const secret = process.env.KOYWE_CLIENT_SECRET?.trim() || '';
  return Boolean(clientId && secret && !clientId.includes('your_'));
}

/**
 * Koywe Crypto API (`docs-crypto.koywe.com`) adapter behind `RampPort`.
 *
 * Architectural boundaries enforced:
 * 1. Uses Koywe Crypto API (`symbol: "USDC Stellar"`), NOT Koywe Platform K3
 *    (whose 8-network enum does not include Stellar).
 * 2. Clearly separates non-executable market quotes (`executable: false`, read-only)
 *    from executable partner orders (`KOYWE_CLIENT_ID` + `KOYWE_CLIENT_SECRET` server-only),
 *    and NEVER presents simulated bank transfers as live operations.
 * 3. Preserves strict separation between TRAMA Stellar Testnet `USDC` (zero monetary value),
 *    Koywe Sandbox (`< 50 USD` Khipu testing limit), and Mainnet funds.
 */
export class KoyweRampAdapter implements RampPort {
  constructor(
    private readonly baseUrl: string = process.env.KOYWE_CRYPTO_API_BASE_URL?.trim() ||
      DEFAULT_KOYWE_CRYPTO_BASE_URL,
    private readonly fetchFn: typeof fetch = fetch
  ) {}

  isPartnerSandboxConfigured(): boolean {
    return hasServerKoywePartnerCredentials();
  }

  async getCapabilities(): Promise<RampProviderCapabilities> {
    const credentialsConfigured = this.isPartnerSandboxConfigured();
    let apiReachable = false;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      const res = await this.fetchFn(
        `${this.baseUrl}/token-currencies/${encodeURIComponent(KOYWE_USDC_STELLAR_SYMBOL)}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      apiReachable = res.ok;
    } catch {
      apiReachable = false;
    }

    return {
      providerName: 'Koywe Crypto API (Prioritario Chile & LatAm)',
      supportedCorridors: [
        'CLP <-> USDC Stellar (Khipu, Transferencia WIRECL · 1.000 a 8.500.000 CLP)',
        'MXN <-> USDC Stellar (SPEI · 500 a 500.000 MXN)',
        'COP <-> USDC Stellar (PSE / Bre-B · 50.000 a 41.000.000 COP)',
        'PEN <-> USDC Stellar (Transferencia / QR · 100 a 30.000 PEN)',
        'ARS <-> USDC Stellar (CVU / Alias · 1.000 a 8.500.000 ARS)',
        'BRL <-> USDC Stellar (PIX · 250 a 45.000 BRL)',
      ],
      chileClpSupported: true,
      sandboxHealthy: apiReachable,
      requiresTenantCredentials: true,
      environmentMode: credentialsConfigured
        ? 'provider_sandbox'
        : 'testnet_only_no_fiat_execution',
      supportedPaymentMethods: Object.fromEntries(
        Object.entries(KOYWE_SUPPORTED_LATAM_CORRIDORS).map(([k, v]) => [
          k,
          v.methods,
        ])
      ),
      notes: credentialsConfigured
        ? 'Credenciales de servidor Koywe Sandbox configuradas. Entorno Sandbox (< 50 USD en Khipu de prueba) aislado de fondos reales.'
        : 'Cotización pública Koywe Crypto API verificada para USDC Stellar <-> CLP. Creación de órdenes ejecutables pendiente de credenciales Sandbox de partner (KOYWE_CLIENT_ID / KOYWE_CLIENT_SECRET); en Stellar Testnet TRAMA opera exclusivamente con USDC de prueba sin valor monetario real.',
    };
  }

  async getIndicativeQuote(
    request: RampQuoteRequest
  ): Promise<RampIndicativeQuote> {
    const corridor = KOYWE_SUPPORTED_LATAM_CORRIDORS[request.fiatCurrency];
    if (!corridor) {
      throw new DomainRuleError(
        'KOYWE_CORRIDOR_UNSUPPORTED',
        `Moneda fiduciaria no habilitada en Koywe Crypto API para USDC Stellar: ${request.fiatCurrency}.`,
        400
      );
    }

    if (!Number.isFinite(request.amountIn) || request.amountIn <= 0) {
      throw new DomainRuleError(
        'KOYWE_INVALID_QUOTE_AMOUNT',
        'El monto a cotizar debe ser mayor que cero.',
        400
      );
    }

    if (
      request.direction === 'onramp' &&
      (request.amountIn < corridor.minFiat || request.amountIn > corridor.maxFiat)
    ) {
      throw new DomainRuleError(
        'KOYWE_AMOUNT_OUT_OF_LIMITS',
        `Para ${request.fiatCurrency} -> USDC Stellar, el monto debe estar entre ${corridor.minFiat} y ${corridor.maxFiat} ${request.fiatCurrency}.`,
        400
      );
    }

    const symbolIn =
      request.direction === 'onramp'
        ? request.fiatCurrency
        : KOYWE_USDC_STELLAR_SYMBOL;
    const symbolOut =
      request.direction === 'onramp'
        ? KOYWE_USDC_STELLAR_SYMBOL
        : request.fiatCurrency;

    const res = await this.fetchFn(`${this.baseUrl}/quotes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amountIn: request.amountIn,
        symbolIn,
        symbolOut,
        executable: false,
      }),
    });

    if (!res.ok) {
      throw new DomainRuleError(
        'KOYWE_QUOTE_API_ERROR',
        `Koywe Crypto API no pudo generar la cotización indicativa (HTTP ${res.status}).`,
        502
      );
    }

    const data = (await res.json()) as {
      amountIn?: number;
      amountOut?: number;
      exchangeRate?: number;
      koyweFee?: number;
      networkFee?: number;
    };

    if (
      typeof data.amountOut !== 'number' ||
      typeof data.exchangeRate !== 'number'
    ) {
      throw new DomainRuleError(
        'KOYWE_INVALID_QUOTE_RESPONSE',
        'Respuesta de cotización Koywe incompleta.',
        502
      );
    }

    return {
      providerName: 'Koywe Crypto API',
      direction: request.direction,
      symbolIn,
      symbolOut,
      amountIn: Number(data.amountIn ?? request.amountIn),
      amountOut: data.amountOut,
      exchangeRate: data.exchangeRate,
      providerFee: Number(data.koyweFee ?? 0),
      providerFeeCurrency:
        request.direction === 'onramp' ? request.fiatCurrency : 'USDC',
      networkFee: Number(data.networkFee ?? 0),
      executable: false,
      quoteValiditySeconds: null,
      environmentBoundaryNotice:
        'Cotización indicativa de Koywe Crypto API (no ejecutable). No constituye garantía bancaria; las órdenes ejecutables duran 5 minutos y requieren autenticación KYC/partner. En Stellar Testnet los acuerdos utilizan USDC de prueba sin valor real.',
      quotedAtIso: new Date().toISOString(),
    };
  }

  checkStellarAddressCompatibility(
    address: string,
    direction: RampDirection
  ): RampAddressCompatibility {
    const trimmed = address.trim();
    if (StrKey.isValidEd25519PublicKey(trimmed)) {
      return {
        address: trimmed,
        addressKind: 'classic_g',
        direction,
        directlySupported: true,
        requiresClassicTrustline: true,
        memoRequirement: 'classic_memo_supported',
        notes:
          direction === 'onramp'
            ? 'Cuenta clásica Stellar G... compatible directamente como destinationAddress en Koywe (requiere trustline USDC activa).'
            : 'Cuenta clásica Stellar G... puede enviar USDC con MEMO_ID o MEMO_TEXT al depósito de off-ramp de Koywe.',
      };
    }

    if (StrKey.isValidMed25519PublicKey(trimmed)) {
      return {
        address: trimmed,
        addressKind: 'muxed_m',
        direction,
        directlySupported: direction === 'offramp',
        requiresClassicTrustline: true,
        memoRequirement: 'muxed_cap0067_id_only',
        notes:
          'Dirección multiplexada M... (CAP-0027 / CAP-0067): codifica G... + ID numérico de 64 bits para conciliación de cuentas ómnibus.',
      };
    }

    if (StrKey.isValidContract(trimmed)) {
      return {
        address: trimmed,
        addressKind: 'smart_c',
        direction,
        directlySupported: false,
        requiresClassicTrustline: false,
        memoRequirement: 'muxed_cap0067_id_only',
        notes:
          direction === 'onramp'
            ? 'Las Smart Accounts C... reciben USDC vía SAC SEP-41 sin trustline clásica, pero la compatibilidad directa de Koywe On-Ramp hacia direcciones C... está pendiente de confirmación oficial de Sandbox (Koywe valida tradicionalmente cuentas G... en Horizon).'
            : 'En Off-Ramp desde Smart Account C..., SAC transfer (CAP-0067) no admite MEMO_TEXT externo; solo soporta destinos M... (MEMO_ID de 64 bits) si el custodio de Koywe indexa to_muxed_id en eventos SAC. Requiere verificación en Koywe Sandbox antes de habilitar retiro directo desde C....',
      };
    }

    return {
      address: trimmed,
      addressKind: 'invalid',
      direction,
      directlySupported: false,
      requiresClassicTrustline: false,
      memoRequirement: 'none',
      notes: 'Dirección Stellar no válida.',
    };
  }
}

export const koyweRampAdapter = new KoyweRampAdapter();
