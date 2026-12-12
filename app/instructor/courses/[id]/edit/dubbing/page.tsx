'use client';

import { useParams } from 'next/navigation';
import { CourseDubbingQuality } from '@/components/instructor/CourseDubbingQuality';

export default function CourseDubbingQualityPage() {
  const params = useParams<{ id: string }>();
  return <CourseDubbingQuality courseId={Number(params.id)} />;
}
