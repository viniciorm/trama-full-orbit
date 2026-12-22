import crypto from 'node:crypto';
import { DomainRuleError } from '@/core/domain/state-machine';

export function verifyDiagnosticsAuthorization(
  headers: Pick<Headers, 'get'>,
  configuredToken = process.env.TRAMA_DIAGNOSTICS_TOKEN?.trim() || ''
): void {
  if (!configuredToken || configuredToken.length < 16) {
    throw new DomainRuleError(
      'DIAGNOSTICS_DISABLED',
      'El endpoint interno de diagnóstico económico está protegido y requiere configurar TRAMA_DIAGNOSTICS_TOKEN en el servidor.',
      401
    );
  }

  const bearerHeader = headers.get('authorization')?.trim() || '';
  const bearerToken = bearerHeader.toLowerCase().startsWith('bearer ')
    ? bearerHeader.slice(7).trim()
    : '';
  const customHeaderToken =
    headers.get('x-trama-diagnostics-token')?.trim() || '';
  const provided = bearerToken || customHeaderToken;

  if (!provided) {
    throw new DomainRuleError(
      'DIAGNOSTICS_AUTH_REQUIRED',
      'Autorización requerida para consultar métricas internas de tesorería.',
      401
    );
  }

  const expectedBuf = Buffer.from(configuredToken, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    throw new DomainRuleError(
      'DIAGNOSTICS_AUTH_INVALID',
      'Credencial de diagnóstico económico inválida.',
      401
    );
  }
}
