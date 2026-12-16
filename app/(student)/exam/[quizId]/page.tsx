'use client';

import { useLocale, useTranslations } from 'next-intl';
import { formatScore } from '@/lib/format';
import { Modal } from '@/components/ui/Modal';

import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { useMutation } from '@tanstack/react-query';
import { useStartQuiz, useSubmitQuiz, useExplainWrongAnswer, useQuizHistory, useQuizInfo, useRecordViolation, useAnalyzeProctorFrame } from '@/hooks/useQuizzes';
import { StartRes, SubmitRes, ViolationType, quizApi } from '@/lib/api/quizzes';
import { ApiError } from '@/lib/api/client';
import Link from 'next/link';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import type { FaceLandmarks68 } from '@vladmandic/face-api';
import { useProctoringVision, type VisionStatus, type VisionViolationType } from '@/hooks/useProctoringVision';
import { PROCTORING_RECORDING_RETENTION_DAYS } from '@/lib/proctoring/retention';
import { ProctorOverlay, type OverlayPart, type ProctorOverlayHandle, type ProctorOverlayLabels } from '@/components/exam/ProctorOverlay';
import { PROCTORING_FRAME_UPLOAD, PROCTORING_THRESHOLDS, PROCTORING_VISION_ENABLED } from '@/lib/proctoring/vision/config';
import { isVisionSupported, loadFaceLandmarker } from '@/lib/proctoring/vision/loadVision';
import { ambientNoise, nextNoiseFloor, voiceRatio, voiceThreshold } from '@/lib/proctoring/vision/voice';

/** Tín hiệu thị giác mới: hiển thị thông báo nhẹ (không nói "vi phạm n/max") vì BE có thể chỉ ghi nhận cho giảng viên. */
const VISION_SIGNAL_TYPES: ReadonlySet<ViolationType> = new Set<ViolationType>([
  'NO_FACE', 'MULTIPLE_FACES', 'EYE_GAZE_AWAY', 'TALKING_DETECTED', 'LIP_MOVEMENT', 'PHONE_DETECTED', 'BOOK_DETECTED', 'SOUND_DETECTED',
] satisfies VisionViolationType[]);

/** Loại vi phạm → bộ phận trên lớp phủ camera sẽ tô đỏ khi vi phạm đó được ghi nhận. */
const OVERLAY_PART_BY_VIOLATION: Partial<Record<ViolationType, OverlayPart>> = {
  EYE_GAZE_AWAY: 'eyes',
  TALKING_DETECTED: 'mouth',
  LIP_MOVEMENT: 'mouth',
  SOUND_DETECTED: 'mouth',
  AUDIO_VOICE_DETECTED: 'mouth',
  PHONE_DETECTED: 'objects',
  BOOK_DETECTED: 'objects',
};

/**
 * Ước lượng head-pose (yaw/pitch) từ 68 điểm mốc khuôn mặt (face-api.js) — kỹ thuật hình học kinh
 * điển, không cần model/thư viện mới: so vị trí đầu mũi với trung điểm 2 mắt (yaw) và với đoạn
 * mắt→cằm (pitch), chuẩn hoá theo khoảng cách 2 mắt/chiều cao mặt để không phụ thuộc khoảng cách
 * tới camera. Dùng làm "cò súng" client-side, KHÔNG phải nguồn vi phạm chính thức — vi phạm thật
 * vẫn do Gemini Vision xác minh server-side khi nhận khung hình khẩn (xem `sendProctorFrame`).
 */
function estimateHeadPose(landmarks: FaceLandmarks68): { yaw: number; pitch: number } {
  const avg = (pts: { x: number; y: number }[]) => ({
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  });

  const leftEyeCenter = avg(landmarks.getLeftEye());
  const rightEyeCenter = avg(landmarks.getRightEye());
  const eyeMidX = (leftEyeCenter.x + rightEyeCenter.x) / 2;
  const eyeMidY = (leftEyeCenter.y + rightEyeCenter.y) / 2;
  const eyeDist = Math.hypot(rightEyeCenter.x - leftEyeCenter.x, rightEyeCenter.y - leftEyeCenter.y) || 1;

  const nosePoints = landmarks.getNose();
  const noseTip = nosePoints[nosePoints.length - 1] ?? { x: eyeMidX, y: eyeMidY };
  const chin = landmarks.getJawOutline()[8] ?? { x: eyeMidX, y: eyeMidY + eyeDist };
  const faceHeight = chin.y - eyeMidY || 1;

  return {
    yaw: (noseTip.x - eyeMidX) / eyeDist,
    pitch: (noseTip.y - eyeMidY) / faceHeight,
  };
}

export default function AntiCheatExamPage() {
  const t = useTranslations('exam.page');
  const locale = useLocale();
  const router = useRouter();
  const { data: user } = useCurrentUser();
  const userId = user?.id;
  const params = useParams();
  const searchParams = useSearchParams();
  const quizId = params.quizId;
  // Thông tin bài thi lấy từ máy chủ; tham số trên địa chỉ trang chỉ là giá trị dự phòng (mất khi vào trang bằng đường khác).
  const { data: quizInfo } = useQuizInfo(Number(quizId));
  const title = quizInfo?.title || searchParams.get('title') || t('defaultTitle');
  const duration = quizInfo ? (quizInfo.durationMinutes != null ? String(quizInfo.durationMinutes) : null) : searchParams.get('duration');
  const maxAttempts = quizInfo ? (quizInfo.maxAttempts != null ? String(quizInfo.maxAttempts) : null) : searchParams.get('attempts');
  const questionCount = quizInfo?.questionCount != null ? String(quizInfo.questionCount) : searchParams.get('count');
  const startTime = quizInfo ? quizInfo.startTime : searchParams.get('start');
  const endTime = quizInfo ? quizInfo.endTime : searchParams.get('end');
  const proctoredParam = searchParams.get('proctored');
  const isProctored = proctoredParam === 'true' || quizInfo?.isProctored === true;
  const returnUrl = searchParams.get('returnUrl');
  const isTakingMode = searchParams.get('mode') === 'taking';

  // Địa chỉ trang thông tin bài thi (màn có quy định + nút bắt đầu): GIỮ nguyên mọi tham số (proctored, title, duration...)
  // và chỉ bỏ `mode=taking`. Trước đây các nơi điều hướng chỉ giữ `returnUrl` nên mất `proctored=true`, trang hiện lại
  // không có khung quy định giám sát (13/12/2026).
  const examInfoUrl = useCallback((overrides?: Record<string, string>): string => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('mode');
    for (const [key, value] of Object.entries(overrides ?? {})) params.set(key, value);
    const qs = params.toString();
    return `/exam/${quizId}${qs ? `?${qs}` : ''}`;
  }, [searchParams, quizId]);

  const { data: history } = useQuizHistory(Number(quizId));

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<ProctorOverlayHandle>(null);

  const [violationCount, setViolationCount] = useState(0);
  // Bài có giám sát: học viên phải xác nhận đã đọc quy định trước khi bắt đầu.
  const [rulesAccepted, setRulesAccepted] = useState(false);
  // Lịch sử làm bài chỉ hiện vài lượt gần nhất để nút "Bắt đầu" không bị đẩy xuống cuối trang khi đã làm nhiều lần.
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const hasAutoSubmittedRef = useRef(false);

  const [isStarted, setIsStarted] = useState(false);
  const [mediaStream, setMediaStream] = useState<MediaStream | null>(null);

  // UC-ANTICHEAT (25/09/2026): violationCount giờ do BE ghi nhận (nguồn thật, xem
  // recordViolation ở QuizService) — không còn đọc/ghi localStorage nữa. Nếu học viên tải lại
  // trang giữa bài thi, số đếm hiển thị tạm về 0 và sẽ khớp lại đúng số thật ở lần vi phạm kế
  // tiếp (server luôn cộng dồn đúng, chỉ UI hiển thị catch-up).

  // Trạng thái AI
  const [isModelLoaded, setIsModelLoaded] = useState(false);
  const [faceStatus, setFaceStatus] = useState<VisionStatus>('DETECTING');
  // 'v2' = giám sát bằng MediaPipe (bật bằng NEXT_PUBLIC_PROCTORING_VISION=on và trình duyệt chạy được);
  // 'legacy' = face-api như cũ. Tự quay về 'legacy' nếu MediaPipe không khởi tạo được hoặc hỏng giữa chừng.
  const [visionMode, setVisionMode] = useState<'legacy' | 'v2'>('legacy');
  // Chữ trên lớp phủ giám sát (khung mặt/mắt/môi/vật thể đổi màu xanh-vàng-đỏ). Lớp phủ chỉ hiển thị, dữ liệu do `useProctoringVision` cấp.
  const overlayLabels = useMemo<ProctorOverlayLabels>(() => ({
    you: t('overlay.you'),
    headTurn: t('overlay.headTurn'),
    headTilt: t('overlay.headTilt'),
    gazeSide: t('overlay.gazeSide'),
    gazeDown: t('overlay.gazeDown'),
    talking: t('overlay.talking'),
    noFace: t('overlay.noFace'),
    multiFace: t('overlay.multiFace'),
    objPhone: t('overlay.objPhone'),
    objBook: t('overlay.objBook'),
    recHead: t('overlay.recHead'),
    recEyes: t('overlay.recEyes'),
    recMouth: t('overlay.recMouth'),
    recPresence: t('overlay.recPresence'),
    recObject: t('overlay.recObject'),
  }), [t]);

  // Đồng hồ đếm ngược (giây)
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const lastViolationTime = useRef(0);
  const lastSignalTime = useRef<Partial<Record<ViolationType, number>>>({});
  const detectInterval = useRef<NodeJS.Timeout | null>(null);
  // UC-ANTICHEAT (event-driven, 27/09/2026): random polling 30-60s (gaze) + trigger khẩn khi
  // face-api báo bất thường liên tục — xem effect "2b" bên dưới.
  const proctorFrameInterval = useRef<NodeJS.Timeout | null>(null);
  const abnormalStreakRef = useRef(0);
  const lastFrameSentAtRef = useRef(0);
  // Head-pose (yaw/pitch) hiệu chỉnh cá nhân — xem `estimateHeadPose`. `null` = đang gom mẫu.
  const headPoseBaselineRef = useRef<{ yaw: number; pitch: number } | null>(null);
  const headPoseSamplesRef = useRef<{ yaw: number; pitch: number }[]>([]);
  const HEAD_POSE_CALIBRATION_SAMPLES = 5;
  const HEAD_POSE_YAW_THRESHOLD = 0.28;
  const HEAD_POSE_PITCH_THRESHOLD = 0.22;
  const devtoolsCheckInterval = useRef<NodeJS.Timeout | null>(null);
  const lastActivityTime = useRef(Date.now());
  const idleCheckInterval = useRef<NodeJS.Timeout | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioCheckInterval = useRef<NodeJS.Timeout | null>(null);
  const voiceStartTime = useRef<number | null>(null);
  // Mốc lần cuối mic có tiếng (cho giám sát v2 kết hợp khẩu hình miệng + giọng nói).
  const lastVoiceAtRef = useRef(0);
  // Sàn tiếng ồn nền của mic (tụt nhanh khi yên lặng, nhích lên chậm) — để nhận ra giọng nói nhạy hơn ngưỡng cố định.
  const noiseFloorRef = useRef(20);
  // ~5 giây gần nhất (mỗi 500ms một mẫu): có tiếng hay không — để bắt âm thanh kéo dài khi không thấy môi mấp máy.
  const voiceHistoryRef = useRef<boolean[]>([]);
  // Tiếng ồn nền đo trong ~20 giây đầu: nền đã ồn thì tắt tín hiệu "có tiếng mà không thấy môi mấp máy" cho cả phiên.
  const ambientSamplesRef = useRef<number[]>([]);
  const ambientRef = useRef<number | null>(null);
  // Lùi nhịp gửi khung hình lên Gemini khi BE bỏ qua lượt quét (hết chỗ/AI-worker bận) hoặc trả 429/503.
  const frameBackoffMsRef = useRef(0);

  // UC-ANTICHEAT (1.7) — video bằng chứng: ghép màn hình (trái) + webcam (phải) qua canvas mỗi
  // frame, MediaRecorder ghi lại stream ghép thành 1 file .webm duy nhất, upload lúc nộp bài.
  const screenStreamRef = useRef<MediaStream | null>(null);
  // Giữ ref song song với state `mediaStream` để dọn dẹp được MỌI luồng (kể cả luồng cũ còn sót lại
  // khi người dùng rời trang rồi quay lại) — không phụ thuộc closure/state đã cũ.
  const mediaStreamRef = useRef<MediaStream | null>(null);
  // Chặn `startExam` chạy chồng 2 lần (xin Camera/Mic + chia sẻ màn hình lần 2 khi vào lại trang).
  const startExamLockRef = useRef(false);
  const screenVideoElRef = useRef<HTMLVideoElement | null>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositeRafRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartRef = useRef<number | null>(null);
  const recordingMimeTypeRef = useRef<string | null>(null);

  // UC-ANTICHEAT (27/09/2026, sửa lỗi lệch ~5s) — offset của 1 vi phạm PHẢI tính ngay tại thời
  // điểm phát hiện, dựa trên cùng đồng hồ (Date.now()) với lúc bắt đầu ghi hình
  // (`recordingStartRef`). Trước đây BE suy ngược mốc "video bắt đầu" từ `submittedAt -
  // durationSec`, nhưng `submittedAt` bị chốt SỚM HƠN thời điểm FE thật sự dừng ghi hình (video
  // vẫn ghi tiếp trong lúc chờ round-trip API nộp bài) — mọi offset tính ra bị trễ hơn thật.
  const getVideoOffsetSec = useCallback((): number | undefined => {
    return recordingStartRef.current != null
      ? Math.round((Date.now() - recordingStartRef.current) / 1000)
      : undefined;
  }, []);
  const { mutate: uploadRecordingMutation } = useMutation({
    mutationFn: ({ attemptId, file, durationSec }: { attemptId: number; file: File; durationSec: number }) =>
      quizApi.uploadRecording(attemptId, file, durationSec),
    onError: (err: unknown) => {
      // Trước đây không có onError — upload thất bại (mạng, 413, token hết hạn...) hoàn toàn
      // vô hình, không log không toast, không có cách nào debug được ngoài đoán mò.
      console.error('Upload video giám sát thất bại:', err);
      toast.warning(t('videoUploadWarn'));
    },
  });

  const { mutate: startQuiz, isPending: isStarting } = useStartQuiz();
  const { mutate: submitQuiz } = useSubmitQuiz();
  const { mutate: explainWrongAnswer } = useExplainWrongAnswer();
  const { mutate: recordViolationMutation } = useRecordViolation();
  const { mutate: analyzeProctorFrameMutation } = useAnalyzeProctorFrame();
  const [attemptData, setAttemptData] = useState<StartRes | null>(null);
  // Mốc bắt đầu lượt thi quy về đồng hồ máy này, suy từ số giây còn lại do máy chủ trả về.
  const serverStartMsRef = useRef<number | null>(null);
  const [answers, setAnswers] = useState<Record<number, number[]>>({});
  const [showReviewConfirm, setShowReviewConfirm] = useState(false);
  const [result, setResult] = useState<SubmitRes | null>(null);
  const [submitTime, setSubmitTime] = useState<Date | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const startTimeRef = useRef<Date | null>(null);
  
  const [archivedError, setArchivedError] = useState<{show: boolean, message: string}>({show: false, message: ''});
  const [isHydrated, setIsHydrated] = useState(false);

  const [explanations, setExplanations] = useState<Record<number, { loading: boolean; text?: string }>>({});
  const [flagged, setFlagged] = useState<Record<number, boolean>>({});

  const [currentPage, setCurrentPage] = useState(1);
  const [reviewPage, setReviewPage] = useState(1);
  const [resultPage, setResultPage] = useState(1);
  const questionsPerPage = 5;

  useEffect(() => {
    if (userId && quizId) {
      const draftKey = `exam_draft_${userId}_${quizId}`;
      try {
        const savedDraft = localStorage.getItem(draftKey);
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft);
          if (parsed && typeof parsed === 'object') {
            setAnswers(parsed);
          }
        }
      } catch (e) {
        console.error("Failed to parse exam draft", e);
        localStorage.removeItem(draftKey);
      }
    }
    setIsHydrated(true);
  }, [userId, quizId]);

  useEffect(() => {
    if (isHydrated && userId && quizId && isStarted && !result) {
      const draftKey = `exam_draft_${userId}_${quizId}`;
      try {
        localStorage.setItem(draftKey, JSON.stringify(answers));
      } catch (e) {
        console.error("Failed to save exam draft", e);
      }
    }
  }, [answers, isHydrated, userId, quizId, isStarted, result]);

  const handleExplain = (questionId: number, selectedOptionId: number | null) => {
    setExplanations(prev => ({ ...prev, [questionId]: { loading: true } }));
    explainWrongAnswer({ questionId, selectedOptionId }, {
      onSuccess: (data) => {
        setExplanations(prev => ({ ...prev, [questionId]: { loading: false, text: data.explanation } }));
      },
      onError: () => {
        setExplanations(prev => ({ ...prev, [questionId]: { loading: false, text: t('aiError') } }));
        toast.error(t('aiExplainError'));
      }
    });
  };

  // Model face-api (đường cũ). Lỗi tải không chặn thi (giữ hành vi cũ): vẫn cho vào thi, chỉ mất badge client-side.
  const loadLegacyFaceModels = useCallback(async () => {
    try {
      const faceapi = await import('@vladmandic/face-api');
      const MODEL_URL = '/models';
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
    } catch (err) {
      console.error("Failed to load face-api models", err);
    }
  }, []);

  // Khởi tạo model: thử MediaPipe trước nếu bật cờ và trình duyệt hỗ trợ; bất kỳ lỗi nào cũng rơi về face-api.
  useEffect(() => {
    if (!isProctored) {
      setIsModelLoaded(true);
      return;
    }
    let cancelled = false;
    const run = async () => {
      if (PROCTORING_VISION_ENABLED && isVisionSupported()) {
        try {
          await loadFaceLandmarker();
          if (cancelled) return;
          setVisionMode('v2');
          setIsModelLoaded(true);
          return;
        } catch (err) {
          console.warn('[Proctoring] MediaPipe không khởi tạo được, dùng face-api:', err);
        }
      }
      await loadLegacyFaceModels();
      if (!cancelled) setIsModelLoaded(true);
    };
    void run();
    return () => { cancelled = true; };
  }, [isProctored, loadLegacyFaceModels]);

  // Tự động dọn dẹp LocalStorage rác khi load màn hình này nếu bài thi đã hoàn thành hoặc bị thu hồi
  useEffect(() => {
    if (typeof window === 'undefined' || !userId || !quizId) return;
    const isDeleted = history?.some(h => h.isArchived);
    const hasCompleted = history?.some(h => h.status === 'COMPLETED');
    
    if (isDeleted || hasCompleted) {
      try {
        localStorage.removeItem(`exam_draft_${userId}_${quizId}`);
        localStorage.removeItem(`exam_violations_${userId}_${quizId}`);
        localStorage.removeItem(`quiz_draft_${userId}_${quizId}`);
        localStorage.removeItem(`quiz_draft_${quizId}`);
        // Xóa rác QuickCheck
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('quickcheck_state_') && key.endsWith(`_${quizId}`)) {
            localStorage.removeItem(key);
          }
        }
      } catch {}
    }
  }, [history, userId, quizId]);


  // BUG THẬT (26/09/2026, phát hiện lúc test thật): Safari (cả macOS lẫn iOS) KHÔNG hỗ trợ
  // `video/webm` cho MediaRecorder — trước đây hardcode đúng mimeType này khiến `new
  // MediaRecorder(...)` NÉM LỖI NGAY LẬP TỨC trên Safari, rơi vào catch rỗng, ghi hình fail âm
  // thầm hoàn toàn (không log, không toast) dù mọi quyền camera/mic đã cấp — đúng hiện tượng
  // "vẫn thi được nhưng chưa có video" người dùng gặp phải. Dò mimeType thật sự được hỗ trợ tại
  // runtime thay vì hardcode 1 loại duy nhất.
  const pickSupportedMimeType = (): string | null => {
    if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return null;
    const candidates = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=h264,aac', 'video/mp4'];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
  };

  // UC-ANTICHEAT (1.7, mở rộng 26/09/2026) — ghép màn hình + webcam vào 1 canvas mỗi frame,
  // MediaRecorder ghi lại thành 1 file duy nhất (luôn đồng bộ thời gian vì cùng 1 bản ghi). Bằng
  // chứng bổ sung cho giảng viên xem lại — KHÔNG phải cơ chế enforcement chính (violations/risk-
  // scoring đã hoạt động độc lập với video).
  //
  // BUG THẬT (26/09/2026): `screenStream` trước đây BẮT BUỘC phải có mới ghi hình — nhưng
  // Safari trên iOS/iPadOS KHÔNG hỗ trợ `getDisplayMedia()` (Screen Capture API) chút nào, nên
  // học viên thi trên điện thoại/iPad không bao giờ có video dù webcam vẫn ghi được bình thường.
  // Giờ `screenStream` là optional — không có màn hình thì vẫn ghi ĐƠN webcam full-khung thay vì
  // bỏ hẳn, còn hơn không có gì.
  const startCompositeRecording = useCallback((camStream: MediaStream, screenStream: MediaStream | null) => {
    const mimeType = pickSupportedMimeType();
    if (!mimeType) return; // Trình duyệt không hỗ trợ ghi hình kiểu nào cả — bỏ qua, không chặn thi.
    recordingMimeTypeRef.current = mimeType;

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    compositeCanvasRef.current = canvas;
    // Gắn canvas vào DOM (ẩn, ngoài viewport) — canvas rời DOM có tiền sử bị Safari đứng hình
    // khi captureStream(), gắn vào DOM giúp tăng độ tin cậy của track video ghi được.
    canvas.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;';
    document.body.appendChild(canvas);

    let screenVideo: HTMLVideoElement | null = null;
    if (screenStream) {
      screenVideo = document.createElement('video');
      screenVideo.srcObject = screenStream;
      screenVideo.muted = true;
      screenVideo.play().catch(() => {});
      screenVideoElRef.current = screenVideo;
    }

    const camVideo = videoRef.current;

    const drawFrame = () => {
      if (ctx) {
        ctx.fillStyle = '#111';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (screenVideo) {
          // Có màn hình: ghép trái/phải như thiết kế gốc.
          if (screenVideo.readyState >= 2) ctx.drawImage(screenVideo, 0, 0, 853, 480);
          if (camVideo && camVideo.readyState >= 2) ctx.drawImage(camVideo, 853, 0, 427, 480);
        } else if (camVideo && camVideo.readyState >= 2) {
          // Không chia sẻ được màn hình (vd Safari iOS) — webcam chiếm full khung.
          ctx.drawImage(camVideo, 340, 0, 600, 480);
        }
      }
      compositeRafRef.current = requestAnimationFrame(drawFrame);
    };
    drawFrame();

    const composite = canvas.captureStream(15);
    // Ghép luôn track audio từ mic (nếu có) vào stream ghi — cùng nguồn với tín hiệu AUDIO_VOICE_DETECTED.
    camStream.getAudioTracks().forEach((t) => composite.addTrack(t));

    try {
      const recorder = new MediaRecorder(composite, { mimeType });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      recordingStartRef.current = Date.now();
    } catch {
      // MediaRecorder tạo thất bại vì lý do khác (hiếm) — bỏ qua ghi hình, không chặn thi.
    }
  }, []);

  const stopAllMedia = useCallback(() => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
  }, []);

  const stopCompositeRecording = useCallback((): Promise<{ blob: Blob; durationSec: number } | null> => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      if (compositeRafRef.current) cancelAnimationFrame(compositeRafRef.current);
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      const removeCanvas = () => {
        if (compositeCanvasRef.current?.parentNode) {
          compositeCanvasRef.current.parentNode.removeChild(compositeCanvasRef.current);
        }
        compositeCanvasRef.current = null;
      };
      if (!recorder || recorder.state === 'inactive') {
        removeCanvas();
        resolve(null);
        return;
      }
      recorder.onstop = () => {
        const durationSec = recordingStartRef.current ? Math.round((Date.now() - recordingStartRef.current) / 1000) : 0;
        // Dùng đúng mimeType đã dò được lúc bắt đầu ghi (Safari ra mp4, Chrome/Firefox ra webm)
        // — hardcode 'video/webm' ở đây trước đây làm sai type của Blob trên Safari dù bản thân
        // recorder đã ghi đúng định dạng, khiến file tải lên có thể không phát được.
        const blob = new Blob(recordedChunksRef.current, { type: recordingMimeTypeRef.current || 'video/webm' });
        removeCanvas();
        resolve(blob.size > 0 ? { blob, durationSec } : null);
      };
      recorder.stop();
    });
  }, []);

  // Rời trang giữa chừng (back, đóng tab, điều hướng) → tắt hẳn Camera/Mic/chia sẻ màn hình và
  // dừng ghi hình; trước đây các luồng này bị bỏ rơi (đèn camera sáng treo, lần vào lại xin thêm
  // 1 bộ luồng nữa).
  useEffect(() => {
    return () => {
      if (compositeRafRef.current) cancelAnimationFrame(compositeRafRef.current);
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        try { recorder.stop(); } catch {}
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Cảnh báo của trình duyệt khi cố đóng/tải lại tab giữa lúc đang làm bài.
  useEffect(() => {
    if (!isStarted || result) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isStarted, result]);

  // Reset toàn bộ state theo từng lượt thi. Trang KHÔNG unmount giữa 2 lượt (cùng route /exam/{id}), nên
  // nếu không reset thì lượt mới thừa hưởng đáp án cũ, `isSubmitting=true` (nút nộp/lớp phủ kẹt mãi),
  // `hasAutoSubmittedRef=true` (chặn tự nộp), số vi phạm cũ... — đúng lỗi "bấm Bắt đầu lại vẫn vào phiên
  // vừa nộp, thời gian vẫn trôi, phải nộp lần nữa".
  const resetAttemptState = useCallback(() => {
    setResult(null);
    setIsStarted(false);
    setAttemptData(null);
    setAnswers({});
    setFlagged({});
    setExplanations({});
    setCurrentPage(1);
    setReviewPage(1);
    setResultPage(1);
    setViolationCount(0);
    setIsSubmitting(false);
    setSubmitTime(null);
    setRulesAccepted(false);
    setElapsedSeconds(0);
    setTimeLeft(null);
    setShowReviewConfirm(false);
    setFaceStatus('DETECTING');
    hasAutoSubmittedRef.current = false;
    abnormalStreakRef.current = 0;
    headPoseBaselineRef.current = null;
    headPoseSamplesRef.current = [];
    mediaRecorderRef.current = null;
    recordedChunksRef.current = [];
    recordingStartRef.current = null;
    startExamLockRef.current = false;
  }, []);

  // Hàm nộp bài
  const submitExam = useCallback((_isAuto = false) => {
    if (!attemptData || isSubmitting || hasAutoSubmittedRef.current) return;
    if (_isAuto) hasAutoSubmittedRef.current = true;
    


    setIsSubmitting(true);
    // Dừng timer khi nộp bài
    if (timerRef.current) clearInterval(timerRef.current);
    // Tính thời gian làm bài thực tế
    const elapsed = startTimeRef.current ? Math.floor((Date.now() - startTimeRef.current.getTime()) / 1000) : 0;
    setElapsedSeconds(elapsed);
    submitQuiz({ attemptId: attemptData.attemptId, data: { answers } }, {
      onSuccess: async (data: SubmitRes) => {
        setResult(data);
        setSubmitTime(new Date());
        // Thoát toàn màn hình + bỏ `mode=taking` NGAY (trả lại Header/Footer) — trước đây chờ xong
        // dừng ghi hình/upload mới điều hướng nên màn kết quả vẫn dính fullscreen + ẩn menu.
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        router.replace(examInfoUrl());

        // UC-ANTICHEAT (1.7) — dừng ghi hình + upload video bằng chứng TRƯỚC khi điều hướng
        // trang (router.replace bên dưới có thể unmount component, huỷ request đang bay).
        // Lỗi upload không được chặn việc hiển thị kết quả bài thi — chỉ mất video bằng chứng.
        if (mediaRecorderRef.current) {
          try {
            // Rủi ro phòng ngừa (26/09/2026): trên 1 số bản WebKit, MediaRecorder.onstop có tiền
            // sử không bắn ra sau recorder.stop() — nếu xảy ra, await bên dưới sẽ treo vĩnh viễn,
            // khiến dòng dừng track camera/mic ở cuối onSuccess không bao giờ chạy tới (camera/mic
            // không bao giờ tắt). Giới hạn tối đa 5s, quá hạn coi như không có video (giống hệt
            // hành vi khi stopCompositeRecording tự trả null) nhưng vẫn tiếp tục các bước còn lại.
            const recording = await Promise.race([
              stopCompositeRecording(),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
            ]);
            if (recording) {
              // Đuôi file theo đúng mimeType thật đã ghi (Safari → mp4, Chrome/Firefox → webm) —
              // trước đây hardcode ".webm" dù Safari thực ra ghi ra mp4, sai định dạng file.
              const ext = recording.blob.type.includes('mp4') ? 'mp4' : 'webm';
              const file = new File([recording.blob], `attempt-${attemptData.attemptId}.${ext}`, { type: recording.blob.type });
              uploadRecordingMutation({ attemptId: attemptData.attemptId, file, durationSec: recording.durationSec });
            }
          } catch {
            // Bỏ qua — không chặn hiển thị kết quả bài thi vì thiếu video bằng chứng.
          }
        }
        if (userId && quizId) {
          try {
            localStorage.removeItem(`exam_draft_${userId}_${quizId}`);
            localStorage.removeItem(`exam_violations_${userId}_${quizId}`);
            localStorage.removeItem(`quiz_draft_${userId}_${quizId}`);
            localStorage.removeItem(`quiz_draft_${quizId}`);
            // Xóa rác QuickCheck
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key && key.startsWith('quickcheck_state_') && key.endsWith(`_${quizId}`)) {
                localStorage.removeItem(key);
              }
            }
          } catch {}
        }
        // Dừng stream
        stopAllMedia();
        
        if (data && data.isArchived) {
          setArchivedError({ show: true, message: t('archivedSaved') });
        }
      },
      onError: (err: unknown) => {
        // Trước đây không có nhánh nào dừng camera/mic khi nộp bài lỗi — "ăn theo" hiệu ứng
        // phụ của effect "Gắn stream" (dựa vào `result`), nhưng `result` không bao giờ được set
        // ở nhánh lỗi nên camera/mic thực ra bị rò rỉ (đèn camera sáng treo). Effect đó đã bị bỏ
        // vì gây race với video (xem comment ở effect "Gắn stream"), nên dừng tường minh ở đây.
        stopAllMedia();
        // Lượt tự nộp bị lỗi (vd mất mạng): mở lại để thí sinh bấm nộp trong khoảng thời gian máy chủ còn nhận.
        hasAutoSubmittedRef.current = false;
        const apiErr = err instanceof ApiError ? err : null;
        if (apiErr?.status === 410 || apiErr?.code === 'QUIZ_ARCHIVED') {
          setArchivedError({ show: true, message: apiErr.message || t('revoked') });
          if (userId && quizId) {
            try {
              localStorage.removeItem(`exam_draft_${userId}_${quizId}`);
              localStorage.removeItem(`exam_violations_${userId}_${quizId}`);
            } catch {}
          }
          router.replace(examInfoUrl());
        } else if (apiErr?.status === 404) {
          setArchivedError({ show: true, message: t('removedEnded') });
          router.replace(examInfoUrl());
        } else {
          toast.error(t('submitError'));
        }
        setIsSubmitting(false);
      }
    });
  }, [attemptData, answers, isSubmitting, submitQuiz, stopAllMedia, userId, quizId, router, examInfoUrl, stopCompositeRecording, uploadRecordingMutation, t]);

  // UC-ANTICHEAT (25/09/2026) — Composite Behavioral Risk Engine.
  // Hàm xử lý vi phạm DUY NHẤT (đã gộp 2 bản trùng lặp cũ) — ghi nhận SERVER-SIDE qua
  // recordViolation thay vì chỉ đếm ở localStorage (client-trust cũ, học viên có thể sửa JS để
  // vô hiệu hoá hoàn toàn). Debounce 2 giây tránh trigger liên tục cho 1 hành vi.
  // Nhãn hiển thị cho học viên (theo ngôn ngữ giao diện); `reason` gửi lên BE vẫn là tiếng Việt cố định để giảng viên đọc nhất quán.
  const violationLabel = useCallback((type: ViolationType): string => {
    switch (type) {
      case 'TAB_SWITCH': return t('vTabSwitch');
      case 'WINDOW_BLUR': return t('vWindowBlur');
      case 'FULLSCREEN_EXIT': return t('vFullscreenExit');
      case 'COPY_PASTE_BLOCKED': return t('vCopyPaste');
      case 'DEVTOOLS_OPEN': return t('vDevtools');
      case 'IDLE_TOO_LONG': return t('vIdle');
      case 'AUDIO_VOICE_DETECTED': return t('vAudio');
      case 'NO_FACE': return t('vNoFace');
      case 'MULTIPLE_FACES': return t('vMultipleFaces');
      case 'EYE_GAZE_AWAY': return t('vEyeGazeAway');
      case 'TALKING_DETECTED': return t('vTalking');
      case 'LIP_MOVEMENT': return t('vLipMovement');
      case 'PHONE_DETECTED': return t('vPhone');
      case 'BOOK_DETECTED': return t('vBook');
      case 'SOUND_DETECTED': return t('vSound');
      default: return String(type);
    }
  }, [t]);

  const handleViolation = useCallback((type: ViolationType, reason: string) => {
    if (isSubmitting || result || hasAutoSubmittedRef.current || !attemptData) return;
    const now = Date.now();
    // Cổng chống ghi trùng 2 giây: vi phạm cứng (chuyển tab, thoát toàn màn hình...) dùng chung 1 cổng vì thường bắn cùng lúc.
    // Tín hiệu thị giác/mic chỉ là gợi ý và đã có cổng riêng theo loại trong hook nên dùng cổng riêng theo loại — nếu dùng
    // chung, sách/điện thoại bắn đúng lúc có tín hiệu khác sẽ bị nuốt và phải chờ thêm 20 giây (13/12/2026).
    if (VISION_SIGNAL_TYPES.has(type)) {
      if (now - (lastSignalTime.current[type] ?? 0) < 2000) return;
      lastSignalTime.current[type] = now;
    } else {
      if (now - lastViolationTime.current < 2000) return;
      lastViolationTime.current = now;
    }

    recordViolationMutation({ attemptId: attemptData.attemptId, data: { type, detail: reason, clientOffsetSec: getVideoOffsetSec() } }, {
      onSuccess: (res) => {
        setViolationCount(res.violationCount);
        // Vi phạm đã được ghi nhận → tô đỏ đúng bộ phận gây ra trên lớp phủ camera.
        const part = OVERLAY_PART_BY_VIOLATION[type];
        if (part) overlayRef.current?.markRecordedParts([part]);
        const max = res.maxViolations || 3;
        if (res.shouldAutoSubmit) {
          toast.error(t('violationExceeded', { max }));
          submitExam(true);
        } else if (VISION_SIGNAL_TYPES.has(type)) {
          toast.info(t('visionNotice', { reason: violationLabel(type) }));
        } else {
          toast.warning(t('violationWarn', { count: res.violationCount, max, reason: violationLabel(type) }));
        }
      },
      // Lỗi mạng lúc ghi nhận không được chặn học viên làm bài tiếp — chỉ bỏ qua lần này,
      // server vẫn ghi được các lần vi phạm sau.
    });
  }, [isSubmitting, result, attemptData, recordViolationMutation, submitExam, getVideoOffsetSec, violationLabel, t]);

  // 1. Chống chuyển tab
  useEffect(() => {
    if (!isStarted || result || !isProctored) return;
    const handleVisibilityChange = () => {
      if (document.hidden) handleViolation('TAB_SWITCH', 'Chuyển tab hoặc thu nhỏ trình duyệt');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isStarted, result, isProctored, handleViolation]);

  // 1b. Window blur — bắt được chuyển sang app khác (vd cửa sổ xem remote-desktop) ở chế độ
  // windowed mà visibilitychange có thể không kích hoạt (tab vẫn "visible" phía dưới).
  useEffect(() => {
    if (!isStarted || result || !isProctored) return;
    const handleBlur = () => handleViolation('WINDOW_BLUR', 'Chuyển sang cửa sổ/ứng dụng khác');
    window.addEventListener('blur', handleBlur);
    return () => window.removeEventListener('blur', handleBlur);
  }, [isStarted, result, isProctored, handleViolation]);

  // 1c. Bắt buộc fullscreen — thoát fullscreen giữa chừng = vi phạm. Kết hợp window-blur ở
  // trên, hầu hết kiểu chuyển-app-native đều lộ ra được ít nhất 1 trong 2 tín hiệu.
  useEffect(() => {
    if (!isStarted || result || !isProctored) return;
    document.documentElement.requestFullscreen?.().catch(() => {});
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        handleViolation('FULLSCREEN_EXIT', 'Thoát chế độ toàn màn hình');
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [isStarted, result, isProctored, handleViolation]);

  // 1d. Chặn copy/paste/chuột phải trên vùng đề.
  useEffect(() => {
    if (!isStarted || result || !isProctored) return;
    const block = (e: Event) => {
      e.preventDefault();
      handleViolation('COPY_PASTE_BLOCKED', 'Cố gắng copy/paste hoặc mở menu chuột phải');
    };
    document.addEventListener('copy', block);
    document.addEventListener('paste', block);
    document.addEventListener('contextmenu', block);
    return () => {
      document.removeEventListener('copy', block);
      document.removeEventListener('paste', block);
      document.removeEventListener('contextmenu', block);
    };
  }, [isStarted, result, isProctored, handleViolation]);

  // 1e. Phát hiện DevTools mở (so lệch outerWidth/innerWidth — ngưỡng ~160px, pattern phổ biến).
  // BUG THẬT (26/09/2026, phát hiện lúc test thật trên iPhone Safari): heuristic này CHỈ đáng tin
  // trên desktop — trên mobile, `outerHeight`/`innerHeight` thay đổi liên tục do thanh địa chỉ
  // Safari tự thu/hiện khi cuộn, tạo ra false-positive "mở DevTools" dù người dùng không làm gì
  // cả (không có DevTools nào để mở trên Safari di động theo cách này). Chặn hẳn trên thiết bị
  // cảm ứng (`pointer: coarse`) — DevTools kiểu desktop không phải mối đe doạ thật trên điện
  // thoại/máy tính bảng trong bối cảnh thi.
  useEffect(() => {
    if (!isStarted || result || !isProctored) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;
    devtoolsCheckInterval.current = setInterval(() => {
      const widthDiff = window.outerWidth - window.innerWidth;
      const heightDiff = window.outerHeight - window.innerHeight;
      if (widthDiff > 160 || heightDiff > 160) {
        handleViolation('DEVTOOLS_OPEN', 'Phát hiện DevTools đang mở');
      }
    }, 3000);
    return () => { if (devtoolsCheckInterval.current) clearInterval(devtoolsCheckInterval.current); };
  }, [isStarted, result, isProctored, handleViolation]);

  // 1f. Idle bất thường — không tương tác (chuột/bàn phím/scroll) quá lâu trong lúc timer vẫn
  // chạy, tín hiệu gián tiếp cho "đang thao tác ở thiết bị/màn hình khác".
  useEffect(() => {
    if (!isStarted || result || !isProctored) return;
    const IDLE_THRESHOLD_MS = 90_000;
    const resetActivity = () => { lastActivityTime.current = Date.now(); };
    window.addEventListener('mousemove', resetActivity);
    window.addEventListener('keydown', resetActivity);
    window.addEventListener('scroll', resetActivity);
    idleCheckInterval.current = setInterval(() => {
      if (Date.now() - lastActivityTime.current > IDLE_THRESHOLD_MS) {
        handleViolation('IDLE_TOO_LONG', `Không tương tác quá ${IDLE_THRESHOLD_MS / 1000}s`);
        lastActivityTime.current = Date.now(); // tránh spam liên tục cùng 1 lần idle dài
      }
    }, 15_000);
    return () => {
      window.removeEventListener('mousemove', resetActivity);
      window.removeEventListener('keydown', resetActivity);
      window.removeEventListener('scroll', resetActivity);
      if (idleCheckInterval.current) clearInterval(idleCheckInterval.current);
    };
  }, [isStarted, result, isProctored, handleViolation]);

  // 1g. Âm thanh — 100% client-side (Web Audio API chuẩn), KHÔNG gọi Gemini. Phát hiện giọng
  // nói kéo dài bất thường (vd đọc câu hỏi cho 1 AI agent bên ngoài nghe) bằng cách đo mức
  // năng lượng (RMS) qua mic, không phân tích nội dung.
  useEffect(() => {
    if (!isStarted || result || !isProctored || !mediaStream) return;
    const audioTracks = mediaStream.getAudioTracks();
    if (audioTracks.length === 0) return;

    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const source = audioCtx.createMediaStreamSource(new MediaStream(audioTracks));
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      audioContextRef.current = audioCtx;
      audioAnalyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const VOICE_RMS_THRESHOLD = 25; // 0-255, ngưỡng thực nghiệm cho "có giọng nói" (vi phạm AUDIO_VOICE_DETECTED cũ, giữ nguyên)
      // Nhận biết tiếng nói (ghép với khẩu hình miệng, và bắt âm thanh khi không thấy môi mấp máy): nhạy hơn nhiều so với
      // ngưỡng cũ 25, tự thích nghi tiếng ồn nền nhưng có trần để âm thanh phát liên tục không bị coi là "nền" (xem voice.ts).
      const VOICE_LIMITS = { minRms: PROCTORING_THRESHOLDS.voiceMinRms, maxThreshold: PROCTORING_THRESHOLDS.voiceMaxThreshold, floorRise: PROCTORING_THRESHOLDS.voiceFloorRise };
      const VOICE_DURATION_MS = 5000;

      audioCheckInterval.current = setInterval(() => {
        analyser.getByteTimeDomainData(dataArray);
        let sumSquares = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const v = (dataArray[i] ?? 128) - 128;
          sumSquares += v * v;
        }
        const rms = Math.sqrt(sumSquares / dataArray.length);

        noiseFloorRef.current = nextNoiseFloor(noiseFloorRef.current, rms, VOICE_LIMITS.floorRise);
        const threshold = voiceThreshold(noiseFloorRef.current, VOICE_LIMITS);
        const hasVoice = rms > threshold;
        if (hasVoice) lastVoiceAtRef.current = Date.now();
        if (ambientRef.current === null) {
          ambientSamplesRef.current.push(rms);
          ambientRef.current = ambientNoise(ambientSamplesRef.current, PROCTORING_THRESHOLDS.ambientSamples);
        }
        voiceHistoryRef.current.push(hasVoice);
        if (voiceHistoryRef.current.length > PROCTORING_THRESHOLDS.voiceHistorySamples) voiceHistoryRef.current.shift();

        if (rms > VOICE_RMS_THRESHOLD) {
          if (voiceStartTime.current === null) voiceStartTime.current = Date.now();
          else if (Date.now() - voiceStartTime.current > VOICE_DURATION_MS) {
            handleViolation('AUDIO_VOICE_DETECTED', 'Phát hiện giọng nói kéo dài bất thường');
            voiceStartTime.current = null;
          }
        } else {
          voiceStartTime.current = null; // im lặng/tiếng ồn ngắn (ho...) reset, không cộng dồn
        }
      }, 500);
    } catch {
      // Trình duyệt không hỗ trợ AudioContext hoặc lỗi tạo — bỏ qua tín hiệu audio, không chặn thi.
    }

    return () => {
      if (audioCheckInterval.current) clearInterval(audioCheckInterval.current);
      audioContextRef.current?.close().catch(() => {});
      audioContextRef.current = null;
      audioAnalyserRef.current = null;
    };
  }, [isStarted, result, isProctored, mediaStream, handleViolation]);

  // 2b. Gemini Vision thật — chụp 1 khung hình, gửi BE xác minh (đếm người + hướng nhìn). Đây là
  // nguồn vi phạm hình ảnh được SERVER xác minh, khác hẳn face-api.js ở mục 2 (chỉ để hiển thị
  // badge, dễ bị can thiệp phía client). Dùng chung cho cả nhánh khẩn cấp (mục 2) và nhánh random
  // polling (mục 2b) — throttle chung qua `lastFrameSentAtRef`.
  const sendProctorFrame = useCallback((minThrottleMs: number) => {
    // Mặc định KHÔNG gửi ảnh webcam đi đâu (xem PROCTORING_FRAME_UPLOAD).
    if (!PROCTORING_FRAME_UPLOAD) return false;
    const video = videoRef.current;
    if (!video || video.paused || video.ended || !video.videoWidth || !attemptData) return false;
    if (Date.now() - lastFrameSentAtRef.current < Math.max(minThrottleMs, frameBackoffMsRef.current)) return false;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
      const base64 = dataUrl.split(',')[1];
      if (!base64) return false;

      lastFrameSentAtRef.current = Date.now();
      analyzeProctorFrameMutation(
        { attemptId: attemptData.attemptId, data: { imageBase64: base64, mimeType: 'image/jpeg', clientOffsetSec: getVideoOffsetSec() } },
        {
          onSuccess: (res) => {
            // BE bỏ qua lượt quét (hết chỗ/AI-worker bận): lùi nhịp gấp đôi (20s → tối đa 5 phút); có kết quả thì về bình thường.
            const skipped = !res.flagged && res.personCount == null && res.gazeDirection == null;
            frameBackoffMsRef.current = skipped ? Math.min(frameBackoffMsRef.current > 0 ? frameBackoffMsRef.current * 2 : 20_000, 300_000) : 0;
            if (res.flagged) {
              // Server xác nhận khung hình này có vi phạm → nhãn "Đã ghi nhận" trên đúng bộ phận đã gây ra nó.
              overlayRef.current?.markRecorded();
              setViolationCount(res.violationCount);
              const max = res.maxViolations || 3;
              if (res.shouldAutoSubmit) {
                toast.error(t('violationExceeded', { max }));
                submitExam(true);
              } else {
                toast.warning(t('violationAiWarn', { count: res.violationCount, max }));
              }
            }
          },
          // 429/503/lỗi mạng: lùi nhịp như trên, không báo gì cho học viên.
          onError: () => {
            frameBackoffMsRef.current = Math.min(frameBackoffMsRef.current > 0 ? frameBackoffMsRef.current * 2 : 20_000, 300_000);
          },
        }
      );
      return true;
    } catch {
      // Lỗi chụp/gửi frame — bỏ qua lần quét này, không chặn thi.
      return false;
    }
  }, [attemptData, analyzeProctorFrameMutation, submitExam, getVideoOffsetSec, t]);

  // `sendProctorFrame` đổi identity mỗi khi học viên chọn đáp án (phụ thuộc submitExam → answers). Đưa
  // vào deps của 2 effect bên dưới từng làm chúng chạy lại mỗi lần chọn đáp án: effect nhận diện khuôn
  // mặt bị clear interval rồi chỉ chờ sự kiện 'play' (video ĐÃ đang phát nên không bao giờ bắn lại) →
  // trạng thái camera đóng băng ở lần quét cuối; effect gửi khung random thì bị dời lịch liên tục.
  const sendProctorFrameRef = useRef(sendProctorFrame);
  useEffect(() => { sendProctorFrameRef.current = sendProctorFrame; }, [sendProctorFrame]);
  // Cùng lý do: `handleViolation` đổi identity khi đáp án đổi, nên effect quét mặt đọc qua ref để không bị dựng lại.
  const handleViolationRef = useRef(handleViolation);
  useEffect(() => { handleViolationRef.current = handleViolation; }, [handleViolation]);

  // 2. Face API Detection Loop — quét mỗi 2s (client-side, có thể bị bypass, chỉ để hiện badge
  // UX). Đồng thời làm "cò súng" sự kiện: nếu NO_FACE/MULTIPLE_FACES liên tục 3 chu kỳ (6s), lập
  // tức chụp 1 khung hình gửi khẩn lên Gemini xác minh (bypass chu kỳ random chờ ở mục 2b), thay
  // vì chờ tới lượt polling định kỳ như trước — vẫn giữ throttle tối thiểu 15s giữa 2 lần gửi để
  // chống spam nếu model FE bị nhiễu liên tục.
  useEffect(() => {
    if (!isProctored || !isStarted || !videoRef.current || !isModelLoaded || result || visionMode !== 'legacy') return;

    const video = videoRef.current;

    const startDetection = () => {
      if (detectInterval.current) clearInterval(detectInterval.current);

      detectInterval.current = setInterval(async () => {
        if (video.paused || video.ended) return;

        try {
          const faceapi = await import('@vladmandic/face-api');
          const detections = await faceapi.detectAllFaces(
            video,
            new faceapi.TinyFaceDetectorOptions({ inputSize: 160, scoreThreshold: 0.3 })
          ).withFaceLandmarks();

          let isAbnormal: boolean;
          let faceIssue: 'NO_FACE' | 'MULTIPLE_FACES' | null = null;

          if (detections.length === 0) {
            setFaceStatus('NO_FACE');
            faceIssue = 'NO_FACE';
            isAbnormal = true;
          } else if (detections.length > 1) {
            setFaceStatus('MULTIPLE_FACES');
            faceIssue = 'MULTIPLE_FACES';
            isAbnormal = true;
          } else {
            // Head-pose (mục 2c) — CÔ LẬP riêng, lỗi ở đây tuyệt đối không được làm hỏng nhánh
            // NO_FACE/MULTIPLE_FACES phía trên (bug thật 27/09/2026: dùng chung 1 try/catch khiến
            // lỗi head-pose nuốt mất luôn cảnh báo rời khung hình). Fail-open về FACE_FOUND.
            isAbnormal = false;
            try {
              const [single] = detections;
              if (single) {
                const pose = estimateHeadPose(single.landmarks);
                const baseline = headPoseBaselineRef.current;

                if (!baseline) {
                  // Đang gom mẫu hiệu chỉnh cá nhân (10s đầu, học viên nhìn thẳng bình thường) —
                  // chưa bật phát hiện quay đầu, coi như bình thường.
                  headPoseSamplesRef.current.push(pose);
                  if (headPoseSamplesRef.current.length >= HEAD_POSE_CALIBRATION_SAMPLES) {
                    const samples = headPoseSamplesRef.current;
                    headPoseBaselineRef.current = {
                      yaw: samples.reduce((s, p) => s + p.yaw, 0) / samples.length,
                      pitch: samples.reduce((s, p) => s + p.pitch, 0) / samples.length,
                    };
                  }
                } else {
                  const yawDeviation = Math.abs(pose.yaw - baseline.yaw);
                  const pitchDeviation = Math.abs(pose.pitch - baseline.pitch);
                  isAbnormal = yawDeviation > HEAD_POSE_YAW_THRESHOLD || pitchDeviation > HEAD_POSE_PITCH_THRESHOLD;
                }
              }
            } catch (poseErr) {
              console.error('[AntiCheat] head-pose estimation error (fail-open, bo qua):', poseErr);
              isAbnormal = false;
            }
            setFaceStatus(isAbnormal ? 'HEAD_TURNED' : 'FACE_FOUND');
          }

          if (!isAbnormal) {
            abnormalStreakRef.current = 0;
            return;
          }

          abnormalStreakRef.current += 1;
          if (abnormalStreakRef.current >= 3) {
            // Không có mặt / nhiều mặt kéo dài: tự ghi thành gợi ý cho giảng viên (BE chống trùng 20 giây mỗi loại).
            if (faceIssue === 'NO_FACE') handleViolationRef.current('NO_FACE', 'Không thấy khuôn mặt trong khung hình liên tục (trình duyệt đo, chỉ là gợi ý để giảng viên xem lại).');
            if (faceIssue === 'MULTIPLE_FACES') handleViolationRef.current('MULTIPLE_FACES', 'Có hơn một khuôn mặt trong khung hình liên tục (trình duyệt đo, chỉ là gợi ý để giảng viên xem lại).');
            sendProctorFrameRef.current(15_000);
            abnormalStreakRef.current = 0;
          }
        } catch (err) {
          console.error('[AntiCheat] face detection error:', err);
        }
      }, 2000); // Quét mỗi 2s
    };

    video.addEventListener('play', startDetection);
    // Video có thể ĐÃ đang phát lúc effect chạy (sự kiện 'play' đã bắn trước đó) — bật quét ngay.
    if (!video.paused && !video.ended) startDetection();
    return () => {
      video.removeEventListener('play', startDetection);
      if (detectInterval.current) clearInterval(detectInterval.current);
    };
  }, [isStarted, isProctored, isModelLoaded, result, visionMode]);

  // 2a'. Giám sát bằng MediaPipe (chỉ chạy khi visionMode === 'v2'); thay cho vòng quét face-api ở trên.
  const handleVisionFatal = useCallback((reason: string) => {
    console.warn('[Proctoring] MediaPipe không chạy được, quay về face-api:', reason);
    setFaceStatus('DETECTING');
    void loadLegacyFaceModels().then(() => setVisionMode('legacy'));
  }, [loadLegacyFaceModels]);
  useProctoringVision({
    enabled: isProctored && isStarted && !result && isModelLoaded && visionMode === 'v2',
    videoRef,
    isVoiceActive: () => Date.now() - lastVoiceAtRef.current < PROCTORING_THRESHOLDS.voiceWindowMs,
    voiceRatio: () => voiceRatio(voiceHistoryRef.current, PROCTORING_THRESHOLDS.voiceHistoryMinSamples),
    soundOnlyAllowed: () => ambientRef.current !== null && ambientRef.current <= PROCTORING_THRESHOLDS.ambientNoisyRms,
    onStatus: setFaceStatus,
    onEscalate: () => {
      // Gửi được khung hình thì lớp phủ nhớ các bộ phận đang đỏ lúc này để gán kết quả xác minh về sau.
      if (sendProctorFrameRef.current(15_000)) overlayRef.current?.noteFrameSent();
    },
    onFrame: (frame) => overlayRef.current?.pushFrame(frame),
    onObjects: (scan) => overlayRef.current?.pushObjects(scan),
    onViolation: handleViolation,
    onFatal: handleVisionFatal,
  });

  // 2b. Random polling (gaze/head-turn) — face-api không bắt được hướng nhìn, nên vẫn cần 1 chu kỳ
  // gửi ảnh ngẫu nhiên (30-60s, không cố định) để học viên không thể căn giờ gian lận.
  useEffect(() => {
    if (!PROCTORING_FRAME_UPLOAD || !isProctored || !isStarted || !videoRef.current || result || !attemptData) return;

    const scheduleNext = () => {
      // Có MediaPipe đo ánh mắt/đầu tại chỗ thì giãn Gemini ra 60–120s (giảm số lần gọi); đường cũ giữ 30–60s.
      const base = visionMode === 'v2' ? 60_000 : 30_000;
      const delay = base + Math.random() * base; // ngẫu nhiên để học viên không căn giờ
      proctorFrameInterval.current = setTimeout(() => {
        sendProctorFrameRef.current(0); // chu kỳ random tự thân đã cách nhau 30-60s, không cần throttle thêm
        scheduleNext();
      }, delay);
    };
    scheduleNext();

    return () => { if (proctorFrameInterval.current) clearTimeout(proctorFrameInterval.current); };
  }, [isStarted, isProctored, result, attemptData, visionMode]);

  // Yêu cầu bật Camera + Micro (nếu proctored)
  const startExam = useCallback(async () => {
    if (startExamLockRef.current) return;
    startExamLockRef.current = true;
    if (isProctored) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        mediaStreamRef.current = stream;
        setMediaStream(stream);

        try {
          const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
          screenStreamRef.current = screenStream;
        } catch {
          toast.warning(t('screenShareSkipped'));
        }
      } catch {
        toast.error(t('permissionDenied'));
        startExamLockRef.current = false;
        return;
      }
    }

    startQuiz(Number(quizId), {
      onSuccess: (data) => {
        startExamLockRef.current = false;
        // Máy chủ là nguồn quyết định bài thi có giám sát hay không (không tin tham số ?proctored= trên địa chỉ trang, người dùng sửa được).
        // Nếu địa chỉ báo không giám sát nhưng bài thi có giám sát: quay lại bước bật camera/micro thay vì vào thi không camera.
        if (data.isProctored && !isProctored) {
          toast.info(t('proctoredRequired'));
          stopAllMedia();
          router.replace(examInfoUrl({ proctored: 'true' }));
          return;
        }
        serverStartMsRef.current = data.remainingSeconds != null && data.durationMinutes
          ? Date.now() - (data.durationMinutes * 60 - data.remainingSeconds) * 1000
          : null;
        setAttemptData(data);
        // Vào làm tiếp lượt thi dở dang: lấy số vi phạm thật từ server thay vì hiện 0 cho tới vi phạm kế tiếp.
        setViolationCount(data.violationCount ?? 0);
        if (!isTakingMode) {
          if (isProctored) {
            toast.success(t('startedProctored'));
          } else {
            toast.success(t('started'));
          }
        }
        let url = `/exam/${quizId}?mode=taking`;
        if (proctoredParam) url += `&proctored=${proctoredParam}`;
        if (returnUrl) url += `&returnUrl=${encodeURIComponent(returnUrl)}`;
        router.push(url);
      },
      onError: (err: unknown) => {
        if (err instanceof ApiError && (err.status === 404 || err.status === 500)) {
          toast.error(t('removedToast'));
        } else {
          toast.error(err instanceof ApiError && err.message ? err.message : t('loadQuizError'));
        }
        stopAllMedia();
        startExamLockRef.current = false;
      }
    });
  }, [isProctored, quizId, startQuiz, stopAllMedia, proctoredParam, returnUrl, router, isTakingMode, examInfoUrl, t]);

  // Cập nhật isStarted dựa trên mode=taking và attemptData
  useEffect(() => {
    if (isTakingMode && attemptData) {
      setIsStarted(true);
    } else {
      setIsStarted(false);
    }
  }, [isTakingMode, attemptData]);

  // B. Giữ Viewport Khi F5: Gọi startExam nếu có mode=taking nhưng mất attemptData
  useEffect(() => {
    if (isTakingMode && !attemptData && !isStarting && !result) {
      startExam();
    }
  }, [isTakingMode, attemptData, isStarting, result, startExam]);

  // Đồng hồ đếm ngược tuyệt đối dựa vào startedAt
  useEffect(() => {
    // Thời lượng lấy từ máy chủ; tham số trên đường dẫn chỉ là dự phòng (người dùng sửa được).
    const examDurationMinutes = attemptData?.durationMinutes ?? (duration ? Number(duration) : undefined);
    if (!isStarted || !examDurationMinutes || result || !attemptData?.startedAt) return;

    const startedAtTimestamp = serverStartMsRef.current ?? (Array.isArray(attemptData.startedAt)
      ? new Date(
          attemptData.startedAt[0],
          (attemptData.startedAt[1] || 1) - 1,
          attemptData.startedAt[2] || 1,
          attemptData.startedAt[3] || 0,
          attemptData.startedAt[4] || 0,
          attemptData.startedAt[5] || 0
        ).getTime()
      : new Date(attemptData.startedAt).getTime());
    
    startTimeRef.current = new Date(startedAtTimestamp);
    const totalDurationSeconds = examDurationMinutes * 60;

    const updateTimer = () => {
      const elapsedSeconds = Math.floor((Date.now() - startedAtTimestamp) / 1000);
      const remainingSeconds = Math.max(0, totalDurationSeconds - elapsedSeconds);

      if (remainingSeconds <= 0) {
        if (timerRef.current) clearInterval(timerRef.current);
        setTimeLeft(0);
        toast.warning(t('timeUp'));
        setTimeout(() => submitExam(true), 300);
      } else {
        setTimeLeft(remainingSeconds);
      }
    };

    updateTimer(); // Call immediately
    timerRef.current = setInterval(updateTimer, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStarted, duration, result, attemptData?.startedAt]);

  // Gắn stream
  // BUG THẬT (26/09/2026, phát hiện lúc test camera/mic thật): trước đây có thêm 1 lệnh dừng
  // track khi `result` truthy — nhưng `setResult(data)` trong `submitExam` được gọi TRƯỚC
  // `await stopCompositeRecording()`, và `await` nhường quyền cho event loop khiến effect này
  // chạy NGAY (dừng cứng track camera/mic) TRONG LÚC MediaRecorder còn đang đợi `onstop` flush
  // chunk cuối — audio track bị dừng đột ngột (add trực tiếp, không clone) khiến recorder ra
  // blob rỗng, video KHÔNG BAO GIỜ được upload. `submitExam` đã có sẵn 1 lệnh dừng track ĐÚNG
  // CHỖ (sau khi upload xong) — lệnh ở đây hoàn toàn dư thừa và chính là nguồn gây race. Xoá
  // hẳn, không thay thế.
  useEffect(() => {
    if (isStarted && videoRef.current && mediaStream && !result) {
      videoRef.current.srcObject = mediaStream;
    }
  }, [isStarted, mediaStream, result]);

  // UC-ANTICHEAT (1.7) — bắt đầu ghi hình NGAY khi webcam đã sẵn sàng (gắn srcObject ở effect
  // trên). BUG THẬT (26/09/2026): trước đây BẮT BUỘC có `screenStreamRef.current` mới ghi —
  // nhưng lúc tới đây, việc xin quyền chia sẻ màn hình ở `startExam` đã CHẮC CHẮN chạy xong
  // (thành công hoặc bị từ chối/không hỗ trợ) vì nó `await` tuần tự TRƯỚC `startQuiz`/`isStarted`
  // — nên `screenStreamRef.current` luôn đã ở trạng thái cuối cùng tại đây, không có race
  // condition. Giờ chỉ cần `mediaStream` (webcam) là ghi được, màn hình chỉ là optional.
  useEffect(() => {
    if (isStarted && isProctored && mediaStream && !mediaRecorderRef.current && !result) {
      startCompositeRecording(mediaStream, screenStreamRef.current);
    }
  }, [isStarted, isProctored, mediaStream, result, startCompositeRecording]);

  // Format thời gian mm:ss
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  if (result) {
    const scoreNum = Number(result.score);
    const isPassed = scoreNum >= 5;
    const formatElapsed = (s: number) => {
      const m = Math.floor(s / 60);
      const sec = s % 60;
      return m > 0 ? t('elapsedMinSec', { m, s: sec }) : t('elapsedSec', { s: sec });
    };
    return (
      <div className="min-h-dvh bg-surface p-8">
        <div className="max-w-4xl mx-auto">
          {/* Kết quả chính */}
          <div className={`card p-6 text-center mb-8 border-t-4 ${isPassed ? 'border-success' : 'border-danger'}`}>
            <div className={`text-4xl mb-2 ${isPassed ? '' : ''}`}>{isPassed ? '🎉' : '📝'}</div>
            <h2 className={`text-xl font-bold mb-1 ${isPassed ? 'text-success' : 'text-danger'}`}>
              {isPassed ? t('resultPassed') : t('resultSubmitted')}
            </h2>
            <div className={`text-3xl font-extrabold my-2 ${isPassed ? 'text-success' : 'text-danger'}`}>
              {Number(result.score).toFixed(2).replace(/\.?0+$/, '')}/10
            </div>
            {result.timedOut && (
              <p role="alert" className="mt-4 rounded-xl border border-warning bg-streak-bg p-3 text-sm text-ink">
                {t('timedOutNotice')}
              </p>
            )}
            <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-xs ${result.timedOut ? 'hidden' : ''}`}>
              <div className="bg-surface-hover rounded-xl p-3">
                <div className="text-ink-muted text-xs font-semibold uppercase mb-1">{t('statCorrect')}</div>
                <div className="text-2xl font-bold text-success">{result.correctCount}</div>
              </div>
              <div className="bg-surface-hover rounded-xl p-3">
                <div className="text-ink-muted text-xs font-semibold uppercase mb-1">{t('statWrong')}</div>
                <div className="text-2xl font-bold text-danger">{result.totalQuestions - result.correctCount}</div>
              </div>
              <div className="bg-surface-hover rounded-xl p-3">
                <div className="text-ink-muted text-xs font-semibold uppercase mb-1">{t('statTotal')}</div>
                <div className="text-2xl font-bold text-ink">{result.totalQuestions}</div>
              </div>
              <div className="bg-surface-hover rounded-xl p-3">
                <div className="text-ink-muted text-xs font-semibold uppercase mb-1">{t('statTime')}</div>
                <div className="text-sm font-bold text-ink">{formatElapsed(elapsedSeconds)}</div>
              </div>
            </div>
            {submitTime && (
              <p className="text-xs text-ink-muted mt-4">
                {t('submittedAt', { time: submitTime.toLocaleString('vi-VN') })}
              </p>
            )}
            <div className="flex justify-center gap-4 mt-8 flex-wrap">
              <button
                onClick={() => {
                  if (returnUrl) {
                    router.push(returnUrl);
                  } else {
                    router.push('/my-courses');
                  }
                }}
                className="bg-accent text-white px-6 py-2 rounded-lg font-semibold text-sm shadow-lg hover:bg-accent-hover transition"
              >
                {t('backToCourse')}
              </button>
              <button
                onClick={() => {
                  resetAttemptState();
                  router.replace(examInfoUrl());
                }}
                className="bg-surface-hover text-ink px-6 py-2 rounded-lg font-semibold text-sm shadow-sm border border-line hover:bg-line transition"
              >
                {t('backToHistory')}
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {!result.timedOut && <h3 className="text-lg font-bold mb-2">{t('detailsTitle')}</h3>}
            {!result.timedOut && (result.details?.length ?? 0) === 0 && (
              <p className="rounded-lg border border-line bg-surface p-4 text-sm text-ink-muted">{t('noDetails')}</p>
            )}
            {(() => {
              const resPerPage = 5;
              const totalResPages = Math.ceil((result.details?.length || 0) / resPerPage);
              const rStart = (resultPage - 1) * resPerPage;
              const rEnd = resultPage * resPerPage;
              return (
                <>
                {result.details?.slice(rStart, rEnd).map((detail, idx) => (
              <div key={detail.questionId} className={`card p-4 border-l-4 ${detail.isCorrect === null ? 'border-line bg-surface' : (detail.isCorrect ? 'border-success' : 'border-danger')}`}>
                <div className="flex justify-between items-start mb-2">
                  <h4 className="font-bold text-sm">{t('questionN', { n: rStart + idx + 1 })}</h4>
                  {detail.isCorrect === true ? (
                    <span className="text-success font-bold bg-success-tint px-2 py-0.5 rounded text-xs">{t('correctMark')}</span>
                  ) : detail.isCorrect === false ? (
                    <span className="text-danger font-bold bg-danger/5 px-2 py-0.5 rounded text-xs">{t('wrongMark')}</span>
                  ) : (
                    <span className="text-ink-muted font-bold bg-surface-hover px-2 py-0.5 rounded border border-line text-xs">{detail.selectedOptionIds?.length ? t('recorded') : t('blank')}</span>
                  )}
                </div>
                
                {detail.topicTag && (
                  <div className="mb-2 inline-block bg-accent/10 text-accent font-semibold text-xs px-2 py-1 rounded-md">
                    {t('topic', { topic: detail.topicTag })}
                  </div>
                )}
                <p className="mb-3 text-sm">{detail.content}</p>

                <div className="space-y-1.5 mb-4">
                  {detail.options.map(opt => {
                    const isSelected = detail.selectedOptionIds?.includes(opt.id);
                    const isCorrect = detail.isCorrect !== null && detail.correctOptionIds?.includes(opt.id);
                    let style = "p-3 border rounded-lg text-sm ";
                    if (isCorrect) style += "border-success bg-success-tint text-success-ink font-medium";
                    else if (isSelected) style += detail.isCorrect === null ? "border-accent bg-accent/5 text-accent-dark font-medium" : "border-danger bg-danger/5 text-danger";
                    else style += "border-line text-ink-muted opacity-70";

                    return (
                      <div key={opt.id} className={style}>
                        {opt.content} {isSelected && !isCorrect && t('youChose')} {isCorrect && t('correctAnswer')}
                      </div>
                    );
                  })}
                </div>

                {detail.isCorrect === false && (
                  <div className="mt-4 pt-4 border-t border-line">
                    <div className="flex flex-wrap gap-4 mb-3">
                      {!explanations[detail.questionId] && (
                        <button
                          onClick={() => handleExplain(detail.questionId, detail.selectedOptionIds?.[0] || null)}
                          className="text-accent text-sm font-semibold hover:underline flex items-center gap-1"
                        >
                          {t('askTutor')}
                        </button>
                      )}
                      {detail.referenceLessonId && (
                        <a 
                          href={`/learn/${detail.referenceLessonId}${detail.videoTimestamp ? `?seek=${detail.videoTimestamp}` : ''}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent text-sm font-semibold hover:underline flex items-center gap-1"
                        >
                          {t('reviewTheory')}
                        </a>
                      )}
                    </div>
                    {explanations[detail.questionId] && (
                      <div className="bg-accent/5 p-4 rounded-lg border border-accent/15">
                        <div className="flex items-center gap-2 font-bold text-accent-dark mb-2">
                          <span>{t('tutorExplains')}</span>
                          {explanations[detail.questionId]?.loading && <span className="animate-pulse text-accent">{t('thinking')}</span>}
                        </div>
                        {explanations[detail.questionId]?.text && (
                          <div className="text-sm text-ink leading-relaxed">
                            <MarkdownRenderer content={explanations[detail.questionId]!.text!} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
                {totalResPages > 1 && (
                  <div className="flex justify-between items-center mt-4">
                    <button disabled={resultPage === 1} onClick={() => setResultPage(p => p - 1)} className="px-4 py-1.5 border border-line rounded-lg text-sm font-semibold disabled:opacity-50">{t('prevPage')}</button>
                    <span className="text-sm font-medium text-ink-muted">Trang {resultPage}/{totalResPages}</span>
                    <button disabled={resultPage === totalResPages} onClick={() => setResultPage(p => p + 1)} className="px-4 py-1.5 border border-line rounded-lg text-sm font-semibold disabled:opacity-50">{t('nextPage')}</button>
                  </div>
                )}
                </>
              );
            })()}
          </div>
        </div>
      </div>
    );
  }

  if (!isStarted) {
    const parseDate = (d: string | number[] | undefined) => {
      if (!d) return 0;
      if (Array.isArray(d)) {
        // Jackson LocalDateTime array: [year, month, day, hour, minute, second]
        return new Date(d[0] || 0, (d[1] || 1) - 1, d[2] || 1, d[3] || 0, d[4] || 0, d[5] || 0).getTime();
      }
      return new Date(d).getTime();
    };

    const sortedHistory = [...(history || [])].sort((a, b) => parseDate(a.submittedAt) - parseDate(b.submittedAt));
    const ongoingAttempt = history?.find(h => h.status === 'IN_PROGRESS');
    const HISTORY_PREVIEW = 5;
    // Mới nhất lên đầu; giữ số thứ tự lượt gốc (lượt 35 vẫn là 35).
    const historyRows = sortedHistory
      .map((h, index) => ({ h, index }))
      .filter(({ h }) => h.status !== 'IN_PROGRESS')
      .reverse();
    const visibleHistoryRows = showAllHistory ? historyRows : historyRows.slice(0, HISTORY_PREVIEW);
    const completedAttempts = sortedHistory.filter(h => h.status === 'COMPLETED');
    const completedCount = completedAttempts.length;
    const highestAttempt = completedAttempts.length > 0 
      ? completedAttempts.reduce((prev, current) => {
          const prevScore = prev?.score || 0;
          const currentScore = current?.score || 0;
          return currentScore > prevScore ? current : prev;
        }, completedAttempts[0])
      : null;
    const isClosed = endTime ? new Date() > new Date(endTime) : false;
    const isNotOpenYet = startTime ? new Date() < new Date(startTime) : false;
    const maxAtt = parseInt(maxAttempts || '0');
    const canStartNewAttempt = !maxAttempts || maxAtt <= 0 || completedCount < maxAtt;
    const isArchivedQuiz = history?.some(h => h.isArchived) || false;

    return (
      <div className="min-h-dvh bg-surface p-4 sm:p-8">
        <div className="max-w-5xl mx-auto mt-4 sm:mt-8">
          <div className="flex items-center gap-2 mb-6 flex-wrap">
            <button onClick={() => router.push('/my-courses')} className="text-accent hover:underline text-sm font-semibold whitespace-nowrap">{t('myCourses')}</button>
            {title.split(' / ').map((part, idx, arr) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="text-ink-muted">/</span>
                {idx < arr.length - 1 ? (
                  <button 
                    onClick={() => router.push(returnUrl || '/my-courses')} 
                    className="text-accent hover:underline text-sm font-semibold whitespace-nowrap"
                  >
                    {part}
                  </button>
                ) : (
                  <span className="text-ink text-sm font-medium">{part}</span>
                )}
              </div>
            ))}
          </div>

          <div className="bg-surface border border-line rounded-xl shadow-sm overflow-hidden mb-8">
            <div className="flex items-start gap-4 p-6 border-b border-line bg-surface-hover">
              <div className="w-14 h-14 rounded-md flex items-center justify-center font-bold text-2xl shadow-sm bg-accent text-white flex-shrink-0">
                📝
              </div>
              <div>
                <div className="text-xs text-ink-muted uppercase font-bold tracking-wider mb-1">{isProctored ? t('quizTypeProctored') : t('quizType')}</div>
                <h3 className="font-display font-bold text-ink text-2xl">{title}</h3>
              </div>
            </div>

            <div className="p-6 sm:p-8 text-sm text-ink space-y-8">
              <div className="flex flex-col md:flex-row gap-8">
                <div className="flex-1 space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="w-24 font-semibold text-ink-muted">{t('opensAt')}</span>
                    <span className="font-medium text-ink">{startTime ? new Date(startTime).toLocaleString('vi-VN') : t('unlimited')}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-24 font-semibold text-ink-muted">{t('closesAt')}</span>
                    <span className="font-medium text-ink">{endTime ? new Date(endTime).toLocaleString('vi-VN') : t('unlimited')}</span>
                  </div>
                </div>

                <div className="flex-1 space-y-4 border-t md:border-t-0 md:border-l border-line pt-4 md:pt-0 md:pl-8">
                  <div className="flex items-center gap-3">
                    <span className="w-32 font-semibold text-ink-muted">{t('questionCountLabel')}</span>
                    <span className="font-medium text-ink">{questionCount ? t('questionCountValue', { count: questionCount }) : '...'}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-32 font-semibold text-ink-muted">{t('durationLabel')}</span>
                    <span className="font-medium text-ink">{duration ? t('durationValue', { n: duration }) : t('unlimited')}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="w-32 font-semibold text-ink-muted">{t('attemptsLabel')}</span>
                    <span className="font-medium text-ink">{maxAttempts ? t('attemptsValue', { n: maxAttempts }) : t('unlimited')}</span>
                  </div>
                </div>
              </div>

              {isProctored && (
                <div className="bg-danger/5 border border-danger/30 rounded-lg p-4 mt-6">
                  <p className="text-danger font-semibold text-sm flex items-center gap-2">
                    {t('proctoredNote')}
                  </p>
                  <h4 className="mt-4 mb-1 text-sm font-bold text-ink">{t('rulesTitle')}</h4>
                  <p className="m-0 text-sm text-ink-muted">{t('rulesIntro')}</p>
                  <ol className="mt-3 mb-0 list-decimal space-y-1.5 pl-5 text-sm text-ink">
                    {(['rule1', 'rule2', 'rule3', 'rule4', 'rule5', 'rule6'] as const).map((key) => (
                      <li key={key}>{t(key, { days: PROCTORING_RECORDING_RETENTION_DAYS })}</li>
                    ))}
                  </ol>
                  <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={rulesAccepted}
                      onChange={(e) => setRulesAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-accent"
                    />
                    <span>{t('ackLabel')}</span>
                  </label>
                </div>
              )}
            </div>
          </div>

          <div className="mb-8">
            {highestAttempt && (
              <div className="mb-8 p-6 bg-success-tint border border-success/30 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
                <div>
                  <h3 className="text-success-ink font-extrabold text-xl">{t('officialScore')}</h3>
                  <p className="text-success-ink text-sm mt-1 font-medium">{t('officialNote')}</p>
                </div>
                <div className="text-left sm:text-right bg-surface-raised px-6 py-3 rounded-xl shadow-sm border border-success/30 min-w-[140px]">
                  <div className="text-3xl font-black text-success">{formatScore(Number(highestAttempt.score), locale)} <span className="text-success text-xl">/ 10</span></div>
                  <div className="text-success-ink font-bold mt-1 text-sm">{t('correctOfTotal', { correct: highestAttempt.correctCount, total: highestAttempt.totalQuestions })}</div>
                </div>
              </div>
            )}

            <h3 className="text-xl font-bold text-ink mb-4">{t('previousTitle')}</h3>
            <div className="overflow-hidden border border-line rounded-xl shadow-sm bg-surface">
              {/* (26/09/2026, sửa lỗi) — `overflow-x-auto` ở đây (thay vì chỉ `overflow-hidden`
                  ở khung ngoài) để bảng cuộn ngang được trên điện thoại thay vì bị bóp cột. */}
              <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-surface-hover text-ink font-semibold border-b border-line">
                  <tr>
                    <th className="px-6 py-4">{t('colAttempt')}</th>
                    <th className="px-6 py-4">{t('colStatus')}</th>
                    <th className="px-6 py-4 text-center">{t('colResult')}</th>
                    <th className="px-6 py-4 text-center">{t('colReview')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sortedHistory.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-ink-muted">
                        {t('noAttempts')}
                      </td>
                    </tr>
                  ) : (
                    visibleHistoryRows.map(({ h, index }) => {
                      const formatSubmittedAt = (d: string | number[]) => {
                        if (Array.isArray(d)) {
                          return new Date(d[0] || 0, (d[1] || 1) - 1, d[2] || 1, d[3] || 0, d[4] || 0, d[5] || 0).toLocaleString('vi-VN');
                        }
                        return new Date(d).toLocaleString('vi-VN');
                      };

                      return (
                        <tr key={h.id} className="hover:bg-surface-hover transition-colors">
                          <td className="px-6 py-4 font-bold text-ink">{index + 1}</td>
                          <td className="px-6 py-4">
                            <div className="font-medium text-success">{t('done')}</div>
                            <div className="text-ink-muted text-xs mt-1">{t('submittedOn', { time: formatSubmittedAt(h.submittedAt) })}</div>
                          </td>
                          <td className="px-6 py-4 text-center">
                            <div className="font-bold text-lg text-ink">{formatScore(Number(h.score), locale)}/10</div>
                            <div className="text-xs text-ink-muted mt-1">{t('correctOfTotal', { correct: h.correctCount, total: h.totalQuestions })}</div>
                            {h.originalScore != null && (
                              <div className="text-xs font-semibold text-streak-ink mt-1">
                                {h.reviewStatus === 'INVALIDATED'
                                  ? t('rowCancelled')
                                  : t('rowAdjusted', { before: formatScore(Number(h.originalScore), locale) })}
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-4 text-center">
                            {h.allowReview === false ? (
                              <span className="text-ink-muted text-sm font-semibold opacity-60 cursor-not-allowed" title={t('noReviewTitle')}>{t('scoreOnly')}</span>
                            ) : (
                              <Link href={`/exam/${quizId}/history?attemptId=${h.id}`} className="text-accent font-semibold hover:underline">
                                {t('viewDetails')}
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              </div>
            </div>
            {historyRows.length > HISTORY_PREVIEW && (
              <button
                type="button"
                onClick={() => setShowAllHistory((v) => !v)}
                className="mt-3 text-sm font-semibold text-accent hover:underline"
              >
                {showAllHistory ? t('historyShowLess') : t('historyShowMore', { count: historyRows.length - HISTORY_PREVIEW })}
              </button>
            )}
          </div>

          <div className="flex flex-col items-center mt-8 space-y-4 pb-8">
            {ongoingAttempt ? (
              <button
                onClick={startExam}
                disabled={isStarting}
                className="bg-accent hover:bg-accent-hover text-white font-bold py-3 px-8 rounded-full shadow-lg transition"
              >
                {isStarting ? t('preparing') : t('continueAttempt')}
              </button>
            ) : isNotOpenYet ? (
              <div className="text-warning font-bold p-4 bg-streak-bg rounded-lg">
                {t('notOpen')}
              </div>
            ) : isClosed ? (
              <div className="text-danger font-bold p-4 bg-danger/5 rounded-lg">
                {t('closed')}
              </div>
            ) : isArchivedQuiz ? (
              <div className="text-danger font-bold p-4 bg-danger/5 rounded-lg border border-danger/30 shadow-sm text-center">
                {t('archivedQuiz')}<br/>
                <span className="text-sm font-normal">{t('archivedHistoryOnly')}</span>
              </div>
            ) : !canStartNewAttempt ? (
              <button
                disabled
                className="bg-line text-ink-muted font-bold py-3 px-8 rounded-full cursor-not-allowed shadow-none"
              >
                {t('noAttemptsLeft', { done: completedCount, max: maxAtt })}
              </button>
            ) : (
              <button
                onClick={startExam}
                disabled={(!isProctored ? false : !isModelLoaded || !rulesAccepted) || isStarting}
                className="bg-accent hover:bg-accent-hover text-white font-bold py-3 px-8 rounded-full shadow-lg transition disabled:opacity-50"
              >
                {isStarting ? t('preparing') : (!isProctored ? t('startNew') : isModelLoaded ? t('startWithCamera') : t('loadingModel'))}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }


  const handleFirstSubmitClick = () => {
    if (!attemptData) return;
    const answeredCount = Object.keys(answers).filter(k => answers[Number(k)] && (answers[Number(k)]?.length || 0) > 0).length;
    if (answeredCount < attemptData.questions.length) {
      toast.warning(t('completeAll'));
    }
    setReviewPage(1);
    setShowReviewConfirm(true);
  };

  return (
    <div className="min-h-dvh bg-surface p-8">
      {/* Đang nộp bài: chặn mọi thao tác (không cho đổi đáp án/chuyển trang trong lúc chờ BE). */}
      {isSubmitting && (
        <div role="alertdialog" aria-live="assertive" className="fixed inset-0 z-[200] flex cursor-wait flex-col items-center justify-center gap-4 bg-ink/70 text-white">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
          <p className="text-lg font-bold">{t('submittingWait')}</p>
        </div>
      )}
      <div className="shell max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8 border-b border-line pb-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
              {isProctored ? <><span className="text-danger">🔴</span> {t('roomProctored')}</> : <>📄 {t('roomPlain')}</>}
            </h1>
            <p className="text-sm text-ink-muted mt-1">{t('quizCode', { id: String(quizId) })}</p>
          </div>
          <div className="flex items-center gap-6">
            {isProctored && (
              <div className="text-right">
                <div className="text-sm font-semibold text-ink-muted">{t('violationLabel')}</div>
                <div className={`text-xl font-bold ${violationCount >= (attemptData?.maxViolations || 3) - 1 ? 'text-danger' : 'text-warning'}`}>
                  {violationCount} / {attemptData?.maxViolations || 3}
                </div>
              </div>
            )}
          </div>
        </div>
        
        {showReviewConfirm ? (() => {
          const reviewPerPage = 10;
          const totalQ = attemptData?.questions.length || 0;
          const totalReviewPages = Math.ceil(totalQ / reviewPerPage);
          const reviewStart = (reviewPage - 1) * reviewPerPage;
          const reviewEnd = reviewPage * reviewPerPage;
          const answeredTotal = attemptData?.questions.filter(q => answers[q.id] && (answers[q.id]?.length || 0) > 0).length || 0;
          return (
          <div className="card p-5 max-w-2xl mx-auto w-full">
            <h2 className="text-base font-bold mb-1 text-center">{t('confirmTitle')}</h2>
            <p className="text-xs text-ink-muted text-center mb-3">{t.rich('answered', { done: answeredTotal, total: totalQ, b: (chunks) => <strong className={answeredTotal < totalQ ? 'text-danger' : 'text-success'}>{chunks}</strong> })}</p>
            <div className="space-y-1.5 mb-4">
              {attemptData?.questions.slice(reviewStart, reviewEnd).map((q, idx) => {
                const isAnswered = answers[q.id] && (answers[q.id]?.length || 0) > 0;
                return (
                  <div key={q.id} className={`py-2 px-3 border rounded flex items-center justify-between text-xs ${isAnswered ? 'bg-success-tint border-success/30' : 'bg-danger/5 border-danger/30'}`}>
                    <span className="font-bold">{t('questionN', { n: reviewStart + idx + 1 })}</span>
                    <span className="font-semibold">{isAnswered ? t('answeredMark') : t('unansweredMark')}</span>
                  </div>
                );
              })}
            </div>
            {totalReviewPages > 1 && (
              <div className="flex justify-between items-center mb-4">
                <button disabled={reviewPage === 1} onClick={() => setReviewPage(p => p - 1)} className="px-3 py-1 border border-line rounded text-xs font-semibold disabled:opacity-50">{t('prev')}</button>
                <span className="text-xs text-ink-muted">Trang {reviewPage}/{totalReviewPages}</span>
                <button disabled={reviewPage === totalReviewPages} onClick={() => setReviewPage(p => p + 1)} className="px-3 py-1 border border-line rounded text-xs font-semibold disabled:opacity-50">{t('next')}</button>
              </div>
            )}
            <div className="flex flex-col gap-2 pt-3 border-t border-line">
              <button onClick={() => submitExam(false)} disabled={isSubmitting} className="w-full bg-accent text-white font-bold py-2.5 rounded-full hover:bg-accent-hover transition-colors shadow-lg text-sm">
                {isSubmitting ? t('submitting') : t('confirmSubmit')}
              </button>
              <button onClick={() => setShowReviewConfirm(false)} className="w-full text-ink-muted font-semibold hover:text-ink text-xs py-1">
                {t('backToExam')}
              </button>
            </div>
          </div>
          );
        })() : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
    
          <div className="col-span-2 flex flex-col gap-6">
            {attemptData?.questions
              .slice((currentPage - 1) * questionsPerPage, currentPage * questionsPerPage)
              .map((q, idx) => (
              <div key={q.id} id={`question-${q.id}`} className="card p-6">
                <div className="flex justify-between items-start mb-4">
                  <h3 className="font-bold text-lg">{t('questionHeading', { n: (currentPage - 1) * questionsPerPage + idx + 1 })}</h3>
                  <button 
                    onClick={() => setFlagged(prev => ({ ...prev, [q.id]: !prev[q.id] }))}
                    className={`text-xl ${flagged[q.id] ? 'text-danger' : 'text-line-soft hover:text-red-200'}`}
                    title={t('flagForReview')}
                  >
                    🚩
                  </button>
                </div>
                <p className="text-sm mb-6">{q.content}</p>

                {q.isMultipleChoice && <div className="text-sm text-ink-muted italic mb-4">{t('multipleHint')}</div>}
                <div className="space-y-3">
                  {q.options.map((opt) => {
                    const isSelected = answers[q.id]?.includes(opt.id);
                    return (
                    <label key={opt.id} className="flex items-center gap-3 p-3 border border-line rounded-lg hover:bg-surface-hover cursor-pointer">
                      <input
                        type={q.isMultipleChoice ? "checkbox" : "radio"}
                        name={`question_${q.id}`}
                        value={opt.id}
                        checked={isSelected || false}
                        onChange={() => {
                          if (q.isMultipleChoice) {
                            setAnswers(prev => {
                              const curr = prev[q.id] || [];
                              if (curr.includes(opt.id)) return { ...prev, [q.id]: curr.filter(id => id !== opt.id) };
                              return { ...prev, [q.id]: [...curr, opt.id] };
                            });
                          } else {
                            setAnswers(prev => ({ ...prev, [q.id]: [opt.id] }));
                          }
                        }}
                        className="w-4 h-4 text-accent"
                      />
                      <span className="text-sm">{opt.content}</span>
                    </label>
                  )})}
                </div>
              </div>
            ))}
            
            {attemptData?.questions && attemptData.questions.length > questionsPerPage && (
              <div className="flex justify-between items-center mt-4">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(p => p - 1)}
                  className="px-4 py-2 border border-line rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  {t('prevPage')}
                </button>
                <span className="text-sm font-medium text-ink-muted">
                  Trang {currentPage} / {Math.ceil(attemptData.questions.length / questionsPerPage)}
                </span>
                <button
                  disabled={currentPage === Math.ceil(attemptData.questions.length / questionsPerPage)}
                  onClick={() => setCurrentPage(p => p + 1)}
                  className="px-4 py-2 border border-line rounded-lg text-sm font-semibold disabled:opacity-50"
                >
                  Trang sau
                </button>
              </div>
            )}
          </div>

          <div className="col-span-1">
            <div className="sticky top-24 w-full flex flex-col gap-3" style={{ maxHeight: "calc(100vh - 7rem)", overflowY: "auto" }}>
            {isProctored && (
              <div className="card overflow-hidden">
                <div className={`text-white text-xs font-bold p-2 text-center transition-colors ${faceStatus === 'DETECTING' ? 'bg-warning' :
                  faceStatus === 'FACE_FOUND' ? 'bg-success' : 'bg-danger animate-pulse'
                  }`}>
                  {faceStatus === 'DETECTING' && t('faceDetecting')}
                  {faceStatus === 'FACE_FOUND' && t('faceOk')}
                  {faceStatus === 'NO_FACE' && t('faceNone')}
                  {faceStatus === 'MULTIPLE_FACES' && t('faceMultiple')}
                  {faceStatus === 'HEAD_TURNED' && t('faceTurned')}
                  {faceStatus === 'EYE_AWAY' && t('faceEyeAway')}
                  {faceStatus === 'TALKING' && t('faceTalking')}
                  {faceStatus === 'OBJECT' && t('faceObject')}
                </div>
                <div className="relative">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full aspect-video object-cover bg-black"
                  />
                  {visionMode === 'v2' && isStarted && mediaStream && !result && (
                    <ProctorOverlay ref={overlayRef} labels={overlayLabels} />
                  )}
                </div>
                {visionMode === 'v2' && (
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-2 py-1.5 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success" />{t('overlay.legendSafe')}</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-warning" />{t('overlay.legendSuspicious')}</span>
                    <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-danger" />{t('overlay.legendViolation')}</span>
                  </div>
                )}
              </div>
            )}

            {/* Đồng hồ đếm ngược */}
            {isStarted && timeLeft !== null && (
              <div className={`flex items-center justify-center gap-2 font-mono text-2xl font-bold px-4 py-3 rounded-xl border-2 shadow-sm ${timeLeft <= 60 ? 'border-danger text-danger bg-danger/5 animate-pulse' :
                timeLeft <= 180 ? 'border-warning text-warning bg-streak-bg' :
                  'border-line text-ink bg-surface'
                }`}>
                <span>⏱</span>
                <span>{formatTime(timeLeft)}</span>
              </div>
            )}

            <button
              onClick={() => handleFirstSubmitClick()}
              disabled={isSubmitting}
              className="bg-ink text-white font-bold py-3 rounded-xl hover:opacity-90 disabled:opacity-50 shadow-lg w-full"
            >
              {isSubmitting ? t('submitting') : t('submitExam')}
            </button>

            <div className="card p-3">
              <div className="grid grid-cols-5 gap-2">
                {attemptData?.questions.map((q, idx) => {
                  const isAnswered = answers[q.id] && (answers[q.id]?.length || 0) > 0;
                  const isFlagged = flagged[q.id];
                  const pageOfQuestion = Math.ceil((idx + 1) / questionsPerPage);
                  return (
                    <button
                      key={q.id}
                      onClick={() => {
                        setCurrentPage(pageOfQuestion);
                        setTimeout(() => document.getElementById(`question-${q.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
                      }}
                      className={`flex flex-col h-9 w-full rounded overflow-hidden text-[10px] font-bold border transition-colors relative ${currentPage === pageOfQuestion && !isAnswered ? 'ring-2 ring-accent/50' : 'border-line'} hover:opacity-80`}
                    >
                      <div className="h-[70%] w-full flex items-center justify-center bg-surface text-ink border-b border-line/50">
                        {idx + 1}
                      </div>
                      <div className={`h-[30%] w-full flex items-center justify-center text-white text-[8px] ${isAnswered ? 'bg-success' : 'bg-danger'}`}>
                        {isAnswered ? '✓' : '✗'}
                      </div>
                      {isFlagged && <span className="absolute -top-1 -right-1 text-[10px] z-10">🚩</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            </div>
          </div>
        </div>
        )}
      </div>

      {archivedError.show && (
        <Modal open onClose={() => router.push(returnUrl ? returnUrl : '/my-courses')} bare ariaLabel={t('unavailableTitle')} role="alertdialog" closeOnBackdrop={false} className="bg-surface-raised rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-6">
              <h3 className="text-xl font-bold mb-2">{t('unavailableTitle')}</h3>
              <p className="text-ink-muted">{archivedError.message}</p>
              <div className="mt-6 flex justify-end">
                <button
                  onClick={() => router.push(returnUrl ? returnUrl : '/my-courses')}
                  className="bg-accent text-white px-5 py-2.5 rounded-lg font-semibold shadow-lg hover:bg-accent-hover transition-colors"
                >
                  {t('backToCourse')}
                </button>
              </div>
            </div>
          </Modal>
      )}

    </div>
  );
}
