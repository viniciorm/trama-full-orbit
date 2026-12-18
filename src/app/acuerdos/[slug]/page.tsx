import { AgreementWorkspace } from '@/components/agreement-workspace';

export const dynamic = 'force-dynamic';

export default async function AgreementDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <AgreementWorkspace slug={slug} />;
}
