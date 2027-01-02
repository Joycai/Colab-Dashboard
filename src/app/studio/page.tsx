import { Suspense } from 'react';
import { StudioWorkspace } from '@/components/studio/studio-workspace';

export default function StudioPage() {
  return (
    <Suspense fallback={null}>
      <StudioWorkspace />
    </Suspense>
  );
}
