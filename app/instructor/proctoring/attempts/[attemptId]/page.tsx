'use client';

import { useTranslations } from 'next-intl';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ShieldAlert, ChevronDown, Monitor, Smartphone } from 'lucide-react';
import { useProctoredAttemptDetail, useDismissViolation } from '@/hooks/useProctoring';
import { ProctoringReviewPanel } from '@/components/instructor/ProctoringReviewPanel';
import { ArrowLeftIcon } from '@/components/instructor/SidebarIcons';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { splitSessions } from '@/lib/proctoring/violationSessions';
import { buildRows, HINT_TYPES } from '@/lib/proctoring/hintRows';

const parseDate = (d: string | number[]) => {
  if (Array.isArray(d)) {
    return new Date(d[0] || 0, (d[1] || 1) - 1, d[2] || 1, d[3] || 0, d[4] || 0, d[5] || 0);
  }
  return new Date(d);
};


const VIOLATION_TYPES = new Set(['TAB_SWITCH', 'WINDOW_BLUR', 'FULLSCREEN_EXIT', 'NO_FACE', 'MULTIPLE_FACES', 'HEAD_TURNED', 'GAZE_AWAY', 'GAZE_UNKNOWN', 'AUDIO_VOICE_DETECTED', 'DEVTOOLS_OPEN', 'COPY_PASTE_BLOCKED', 'SCREENSHOT', 'IDLE_TOO_LONG', 'EYE_GAZE_AWAY', 'TALKING_DETECTED', 'LIP_MOVEMENT', 'PHONE_DETECTED', 'BOOK_DETECTED', 'SOUND_DETECTED', 'IDENTITY_MISMATCH', 'SPOOF_DETECTED']);

const RISK_STYLE: Record<string, string> = {
  LOW: 'text-success border-success/30 bg-success/5',
  MEDIUM: 'text-warning border-warning/40 bg-streak-bg',
  HIGH: 'text-danger border-danger/30 bg-danger/5',
  UNKNOWN: 'text-ink-muted border-line bg-surface-raised',
};

const formatOffset = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

/** UC-ANTICHEAT (26/09/2026, kế thừa UX Gia sư AI) — chi tiết 1 lượt thi: video bằng chứng bên
 * trái luôn hiển thị (sticky, không mất khi cuộn danh sách dài), danh sách vi phạm bên phải kèm
 * mốc thời gian — click 1 dòng vừa TUA video tới đúng thời điểm vừa XỔ RA phân tích chi tiết của
 * AI cho đúng vi phạm đó (nếu có, vd Gemini Vision giải thích vì sao gắn cờ "ánh mắt rời màn
 * hình"), giống hệt cách trích dẫn `[MM:SS]` của Gia sư AI tua video bài giảng. */
export default function ProctoringAttemptDetailPage() {
  const t = useTranslations('instructor.proctoringAttempt');
  const params = useParams();
  const router = useRouter();
  const attemptId = Number(params.attemptId);
  const { data: attempt, isLoading } = useProctoredAttemptDetail(attemptId);
  const dismissViolation = useDismissViolation(attemptId);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  // Trick cho lỗi kinh điển của MediaRecorder → webm không ghi `duration` hợp lệ trong metadata
  // (Infinity) — seek tới 1 số cực lớn rồi mới set về giây thật để buộc trình duyệt tính lại
  // duration. Dùng chung cho cả lúc video vừa load xong (sửa hiển thị thanh điều khiển native
  // NGAY, không cần đợi user bấm marker) lẫn lúc tua tới 1 vi phạm cụ thể.
  const fixDurationThenSeek = (video: HTMLVideoElement, sec: number, pauseAfter: boolean) => {
    video.currentTime = 1e8;

    const onTimeUpdate = () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('durationchange', onTimeUpdate);
      video.currentTime = sec;
      if (pauseAfter) video.pause();
    };

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('durationchange', onTimeUpdate);
  };

  const seekTo = (sec: number) => {
    if (!videoRef.current) return;
    const video = videoRef.current;

    if (video.readyState < 1) { // 1 is HAVE_METADATA
      video.addEventListener('loadedmetadata', function onLoaded() {
        video.removeEventListener('loadedmetadata', onLoaded);
        fixDurationThenSeek(video, sec, true);
      });
    } else {
      fixDurationThenSeek(video, sec, true);
    }
  };

  // (27/09/2026, sửa lỗi thời lượng ảo) — sửa duration NGAY khi video vừa load xong metadata, kể
  // cả khi user chưa bấm marker vi phạm nào — trước đây chỉ chạy trick ở `seekTo`, nên nếu user
  // nhìn video trước khi bấm marker, thanh điều khiển native vẫn hiện số thời lượng vô nghĩa.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !attempt?.videoUrl) return;
    const onLoadedMetadata = () => fixDurationThenSeek(video, 0, true);
    video.addEventListener('loadedmetadata', onLoadedMetadata);
    return () => video.removeEventListener('loadedmetadata', onLoadedMetadata);
  }, [attempt?.videoUrl]);

  const handleViolationClick = (idx: number, offsetSec: number, inVideo: boolean) => {
    // Tua trước, đợi 1 nhịp ngắn rồi mới xổ chi tiết — trước đây 2 việc chạy cùng lúc trong 1
    // tick, cảm giác đột ngột; tách ra để đọc phân tích AI sau khi video đã tua tới đúng chỗ.
    // Lùi 1s so với mốc ghi nhận (27/09/2026) — hành vi vi phạm có thể diễn ra rất nhanh, lùi lại
    // để bấm play là thấy trọn khoảnh khắc thay vì nó đã trôi qua.
    // Vi phạm ở phiên trước (video đã được ghi lại từ đầu) không còn trong video nên không tua.
    if (inVideo) seekTo(Math.max(0, offsetSec - 1));
    if (expandedIdx === idx) {
      setExpandedIdx(null);
      return;
    }
    setExpandedIdx(null);
    window.setTimeout(() => setExpandedIdx(idx), 300);
  };

  if (isLoading || !attempt) {
    return <div className="card p-8 text-center text-sm text-ink-muted">{t('loading')}</div>;
  }

  // Thoát ra rồi vào làm tiếp thì video ghi lại từ đầu: chỉ phiên cuối khớp với video.
  const sessions = splitSessions(attempt.violations.map((x) => x.offsetSec));
  const lastSession = sessions[sessions.length - 1] ?? 0;
  // Tín hiệu gợi ý (camera/mic) không tính vào số vi phạm: tách khỏi vi phạm tính điểm và gộp các dòng cùng loại ở gần nhau.
  const rows = buildRows(attempt.violations, sessions);
  const hintTotal = attempt.violations.filter((x) => HINT_TYPES.has(x.type)).length;

  return (
    <>
      <button
        onClick={() => router.back()}
        title={t('back')}
        className="flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline mb-4"
      >
        <ArrowLeftIcon /> {t('back')}
      </button>

      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="font-display text-xl font-bold text-ink">{attempt.studentName}</h1>
          <p className="text-sm text-ink-muted">{attempt.studentEmail} · {parseDate(attempt.submittedAt).toLocaleString('vi-VN')}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="badge border border-line text-sm inline-flex items-center gap-1 text-ink-muted">
            {attempt.clientPlatform === 'MOBILE' ? <Smartphone className="w-3.5 h-3.5" /> : <Monitor className="w-3.5 h-3.5" />}
            {attempt.clientPlatform === 'MOBILE' ? t('platformMobile') : t('platformWeb')}
          </span>
          {attempt.aiRiskLevel && (
            <span className={`badge border text-sm inline-flex items-center gap-1 ${RISK_STYLE[attempt.aiRiskLevel] || ''}`}>
              <ShieldAlert className="w-3.5 h-3.5" /> {attempt.aiRiskLevel === 'UNKNOWN' ? t('riskUnknown') : attempt.aiRiskLevel}
            </span>
          )}
        </div>
      </div>

      <ProctoringReviewPanel
        attemptId={attempt.attemptId}
        reviewStatus={attempt.reviewStatus}
        reviewNote={attempt.reviewNote}
        score={attempt.score}
        machineScore={attempt.machineScore}
        studentHasCertificate={attempt.studentHasCertificate}
      />

      {attempt.aiRiskExplanation && (
        <div className="card p-4 mb-6 border-l-4 border-l-accent">
          <div className="text-xs font-semibold uppercase text-ink-muted mb-1">{t('aiVerdict')}</div>
          <div className="text-sm text-ink leading-relaxed">
            <MarkdownRenderer content={attempt.aiRiskExplanation} />
          </div>
        </div>
      )}

      {/* Màn hình rộng: cột vi phạm cố định 340px để video chiếm phần còn lại. Video thi trên máy tính rất ngang (1280×480) nên
          chỉ to ra khi khung rộng hơn. */}
      <div className="grid grid-cols-1 lg:grid-cols-3 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* Video luôn hiển thị, dính lại khi cuộn danh sách vi phạm dài bên phải — giống Gia sư
            AI luôn giữ player trên màn hình trong lúc đọc/trích dẫn transcript. */}
        <div className="lg:col-span-2 xl:col-span-1 lg:sticky lg:top-4">
          <div className="card overflow-hidden">
            {attempt.videoUrl ? (
              // Không ép 16:9: video thi trên điện thoại gần vuông, ép tỉ lệ sẽ thu nhỏ làm chữ trong bài thi khó đọc.
              <video ref={videoRef} src={attempt.videoUrl} controls preload="metadata" className="w-full min-h-[240px] max-h-[calc(100vh-2rem)] bg-black" />
            ) : (
              <div className="aspect-video flex items-center justify-center text-sm text-ink-faint bg-surface-raised">
                {t('noVideo')}
              </div>
            )}
          </div>
        </div>

        <div className="card p-4 flex flex-col gap-2 max-h-[calc(100vh-160px)] overflow-y-auto">
          <div className="text-xs font-semibold uppercase text-ink-muted mb-1">
            {t('violations', { count: attempt.violationCount })}
          </div>
          {hintTotal > 0 && <p className="text-[11px] leading-snug text-ink-faint mb-1">{t('hintsSummary', { count: hintTotal })}</p>}
          {attempt.violations.length === 0 ? (
            <p className="text-sm text-ink-faint">{t('noViolations')}</p>
          ) : (
              rows.map((row, rowIdx) => {
              const v = row.item;
              const idx = row.index;
              const isExpanded = expandedIdx === idx;
              const hasAiDetail = !!v.detail;
              const session = sessions[idx] ?? 0;
              const inVideo = session === lastSession;
              const previousRow = rows[rowIdx - 1];
              const startsSession = lastSession > 0 && (!previousRow || (sessions[previousRow.index] ?? 0) !== session);
              const timeLabel = row.count > 1 ? `${formatOffset(v.offsetSec)}–${formatOffset(row.lastOffsetSec)}` : formatOffset(v.offsetSec);
              return (
                <div key={idx} className="flex flex-col gap-2 shrink-0">
                  {startsSession && (
                    <div className="text-[11px] font-semibold text-ink-muted pt-1">
                      {inVideo ? t('videoSession') : t('earlierSession')}
                    </div>
                  )}
                {/* shrink-0: dòng có overflow-hidden trong khung cuộn flex sẽ bị ép co và cắt chữ khi danh sách dài. */}
                {/* Vi phạm tính điểm: nền đỏ nhạt + viền đỏ để tách hẳn khỏi tín hiệu gợi ý (nền trung tính). */}
                <div className={`rounded-lg border overflow-hidden shrink-0 ${row.isHint ? 'border-line' : 'border-danger/40 bg-danger/5'}`}>
                  <button
                    onClick={() => handleViolationClick(idx, v.offsetSec, inVideo)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${row.isHint ? 'hover:bg-surface-raised' : 'hover:bg-danger/10'}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className={`font-medium text-ink ${v.dismissed ? 'line-through opacity-60' : ''}`}>{VIOLATION_TYPES.has(v.type) ? t(`violation.${v.type}`) : v.type}</span>
                      {v.dismissed && <span className="shrink-0 rounded border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] text-ink-muted">{t('dismissedBadge')}</span>}
                      {row.count > 1 && <span className="font-mono text-ink-muted">{`×${row.count}`}</span>}
                      {row.isHint && <span className="shrink-0 rounded border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] text-ink-muted">{t('hintBadge')}</span>}
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {attempt.videoUrl && inVideo && <span className="text-accent font-mono">{timeLabel}</span>}
                      <ChevronDown className={`w-3.5 h-3.5 text-ink-faint transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </span>
                  </button>
                  {isExpanded && (
                    <div className="px-3 py-2 text-xs text-ink-muted leading-relaxed bg-surface-raised border-t border-line flex flex-col gap-2">
                      {hasAiDetail && <p>{v.detail}</p>}
                      <p className="text-[11px] text-ink-faint">{v.source === 'FRAME' ? t('sourceFrame') : t('sourceClient')}</p>
                      <button
                        type="button"
                        disabled={dismissViolation.isPending}
                        title={t('dismissTitle')}
                        onClick={() => dismissViolation.mutate({ violationId: v.id, dismissed: !v.dismissed })}
                        className="self-start rounded-card border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent transition-colors"
                      >
                        {v.dismissed ? t('restoreViolation') : t('dismiss')}
                      </button>
                    </div>
                  )}
                </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}
