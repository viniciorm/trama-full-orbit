import { DomainRuleError } from './state-machine';

export const CANONICAL_FULL_ORBIT_ORIGIN =
  'https://trama-full-orbit.vercel.app';

const FICTIONAL_PLACEHOLDER_EXACT_HOSTS = new Set([
  'entrega.trama.app',
  'galeria.trama.cl',
  'gallery.trama.app',
  'demo.trama.app',
  'example.com',
  'www.example.com',
  'example.org',
  'www.example.org',
  'example.net',
  'www.example.net',
]);

export type DeliverableUrlKind =
  | 'none'
  | 'fictional_placeholder'
  | 'guided_demo_sample'
  | 'external_https';

export interface DeliverableUrlClassification {
  kind: DeliverableUrlKind;
  rawUrl: string | null;
  isClickableFunctionalLink: boolean;
  isSimulatedDemoSample: boolean;
  fallbackGuidedDemoPreviewPath: string | null;
}

export function resolveCanonicalAppOrigin(explicitOrigin?: string | null): string {
  const candidate =
    explicitOrigin?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    CANONICAL_FULL_ORBIT_ORIGIN;
  return candidate.replace(/\/+$/, '');
}

export function buildGuidedDemoDeliverablePath(
  slug: string,
  milestoneNumber: number
): string {
  return `/acuerdos/${encodeURIComponent(slug)}/demo-entregable/${milestoneNumber}`;
}

export function buildGuidedDemoDeliverableUrl(params: {
  slug: string;
  milestoneNumber: number;
  appOrigin?: string | null;
}): string {
  const origin = resolveCanonicalAppOrigin(params.appOrigin);
  return `${origin}${buildGuidedDemoDeliverablePath(
    params.slug,
    params.milestoneNumber
  )}`;
}

export function isFictionalPlaceholderDeliverableUrl(
  rawUrl?: string | null
): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  if (FICTIONAL_PLACEHOLDER_EXACT_HOSTS.has(host)) {
    return true;
  }
  if (
    host.endsWith('.trama.example') ||
    host.endsWith('.invalid') ||
    host.endsWith('.example')
  ) {
    return true;
  }
  return false;
}

export function isGuidedDemoSampleDeliverableUrl(
  rawUrl?: string | null
): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  const trimmed = rawUrl.trim();
  const pathPattern = /^\/acuerdos\/[^/]+\/demo-entregable\/\d+\/?$/;
  if (trimmed.startsWith('/')) {
    return pathPattern.test(trimmed.split('?')[0].split('#')[0]);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (!pathPattern.test(parsed.pathname)) {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  const configuredHost = (() => {
    try {
      return new URL(resolveCanonicalAppOrigin()).hostname.toLowerCase();
    } catch {
      return 'trama-full-orbit.vercel.app';
    }
  })();

  return (
    host === 'trama-full-orbit.vercel.app' ||
    host === configuredHost ||
    (host.startsWith('trama-full-orbit-') && host.endsWith('.vercel.app')) ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

export function classifyDeliverableUrl(
  rawUrl?: string | null,
  options?: {
    slug?: string;
    milestoneNumber?: number;
    isGuidedDemoOrShowcase?: boolean;
  }
): DeliverableUrlClassification {
  const trimmed = rawUrl?.trim() || '';
  if (!trimmed) {
    return {
      kind: 'none',
      rawUrl: null,
      isClickableFunctionalLink: false,
      isSimulatedDemoSample: false,
      fallbackGuidedDemoPreviewPath: null,
    };
  }

  if (isFictionalPlaceholderDeliverableUrl(trimmed)) {
    const canShowFallbackPreview =
      Boolean(options?.isGuidedDemoOrShowcase) &&
      Boolean(options?.slug) &&
      typeof options?.milestoneNumber === 'number';
    return {
      kind: 'fictional_placeholder',
      rawUrl: trimmed,
      isClickableFunctionalLink: false,
      isSimulatedDemoSample: false,
      fallbackGuidedDemoPreviewPath: canShowFallbackPreview
        ? buildGuidedDemoDeliverablePath(
            options!.slug!,
            options!.milestoneNumber!
          )
        : null,
    };
  }

  if (isGuidedDemoSampleDeliverableUrl(trimmed)) {
    return {
      kind: 'guided_demo_sample',
      rawUrl: trimmed,
      isClickableFunctionalLink: true,
      isSimulatedDemoSample: true,
      fallbackGuidedDemoPreviewPath: null,
    };
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(trimmed);
  } catch {
    parsed = null;
  }

  const isLocalHttp =
    parsed?.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  const isValidHttps = parsed?.protocol === 'https:' || isLocalHttp;

  if (!parsed || !isValidHttps) {
    return {
      kind: 'fictional_placeholder',
      rawUrl: trimmed,
      isClickableFunctionalLink: false,
      isSimulatedDemoSample: false,
      fallbackGuidedDemoPreviewPath: null,
    };
  }

  return {
    kind: 'external_https',
    rawUrl: parsed.toString(),
    isClickableFunctionalLink: true,
    isSimulatedDemoSample: false,
    fallbackGuidedDemoPreviewPath: null,
  };
}

export function validateSubmittedDeliverableUrl(
  rawUrl: string,
  options: {
    isGuidedDemo: boolean;
    allowLocalhostHttp?: boolean;
  }
): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new DomainRuleError(
      'DELIVERY_URL_REQUIRED',
      'Ingresa una URL HTTPS real del entregable antes de sellar la evidencia.',
      400
    );
  }
  if (trimmed.length > 1024) {
    throw new DomainRuleError(
      'DELIVERY_URL_TOO_LONG',
      'La URL del entregable supera el límite máximo permitido (1024 caracteres).',
      400
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DomainRuleError(
      'INVALID_DELIVERY_URL',
      'Ingresa una URL HTTPS válida para el entregable (ej. https://...).',
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw new DomainRuleError(
      'DELIVERY_URL_CREDENTIALS_FORBIDDEN',
      'Por seguridad, no incluyas usuario ni contraseña dentro de la URL del entregable.',
      400
    );
  }

  const isLocalDevHttp =
    Boolean(options.allowLocalhostHttp) &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');

  if (parsed.protocol !== 'https:' && !isLocalDevHttp) {
    throw new DomainRuleError(
      'DELIVERY_URL_HTTPS_REQUIRED',
      'El enlace de entrega debe utilizar HTTPS seguro (https://...).',
      400
    );
  }

  if (!parsed.hostname.includes('.') && !isLocalDevHttp) {
    throw new DomainRuleError(
      'INVALID_DELIVERY_URL_HOST',
      'Ingresa un dominio HTTPS válido donde se encuentre alojado el entregable.',
      400
    );
  }

  if (isFictionalPlaceholderDeliverableUrl(trimmed)) {
    throw new DomainRuleError(
      'FICTIONAL_DELIVERY_URL_FORBIDDEN',
      'El enlace ingresado corresponde a un dominio ficticio no existente. Ingresa una URL HTTPS real donde esté disponible el entregable.',
      400
    );
  }

  if (!options.isGuidedDemo && isGuidedDemoSampleDeliverableUrl(trimmed)) {
    throw new DomainRuleError(
      'DEMO_SAMPLE_URL_FORBIDDEN_IN_REAL_AGREEMENT',
      'Los entregables demostrativos de ejemplo son exclusivos de la Demo Guiada. En un acuerdo real debes ingresar la URL HTTPS efectiva de tu entrega.',
      400
    );
  }

  return trimmed;
}
