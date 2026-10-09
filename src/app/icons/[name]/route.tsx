import { ImageResponse } from 'next/og';
import { BRAND } from '@/lib/brand';

// App icons are generated from the brand tokens at build time, so a rebrand needs no image files.
export const dynamic = 'force-static';

const ICONS = {
  '192': { size: 192, maskable: false },
  '512': { size: 512, maskable: false },
  // Maskable icons are cropped by the OS, so the mark stays inside the central safe zone.
  'maskable-512': { size: 512, maskable: true },
  'apple-touch': { size: 180, maskable: true },
} as const;

type IconName = keyof typeof ICONS;

export function generateStaticParams(): Array<{ name: IconName }> {
  return (Object.keys(ICONS) as IconName[]).map((name) => ({ name }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
): Promise<Response> {
  const { name } = await params;
  const spec = ICONS[name as IconName];
  if (!spec) return new Response('Not found', { status: 404 });

  const { size, maskable } = spec;
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: BRAND.primary,
        borderRadius: maskable ? 0 : size * 0.22,
        color: BRAND.primaryForeground,
        fontSize: size * (maskable ? 0.42 : 0.56),
        fontWeight: 700,
      }}
    >
      U
    </div>,
    { width: size, height: size },
  );
}
