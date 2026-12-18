import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { DomainRuleError } from '@/core/domain/state-machine';

export function handleApiError(error: unknown) {
  if (error instanceof DomainRuleError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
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

  const message =
    error instanceof Error
      ? error.message
      : 'Error inesperado al procesar la operación.';

  return NextResponse.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message,
      },
    },
    { status: 500 }
  );
}
