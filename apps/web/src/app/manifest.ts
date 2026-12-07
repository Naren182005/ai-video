import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CineKart Short Dramas',
    short_name: 'CineKart',
    description: 'Watch serialized short dramas from local creators.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0c0b0e',
    theme_color: '#0c0b0e',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
