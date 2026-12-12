'use client';

import { useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ChevronDown, Play } from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import { useDubbingQuality, useDubbingQualityDetail } from '@/hooks/useDubbingQuality';
import { formatTimestamp } from '@/lib/api/notes';
import { isKnownFlag, isTimingFlag, sortBySeverity, type DubbingTrackSummary } from '@/lib/api/dubbingQuality';
import { languageDisplayName } from '@/lib/languageName';

function FlagBadge({ flag, count }: { flag: string; count?: number }) {
  const t = useTranslations('instructor.dubbingQuality');
  const known = isKnownFlag(flag);
  return (
    <span
      title={known ? t(`hints.${flag}`) : undefined}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
        isTimingFlag(flag) ? 'border-line text-ink-muted' : 'border-danger/30 bg-danger/10 text-danger'
      }`}
    >
      {known ? t(`flags.${flag}`) : flag}
      {count !== undefined && ` · ${count}`}
    </span>
  );
}

function ErrorRow({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('instructor.dubbingQuality');
  return (
    <p role="alert" className="m-0 p-4 text-sm text-ink-muted">
      {t('loadError')}{' '}
      <button type="button" onClick={onRetry} className="font-semibold text-accent-dark underline">
        {t('retry')}
      </button>
    </p>
  );
}

function TrackDetail({ courseId, track }: { courseId: number; track: DubbingTrackSummary }) {
  const t = useTranslations('instructor.dubbingQuality');
  const { data, isLoading, isError, refetch } = useDubbingQualityDetail(courseId, track.lessonId, track.language);
  const audioRef = useRef<HTMLAudioElement>(null);
  const sentences = useMemo(() => sortBySeverity(data?.sentences ?? []), [data]);

  if (isLoading) return <div className="p-4"><Skeleton className="h-24 w-full" /></div>;
  if (isError || !data) return <ErrorRow onRetry={() => void refetch()} />;

  const playFrom = (sec: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, sec);
    // Trình duyệt có thể từ chối hoặc file lỗi: thanh điều khiển của <audio> vẫn cho bấm lại.
    void audio.play().catch(() => undefined);
  };

  return (
    <div className="border-t border-line bg-surface p-4">
      {data.audioUrl && (
        <audio ref={audioRef} controls preload="none" src={data.audioUrl} aria-label={t('audioLabel')} className="mb-4 w-full" />
      )}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {sentences.map((s) => (
          <li key={s.seq} className="rounded-card border border-line bg-surface-raised p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {data.audioUrl ? (
                <button
                  type="button"
                  onClick={() => playFrom(s.startSec)}
                  aria-label={t('playFrom', { time: formatTimestamp(s.startSec) })}
                  className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-bold text-accent-dark hover:border-accent"
                >
                  <Play size={11} aria-hidden /> {formatTimestamp(s.startSec)}
                </button>
              ) : (
                <span className="text-xs font-bold text-ink-muted">{formatTimestamp(s.startSec)}</span>
              )}
              {s.flags.map((flag) => <FlagBadge key={flag} flag={flag} />)}
            </div>
            <dl className="m-0 grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
              <dt className="text-ink-muted">{t('source')}</dt>
              <dd className="m-0 text-ink">{s.sourceText ?? '—'}</dd>
              <dt className="text-ink-muted">{t('dubbed')}</dt>
              <dd className="m-0 font-semibold text-ink">{s.text || '—'}</dd>
              {s.originalText && s.originalText !== s.text && (
                <>
                  <dt className="text-ink-muted">{t('beforeShorten')}</dt>
                  <dd className="m-0 text-ink-muted">{s.originalText}</dd>
                </>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Giảng viên xem câu lồng tiếng AI nào cần nghe lại. Cờ do bộ kiểm tự động gắn khi lồng tiếng: gợi ý chỗ cần nghe, không khẳng định câu đó sai. */
export function CourseDubbingQuality({ courseId }: { courseId: number }) {
  const t = useTranslations('instructor.dubbingQuality');
  const locale = useLocale();
  const { data: tracks, isLoading, isError, refetch } = useDubbingQuality(courseId);
  const [openKey, setOpenKey] = useState<string | null>(null);

  return (
    <section className="card overflow-hidden">
      <header className="border-b border-line p-4">
        <h2 className="m-0 text-lg font-bold text-ink">{t('title')}</h2>
        <p className="m-0 mt-1 text-sm text-ink-muted">{t('description')}</p>
      </header>

      {isLoading && <div className="flex flex-col gap-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>}
      {isError && <ErrorRow onRetry={() => void refetch()} />}
      {tracks?.length === 0 && <p className="m-0 p-8 text-center text-sm text-ink-muted">{t('empty')}</p>}

      <ul className="m-0 list-none divide-y divide-line p-0">
        {tracks?.map((track) => {
          const key = `${track.lessonId}-${track.language}`;
          const open = openKey === key;
          const canOpen = track.flaggedCount > 0;
          return (
            <li key={key}>
              <button
                type="button"
                disabled={!canOpen}
                aria-expanded={canOpen ? open : undefined}
                onClick={() => setOpenKey(open ? null : key)}
                className="flex w-full items-start justify-between gap-3 p-4 text-left enabled:hover:bg-surface disabled:cursor-default"
              >
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{track.lessonTitle}</span>
                  <span className="mt-0.5 block text-xs text-ink-muted">
                    {languageDisplayName(track.language, locale)}
                    {' · '}
                    {!track.checked
                      ? t('notChecked')
                      : canOpen
                        ? t('flaggedOf', { flagged: track.flaggedCount, total: track.sentenceCount })
                        : t('allGood', { total: track.sentenceCount })}
                  </span>
                  {canOpen && (
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {Object.entries(track.flagCounts).map(([flag, count]) => <FlagBadge key={flag} flag={flag} count={count} />)}
                    </span>
                  )}
                </span>
                {canOpen && (
                  <ChevronDown
                    size={18}
                    aria-hidden
                    className={`mt-0.5 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
                  />
                )}
              </button>
              {open && <TrackDetail courseId={courseId} track={track} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
