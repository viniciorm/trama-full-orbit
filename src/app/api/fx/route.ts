import { NextResponse } from 'next/server';
import { reflectorFxAdapter } from '@/adapters/fx/reflector-sep40-adapter';
import { rampPortAdapter } from '@/adapters/ramp/gaian-evaluation-adapter';

export async function GET() {
  const [fxReference, rampCapabilities] = await Promise.all([
    reflectorFxAdapter.getUsdToClpReference(),
    rampPortAdapter.getCapabilities(),
  ]);

  return NextResponse.json({
    fxReference,
    rampCapabilities,
  });
}
