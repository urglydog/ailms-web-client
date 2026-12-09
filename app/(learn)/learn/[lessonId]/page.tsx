'use client';

import dynamic from 'next/dynamic';

import { Modal } from '@/components/ui/Modal';

import { useQueryClient, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import { toast } from 'sonner';
import { CourseOverviewTab } from '@/components/course/CourseOverviewTab';
import { DualPlayer, type DualPlayerHandle } from '@/components/player/DualPlayer';
import { DubbingActivatePanel } from '@/components/player/DubbingActivatePanel';
import { DubbingBar } from '@/components/player/DubbingBar';
import { LessonSidebar } from '@/components/player/LessonSidebar';
import { materialsApi } from '@/lib/api/materials';
import { PipelineProgress } from '@/components/player/PipelineProgress';
import { TranscriptPanel } from '@/components/player/TranscriptPanel';
import { useActivateDubbing, useCancelDubbing } from '@/hooks/useDubbing';
import { useDubbingSocket } from '@/hooks/useDubbingSocket';
import { useEnrolledLessonPlayer } from '@/hooks/useEnrolledLessonPlayer';
import { useMyEnrollments } from '@/hooks/useEnrollments';
import { useLessonProgress, useLessonProgressFromState } from '@/hooks/useLessonProgress';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useLessonPlayer } from '@/hooks/usePublicCourses';
import { useVoiceOptions } from '@/hooks/useVoiceOptions';
import { api, ApiError, getOrCreateStreamSessionId } from '@/lib/api/client';
import { lessonPlayerApi } from '@/lib/api/lessonPlayer';
import type { CourseResource } from '@/lib/api/courseResourcesApi';
import { MonitorPlay, PanelRightClose, Sparkles } from 'lucide-react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useTranslations } from 'next-intl';
import { MAIN_TAB_KEYS, MOBILE_ONLY_TAB_KEYS, resolveLearnTab, type LearnTab, type MainTab } from '@/lib/learn/mainTabs';
import { MessageInstructorFloatingButton } from '@/components/course/MessageInstructorFloatingButton';
import { useSetLearnTitle, useSetLearnProgress } from '@/components/layout/LearnTitleContext';
import { getAccessToken } from '@/lib/auth/token';
import type { PipelineStep } from '@/types/domain';

// Hiệu năng đợt 9: trang học bài là trang nặng nhất của học viên. Các tab/panel dưới đây chỉ hiện khi người học
// bấm vào tab tương ứng (render có điều kiện theo mainTab/sidebarTab), nên tách thành chunk riêng, tải khi cần.
// Tab mặc định (Tổng quan, Transcript) và trình phát giữ import tĩnh để video hiện ngay.
const CourseGradebookTab = dynamic(() => import('@/components/course/CourseGradebookTab').then((m) => m.CourseGradebookTab), { ssr: false });
const CourseStudyPlanTab = dynamic(() => import('@/components/course/CourseStudyPlanTab').then((m) => m.CourseStudyPlanTab), { ssr: false });
const LessonAssignmentsList = dynamic(() => import('@/components/course/LessonAssignmentsList').then((m) => m.LessonAssignmentsList), { ssr: false });
const CourseResourcesTab = dynamic(() => import('@/components/course/CourseResourcesTab').then((m) => m.CourseResourcesTab), { ssr: false });
const ReviewsSection = dynamic(() => import('@/components/course/ReviewsSection').then((m) => m.ReviewsSection), { ssr: false });
const MaterialManager = dynamic(() => import('@/components/materials/MaterialManager').then((m) => m.MaterialManager), { ssr: false });
const TutorEmbedded = dynamic(() => import('@/components/tutor/TutorEmbedded').then((m) => m.TutorEmbedded), { ssr: false });
const NotesPanel = dynamic(() => import('@/components/learn/NotesPanel').then((m) => m.NotesPanel), { ssr: false });
const LiveChatPanel = dynamic(() => import('@/components/community/LiveChatPanel').then((m) => m.LiveChatPanel), { ssr: false });

type SidebarTab = 'content' | 'tutor';

/** Khóa dịch (`learn.tabs.*`) của từng tab dưới video; "Tài nguyên" đã gộp vào "Học liệu" (spec mục 7). */
const TAB_LABEL_KEYS: Record<LearnTab, string> = {
  lessons: 'lessons',
  tutor: 'tutor',
  overview: 'overview',
  'study-plan': 'studyPlan',
  qna: 'qna',
  notes: 'notes',
  materials: 'materials',
  transcript: 'transcript',
  gradebook: 'gradebook',
  reviews: 'reviews',
};

/** Thông báo khoá thống nhất cho 3 mục cần sở hữu khoá học (Hỏi đáp/Học liệu/Gia sư AI) — thay
 * cho khối CTA rời trước đây, giờ mỗi mục tự hiện đúng ngay trong tab/khu vực của nó. */
function LockedFeatureNotice({ feature, courseSlug }: { feature: string; courseSlug: string }) {
  const tp = useTranslations('learnPage');
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
      <div className="text-2xl">🔒</div>
      <p className="text-sm text-ink-muted">
        {tp('lockedNotice', { feature })}
      </p>
      <Link
        href={`/courses/${courseSlug}`}
        className="mt-1 rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark no-underline"
      >
        {tp('buyNow')}
      </Link>
    </div>
  );
}

/** Nhãn hiển thị cho từng `stage` do AI Worker publish — xem `app/redis_client.py::publish_progress`. */
const STAGE_LABEL_KEYS: Record<string, string> = {
  ASR: 'stageAsr',
  TRANSLATE: 'stageTranslate',
  TTS: 'stageTts',
  UPLOADING: 'stageUploading',
};

type StepTranslator = (key: string, values?: Record<string, string | number>) => string;

function makePrepareStep(tp: StepTranslator): PipelineStep {
  return { key: 'prepare', label: tp('stepPrepare'), done: false, active: true };
}

function makeFinalizeStep(tp: StepTranslator): PipelineStep {
  return { key: 'finalize', label: tp('stepFinalize'), done: false, active: false };
}

/** Dựng lại danh sách bước đầy đủ (2 bước cấp-job bọc quanh N bước/chunk) khi lần đầu biết
 * `totalChunks` thật — trước đó chỉ có `PREPARE_STEP` làm placeholder (xem `PREPARING` bên dưới).
 */
function buildChunkSteps(totalChunks: number, tp: StepTranslator): PipelineStep[] {
  return [
    { ...makePrepareStep(tp), done: true, active: false },
    ...Array.from({ length: totalChunks }, (_, i) => ({
      key: `chunk-${i}`,
      label: tp('chunkWaiting', { n: i + 1, total: totalChunks }),
      done: false,
      active: false,
    })),
    { ...makeFinalizeStep(tp) },
  ];
}

/**
 * Trang học bài — dịch từ nhánh `isPlayer` của design.
 *
 * Gộp 5 use case vào một màn:
 *  - UC11 Học thử Preview (khách ẩn danh, chỉ bài Preview — `useLessonPlayer`)
 *  - UC16/17 Dual Player + chọn ngôn ngữ cho học viên ĐÃ đăng nhập — `useEnrolledLessonPlayer`
 *  - UC18 kích hoạt lồng tiếng khi ngôn ngữ chưa có → panel `DubbingActivatePanel`
 *  - UC20 theo dõi tiến độ realtime → panel `PipelineProgress`
 *
 * Gọi CẢ HAI hook, mỗi hook tự `enabled` theo có/không JWT (loại trừ nhau — xem 2 dòng
 * `useEnrolledLessonPlayer`/`useLessonPlayer` bên dưới) rồi dùng dữ liệu của hook đang chạy: giữ
 * nguyên luồng khách xem thử dựng từ Giai đoạn 4, không phá khi thêm luồng đã đăng nhập.
 *
 * `videoRef`/`audioRef` được trang này sở hữu (không phải `DualPlayer`) để Giai đoạn 6 phần
 * F6.2 (`useLessonProgress`) dùng chung, đo đúng thời gian phát thật của video đang hiển thị.
 *
 * `<DualPlayer>` được mount CỐ ĐỊNH, không phụ thuộc `mode` — học viên luôn xem/nghe được (audio
 * gốc khi chưa chọn/chưa có bản lồng tiếng) kể cả lúc đang chọn ngôn ngữ hay đang chờ lồng tiếng
 * xử lý xong, vì có thể họ muốn xem tiếp trong lúc chờ thay vì nhìn màn hình chờ. `mode` giờ chỉ
 * quyết định 1 card trạng thái nhỏ hiển thị DƯỚI dropdown ngôn ngữ (không đè lên video).
 */

type PlayerMode = 'watching' | 'need-activation' | 'processing';

function LearnPageContent() {
  const params = useParams<{ lessonId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const t = useTranslations('learn');
  const tp = useTranslations('learnPage');
  const lessonId = Number(params.lessonId);
  const hasToken = !!getAccessToken();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;

  const enrolled = useEnrolledLessonPlayer(lessonId);
  const preview = useLessonPlayer(lessonId, { enabled: !hasToken });
  const lesson = hasToken ? enrolled.data : preview.data;
  const isLoading = hasToken ? enrolled.isLoading : preview.isLoading;
  const error = hasToken ? enrolled.error : preview.error;
  // Đang chuyển sang bài khác nhưng vẫn còn hiển thị dữ liệu bài CŨ (placeholder) — dùng để hiện
  // 1 chỉ báo nhỏ trên khung video, không che mất cả trang như `isLoading`.
  const isSwitchingLesson = (hasToken ? enrolled.isFetching : preview.isFetching) && !isLoading;
  useSetLearnTitle(lesson?.courseTitle);

  // Task 1 — progress bar trên thanh header màn hình học, tái dùng đúng progressPct đã có
  // ở "Khóa học của tôi" (BR-PROGRESS-02), không cần BE mới.
  const { data: myEnrollments } = useMyEnrollments();
  const currentEnrollment = myEnrollments?.find((e) => e.courseId === lesson?.courseId);
  useSetLearnProgress(currentEnrollment?.progressPct);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const dualPlayerRef = useRef<DualPlayerHandle>(null);
  const queryClient = useQueryClient();
  const sessionIdRef = useRef<string | null>(null);
  const [streamConflict, setStreamConflict] = useState(false);

  useEffect(() => {
    // BUG THẬT (12/10/2026, phát hiện khi vá lỗi tương tự bên mobile) — trước đây tạo sessionId
    // MỚI mỗi lần mount trang (`crypto.randomUUID()` ngay tại đây), rồi gửi heartbeat đầu tiên
    // với `force=true`. Hệ quả: chỉ cần MỞ trang bài học (chưa hề bấm play) là đã cưỡng chế giành
    // khoá "đang phát" từ bất kỳ thiết bị nào khác đang thật sự xem (xem
    // `PlayerHeartbeatService.processHeartbeat` — `force=true` LUÔN ghi đè session, không throw).
    // Giờ dùng `getOrCreateStreamSessionId()` — ID bền theo TRÌNH DUYỆT (localStorage), không đổi
    // mỗi lần vào bài học — và heartbeat đầu tiên đổi sang `force=false` (xem effect dưới).
    if (!sessionIdRef.current) {
      sessionIdRef.current = getOrCreateStreamSessionId();
    }
  }, [lessonId]);

  const { data: officialMaterials } = useQuery({
    queryKey: ['official-materials', lesson?.courseId],
    queryFn: () => materialsApi.getInstructorMaterials(lesson!.courseId),
    enabled: !!lesson?.courseId,
    staleTime: 0, // Cập nhật ngay khi tab mount (Test 2.1)
  });
  // Tài liệu đính kèm theo từng bài (20/09/2026, tính năng mới) — gộp vào sidebar "Nội dung khóa
  // học" thay vì chỉ nằm ở tab "Tài nguyên" tổng hợp riêng. Cùng endpoint `CourseResourcesTab`
  // đã dùng, chỉ khác là fetch ở đây để truyền xuống `LessonSidebar` lọc theo từng bài.
  const { data: courseResources } = useQuery({
    queryKey: ['student-course-resources', lesson?.courseId],
    queryFn: () => api.get<CourseResource[]>(`/api/v1/student/courses/${lesson!.courseId}/resources`),
    enabled: !!lesson?.courseId && !!lesson?.enrolled,
    staleTime: 0,
  });

  const currentLessonChapter = lesson?.chapters.find(c => c.lessons.some(l => l.lessonId === lessonId));
  const currentLessonMaterialCount = (officialMaterials?.filter(m => {
    if (m.assignments?.some(a => a.lessonId === lessonId)) return true;
    if (currentLessonChapter && m.assignments?.some(a => a.chapterId === currentLessonChapter.chapterId)) return true;
    return false;
  }).length || 0) + (courseResources?.filter(r => {
    if (r.lessonId === lessonId) return true;
    if (currentLessonChapter && r.chapterId === currentLessonChapter.chapterId) return true;
    return false;
  }).length || 0);

  // Dọn dẹp Draft rác của các Quiz đã bị xóa mềm (Graceful In-flight cleanup)
  useEffect(() => {
    // Chủ khoá (xem như học viên) không có bảng điểm học viên -> API trả 403; bỏ qua (27/11/2026).
    if (lesson?.courseId && userId && !lesson.viewerIsOwner) {
      api.get<{quizzes: {quizId: number, isDeleted: boolean}[]}>(`/api/v1/student/courses/${lesson.courseId}/gradebook`, { token: getAccessToken() ?? undefined }).then(gradebook => {
        const deletedQuizIds = new Set(gradebook.quizzes.filter(q => q.isDeleted).map(q => q.quizId.toString()));
        const keysToRemove: string[] = [];
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && (key.startsWith(`exam_draft_${userId}_`) || key.startsWith(`quiz_draft_${userId}_`))) {
              const qId = key.split('_').pop();
              if (qId && deletedQuizIds.has(qId)) {
                keysToRemove.push(key);
              }
            }
          }
          keysToRemove.forEach(k => localStorage.removeItem(k));
        } catch {}
      }).catch(() => {});
    }
  }, [lesson?.courseId, lesson?.viewerIsOwner, userId]);

  // `languages[].track` chỉ mới sau khi gọi lại API — cần refetch mỗi khi có track mới sẵn sàng
  // (BR-DUB-04 trả AVAILABLE ngay, hoặc job vừa COMPLETED), nếu không `available`/`track` trong
  // cache vẫn cũ dù backend đã có audio.
  const refetchLesson = useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: hasToken ? ['lessons', lessonId, 'player', 'enrolled'] : ['lessons', lessonId, 'player'],
      }),
    [queryClient, hasToken, lessonId],
  );

  const [activeLang, setActiveLang] = useState<string | null>(null);
  // UC20 mở rộng — giọng đọc đang chọn cho `activeLang` (null = chưa có ngôn ngữ nào chọn,
  // hoặc ngôn ngữ đó chỉ có 1 giọng nên không cần chọn). Reset mỗi khi đổi ngôn ngữ.
  const [selectedVoiceName, setSelectedVoiceName] = useState<string | null>(null);
  const { data: voiceOptions } = useVoiceOptions();
  const [mode, setMode] = useState<PlayerMode>('watching');
  const [steps, setSteps] = useState<PipelineStep[]>(() => [makePrepareStep(tp)]);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [activateError, setActivateError] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  // Giao diện tham khảo Udemy (06/09/2026) — tab dưới video (Tổng quan/Hỏi đáp/Đánh giá/Học liệu)
  // và tab trong sidebar (Nội dung khóa học/AI Gia sư), thay cho panel Gia sư AI trượt nổi + nút
  // "Mở Quản lý Học liệu AI" điều hướng sang trang riêng trước đây.
  // Màn rộng (lg) có sidebar riêng; màn hẹp thì "Bài giảng | AI Gia sư" thành 2 tab đầu dưới video.
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const mainTab: LearnTab = resolveLearnTab(searchParams.get('tab'), isDesktop);
  const visibleTabs: readonly LearnTab[] = isDesktop ? MAIN_TAB_KEYS : [...MOBILE_ONLY_TAB_KEYS, ...MAIN_TAB_KEYS];

  const setMainTab = (tab: LearnTab | MainTab) => {
    const newSearchParams = new URLSearchParams(searchParams.toString());
    newSearchParams.set('tab', tab);
    router.replace(`${pathname}?${newSearchParams.toString()}`, { scroll: false });
  };

  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('content');
  // Banner đầu tab Hỏi đáp: "Hỏi AI Gia sư trước" — desktop mở tab Gia sư ở sidebar, mobile chuyển tab.
  const openTutor = () => {
    if (isDesktop) {
      setSidebarCollapsed(false);
      setSidebarTab('tutor');
    } else {
      setMainTab('tutor');
    }
  };
  // (20/09/2026, tính năng mới) — thu gọn cột "Nội dung khóa học/AI Gia sư" để nhường thêm không
  // gian ngang cho video, chỉ áp dụng ở màn hình rộng (`lg:`) — dưới `lg` layout đã tự xếp chồng
  // dọc nên thu gọn không có ý nghĩa.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Ẩn/hiện phụ đề gốc & phụ đề đã dịch — mặc định TẮT, học viên chủ động tích chọn.
  const [showOriginalSub, setShowOriginalSub] = useState(false);
  const [showTranslatedSub, setShowTranslatedSub] = useState(false);
  // Giao diện tham khảo Udemy (06/09/2026) — nút Transcript trên thanh điều khiển video BẬT thì
  // tab "content" của sidebar hiện bản ghi lời thoại THAY CHO danh sách bài học (không phải 1 tab
  // riêng) — xem `TranscriptPanel.tsx`. `playerCurrentSec` chỉ được `DualPlayer` đẩy lên khi
  // `showTranscript` đang bật (tránh re-render trang liên tục lúc panel ẩn, mặc định).
  // (24/11/2026) Transcript là 1 tab dưới video; nút Transcript trên thanh điều khiển mở/đóng tab này.
  const showTranscript = mainTab === 'transcript';
  const [playerCurrentSec, setPlayerCurrentSec] = useState(0);
  // BUG THẬT (03/10/2026) — nguồn để `useLessonProgressFromState` biết video YouTube đang phát
  // hay không (xem `onPlayingChange` của `DualPlayer`).
  const [playerIsPlaying, setPlayerIsPlaying] = useState(false);

  // Chuyển bài học (`lessonId` đổi) giờ KHÔNG unmount lại component này nữa (nhờ
  // `placeholderData: keepPreviousData` ở 2 hook trên — xem đó để biết lý do), nên các state
  // RIÊNG CỦA TỪNG BÀI phải tự reset thủ công ở đây, nếu không sẽ bị "rò" từ bài cũ sang bài mới
  // (vd đang xem tiếng Nhật ở bài A thì bài B tự nhảy vào `mode="processing"` do lẫn state cũ).
  // Không reset `sidebarTab`/`autoNextEnabled` — đây là tuỳ chọn của học viên cho cả khoá học,
  // không phải theo từng bài, nên phải giữ nguyên khi chuyển bài (giống Udemy).
  //
  // `autoPlayIntent` (19/09/2026) — tự phát video ngay khi CHUYỂN sang bài khác (dù bấm "bài tiếp
  // theo" tự động hết video, hay tự bấm 1 bài khác trong sidebar), nhưng KHÔNG tự phát lúc mở
  // thẳng 1 đường link bài học lần đầu (`hasSeenLessonRef` mới là `false`). `<DualPlayer>` được
  // `key` theo `lesson.lessonId` (xem JSX bên dưới) nên chỉ cần đọc giá trị này đúng 1 lần lúc nó
  // remount, không cần đồng bộ lại giữa chừng.
  const hasSeenLessonRef = useRef(false);
  const [autoPlayIntent, setAutoPlayIntent] = useState(false);
  useEffect(() => {
    setMode('watching');
    setActiveLang(null);
    setSelectedVoiceName(null);
    setSteps([makePrepareStep(tp)]);
    setQuotaExceeded(false);
    setActivateError(null);
    setJobError(null);
    setShowOriginalSub(false);
    setShowTranslatedSub(false);
    setPlayerCurrentSec(0);
    setStreamConflict(false);
    setAutoPlayIntent(hasSeenLessonRef.current);
    hasSeenLessonRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy khi đổi bài, không chạy lại khi đổi ngôn ngữ giao diện
  }, [lessonId]);

  // Tự động chuyển sang bài tiếp theo khi phát hết bài hiện tại — nhớ lựa chọn của học viên giữa
  // các bài (localStorage), mặc định BẬT giống hành vi gốc của Udemy (nguồn tham khảo giao diện).
  const [autoNextEnabled, setAutoNextEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    try {
      return localStorage.getItem('lms:autoNextLesson') !== 'false';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('lms:autoNextLesson', String(autoNextEnabled));
    } catch {
      // Trình duyệt chặn localStorage (vd chế độ ẩn danh khắt khe) — bỏ qua, không phải chức năng cốt lõi.
    }
  }, [autoNextEnabled]);
  const activateDubbing = useActivateDubbing();
  const cancelDubbing = useCancelDubbing();

  // UC30 — mốc thời gian trong câu trả lời Gia sư AI (BR-TUTOR-02). `DualPlayer` che giấu 2 cơ
  // chế tua khác hẳn nhau (thẻ <video> cho UPLOAD, IFrame Player API cho YOUTUBE) sau 1
  // `seekTo()` chung qua `DualPlayerHandle` — trang này không cần biết đang phát nguồn nào.
  //
  // UC30 mở rộng (13/09/2026) — Gia sư AI giờ tìm kiếm xuyên suốt mọi bài trong khóa (không chỉ
  // bài đang mở), nên mốc thời gian trích dẫn có thể thuộc 1 bài KHÁC hẳn — `contextLessonId`
  // khác `lessonId` hiện tại thì điều hướng sang đúng bài đó, kèm `?seek=<giây>` trong URL để
  // trang mới TỰ tua tới đúng chỗ sau khi tải xong (xem effect `?seek=` bên dưới) — không còn bắt
  // học viên tự kéo tay tới mốc đã hiện sẵn trong câu trả lời như trước.
  const handleSeekToTimestamp = useCallback((sec: number, contextLessonId?: number | null) => {
    if (contextLessonId != null && contextLessonId !== lessonId) {
      router.push(`/learn/${contextLessonId}?seek=${Math.round(sec)}`);
      return;
    }
    dualPlayerRef.current?.seekTo(sec);
  }, [lessonId, router]);

  // UC30 mở rộng (13/09/2026) — xử lý `?seek=<giây>` do `handleSeekToTimestamp` ở TRANG NGUỒN gắn
  // vào URL lúc điều hướng sang bài này. `DualPlayer` có thể chưa sẵn sàng ngay lúc mount (video
  // chưa load xong metadata, hoặc IFrame YouTube chưa init) và `seekTo()` không báo lỗi khi gọi
  // lúc chưa sẵn sàng — không có tín hiệu "thất bại" rõ ràng để chờ đúng 1 lần, nên thử lại vài
  // lần trong ~2 giây thay vì gọi đúng 1 lần cho chắc.
  useEffect(() => {
    const seekParam = searchParams.get('seek');
    const sec = seekParam ? Number(seekParam) : NaN;
    if (isLoading || !lesson || !Number.isFinite(sec)) return;

    let attempts = 0;
    const intervalId = setInterval(() => {
      attempts += 1;
      dualPlayerRef.current?.seekTo(sec);
      if (attempts >= 5) clearInterval(intervalId);
    }, 400);

    const newSearchParams = new URLSearchParams(searchParams.toString());
    newSearchParams.delete('seek');
    router.replace(`${pathname}${newSearchParams.toString() ? `?${newSearchParams.toString()}` : ''}`, { scroll: false });

    return () => clearInterval(intervalId);
    // Chỉ cần chạy lại khi ĐỔI BÀI hoặc lúc tải bài xong, không phải mỗi lần
    // `searchParams`/`lesson`/`pathname`/`router` đổi tham chiếu (vd do `keepPreviousData` khi
    // chuyển bài — sẽ tua lặp lại không cần thiết).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lessonId, isLoading]);

  // UC20 — chỉ mở kết nối STOMP khi thật sự đang chờ pipeline chạy.
  const { lastEvent } = useDubbingSocket(mode === 'processing' ? lessonId : null);

  useEffect(() => {
    if (!lastEvent) return;

    if ('stage' in lastEvent) {
      // Sự kiện CHI TIẾT trong lúc 1 chunk đang xử lý dở — chỉ đổi NHÃN bước đang active,
      // không đụng tới done/failed (những cờ đó chỉ sự kiện cấp-chunk COMPLETED/FAILED mới
      // được quyết định, xem nhánh 'chunkIndex' bên dưới).
      const { stage, chunkIndex, totalChunks } = lastEvent;

      if (stage === 'PREPARING') {
        setSteps([makePrepareStep(tp)]);
        return;
      }

      if (stage === 'FINALIZING') {
        setSteps((prev) =>
          prev.map((step) =>
            step.key === 'finalize' ? { ...step, active: true } : { ...step, done: true, active: false },
          ),
        );
        return;
      }

      // ASR/TRANSLATE/TTS/UPLOADING — luôn kèm chunkIndex/totalChunks thật từ ai-worker.
      setSteps((prev) => {
        const size = totalChunks ?? 0;
        const chunkCount = prev.filter((s) => s.key.startsWith('chunk-')).length;
        const base = chunkCount === size ? prev : buildChunkSteps(size, tp);
        return base.map((step) => {
          if (step.key === `chunk-${chunkIndex}`) {
            return {
              ...step,
              label: tp('chunkStage', { n: (chunkIndex ?? 0) + 1, total: size, stage: STAGE_LABEL_KEYS[stage] ? tp(STAGE_LABEL_KEYS[stage]) : stage }),
              active: true,
            };
          }
          if (step.key === 'prepare') {
            return { ...step, done: true, active: false };
          }
          return step;
        });
      });
      return;
    }

    if ('chunkIndex' in lastEvent) {
      // Sự kiện CẤP-CHUNK — chunk vừa xong hẳn (thành công/thất bại), khác các sự kiện
      // "stage" ở trên (chunk đang xử lý dở).
      setSteps((prev) => {
        const size = lastEvent.totalChunks;
        const chunkCount = prev.filter((s) => s.key.startsWith('chunk-')).length;
        const base = chunkCount === size ? prev : buildChunkSteps(size, tp);
        return base.map((step) => {
          if (step.key === `chunk-${lastEvent.chunkIndex}`) {
            return {
              ...step,
              label: tp('chunkPlain', { n: lastEvent.chunkIndex + 1, total: size }),
              done: lastEvent.status === 'COMPLETED',
              failed: lastEvent.status === 'FAILED',
              active: false,
            };
          }
          return step;
        });
      });
      if (lastEvent.status === 'COMPLETED') {
        // BR-CHUNK-03 — mỗi chunk xong là một cơ hội để phát ngay (không chỉ chunk đầu):
        // refetch để `languages[].track.chunks` có file audio mới nhất, video đang mở sẵn
        // (mount cố định) sẽ tự động phát được ngay khi mốc thời gian chạm tới chunk đó.
        void refetchLesson();
      }
      return;
    }

    // Sự kiện CẤP-JOB — đây mới là lúc chắc chắn xong (đã concat + upload B2), không phải
    // chunk cuối "COMPLETED" (BR-CHUNK-05: còn phải ghép final.mp3 sau đó).
    if (lastEvent.status === 'COMPLETED') {
      void refetchLesson();
      setMode('watching');
    } else if (lastEvent.status === 'CANCELLED') {
      // UC20 — do CHÍNH học viên này (hoặc ai đó đang theo dõi cùng job) chủ động huỷ,
      // không phải lỗi — không hiện `jobError` (khối màu đỏ) cho trường hợp này.
      toast.info(tp('dubCancelled'));
      setMode('watching');
    } else {
      setJobError(
        lastEvent.status === 'SKIPPED'
          ? tp('dubSkipped')
          : tp('dubFailed'),
      );
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `tp` chỉ dùng để dựng nhãn bước, không cần chạy lại khi đổi ngôn ngữ
  }, [lastEvent, refetchLesson]);

  const handleCancelDubbing = () => {
    if (!activeLang) return;
    cancelDubbing.mutate(
      { lessonId, targetLanguage: activeLang },
      {
        // Không cần tự setMode('watching') ở đây — sự kiện WS "CANCELLED" job-level (publish
        // NGAY từ be/ khi huỷ, xem DubbingRequestService.cancelDubbing) sẽ tự làm việc đó qua
        // nhánh xử lý lastEvent ở trên, tránh 2 nơi cùng quyết định 1 việc.
        onError: (err) => {
          toast.error(err instanceof ApiError ? err.message : tp('dubCancelError'));
        },
      },
    );
  };

  // UC21 — ghi nhận tiến độ theo thời gian phát THẬT của thẻ <video> (play/pause/seeking ở cấp
  // hook, không quan tâm `mode`) — video giờ mount cố định và có thể đang phát audio gốc ngay cả
  // lúc `mode` khác 'watching' (đang chọn ngôn ngữ/đang chờ lồng tiếng), đó vẫn là thời gian xem
  // thật theo BR-PROGRESS-01 nên không có lý do loại trừ theo `mode` nữa. Chỉ cần đã đăng nhập và
  // biết chắc nguồn là UPLOAD (YouTube chưa có <video> để gắn `videoRef`, để dành việc sau).
  useLessonProgress(videoRef, lessonId, {
    initialPositionSec: lesson?.lastPositionSec ?? 0,
    enabled: hasToken && lesson?.videoSource === 'UPLOAD',
  });
  // BUG THẬT (03/10/2026) — nguồn YOUTUBE không có thẻ <video> để gắn listener như trên, nên
  // trước đây tiến độ xem KHÔNG BAO GIỜ được ghi nhận (học hết video YouTube vẫn không được đánh
  // dấu hoàn thành, không tính streak). Dùng `playerCurrentSec`/`playerIsPlaying` (DualPlayer tự
  // polling IFrame Player API rồi đẩy lên qua onTimeUpdate/onPlayingChange) thay cho videoRef.
  useLessonProgressFromState(lessonId, playerCurrentSec, playerIsPlaying, {
    initialPositionSec: lesson?.lastPositionSec ?? 0,
    enabled: hasToken && lesson?.videoSource === 'YOUTUBE',
  });

  // BR-PROGRESS-03 — YouTube không có <video> để tua lúc loadedmetadata như UPLOAD, nên tua tới vị
  // trí học dở ở lần phát ĐẦU TIÊN của bài (lúc này IFrame chắc chắn đã sẵn sàng nhận seekTo).
  const resumedLessonRef = useRef<number | null>(null);
  useEffect(() => {
    if (!playerIsPlaying || lesson?.videoSource !== 'YOUTUBE' || resumedLessonRef.current === lessonId) return;
    resumedLessonRef.current = lessonId;
    const resumeAt = lesson.lastPositionSec ?? 0;
    if (resumeAt > 3 && playerCurrentSec < resumeAt - 3) dualPlayerRef.current?.seekTo(resumeAt);
  }, [playerIsPlaying, lesson, lessonId, playerCurrentSec]);

  // Gửi heartbeat kiểm tra conflict (Task 10)
  useEffect(() => {
    if (!hasToken || !lessonId || streamConflict) return;
    
    // Gửi lần đầu khi vào bài
    const sendPing = async (force: boolean) => {
      if (!sessionIdRef.current) return;
      try {
        await lessonPlayerApi.sendHeartbeat(lessonId, sessionIdRef.current, navigator.userAgent, force);
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setStreamConflict(true);
          dualPlayerRef.current?.pause();
        }
      }
    };

    // `force=false` — chỉ CLAIM khoá nếu chưa ai giữ, hoặc chính thiết bị này (cùng sessionId bền
    // ở trên) đang giữ; thiết bị KHÁC thật sự đang giữ thì BE trả 409, hiện đúng modal xung đột
    // cho người VỪA MỞ trang này thay vì âm thầm cướp quyền của người đang xem thật.
    void sendPing(false);

    const intervalId = setInterval(() => {
      void sendPing(false);
    }, 20000);

    return () => clearInterval(intervalId);
  }, [hasToken, lessonId, streamConflict]);

  const handleResumeStream = async () => {
    if (!sessionIdRef.current) return;
    try {
      await lessonPlayerApi.sendHeartbeat(lessonId, sessionIdRef.current, navigator.userAgent, true);
      setStreamConflict(false);
      dualPlayerRef.current?.play();
    } catch {
      toast.error(tp('resumeError'));
    }
  };

  if (isLoading) {
    return <div className="p-16 text-center text-sm text-ink-muted">{tp('loadingLesson')}</div>;
  }

  if (error || !lesson) {
    return (
      <div className="shell flex flex-col items-center gap-3 py-20 text-center">
        <p className="text-sm text-ink-muted">
          {error instanceof ApiError
            ? error.message
            : tp('lessonNotFound')}
        </p>
        <Link href="/courses" className="text-sm font-semibold text-accent hover:underline">
          {tp('backToCourses')}
        </Link>
      </div>
    );
  }

  const activeLangLabel =
    lesson.languages.find((l) => l.code === activeLang)?.label ?? tp('selectedLanguage');
  const voicesForActiveLang = voiceOptions?.filter((v) => v.language === activeLang) ?? [];

  // Giao diện tham khảo Udemy (06/09/2026) — tự động chuyển bài. Không có field `nextLessonId`
  // riêng từ BE, tự làm phẳng `chapters[].lessons[]` (đã sắp theo `displayOrder`) rồi tìm bài NGAY
  // SAU bài hiện tại; bài cuối cùng của khoá học thì không có bài tiếp theo, giữ nguyên.
  const flatLessons = lesson.chapters.flatMap((c) => c.lessons);
  const currentLessonIndex = flatLessons.findIndex((l) => l.lessonId === lesson.lessonId);
  const nextLessonId =
    currentLessonIndex >= 0 && currentLessonIndex < flatLessons.length - 1
      ? (flatLessons[currentLessonIndex + 1]?.lessonId ?? null)
      : null;
  // UC30 mở rộng (13/09/2026) — tên bài để hiện kèm trong nút mốc thời gian khi Gia sư AI trích
  // dẫn 1 bài KHÁC bài đang mở (xem `MarkdownRenderer`/`TutorEmbedded`).
  const lessonTitleById = Object.fromEntries(flatLessons.map((l) => [l.lessonId, l.lessonTitle]));

  const handleVideoEnded = () => {
    if (autoNextEnabled && nextLessonId) {
      toast.info(tp('nextLesson'));
      router.push(`/learn/${nextLessonId}`);
    }
  };

  const handleToggleTranscript = () => {
    setMainTab(showTranscript ? 'overview' : 'transcript');
  };

  const handleSelectLanguage = (code: string) => {
    setActiveLang(code);
    const lang = lesson.languages.find((l) => l.code === code);
    // Ngôn ngữ chưa có AudioTrack → mở panel kích hoạt (UC18)
    setMode(lang?.available ? 'watching' : 'need-activation');
    // UC20 mở rộng — mặc định chọn sẵn giọng isDefault của ngôn ngữ MỚI (nếu có), học viên
    // đổi lại được trong `VoicePicker`; không tự ý giữ giọng của ngôn ngữ cũ.
    const defaultVoice = voiceOptions?.find((v) => v.language === code && v.isDefault);
    setSelectedVoiceName(defaultVoice?.voiceName ?? null);
  };

  const handleUseOriginal = () => {
    setActiveLang(null);
    setMode('watching');
    setSelectedVoiceName(null);
  };

  const handleActivate = () => {
    if (!activeLang) return;
    setQuotaExceeded(false);
    setActivateError(null);
    setJobError(null);

    activateDubbing.mutate(
      { lessonId, targetLanguage: activeLang, voiceName: selectedVoiceName },
      {
        onSuccess: (result) => {
          if (result.status === 'AVAILABLE') {
            // BR-DUB-04: đã có audioUrl sẵn — refetch để `languages[].track` có ngay, phát luôn.
            void refetchLesson();
            setMode('watching');
            return;
          }
          // CREATED hoặc PROCESSING (dedupe BR-DUB-05) — cả 2 trường hợp chỉ cần subscribe
          // đúng `/topic/dubbing/{lessonId}`; học viên thứ 2 chọn cùng ngôn ngữ trong lúc job
          // đang chạy sẽ nhận đúng luồng tiến độ của job đó, không tạo job mới.
          setMode('processing');
          setSteps([makePrepareStep(tp)]);
        },
        onError: (err) => {
          if (err instanceof ApiError && err.isQuotaExceeded) {
            setQuotaExceeded(true);
            return;
          }
          setActivateError(err instanceof ApiError ? err.message : tp('activateError'));
        },
      },
    );
  };

  // Danh sách bài giảng + Gia sư AI dùng chung cho sidebar (desktop) và tab dưới video (mobile);
  // chỉ một nơi được mount tại một thời điểm (theo `isDesktop`) nên không mở trùng kết nối gia sư.
  const renderLessonList = () =>
    lesson.chapters.length > 0 ? (
      <LessonSidebar
        chapters={lesson.chapters}
        currentLessonId={lesson.lessonId}
        officialMaterials={officialMaterials || []}
        resources={courseResources || []}
        sourceLanguage={lesson.sourceLanguage}
        enrolled={lesson.enrolled}
      />
    ) : (
      <p className="p-4 text-sm text-ink-muted">{t('sidebar.signInPrompt')}</p>
    );

  const renderTutor = () =>
    lesson.enrolled ? (
      <TutorEmbedded
        courseId={lesson.courseId}
        lessonId={lesson.lessonId}
        onSeek={handleSeekToTimestamp}
        lessonTitleById={lessonTitleById}
        onClose={() => {
          // Chỉ đóng phần Gia sư (về lại danh sách bài giảng), KHÔNG thu gọn cả cột bên phải.
          if (isDesktop) setSidebarTab('content');
          else setMainTab('lessons');
        }}
      />
    ) : (
      <div className="flex-1">
        <LockedFeatureNotice feature={tp('featureTutor')} courseSlug={lesson.courseSlug} />
      </div>
    );

  const doneCount = steps.filter((s) => s.done).length;
  const percent = steps.length > 0 ? Math.round((doneCount / steps.length) * 100) : 0;

  return (
    <div className="min-h-dvh bg-surface">
      {/* Trang học bài dùng khung riêng RỘNG HƠN `.shell` (max-w-shell = 1280px, dùng chung toàn
          site — không đụng vào, tránh ảnh hưởng mọi trang khác) — Udemy để trang xem bài học
          tràn gần hết chiều ngang trình duyệt thay vì bó trong khung nội dung thường, video vì
          vậy hiển thị to hơn hẳn thay vì còn dư 2 khoảng trống 2 bên. */}
      <div className="mx-auto w-full max-w-[1800px] px-0 pb-8 sm:px-4 sm:pt-4 md:px-6">
        {/* Giao diện tham khảo Udemy — tên khóa học đã chuyển lên thanh header dùng chung
            (`app/(learn)/layout.tsx`), sidebar "Nội dung khóa học" bên dưới đã tự nêu rõ đang ở
            bài nào (đánh dấu active) nên không cần lặp lại tên bài học ở đây nữa.
            Video lớn nhất, sidebar phải hẹp có tab, tab dưới video
            thay cho các khối CTA/card rời trước đây. */}
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-6 ${sidebarCollapsed ? 'lg:grid-cols-[minmax(0,1fr)]' : 'lg:grid-cols-[minmax(0,1fr)_360px]'}`}>
          {/* ── Cột phát bài giảng ── */}
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            {/* Video luôn hiển thị và phát được, bất kể mode — xem docblock đầu file.
                Bọc thêm 1 lớp `relative` để hiện chỉ báo nhỏ "Đang chuyển bài học" đè lên góc
                video trong lúc bài mới đang tải nền (`isSwitchingLesson`) — video/sidebar/tab
                vẫn giữ nguyên bài CŨ trên màn hình, không biến mất như trước. */}
            <div>
            <div className="relative">
              <DualPlayer
                // (19/09/2026) — `key` theo bài học ĐÃ TẢI XONG (`lesson.lessonId`, KHÔNG phải
                // `lessonId` từ URL) để remount đúng 1 LẦN DUY NHẤT sau khi dữ liệu bài mới sẵn
                // sàng — trong lúc đang tải (`isSwitchingLesson`), video bài CŨ vẫn tiếp tục phát
                // bình thường nhờ `keepPreviousData`, không remount sớm/thừa. Trước đây component
                // này không hề remount theo bài học — mọi lần đổi bài chỉ cập nhật prop, khiến
                // nhánh UPLOAD/YOUTUBE trong JSX bên dưới phải tự dò dẫm huỷ/tạo lại player, dễ vỡ
                // khi đổi NGUỒN video (UPLOAD ↔ YOUTUBE) giữa 2 bài liền kề (thường xảy ra khi
                // đổi chương). Remount sạch bằng `key` là cách chuẩn của React để "làm mới hoàn
                // toàn" một cây con khi danh tính của nó đổi, thay vì tự quản lý từng nhánh.
                key={lesson.lessonId}
                autoPlay={autoPlayIntent}
                ref={dualPlayerRef}
                videoSource={lesson.videoSource}
                videoUrl={lesson.videoUrl}
                youtubeId={lesson.youtubeId}
                track={lesson.languages.find((l) => l.code === activeLang)?.track ?? null}
                videoRef={videoRef}
                audioRef={audioRef}
                originalSubtitles={lesson.originalSubtitles}
                translatedSubtitles={lesson.languages.find((l) => l.code === activeLang)?.subtitles ?? []}
                showOriginalSub={showOriginalSub}
                showTranslatedSub={showTranslatedSub}
                onToggleShowOriginalSub={() => setShowOriginalSub((v) => !v)}
                onToggleShowTranslatedSub={() => setShowTranslatedSub((v) => !v)}
                onEnded={handleVideoEnded}
                onTimeUpdate={setPlayerCurrentSec}
                onPlayingChange={setPlayerIsPlaying}
                showTranscript={showTranscript}
                onToggleTranscript={handleToggleTranscript}
                autoNextEnabled={autoNextEnabled}
                onToggleAutoNext={() => setAutoNextEnabled((v) => !v)}
              />
              {isSwitchingLesson && (
                <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 rounded-full bg-ink/70 px-3 py-1.5 text-[12px] font-medium text-white">
                  <span className="h-3 w-3 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />
                  {tp('switching')}
                </div>
              )}
            </div>

            {lesson.languages.length > 0 && (
              <DubbingBar
                languages={lesson.languages}
                activeCode={activeLang}
                sourceLanguage={lesson.sourceLanguage}
                processing={mode === 'processing' && activeLang ? { code: activeLang, percent } : null}
                onSelect={handleSelectLanguage}
                onUseOriginal={handleUseOriginal}
                voices={voicesForActiveLang}
                selectedVoice={selectedVoiceName}
                onSelectVoice={setSelectedVoiceName}
              />
            )}
            </div>

            {mode === 'need-activation' && (
              <div className="card p-4">
                <DubbingActivatePanel
                  languageLabel={activeLangLabel}
                  onActivate={handleActivate}
                  onWatchOriginal={() => setMode('watching')}
                  quotaExceeded={quotaExceeded}
                  isSubmitting={activateDubbing.isPending}
                  voices={voicesForActiveLang}
                  selectedVoice={selectedVoiceName}
                  onSelectVoice={setSelectedVoiceName}
                />
                {activateError && (
                  <p className="mt-3 border-t border-line-soft pt-3 text-sm text-danger">{activateError}</p>
                )}
              </div>
            )}

            {mode === 'processing' && (
              <div className="card p-4">
                <PipelineProgress
                  steps={steps}
                  percent={percent}
                  onWatchOriginal={() => setMode('watching')}
                  onCancel={handleCancelDubbing}
                  isCancelling={cancelDubbing.isPending}
                />
                {jobError && (
                  <p className="mt-3 border-t border-line-soft pt-3 text-sm text-danger">{jobError}</p>
                )}
              </div>
            )}

            <h1 className="m-0 px-4 font-display text-xl font-semibold text-ink sm:px-0">{lesson.lessonTitle}</h1>

            {/* Tổng quan / Hỏi đáp / Đánh giá / Học liệu — thay cho panel Gia sư AI trượt nổi +
                nút "Mở Quản lý Học liệu AI" điều hướng trang riêng trước đây. */}
            <div className="overflow-hidden border-y border-line bg-surface-raised p-0 sm:rounded-card sm:border-x">
              <div className="flex items-stretch border-b border-line">
              <div role="tablist" aria-label={t('tabs.ariaLabel')} className="flex min-w-0 flex-1 overflow-x-auto">
                {visibleTabs.map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    onClick={() => setMainTab(key)}
                    aria-selected={mainTab === key}
                    className={`shrink-0 border-b-2 px-5 py-3 text-sm font-semibold transition-colors ${
                      mainTab === key
                        ? 'border-accent text-accent-dark'
                        : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                  >
                    {t(`tabs.${TAB_LABEL_KEYS[key]}` as Parameters<typeof t>[0])}
                    {key === 'materials' && currentLessonMaterialCount > 0 && (
                      <span className="ml-2 inline-flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[11px] font-medium text-white">
                        {currentLessonMaterialCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              {/* Chế độ rạp: ẩn sidebar để video chiếm toàn bộ bề ngang (chỉ màn rộng). */}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((v) => !v)}
                aria-pressed={sidebarCollapsed}
                title={sidebarCollapsed ? t('theatre.off') : t('theatre.on')}
                className={`hidden shrink-0 items-center gap-1.5 border-l border-line px-4 text-[13px] font-medium transition-colors lg:flex ${
                  sidebarCollapsed ? 'text-accent-dark' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <MonitorPlay size={16} aria-hidden />
                {sidebarCollapsed ? t('theatre.off') : t('theatre.on')}
              </button>
              </div>

              <div className={mainTab === 'lessons' || mainTab === 'tutor' || mainTab === 'transcript' ? '' : 'p-5'}>
                {mainTab === 'lessons' && renderLessonList()}
                {mainTab === 'tutor' && <div className="flex h-[70vh] min-h-[420px] flex-col">{renderTutor()}</div>}
                {mainTab === 'transcript' && (
                  <div className="h-[60vh] min-h-[360px] overflow-hidden">
                    <TranscriptPanel
                      originalSubtitles={lesson.originalSubtitles}
                      translatedSubtitles={lesson.languages.find((l) => l.code === activeLang)?.subtitles ?? []}
                      currentSec={playerCurrentSec}
                      onSeek={handleSeekToTimestamp}
                    />
                  </div>
                )}
                {mainTab === 'overview' && (
                  <CourseOverviewTab courseSlug={lesson.courseSlug} courseId={lesson.courseId} enrolled={lesson.enrolled} />
                )}

                {mainTab === 'study-plan' && (
                  lesson.enrolled ? (
                    <CourseStudyPlanTab 
                      courseId={lesson.courseId} 
                      completedLessonIds={lesson.chapters.flatMap(c => c.lessons).filter(l => l.isCompleted).map(l => l.lessonId)} 
                      allLessons={lesson.chapters.flatMap(c => c.lessons).map(l => ({ lessonId: l.lessonId, durationSec: l.durationSec }))}
                    />
                  ) : (
                    <LockedFeatureNotice feature={tp('featurePath')} courseSlug={lesson.courseSlug} />
                  )
                )}

                {mainTab === 'notes' && (
                  lesson.enrolled ? (
                    <NotesPanel
                      lessonId={lesson.lessonId}
                      currentSec={playerCurrentSec}
                      onSeek={(sec, noteLessonId) => handleSeekToTimestamp(sec, noteLessonId)}
                    />
                  ) : (
                    <LockedFeatureNotice feature={t('tabs.notes')} courseSlug={lesson.courseSlug} />
                  )
                )}

                {mainTab === 'qna' && lesson.enrolled && (
                  <div className="mb-4 flex flex-col gap-3 rounded-card border border-line bg-tint p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="m-0 text-sm font-semibold text-ink">{t('qnaBanner.text')}</p>
                    <button
                      type="button"
                      onClick={openTutor}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-dark motion-reduce:transition-none"
                    >
                      <Sparkles size={16} aria-hidden />
                      {t('qnaBanner.cta')}
                    </button>
                  </div>
                )}
                {mainTab === 'qna' && (
                  lesson.enrolled ? (
                    <LiveChatPanel
                      lessonId={lesson.lessonId}
                      userName={currentUser?.fullName ?? tp('studentFallback')}
                      currentUserId={currentUser?.id != null ? String(currentUser.id) : undefined}
                    />
                  ) : (
                    <LockedFeatureNotice feature={tp('featureQna')} courseSlug={lesson.courseSlug} />
                  )
                )}

                {mainTab === 'reviews' && <ReviewsSection courseId={lesson.courseId} />}
                {mainTab === 'gradebook' && (lesson.viewerIsOwner ? (
                  <div className="py-8 text-center text-sm text-ink-muted">
                    {tp('gradebookOwner')}{' '}
                    <Link href={`/instructor/courses/${lesson.courseId}/gradebook`} className="font-semibold text-accent-dark underline">
                      {tp('viewClassGradebook')}
                    </Link>
                  </div>
                ) : <CourseGradebookTab courseId={lesson.courseId} />)}
                {mainTab === 'materials' && (
                  lesson.enrolled ? (
                    <div className="flex flex-col gap-5">
                      <LessonAssignmentsList lessonId={lesson.lessonId} />
                      <MaterialManager courseId={lesson.courseId} lessonId={lesson.lessonId} />
                      <section>
                        <h3 className="m-0 mb-3 font-display text-sm font-semibold text-ink">
                          {t('materials.courseResources')}
                        </h3>
                        <CourseResourcesTab courseId={lesson.courseId} />
                      </section>
                    </div>
                  ) : (
                    <LockedFeatureNotice feature={tp('featureMaterials')} courseSlug={lesson.courseSlug} />
                  )
                )}
              </div>
            </div>
          </div>

          {/* ── Cột sidebar (chỉ màn rộng, ẩn ở chế độ rạp): Bài giảng | AI Gia sư ── */}
          {isDesktop && !sidebarCollapsed && (
          <aside className="hidden lg:sticky lg:top-16 lg:block lg:self-start">
            <div className="card flex h-[calc(100dvh-88px)] min-h-[520px] flex-col overflow-hidden p-0">
              <div role="tablist" className="flex shrink-0 items-center border-b border-line">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'content'}
                  onClick={() => setSidebarTab('content')}
                  className={`flex-1 border-b-2 px-3 py-3 text-[13px] font-semibold transition-colors ${
                    sidebarTab === 'content'
                      ? 'border-accent text-accent-dark'
                      : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {t('sidebar.lectures')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'tutor'}
                  onClick={() => setSidebarTab('tutor')}
                  className={`flex-1 border-b-2 px-3 py-3 text-[13px] font-semibold transition-colors ${
                    sidebarTab === 'tutor'
                      ? 'border-accent text-accent-dark'
                      : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {t('tabs.tutor')}
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  title={t('sidebar.collapse')}
                  aria-label={t('sidebar.collapse')}
                  className="shrink-0 border-b-2 border-transparent px-3 py-3 text-ink-muted transition-colors hover:text-ink"
                >
                  <PanelRightClose className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </button>
              </div>
              {sidebarTab === 'content' ? <div className="flex-1 overflow-y-auto">{renderLessonList()}</div> : renderTutor()}
            </div>
          </aside>
          )}
        </div>
      </div>

      {streamConflict && (
        <Modal open onClose={() => {}} bare ariaLabel={tp('deviceTitle')} role="alertdialog" closeOnBackdrop={false} className="mx-4 w-full max-w-sm rounded-card bg-surface-raised p-6 shadow-card text-center">
            <div className="mb-4 text-4xl">⚠️</div>
            <h2 className="mb-2 font-display text-lg font-bold text-ink">{tp('deviceTitle')}</h2>
            <p className="mb-6 text-sm text-ink-muted">
              {tp('deviceDesc')}
            </p>
            <button
              onClick={handleResumeStream}
              className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-white hover:bg-accent-dark transition-colors"
            >
              {tp('deviceResume')}
            </button>
          </Modal>
      )}

      {lesson?.enrolled && lesson.courseId && (
        <MessageInstructorFloatingButton courseId={lesson.courseId} leftOnDesktop />
      )}
    </div>
  );
}

function LearnPageFallback() {
  const tp = useTranslations('learnPage');
  return <div className="p-16 text-center text-sm text-ink-muted">{tp('loadingUi')}</div>;
}

export default function LearnPage() {
  return (
    <Suspense fallback={<LearnPageFallback />}>
      <LearnPageContent />
    </Suspense>
  );
}
