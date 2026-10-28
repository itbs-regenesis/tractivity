import type { MetadataRoute } from 'next';
import { BRAND } from '@/lib/brand';
import { id } from '@/lib/i18n/id';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: id.app.name,
    short_name: id.app.shortName,
    description: id.app.description,
    lang: 'id',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: BRAND.backgroundLight,
    theme_color: BRAND.primary,
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
