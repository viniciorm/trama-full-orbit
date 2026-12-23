import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { DomainRuleError } from '@/core/domain/state-machine';
import { RateLimitError } from '@/lib/rate-limit';

export function handleApiError(error: unknown) {
  if (error instanceof RateLimitError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        },
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(error.retryAfterSeconds),
        },
      }
    );
  }

  if (error instanceof DomainRuleError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      { status: error.httpStatus }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Revisa los campos ingresados en el formulario.',
          issues: error.issues,
        },
      },
      { status: 400 }
    );
  }

  console.error(
    '[TRAMA Internal API Error]',
    error instanceof Error ? error.name : 'UnknownError'
  );

  return NextResponse.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Error interno al procesar la operación. Intenta nuevamente.',
      },
    },
    { status: 500 }
  );
}
