import { NextRequest, NextResponse } from 'next/server';
import {
  cleanupExpiredOrResetSandboxSessions,
  signGuidedDemoTestnetTx,
  startOrResetGuidedDemoSession,
  type GuidedDemoRole,
} from '@/adapters/stellar/demo-sandbox-service';
import {
  SMART_BRIEF_TEMPLATE_IDS,
  type SmartBriefTemplateId,
} from '@/core/domain/smart-brief-templates';
import { DomainRuleError } from '@/core/domain/state-machine';
import { handleApiError } from '@/lib/api-error';
import { verifyDiagnosticsAuthorization } from '@/lib/diagnostics-auth';
import {
  assertMaxPayloadBytes,
  enforcePersistentRateLimit,
  extractClientIp,
} from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  try {
    const ip = extractClientIp(request);
    const rawBody = await request.text();
    assertMaxPayloadBytes(rawBody, 49_152);
    const body = JSON.parse(rawBody) as {
      action: 'start' | 'reset' | 'sign_testnet_tx' | 'reconcile_expired';
      initialRole?: GuidedDemoRole;
      templateId?: string;
      locale?: 'es' | 'en';
      previousSandboxSessionId?: string;
      previousSandboxToken?: string;
      sandboxSessionId?: string;
      sandboxToken?: string;
      role?: GuidedDemoRole;
      unsignedXdr?: string;
      maxFundedAutoSettlements?: number;
    };

    if (body.action === 'reconcile_expired') {
      verifyDiagnosticsAuthorization(request.headers);
      const maxBatch = Math.min(
        Math.max(Number(body.maxFundedAutoSettlements ?? 5), 1),
        15
      );
      const summary = await cleanupExpiredOrResetSandboxSessions({
        maxFundedAutoSettlements: maxBatch,
      });
      return NextResponse.json(summary);
    }

    if (body.action === 'start' || body.action === 'reset') {
      await enforcePersistentRateLimit({
        bucket: 'demo:sandbox-start',
        identifier: ip,
        maxRequests: 6,
        windowMs: 10 * 60_000,
        message:
          'Se alcanzó el límite temporal de creación de sesiones de demo guiada desde tu conexión. Espera unos minutos antes de reiniciar otra sesión.',
      });

      const initialRole: GuidedDemoRole =
        body.initialRole === 'provider'
          ? 'provider'
          : body.initialRole === 'arbitrator'
            ? 'arbitrator'
            : 'client';
      const templateId: SmartBriefTemplateId =
        body.templateId &&
        (SMART_BRIEF_TEMPLATE_IDS as readonly string[]).includes(body.templateId)
          ? (body.templateId as SmartBriefTemplateId)
          : 'event_photography';

      const created = await startOrResetGuidedDemoSession({
        initialRole,
        templateId,
        locale: body.locale === 'en' ? 'en' : 'es',
        clientIp: ip,
        previousSandboxSessionId: body.previousSandboxSessionId,
        previousSandboxToken: body.previousSandboxToken,
      });
      return NextResponse.json(created, { status: 201 });
    }

    if (body.action === 'sign_testnet_tx') {
      await enforcePersistentRateLimit({
        bucket: 'demo:sandbox-sign',
        identifier: ip,
        maxRequests: 40,
        windowMs: 60_000,
      });

      if (
        !body.sandboxSessionId ||
        !body.sandboxToken ||
        (body.role !== 'client' &&
          body.role !== 'provider' &&
          body.role !== 'arbitrator') ||
        !body.unsignedXdr
      ) {
        throw new DomainRuleError(
          'INVALID_SANDBOX_SIGN_REQUEST',
          'Faltan parámetros para autorizar la operación en el entorno aislado de demostración.',
          400
        );
      }

      const signed = await signGuidedDemoTestnetTx({
        sandboxSessionId: body.sandboxSessionId,
        sandboxToken: body.sandboxToken,
        role: body.role,
        unsignedXdr: body.unsignedXdr,
      });
      return NextResponse.json(signed);
    }

    throw new DomainRuleError(
      'UNKNOWN_SANDBOX_ACTION',
      'Operación de demostración no reconocida.',
      400
    );
  } catch (error) {
    return handleApiError(error);
  }
}
