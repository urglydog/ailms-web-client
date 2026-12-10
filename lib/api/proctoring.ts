import { api } from '@/lib/api/client';
import { getAccessToken } from '@/lib/auth/token';

function authToken() {
  return getAccessToken() ?? undefined;
}

export type ProctoringPlatform = 'WEB' | 'MOBILE';
export type ProctoringReviewStatus = 'NONE' | 'ACCEPTED' | 'FALSE_POSITIVE' | 'INVALIDATED';
export type ProctoringReviewAction = 'ACCEPT' | 'FALSE_POSITIVE' | 'INVALIDATE' | 'SCORE_OVERRIDE' | 'RESTORE';

/** UC-ANTICHEAT — màn hình "Giám sát thi" cho giảng viên, trong context 1 khoá học. */
export interface ProctoredAttemptSummary {
  attemptId: number;
  quizTitle: string | null;
  studentName: string;
  studentEmail: string;
  submittedAt: string | number[];
  violationCount: number;
  aiRiskLevel: string | null;
  /** Nền tảng thí sinh dùng khi thi (bản ghi hình gắn theo lượt thi nên lọc được video web/mobile). */
  clientPlatform: ProctoringPlatform;
  reviewStatus: ProctoringReviewStatus;
  score: number | null;
  hasRecording: boolean;
}

export interface ViolationMarker {
  id: number;
  /** Giảng viên đã đánh dấu là báo nhầm. */
  dismissed: boolean;
  /** CLIENT = do trình duyệt/ứng dụng của thí sinh gửi (chưa kiểm chứng); FRAME = AI phân tích ảnh webcam. */
  source: 'CLIENT' | 'FRAME';
  type: string;
  detail: string | null;
  offsetSec: number;
}

export interface ProctoredAttemptDetail {
  attemptId: number;
  studentName: string;
  studentEmail: string;
  submittedAt: string | number[];
  violationCount: number;
  aiRiskLevel: string | null;
  aiRiskExplanation: string | null;
  clientPlatform: ProctoringPlatform;
  reviewStatus: ProctoringReviewStatus;
  reviewNote: string | null;
  reviewedAt: string | number[] | null;
  /** Điểm chính thức hiện tại (thang 10). */
  score: number | null;
  /** Điểm máy chấm; khác `score` khi giảng viên đã sửa hoặc hủy điểm. */
  machineScore: number | null;
  /** Bài thi một lần: điểm giảng viên nhập sẽ thành điểm chính thức. */
  singleAttempt: boolean;
  /** Bài nhiều lần: điểm giảng viên chỉ ghi nhận; null = chưa ghi nhận. */
  reviewScore: number | null;
  studentHasCertificate: boolean;
  videoUrl: string | null;
  durationSec: number | null;
  violations: ViolationMarker[];
}

export interface ProctoringReviewResult {
  reviewStatus: ProctoringReviewStatus;
  score: number | null;
  reviewScore: number | null;
  violationCount: number;
}

export interface ProctoringReviewRequest {
  action: ProctoringReviewAction;
  note?: string;
  scoreOverride?: number;
}

export const proctoringApi = {
  getAttempts: (courseId: number) =>
    api.get<ProctoredAttemptSummary[]>(`/api/v1/instructor/proctoring/courses/${courseId}/attempts`, { token: authToken() }),

  getAttemptDetail: (attemptId: number) =>
    api.get<ProctoredAttemptDetail>(`/api/v1/instructor/proctoring/attempts/${attemptId}`, { token: authToken() }),

  review: (attemptId: number, body: ProctoringReviewRequest) =>
    api.post<ProctoringReviewResult>(`/api/v1/instructor/proctoring/attempts/${attemptId}/review`, body, { token: authToken() }),

  dismissViolation: (attemptId: number, violationId: number, dismissed: boolean) =>
    api.post<ProctoringReviewResult>(
      `/api/v1/instructor/proctoring/attempts/${attemptId}/violations/${violationId}/dismiss`,
      { dismissed },
      { token: authToken() },
    ),
};
