'use client';

import Link from 'next/link';
import { useState } from 'react';
import { History } from 'lucide-react';
import { toast } from 'sonner';
import { useLocale, useTranslations } from 'next-intl';
import { EmptyState } from '@/components/instructor/ui/EmptyState';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useEditReviews, useMarkEditReviewed, usePullBackEdit } from '@/hooks/useCourses';
import { ApiError } from '@/lib/api/client';
import type { CourseEditReview } from '@/types/domain';

/** C2 — khóa học đã xuất bản bị sửa: hiện nội dung cũ → mới; quản trị viên bấm "Đã xem" hoặc đưa khóa về chờ duyệt. */
export function EditedCourses() {
  const t = useTranslations('admin.moderation.edited');
  const locale = useLocale();
  const [reviewed, setReviewed] = useState(false);
  const [page, setPage] = useState(0);
  const [confirmPullBack, setConfirmPullBack] = useState<CourseEditReview | null>(null);
  const { data, isLoading, error } = useEditReviews({ reviewed, page });
  const markReviewed = useMarkEditReviewed();
  const pullBack = usePullBackEdit();

  const items = data?.content ?? [];
  const errorText = (err: unknown) => (err instanceof ApiError ? err.message : t('actionError'));
  const isMedia = (field: CourseEditReview['field']) => field === 'THUMBNAIL' || field === 'VIDEO';

  const valueView = (field: CourseEditReview['field'], value: string | null) => {
    if (!value) return <span className="text-ink-faint">{t('emptyValue')}</span>;
    if (field === 'THUMBNAIL') {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" className="h-20 w-auto max-w-full rounded-md border border-line object-cover" />
      );
    }
    return <span className={isMedia(field) ? 'break-all' : 'whitespace-pre-wrap break-words'}>{value}</span>;
  };

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={t('filterAria')} className="flex gap-2">
        {[false, true].map((flag) => (
          <button
            key={String(flag)}
            type="button"
            aria-pressed={reviewed === flag}
            onClick={() => {
              setReviewed(flag);
              setPage(0);
            }}
            className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold ${
              reviewed === flag ? 'bg-accent-dark text-white' : 'border border-line bg-surface-raised text-ink-muted hover:text-ink'
            }`}
          >
            {t(flag ? 'seenTab' : 'unseenTab')}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-danger/40 bg-surface-raised p-4 text-sm text-danger">
          {errorText(error)}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-line bg-surface-raised shadow-sm">
        {isLoading ? (
          <div className="flex flex-col gap-2 p-4">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={History} title={t('emptyTitle')} body={t(reviewed ? 'emptySeen' : 'emptyUnseen')} />
        ) : (
          <ul className="m-0 list-none p-0">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-3 border-b border-line-soft px-4 py-4 last:border-b-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link href={`/admin/moderation/${item.courseId}`} className="text-[13.5px] font-semibold text-ink hover:text-accent-dark">
                    {item.courseTitle}
                  </Link>
                  <span className="rounded-full bg-tint px-2.5 py-0.5 text-[11.5px] font-semibold text-accent-dark">{t(`fields.${item.field}`)}</span>
                  <span className="text-xs text-ink-muted">
                    {t('editedBy', { name: item.instructorName ?? item.editedBy ?? '—' })}
                    {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString(locale)}` : ''}
                  </span>
                </div>
                <div className="grid gap-3 text-[13px] text-ink sm:grid-cols-2">
                  <div className="rounded-lg border border-line bg-surface p-3">
                    <div className="mb-1 text-[11.5px] font-semibold uppercase text-ink-muted">{t('before')}</div>
                    {valueView(item.field, item.oldValue)}
                  </div>
                  <div className="rounded-lg border border-line bg-surface p-3">
                    <div className="mb-1 text-[11.5px] font-semibold uppercase text-ink-muted">{t('after')}</div>
                    {valueView(item.field, item.newValue)}
                  </div>
                </div>
                {!item.reviewed && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={markReviewed.isPending}
                      onClick={() =>
                        markReviewed.mutate(item.id, {
                          onSuccess: () => toast.success(t('markedToast')),
                          onError: (err) => toast.error(errorText(err)),
                        })
                      }
                      className="rounded-lg bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-50"
                    >
                      {t('markSeen')}
                    </button>
                    <button
                      type="button"
                      disabled={pullBack.isPending || item.courseStatus !== 'PUBLISHED'}
                      title={t('pullBackHint')}
                      onClick={() => setConfirmPullBack(item)}
                      className="rounded-lg border border-line bg-surface-raised px-3.5 py-1.5 text-[12.5px] font-semibold text-ink hover:border-accent disabled:opacity-50"
                    >
                      {t('pullBack')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-[12.5px] text-ink-muted">
          <button type="button" disabled={data.first} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded-lg border border-line px-3 py-1 disabled:opacity-40">
            {t('prev')}
          </button>
          <span>{t('pageOf', { page: data.number + 1, total: data.totalPages })}</span>
          <button type="button" disabled={data.last} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-line px-3 py-1 disabled:opacity-40">
            {t('next')}
          </button>
        </div>
      )}

      {confirmPullBack && (
        <ConfirmModal
          title={t('pullBackTitle')}
          message={t('pullBackBody', { title: confirmPullBack.courseTitle })}
          confirmLabel={t('pullBack')}
          onCancel={() => setConfirmPullBack(null)}
          onConfirm={() => {
            const target = confirmPullBack;
            setConfirmPullBack(null);
            pullBack.mutate(target.id, {
              onSuccess: () => toast.success(t('pulledBackToast')),
              onError: (err) => toast.error(errorText(err)),
            });
          }}
        />
      )}
    </div>
  );
}
