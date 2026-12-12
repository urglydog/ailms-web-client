import { useQuery } from '@tanstack/react-query';
import { dubbingQualityApi } from '@/lib/api/dubbingQuality';

export const useDubbingQuality = (courseId: number) =>
  useQuery({
    queryKey: ['dubbing-quality', courseId],
    queryFn: () => dubbingQualityApi.list(courseId),
    enabled: !!courseId,
  });

export const useDubbingQualityDetail = (courseId: number, lessonId: number, language: string) =>
  useQuery({
    queryKey: ['dubbing-quality', courseId, lessonId, language],
    queryFn: () => dubbingQualityApi.detail(courseId, lessonId, language),
  });
