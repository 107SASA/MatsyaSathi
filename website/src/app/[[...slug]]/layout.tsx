import type { ReactNode } from 'react';
import type { Viewport } from 'next';
import { notFound } from 'next/navigation';

import { allSlugParams, pageMeta, slugFromParams } from '@/lib/pages';

// Root layout. It lives in the optional catch-all segment (not app/layout.tsx)
// because <body data-page="..."> differs per page, as in the original design.
// The <head> mirrors Website-design/.../src/partials/head.html; title,
// description and icon come from generateMetadata in page.tsx.

export const dynamicParams = false;
export const generateStaticParams = allSlugParams;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light',
};

type Props = { children: ReactNode; params: Promise<{ slug?: string[] }> };

export default async function SiteLayout({ children, params }: Props) {
  const slug = slugFromParams((await params).slug);
  if (!slug) notFound();

  return (
    // The inline script swaps "no-js" for "js" before first paint; React must
    // not treat that as a hydration mismatch.
    <html lang="en" className="no-js" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: 'document.documentElement.className="js";' }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&family=IBM+Plex+Mono:wght@400;500&family=Anek+Bangla:wght@500;600&display=swap"
          rel="stylesheet"
        />
        <link rel="stylesheet" href="/css/site.css" />
      </head>
      {/* site.js toggles classes on <body> (e.g. nav-open) before hydration. */}
      <body data-page={pageMeta(slug).page} suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
