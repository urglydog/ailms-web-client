import { api } from '@/lib/api/client';
import { getAccessToken } from '@/lib/auth/token';

/** Cờ chất lượng do AI Worker gắn cho từng câu (`dubbing_quality.py`). */
export const DUBBING_FLAGS = [
  'UNTRANSLATED',
  'NUMBER_MISMATCH',
  'NEGATION_LOST',
  'SILENT',
  'CUT_OFF',
  'ASR_UNCERTAIN',
  'OVERRUN',
  'MAX_SPEED',
] as const;
export type DubbingFlag = (typeof DUBBING_FLAGS)[number];

/** Cờ về nhịp đọc: câu vẫn đúng nghĩa, chỉ nghe nhanh hoặc lệch nhẹ. Các cờ còn lại có thể làm sai nội dung. */
const TIMING_FLAGS: readonly string[] = ['OVERRUN', 'MAX_SPEED'];
export const isTimingFlag = (flag: string) => TIMING_FLAGS.includes(flag);
export const isKnownFlag = (flag: string): flag is DubbingFlag => (DUBBING_FLAGS as readonly string[]).includes(flag);

export interface DubbingTrackSummary {
  lessonId: number;
  lessonTitle: string;
  language: string;
  /** false: lồng tiếng trước khi có bộ kiểm, chưa biết tốt hay xấu. */
  checked: boolean;
  sentenceCount: number;
  flaggedCount: number;
  flagCounts: Record<string, number>;
}

export interface FlaggedSentence {
  seq: number;
  startSec: number;
  endSec: number;
  sourceText: string | null;
  text: string;
  originalText: string | null;
  flags: string[];
}

export interface DubbingTrackDetail {
  audioUrl: string | null;
  sentences: FlaggedSentence[];
}

/** Câu có thể sai nội dung lên trước, câu chỉ lệch nhịp đọc xuống sau; trong mỗi nhóm giữ thứ tự thời gian. */
export function sortBySeverity(sentences: FlaggedSentence[]): FlaggedSentence[] {
  const onlyTiming = (s: FlaggedSentence) => (s.flags.every(isTimingFlag) ? 1 : 0);
  return [...sentences].sort((a, b) => onlyTiming(a) - onlyTiming(b) || a.seq - b.seq);
}

const auth = () => ({ token: getAccessToken() ?? undefined });

export const dubbingQualityApi = {
  list: (courseId: number) =>
    api.get<DubbingTrackSummary[]>(`/api/v1/instructor/courses/${courseId}/dubbing-quality`, auth()),
  detail: (courseId: number, lessonId: number, language: string) =>
    api.get<DubbingTrackDetail>(
      `/api/v1/instructor/courses/${courseId}/dubbing-quality/lessons/${lessonId}?language=${encodeURIComponent(language)}`,
      auth(),
    ),
};
