'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useEffect, Suspense } from 'react';
import { useQuizHistory, useAttemptDetail } from '@/hooks/useQuizzes';
import { ApiError } from '@/lib/api/client';
import { formatScore } from '@/lib/format';
import { Tooltip } from '@/components/ui/Tooltip';
import { Hash, Calendar, Trophy, CheckCheck, CheckCircle2, XCircle, MinusCircle, type LucideIcon } from 'lucide-react';

const ATTEMPTS_PER_PAGE = 20;

function AttemptHistoryContent() {
  const t = useTranslations('exam.history');
  const locale = useLocale();
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const quizId = typeof params?.quizId === 'string' ? Number(params.quizId) : 0;
  const initialAttemptId = searchParams.get('attemptId') ? Number(searchParams.get('attemptId')) : null;

  const [selectedAttemptId, setSelectedAttemptId] = useState<number | null>(initialAttemptId);
  const [historyPage, setHistoryPage] = useState(1);
  const historyPerPage = 5;
  const [attemptListPage, setAttemptListPage] = useState(1);

  const { data: history, isLoading: isLoadingHistory, error: historyError } = useQuizHistory(quizId);
  const { data: attemptDetail, isLoading: isLoadingDetail } = useAttemptDetail(selectedAttemptId || 0);

  useEffect(() => {
    if (history && history.length > 0 && history[0] && !selectedAttemptId) {
      setSelectedAttemptId(history[0].id);
    }
  }, [history, selectedAttemptId]);

  useEffect(() => {
    setHistoryPage(1);
  }, [selectedAttemptId]);

  if (!quizId) return <div className="p-8 text-center">{t('invalidId')}</div>;

  const formatDate = (d: string | number[]) => {
    if (Array.isArray(d)) {
      return new Date(d[0] || 0, (d[1] || 1) - 1, d[2] || 1, d[3] || 0, d[4] || 0, d[5] || 0).toLocaleDateString('vi-VN');
    }
    return new Date(d).toLocaleDateString('vi-VN');
  };

  // Find current attempt info from history
  const currentAttempt = history?.find(h => h.id === selectedAttemptId);
  // API trả danh sách xếp theo ĐIỂM giảm dần, nên số thứ tự lượt phải tính theo thời gian làm bài (id tăng dần), không theo vị trí
  // trong danh sách (trước đây lượt điểm cao nhất luôn bị ghi nhầm là "lần 56").
  const attemptNoById = new Map<number, number>(
    (history ?? []).slice().sort((a, b) => a.id - b.id).map((h, i) => [h.id, i + 1]),
  );
  const currentAttemptIndex = selectedAttemptId ? (attemptNoById.get(selectedAttemptId) ?? 0) : 0;

  return (
    <div className="min-h-dvh bg-surface p-4 md:p-6">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line pb-3 mb-4">
          <div>
            <h1 className="text-lg font-bold">{t('title')}</h1>
            {currentAttempt && (
              <div className="flex items-center gap-3 text-xs text-ink-muted mt-0.5">
                <Tooltip label={t('attemptNo')}>
                  <span className="flex items-center gap-1"><Hash className="w-3.5 h-3.5" /> {currentAttemptIndex}</span>
                </Tooltip>
                <Tooltip label={t('submittedAt')}>
                  <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> {formatDate(currentAttempt.submittedAt)}</span>
                </Tooltip>
                <Tooltip label={t('score')}>
                  <span className="flex items-center gap-1 text-accent font-bold"><Trophy className="w-3.5 h-3.5" /> {formatScore(Number(currentAttempt.score), locale)}/10</span>
                </Tooltip>
                <Tooltip label={t('correctCount')}>
                  <span className="flex items-center gap-1"><CheckCheck className="w-3.5 h-3.5" /> {currentAttempt.correctCount}/{currentAttempt.totalQuestions}</span>
                </Tooltip>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            {/* Attempt selector dropdown — chia trang 20 lượt/trang vì quiz không giới hạn số
                lượt làm có thể khiến dropdown quá dài. */}
            {history && history.length > 1 && (() => {
              const attemptTotalPages = Math.ceil(history.length / ATTEMPTS_PER_PAGE);
              const start = (attemptListPage - 1) * ATTEMPTS_PER_PAGE;
              const pagedHistory = history.slice(start, start + ATTEMPTS_PER_PAGE);
              return (
                <div className="flex items-center gap-2">
                  <select
                    value={selectedAttemptId || ''}
                    onChange={e => setSelectedAttemptId(Number(e.target.value))}
                    className="text-xs border border-line rounded-lg px-3 py-1.5 bg-surface-raised font-semibold focus:outline-none focus:ring-2 focus:ring-accent/30"
                  >
                    {pagedHistory.map((h, idx) => (
                      <option key={h.id} value={h.id}>
                        {t('optionLabel', { n: attemptNoById.get(h.id) ?? start + idx + 1, score: formatScore(Number(h.score), locale), correct: h.correctCount, total: h.totalQuestions })}
                      </option>
                    ))}
                  </select>
                  {attemptTotalPages > 1 && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={attemptListPage === 1}
                        onClick={() => setAttemptListPage(p => p - 1)}
                        className="px-2 py-1 border border-line rounded text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        ‹
                      </button>
                      <span className="text-[11px] text-ink-muted whitespace-nowrap">{attemptListPage}/{attemptTotalPages}</span>
                      <button
                        type="button"
                        disabled={attemptListPage === attemptTotalPages}
                        onClick={() => setAttemptListPage(p => p + 1)}
                        className="px-2 py-1 border border-line rounded text-[11px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        ›
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}
            <button onClick={() => router.back()} className="text-xs font-semibold text-accent hover:underline whitespace-nowrap">
              {t('back')}
            </button>
          </div>
        </div>

        {/* Chỉ hiện khi giảng viên đã đổi điểm của lượt này (sửa điểm hoặc hủy kết quả). */}
        {currentAttempt?.originalScore != null && (
          <div role="status" className="mb-4 rounded-lg border border-warning/40 bg-streak-bg p-3 text-xs text-streak-ink">
            <p className="font-bold">{t(currentAttempt.reviewStatus === 'INVALIDATED' ? 'cancelledTitle' : 'adjustedTitle')}</p>
            <p className="mt-1">
              {t(currentAttempt.reviewStatus === 'INVALIDATED' ? 'cancelledDetail' : 'adjustedDetail', {
                before: formatScore(Number(currentAttempt.originalScore), locale),
                after: formatScore(Number(currentAttempt.score), locale),
              })}
            </p>
            {currentAttempt.reviewNote && <p className="mt-1">{t('teacherNote', { note: currentAttempt.reviewNote })}</p>}
          </div>
        )}

        {historyError ? (
          <div className="bg-danger/5 text-danger p-4 rounded-md text-sm">
            {historyError instanceof ApiError ? historyError.message : t('loadError')}
          </div>
        ) : isLoadingHistory ? (
          <div className="text-center text-ink-muted py-8 text-sm">{t('loading')}</div>
        ) : !history || history.length === 0 ? (
          <div className="text-center text-ink-muted py-8 bg-surface-raised border border-line rounded-md shadow-sm text-sm">
            {t('empty')}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Questions column - takes 2/3 */}
            <div className="md:col-span-2">
              {selectedAttemptId ? (
                isLoadingDetail ? (
                  <div className="bg-surface-raised border border-line rounded-lg p-8 text-center shadow-sm text-sm">
                    {t('loadingDetail')}
                  </div>
                ) : attemptDetail ? (() => {
                  const totalHistPages = Math.ceil(attemptDetail.details.length / historyPerPage);
                  const hStart = (historyPage - 1) * historyPerPage;
                  const hEnd = historyPage * historyPerPage;
                  return (
                  <div className="space-y-3">
                    {attemptDetail.details.slice(hStart, hEnd).map((q, qIdx) => {
                      const hasAnswer = q.selectedOptionIds && q.selectedOptionIds.length > 0;
                      const showCorrectness = q.isCorrect !== null && q.correctOptionIds && q.correctOptionIds.length > 0;
                      // Border: green if correct, red if wrong or unanswered, neutral if allowReview is false
                      const cardBorder = q.isCorrect === null ? 'border-line bg-surface-raised' : (q.isCorrect ? 'border-success bg-success-tint/30' : 'border-danger bg-danger/5');

                      return (
                        <div key={q.questionId} id={`question-${q.questionId}`} className={`border-2 rounded-lg p-4 ${cardBorder}`}>
                          <h3 className="font-bold text-xs flex items-center gap-2 mb-2">
                            <span className={`w-5 h-5 flex-shrink-0 rounded-full flex items-center justify-center text-[10px] text-white font-bold ${q.isCorrect ? 'bg-success' : 'bg-danger'}`}>
                              {hStart + qIdx + 1}
                            </span>
                            <span className="text-ink">{q.content}</span>
                            {q.isCorrect === true
                              ? <span className="ml-auto flex items-center gap-1 text-success text-[10px] font-bold whitespace-nowrap"><CheckCircle2 className="w-3 h-3" /> {t('correct')}</span>
                              : q.isCorrect === false && hasAnswer
                                ? <span className="ml-auto flex items-center gap-1 text-danger text-[10px] font-bold whitespace-nowrap"><XCircle className="w-3 h-3" /> {t('wrong')}</span>
                                : q.isCorrect === false && !hasAnswer
                                  ? <span className="ml-auto flex items-center gap-1 text-danger text-[10px] font-bold whitespace-nowrap"><MinusCircle className="w-3 h-3" /> {t('blank')}</span>
                                  : <span className="ml-auto text-ink-muted text-[10px] font-bold whitespace-nowrap">{hasAnswer ? t('answered') : t('blank')}</span>
                            }
                          </h3>

                          <div className="ml-7 space-y-1.5">
                            {q.options.map(opt => {
                              const isSelected = q.selectedOptionIds?.includes(opt.id);
                              const isCorrectAnswer = showCorrectness && q.correctOptionIds?.includes(opt.id);

                              let optClass = "bg-surface-raised border-line text-ink-muted";
                              let Icon: LucideIcon | null = null;

                              if (showCorrectness) {
                                if (isCorrectAnswer && isSelected) {
                                  // Picked correct
                                  optClass = "bg-success-tint border-success/40 text-success-ink font-medium";
                                  Icon = CheckCircle2;
                                } else if (isCorrectAnswer) {
                                  // Correct but not picked
                                  optClass = "bg-success-tint border-success/40 border-dashed text-success-ink";
                                  Icon = CheckCircle2;
                                } else if (isSelected) {
                                  // Picked wrong
                                  optClass = "bg-danger/5 border-danger/40 text-danger font-medium";
                                  Icon = XCircle;
                                }
                              } else {
                                if (isSelected) {
                                  optClass = "bg-accent/5 border-accent/20 text-accent-dark font-medium";
                                  Icon = MinusCircle;
                                }
                              }

                              return (
                                <div key={opt.id} className={`py-2 px-3 text-xs border rounded flex justify-between items-center ${optClass}`}>
                                  <span>{opt.content}</span>
                                  {Icon && <Icon className="w-3 h-3 ml-2 flex-shrink-0" />}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {totalHistPages > 1 && (
                      <div className="flex justify-between items-center mt-3 pt-3 border-t border-line">
                        <button disabled={historyPage === 1} onClick={() => setHistoryPage(p => p - 1)} className="px-3 py-1 border border-line rounded text-xs font-semibold disabled:opacity-50">{t('prevPage')}</button>
                        <span className="text-xs text-ink-muted">{t('pageOf', { page: historyPage, total: totalHistPages })}</span>
                        <button disabled={historyPage === totalHistPages} onClick={() => setHistoryPage(p => p + 1)} className="px-3 py-1 border border-line rounded text-xs font-semibold disabled:opacity-50">{t('nextPage')}</button>
                      </div>
                    )}
                  </div>
                  );
                })() : (
                  <div className="bg-surface-raised border border-line rounded-lg p-8 text-center text-danger shadow-sm text-sm">
                    {t('detailError')}
                  </div>
                )
              ) : (
                <div className="bg-surface border border-line border-dashed rounded-lg p-12 text-center text-ink-muted flex flex-col items-center justify-center h-full min-h-[300px] text-sm">
                  <p>{t('pickAttempt')}</p>
                </div>
              )}
            </div>

            {/* Matrix column - sticky sidebar, takes 1/3 */}
            <div className="md:col-span-1">
              {attemptDetail && (
                <div className="sticky top-24 w-full flex flex-col gap-3" style={{ maxHeight: "calc(100vh - 7rem)", overflowY: "auto" }}>
                  <div className="card p-3 shadow-lg border border-line">
                    <h4 className="text-xs font-bold mb-2 text-center text-ink-muted">{t('matrix')}</h4>
                    <div className="grid grid-cols-5 gap-2">
                      {attemptDetail.details.map((q, idx) => {
                        const isCorrect = q.isCorrect;
                        return (
                          <button
                            key={q.questionId}
                            onClick={() => {
                              const pageOfQuestion = Math.ceil((idx + 1) / historyPerPage);
                              setHistoryPage(pageOfQuestion);
                              setTimeout(() => document.getElementById(`question-${q.questionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
                            }}
                            className={`flex flex-col h-9 w-full rounded overflow-hidden text-[10px] font-bold border transition-colors ${historyPage === Math.ceil((idx + 1) / historyPerPage) ? 'ring-2 ring-accent/50' : 'border-line'} hover:opacity-80`}
                          >
                            <div className="h-[70%] w-full flex items-center justify-center bg-surface text-ink border-b border-line/50">
                              {idx + 1}
                            </div>
                            <div className={`h-[30%] w-full flex items-center justify-center text-white text-[8px] ${isCorrect === null ? (q.selectedOptionIds?.length ? 'bg-accent/80' : 'bg-surface text-ink-muted') : (isCorrect ? 'bg-success' : 'bg-danger')}`}>
                              {isCorrect === null
                                ? (q.selectedOptionIds?.length ? <CheckCircle2 className="w-2.5 h-2.5" /> : <MinusCircle className="w-2.5 h-2.5" />)
                                : (isCorrect ? <CheckCircle2 className="w-2.5 h-2.5" /> : <XCircle className="w-2.5 h-2.5" />)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AttemptHistoryFallback() {
  const t = useTranslations('exam.history');
  return <div className="p-8 text-center">{t('loadingShort')}</div>;
}

export default function AttemptHistoryPage() {
  return (
    <Suspense fallback={<AttemptHistoryFallback />}>
      <AttemptHistoryContent />
    </Suspense>
  );
}
