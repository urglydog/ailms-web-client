import { api, uploadFile } from '@/lib/api/client';
import { getAccessToken } from '@/lib/auth/token';

function authToken() {
  return getAccessToken() ?? undefined;
}

export interface OptionDto {
  id: number;
  content: string;
  displayOrder: number;
}

export interface QuestionDto {
  id: number;
  content: string;
  displayOrder: number;
  isMultipleChoice?: boolean;
  options: OptionDto[];
}

export interface UpdateQuestionReq {
  content?: string;
  displayOrder?: number;
  isMultipleChoice?: boolean;
  options?: Omit<OptionDto, 'id'>[];
}

export interface AddQuestionReq {
  content: string;
  displayOrder: number;
  isMultipleChoice?: boolean;
  options: Omit<OptionDto, 'id'>[];
}

/** Thông tin bài thi từ máy chủ, hiển thị trước khi bắt đầu (C3, 13/12/2026). */
export interface QuizInfoRes {
  quizId: number;
  title: string | null;
  questionCount: number | null;
  durationMinutes: number | null;
  maxAttempts: number | null;
  startTime: string | null;
  endTime: string | null;
  isProctored: boolean;
}

export interface StartRes {
  attemptId: number;
  quizId: number;
  questions: QuestionDto[];
  isProctored?: boolean;
  maxViolations?: number;
  durationMinutes?: number | null;
  startedAt?: string;
  /** Số vi phạm đã ghi nhận của lượt thi (vào làm tiếp một lượt dở dang thì khác 0). */
  violationCount?: number;
  /** Số giây còn lại theo đồng hồ máy chủ (null = không giới hạn giờ). */
  remainingSeconds?: number | null;
}

export interface SubmitReq {
  answers: Record<number, number[]>;
}

export interface AnswerDetailDto {
  questionId: number;
  content: string;
  selectedOptionIds: number[];
  correctOptionIds: number[] | null;
  isCorrect: boolean | null;
  options: OptionDto[];
  topicTag?: string;
  videoTimestamp?: number;
  referenceLessonId?: number;
}

export interface SubmitRes {
  attemptId: number;
  score: number;
  correctCount: number;
  totalQuestions: number;
  details: AnswerDetailDto[];
  isArchived?: boolean;
  aiRiskLevel?: string | null;
  aiRiskExplanation?: string | null;
  /** true khi bài nộp sau hạn làm bài nên không được tính điểm. */
  timedOut?: boolean;
}

/** UC-ANTICHEAT — loại vi phạm ghi nhận server-side, thay cho localStorage trước đây. */
export type ViolationType =
  | 'TAB_SWITCH'
  | 'WINDOW_BLUR'
  | 'FULLSCREEN_EXIT'
  | 'NO_FACE'
  | 'MULTIPLE_FACES'
  | 'HEAD_TURNED'
  | 'GAZE_AWAY'
  | 'AUDIO_VOICE_DETECTED'
  | 'DEVTOOLS_OPEN'
  | 'COPY_PASTE_BLOCKED'
  | 'SCREENSHOT'
  | 'IDLE_TOO_LONG'
  // Giám sát thi v2 (thị giác chạy trên trình duyệt) — BE đã chấp nhận sẵn các loại này.
  | 'EYE_GAZE_AWAY'
  | 'TALKING_DETECTED'
  | 'LIP_MOVEMENT'
  | 'PHONE_DETECTED'
  | 'BOOK_DETECTED'
  | 'SOUND_DETECTED'
  | 'IDENTITY_MISMATCH'
  | 'SPOOF_DETECTED';

export interface ViolationReq {
  type: ViolationType;
  detail?: string;
  /** Offset tính theo đồng hồ client tại thời điểm phát hiện, cùng mốc t=0 với video ghi hình
   * (xem `getVideoOffsetSec` ở exam page) — chính xác hơn suy ngược qua `submittedAt` phía BE. */
  clientOffsetSec?: number;
}

export interface ViolationRes {
  violationCount: number;
  maxViolations: number | null;
  shouldAutoSubmit: boolean;
}

export interface ProctorFrameReq {
  imageBase64: string;
  mimeType: string;
  clientOffsetSec?: number;
}

export interface ProctorFrameRes {
  personCount: number | null;
  gazeDirection: string | null;
  flagged: boolean;
  violationCount: number;
  maxViolations: number | null;
  shouldAutoSubmit: boolean;
}

export interface ExplainReq {
  questionId: number;
  selectedOptionId: number | null;
}

export interface ExplainRes {
  explanation: string;
}

export interface HistoryRes {
  /** Điểm máy chấm, chỉ có khi giảng viên đã sửa hoặc hủy điểm của lượt này (lúc đó `score` là điểm chính thức). */
  originalScore?: number | null;
  reviewStatus?: 'NONE' | 'ACCEPTED' | 'FALSE_POSITIVE' | 'INVALIDATED';
  reviewNote?: string | null;
  id: number;
  score: number;
  correctCount: number;
  totalQuestions: number;
  submittedAt: string | number[];
  quizId: number;
  status: string;
  isArchived?: boolean;
  allowReview?: boolean;
}

export const quizApi = {
  setOfficial: (quizId: number, isOfficial: boolean) => {
    return api.put(`/api/v1/instructor/quizzes/${quizId}/set-official?isOfficial=${isOfficial}`, {}, { token: authToken() });
  },

  getQuizInfo: (quizId: number) => {
    return api.get<QuizInfoRes>(`/api/v1/quizzes/${quizId}/info`, { token: authToken() });
  },

  startAttempt: (quizId: number) => {
    return api.get<StartRes>(`/api/v1/quizzes/${quizId}/start-attempt`, { token: authToken() });
  },

  submitAttempt: (attemptId: number, data: SubmitReq) => {
    return api.post<SubmitRes>(`/api/v1/quizzes/attempts/${attemptId}/submit`, data, { token: authToken() });
  },

  getAttemptHistory: (quizId: number) => {
    return api.get<HistoryRes[]>(`/api/v1/quizzes/${quizId}/attempts`, { token: authToken() });
  },

  getAttemptDetail: (attemptId: number) => {
    return api.get<SubmitRes>(`/api/v1/quizzes/attempts/${attemptId}`, { token: authToken() });
  },

  explainWrongAnswer: (data: ExplainReq) => {
    return api.post<ExplainRes>(`/api/v1/quizzes/tutor/explain`, data, { token: authToken() });
  },

  recordViolation: (attemptId: number, data: ViolationReq) => {
    return api.post<ViolationRes>(`/api/v1/quizzes/attempts/${attemptId}/violations`, data, { token: authToken() });
  },

  analyzeProctorFrame: (attemptId: number, data: ProctorFrameReq) => {
    return api.post<ProctorFrameRes>(`/api/v1/quizzes/attempts/${attemptId}/proctor-frame`, data, { token: authToken() });
  },

  /** UC-ANTICHEAT — upload video bằng chứng (màn hình+webcam ghép) lúc nộp bài xong. File nhị
   * phân nên dùng `uploadFile` (multipart thật) thay vì `api.post` (luôn JSON.stringify body). */
  uploadRecording: (attemptId: number, file: File, durationSec: number) => {
    return uploadFile<void>(
      `/api/v1/quizzes/attempts/${attemptId}/recording?durationSec=${durationSec}`,
      file,
      { token: authToken() },
    );
  },

  updateQuestion: (questionId: number, data: UpdateQuestionReq) => {
    return api.put(`/api/v1/quizzes/questions/${questionId}`, data, { token: authToken() });
  },

  addQuestion: (quizId: number, data: AddQuestionReq) => {
    return api.post(`/api/v1/quizzes/${quizId}/questions`, data, { token: authToken() });
  },

  deleteQuestion: (questionId: number) => {
    return api.delete(`/api/v1/quizzes/questions/${questionId}`, { token: authToken() });
  },
};
