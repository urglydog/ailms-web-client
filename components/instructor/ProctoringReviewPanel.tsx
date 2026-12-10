'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { CheckCircle2, Gavel, RotateCcw, Ban } from 'lucide-react';
import { ApiError } from '@/lib/api/client';
import { formatScore } from '@/lib/format';
import { useReviewProctoredAttempt } from '@/hooks/useProctoring';
import type { ProctoringReviewAction, ProctoringReviewStatus } from '@/lib/api/proctoring';

interface Props {
  attemptId: number;
  reviewStatus: ProctoringReviewStatus;
  reviewNote: string | null;
  score: number | null;
  machineScore: number | null;
  singleAttempt: boolean;
  reviewScore: number | null;
  studentHasCertificate: boolean;
}

const STATUS_STYLE: Record<ProctoringReviewStatus, string> = {
  NONE: 'border-line text-ink-muted',
  ACCEPTED: 'border-danger/30 bg-danger/10 text-danger',
  FALSE_POSITIVE: 'border-success/30 bg-success/5 text-success',
  INVALIDATED: 'border-warning/40 bg-streak-bg text-streak-ink',
};

/** Các thao tác cần lý do (học viên nhận thông báo kèm lý do): khớp quy tắc kiểm ở BE (`ProctoringReviewService`). */
const NEEDS_NOTE: ReadonlySet<ProctoringReviewAction> = new Set(['ACCEPT', 'INVALIDATE', 'RESTORE']);

/**
 * Thanh kết luận của giảng viên cho 1 lượt thi có giám sát: xác nhận vi phạm (kèm ghi chú và điểm ghi nhận tùy chọn) / hủy kết quả / khôi phục.
 * Bài một lần: điểm nhập kèm thành điểm chính thức. Bài nhiều lần: điểm nhập chỉ để ghi nhận. Cả hai: hủy kết quả đưa lượt đó về 0 điểm,
 * khôi phục trả lại điểm máy chấm. Số lượt làm bài không đổi. Không có nút "không vi phạm": không kết luận gì thì điểm giữ nguyên.
 */
export function ProctoringReviewPanel({
  attemptId, reviewStatus, reviewNote, score, machineScore, singleAttempt, reviewScore, studentHasCertificate,
}: Props) {
  const t = useTranslations('instructor.proctoringAttempt');
  const locale = useLocale();
  const adjusted = score != null && machineScore != null && score !== machineScore;
  const review = useReviewProctoredAttempt(attemptId);
  const [pending, setPending] = useState<ProctoringReviewAction | null>(null);
  const [note, setNote] = useState('');
  const [scoreText, setScoreText] = useState('');

  const start = (action: ProctoringReviewAction) => {
    setPending(action);
    setNote('');
    setScoreText('');
  };

  const scoreValue = Number(scoreText.replace(',', '.'));
  const scoreValid = scoreText.trim() !== '' && Number.isFinite(scoreValue) && scoreValue >= 0 && scoreValue <= 10;
  const noteValid = note.trim().length >= 5;
  const canSubmit = pending !== null
    && (!NEEDS_NOTE.has(pending) || noteValid)
    && (pending !== 'ACCEPT' || scoreText.trim() === '' || scoreValid);

  const submit = () => {
    if (!pending || !canSubmit) return;
    review.mutate(
      {
        action: pending,
        note: note.trim() || undefined,
        scoreOverride: pending === 'ACCEPT' && scoreValid ? scoreValue : undefined,
      },
      {
        onSuccess: () => {
          toast.success(t('saved'));
          setPending(null);
        },
        onError: (err: unknown) => {
          toast.error(err instanceof ApiError && err.message ? err.message : t('saveError'));
        },
      },
    );
  };

  const btn = 'inline-flex items-center gap-1.5 rounded-card border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent transition-colors';

  return (
    <div className="card p-4 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Gavel className="w-4 h-4 text-ink-muted" />
          <span className="text-xs font-semibold uppercase text-ink-muted">{t('reviewTitle')}</span>
          <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[reviewStatus] ?? STATUS_STYLE.NONE}`}>
            {t(`review${reviewStatus ?? 'NONE'}`)}
          </span>
        </div>
        <div className="text-xs text-ink-muted">
          {adjusted && <span className="mr-3">{t('machineScoreInfo', { score: formatScore(machineScore, locale) })}</span>}
          {score != null && <span className="font-semibold text-ink">{t('scoreInfo', { score: formatScore(score, locale) })}</span>}
          {reviewScore != null && <span className="ml-3">{t('reviewScoreInfo', { score: formatScore(reviewScore, locale) })}</span>}
        </div>
      </div>
      <p className="text-xs text-ink-muted mb-3">{t(singleAttempt ? 'effectSingle' : 'effectMulti')}</p>
      {studentHasCertificate && <p className="text-xs text-streak-ink mb-3">{t('certificateWarning')}</p>}
      {reviewNote && <p className="text-xs text-ink-muted mb-3">{t('reviewNote', { note: reviewNote })}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} title={t(singleAttempt ? 'actionAcceptTitleSingle' : 'actionAcceptTitle')} onClick={() => start('ACCEPT')}>
          <CheckCircle2 className="w-3.5 h-3.5" /> {t('actionAccept')}
        </button>
        {reviewStatus !== 'INVALIDATED' && (
          <button type="button" className={btn} title={t('actionInvalidateTitle')} onClick={() => start('INVALIDATE')}>
            <Ban className="w-3.5 h-3.5" /> {t('actionInvalidate')}
          </button>
        )}
        {reviewStatus !== 'NONE' && (
          <button type="button" className={btn} title={t('actionRestoreTitle')} onClick={() => start('RESTORE')}>
            <RotateCcw className="w-3.5 h-3.5" /> {t('actionRestore')}
          </button>
        )}
      </div>

      {pending && (
        <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
          {pending === 'ACCEPT' && (
            <label className="flex flex-col gap-1 text-xs text-ink-muted">
              {t(singleAttempt ? 'scoreLabelSingle' : 'scoreLabel')}
              <input
                type="text"
                inputMode="decimal"
                value={scoreText}
                onChange={(e) => setScoreText(e.target.value)}
                className="w-28 rounded-card border border-line bg-surface px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs text-ink-muted">
            {t('noteLabel')}
            <textarea
              value={note}
              maxLength={1000}
              rows={3}
              placeholder={t('notePlaceholder')}
              onChange={(e) => setNote(e.target.value)}
              className="rounded-card border border-line bg-surface px-2 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!canSubmit || review.isPending}
              onClick={submit}
              className="rounded-card bg-accent px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {review.isPending ? t('saving') : t('submit')}
            </button>
            <button type="button" onClick={() => setPending(null)} className={btn}>{t('cancel')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
