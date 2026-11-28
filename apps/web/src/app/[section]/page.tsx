import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SECTION_SLUGS } from '@/lib/sections';

export default async function SectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section } = await params;
  const query = await searchParams;
  if (!SECTION_SLUGS.includes(section)) notFound();
  const search = typeof query.q === 'string' ? query.q : '';
  const segment = typeof query.segment === 'string' ? query.segment : '';
  return <AppShell section={section} initialSearch={search} initialSegment={segment} />;
}
