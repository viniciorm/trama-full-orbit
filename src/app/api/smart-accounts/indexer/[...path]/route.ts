import { NextRequest, NextResponse } from 'next/server';
import {
  MERCURY_TESTNET_INDEXER_BASE,
  lookupVerifiedSchema2ByCredentialHex,
} from '@/adapters/stellar/smart-account-registry';
import { handleApiError } from '@/lib/api-error';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path } = await context.params;
    const joined = (path || []).join('/');

    // Primary WebAuthn credential reverse lookup (`/api/lookup/<credHex>`)
    if (
      path.length === 3 &&
      path[0] === 'api' &&
      path[1] === 'lookup' &&
      path[2]
    ) {
      const schema2 = await lookupVerifiedSchema2ByCredentialHex(path[2]);
      return NextResponse.json(schema2);
    }

    // Health check
    if (path.length === 0 || joined === '') {
      return NextResponse.json({ status: 'ok' });
    }

    // Proxy other non-authoritative read-only endpoints (`api/contract/<C...>`, `api/stats`) to Mercury
    const upstream = await fetch(`${MERCURY_TESTNET_INDEXER_BASE}/${joined}`, {
      headers: { Accept: 'application/json' },
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
