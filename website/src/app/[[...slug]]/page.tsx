import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { allSlugParams, pageBody, pageMeta, slugFromParams } from '@/lib/pages';

export const dynamicParams = false;
export const generateStaticParams = allSlugParams;

type Props = { params: Promise<{ slug?: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = slugFromParams((await params).slug);
  if (!slug) return {};
  const { title, description } = pageMeta(slug);
  return { title, description, icons: { icon: '/images/logo-mark.png' } };
}

export default async function Page({ params }: Props) {
  const slug = slugFromParams((await params).slug);
  if (!slug) notFound();
  return <>{pageBody(slug)}</>;
}
