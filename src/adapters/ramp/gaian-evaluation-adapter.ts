import type {
  RampPort,
  RampProviderCapabilities,
} from '@/core/ports/ramp-port';

const DEFAULT_GAIAN_SANDBOX = 'https://sandbox.gaian.network';

export class GaianEvaluationRampAdapter implements RampPort {
  private readonly baseUrl: string;

  constructor(baseUrl = process.env.GAIAN_API_BASE_URL || DEFAULT_GAIAN_SANDBOX) {
    this.baseUrl = baseUrl;
  }

  async getCapabilities(): Promise<RampProviderCapabilities> {
    let sandboxHealthy = false;
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) {
        const body = (await res.json()) as { data?: { status?: string } };
        sandboxHealthy = body.data?.status === 'healthy';
      }
    } catch {
      sandboxHealthy = false;
    }

    return {
      providerName: 'Gaian Network Sandbox (Evaluación RampPort)',
      supportedCorridors: ['VND (VietQR)', 'THB (PromptPay)', 'PHP (GCash)'],
      chileClpSupported: false,
      sandboxHealthy,
      requiresTenantCredentials: true,
      notes:
        'Sandbox operativo para flujos QR internacionales en el Sudeste Asiático mediante conciliación por MEMO_TEXT en Stellar Horizon y credenciales HMAC de tenant. Sin soporte bancario chileno (CLP) confirmado; RampPort permanece desacoplado para integrar anchors Stellar SEP-24 locales en etapas posteriores.',
    };
  }
}

export const rampPortAdapter = new GaianEvaluationRampAdapter();
