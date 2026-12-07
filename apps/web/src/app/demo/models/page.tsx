'use client';

import dynamic from 'next/dynamic';

const ModelPreview = dynamic(() => import('@cinekart/theater3d').then((m) => m.ModelPreview), { ssr: false });

export default function ModelsPage() {
  return <div style={{ height: '100vh' }}><ModelPreview /></div>;
}
