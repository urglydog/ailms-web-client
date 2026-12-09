'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Eye, Video, ShieldAlert, Search, X, Monitor, Smartphone } from 'lucide-react';
import { useProctoredAttempts } from '@/hooks/useProctoring';
import type { ProctoringPlatform, ProctoringReviewStatus } from '@/lib/api/proctoring';
import { Pagination } from '@/components/ui/Pagination';

const ITEMS_PER_PAGE = 10;

const parseDate = (d: string | number[]) => {
  if (Array.isArray(d)) {
    return new Date(d[0] || 0, (d[1] || 1) - 1, d[2] || 1, d[3] || 0, d[4] || 0, d[5] || 0);
  }
  return new Date(d);
};

const RISK_BADGE: Record<string, string> = {
  HIGH: 'bg-danger/10 text-danger border-danger/30',
  MEDIUM: 'bg-streak-bg text-streak-ink border-warning/40',
};

const REVIEW_BADGE: Record<ProctoringReviewStatus, string> = {
  NONE: 'border-line text-ink-muted',
  ACCEPTED: 'border-danger/30 bg-danger/10 text-danger',
  FALSE_POSITIVE: 'border-success/30 bg-success/5 text-success',
  INVALIDATED: 'border-warning/40 bg-streak-bg text-streak-ink',
};

/** UC-ANTICHEAT (26/09/2026, rút gọn theo phản hồi thật) — 1 bảng phẳng, gộp mọi lượt thi có
 * giám sát của khoá học này (không còn màn "chọn quiz" trung gian). Chỉ highlight thứ đáng chú ý
 * (rủi ro MEDIUM/HIGH) — LOW/chưa có đánh giá thì để trống, không phải chữ giải thích dài dòng. */
export function CourseProctoringManager({ courseId }: { courseId: number }) {
  const t = useTranslations('instructor.proctoringList');
  const { data: attempts, isLoading } = useProctoredAttempts(courseId);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [riskFilter, setRiskFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM'>('ALL');
  const [platformFilter, setPlatformFilter] = useState<'ALL' | ProctoringPlatform>('ALL');
  const [reviewFilter, setReviewFilter] = useState<'ALL' | ProctoringReviewStatus>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  // (28/09/2026) — trước đây liệt kê phẳng toàn bộ lượt thi, không có cách nào tách theo ngày
  // hay theo bài thi. Lọc thuần phía client trên dữ liệu đã fetch — DTO ProctoredAttemptSummary
  // chưa có lessonId/chapterId nên chưa hỗ trợ lọc theo chương/bài học (cần đổi API riêng).
  const filteredAttempts = useMemo(() => {
    if (!attempts) return attempts;
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59`) : null;
    return attempts.filter((a) => {
      if (search && !(a.quizTitle ?? '').toLowerCase().includes(search.toLowerCase())) return false;
      if (riskFilter !== 'ALL' && a.aiRiskLevel !== riskFilter) return false;
      if (platformFilter !== 'ALL' && a.clientPlatform !== platformFilter) return false;
      if (reviewFilter !== 'ALL' && a.reviewStatus !== reviewFilter) return false;
      const submitted = parseDate(a.submittedAt);
      if (from && submitted < from) return false;
      if (to && submitted > to) return false;
      return true;
    });
  }, [attempts, search, dateFrom, dateTo, riskFilter, platformFilter, reviewFilter]);

  useEffect(() => { setCurrentPage(1); }, [search, dateFrom, dateTo, riskFilter, platformFilter, reviewFilter]);

  const totalPages = Math.ceil((filteredAttempts?.length || 0) / ITEMS_PER_PAGE);
  const pagedAttempts = filteredAttempts?.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  return (
    <div className="card overflow-hidden">
      {/* Toolbar filter — theo ngày nộp bài + tên bài thi + mức rủi ro */}
      <div className="px-4 py-3 border-b border-line flex flex-wrap items-center gap-2 bg-surface-raised">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-faint" />
          <input
            type="text"
            placeholder={t('searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-8 py-1.5 text-sm border border-line rounded-card focus:outline-none focus:border-accent transition-colors bg-surface"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink-muted">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-ink-muted">
          {t('from')}
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2 py-1.5 text-sm border border-line rounded-card focus:outline-none focus:border-accent bg-surface"
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-ink-muted">
          {t('to')}
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2 py-1.5 text-sm border border-line rounded-card focus:outline-none focus:border-accent bg-surface"
          />
        </label>
        <select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as 'ALL' | 'HIGH' | 'MEDIUM')}
          className="px-2 py-1.5 text-sm border border-line rounded-card focus:outline-none focus:border-accent bg-surface text-ink"
        >
          <option value="ALL">{t('allRisk')}</option>
          <option value="HIGH">HIGH</option>
          <option value="MEDIUM">MEDIUM</option>
        </select>
        <select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value as 'ALL' | ProctoringPlatform)}
          className="px-2 py-1.5 text-sm border border-line rounded-card focus:outline-none focus:border-accent bg-surface text-ink"
        >
          <option value="ALL">{t('allPlatform')}</option>
          <option value="WEB">{t('platformWeb')}</option>
          <option value="MOBILE">{t('platformMobile')}</option>
        </select>
        <select
          value={reviewFilter}
          onChange={(e) => setReviewFilter(e.target.value as 'ALL' | ProctoringReviewStatus)}
          className="px-2 py-1.5 text-sm border border-line rounded-card focus:outline-none focus:border-accent bg-surface text-ink"
        >
          <option value="ALL">{t('allReview')}</option>
          <option value="NONE">{t('reviewNONE')}</option>
          <option value="ACCEPTED">{t('reviewACCEPTED')}</option>
          <option value="FALSE_POSITIVE">{t('reviewFALSE_POSITIVE')}</option>
          <option value="INVALIDATED">{t('reviewINVALIDATED')}</option>
        </select>
      </div>
      {/* (26/09/2026, sửa lỗi) — bảng nhiều cột không cuộn ngang được trên điện thoại/tablet
          hẹp, các cột bị bóp cực nhỏ. */}
      <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="bg-surface-raised text-xs uppercase text-ink-muted border-b border-line">
          <tr>
            <th className="px-4 py-3">{t('colLearner')}</th>
            <th className="px-4 py-3">{t('colExam')}</th>
            <th className="px-4 py-3">{t('colSubmitted')}</th>
            <th className="px-4 py-3 text-center" title={t('colViolationsTitle')}>{t('colViolationsAbbr')}</th>
            <th className="px-4 py-3 text-center" title={t('colRiskTitle')}>{t('colRisk')}</th>
            <th className="px-4 py-3 text-center" title={t('colPlatform')}>{t('colPlatform')}</th>
            <th className="px-4 py-3 text-center">{t('colReview')}</th>
            <th className="px-4 py-3 text-center" title={t('colVideoTitle')}>
              <Video className="w-3.5 h-3.5 inline" />
            </th>
            <th className="px-4 py-3 w-10"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {isLoading ? (
            <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">{t('loading')}</td></tr>
          ) : !attempts || attempts.length === 0 ? (
            <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">{t('empty')}</td></tr>
          ) : !pagedAttempts || pagedAttempts.length === 0 ? (
            <tr><td colSpan={9} className="px-4 py-8 text-center text-ink-muted">{t('noMatch')}</td></tr>
          ) : (
            pagedAttempts.map((a) => (
              <tr key={a.attemptId} className="hover:bg-surface-raised transition-colors">
                <td className="px-4 py-3">
                  <div className="font-semibold text-ink">{a.studentName}</div>
                  <div className="text-xs text-ink-muted">{a.studentEmail}</div>
                </td>
                <td className="px-4 py-3 text-ink">{a.quizTitle}</td>
                <td className="px-4 py-3 text-ink-muted">{parseDate(a.submittedAt).toLocaleString('vi-VN')}</td>
                <td className={`px-4 py-3 text-center ${a.violationCount > 0 ? 'font-semibold text-ink' : 'text-ink-faint'}`}>
                  {a.violationCount}
                </td>
                <td className="px-4 py-3 text-center">
                  {a.aiRiskLevel && RISK_BADGE[a.aiRiskLevel] ? (
                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${RISK_BADGE[a.aiRiskLevel]}`}>
                      <ShieldAlert className="w-3 h-3" /> {a.aiRiskLevel}
                    </span>
                  ) : (
                    <span className="text-ink-faint">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-center" title={a.clientPlatform === 'MOBILE' ? t('platformMobile') : t('platformWeb')}>
                  {a.clientPlatform === 'MOBILE'
                    ? <Smartphone className="w-4 h-4 inline text-ink-muted" />
                    : <Monitor className="w-4 h-4 inline text-ink-muted" />}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${REVIEW_BADGE[a.reviewStatus] ?? REVIEW_BADGE.NONE}`}>
                    {t(`review${a.reviewStatus ?? 'NONE'}`)}
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  <Video className={`w-4 h-4 inline ${a.hasRecording ? 'text-accent' : 'text-ink-faint'}`} />
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/instructor/proctoring/attempts/${a.attemptId}`}
                    title="Xem"
                    className="inline-flex text-ink-muted hover:text-accent transition-colors"
                  >
                    <Eye className="w-4 h-4" />
                  </Link>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
      </div>
      <div className="px-4 border-t border-line">
        <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
      </div>
    </div>
  );
}
