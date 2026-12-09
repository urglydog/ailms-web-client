/* eslint-disable @next/next/no-img-element */
'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Suspense, useEffect, useState } from 'react';
import { getAccessToken } from '@/lib/auth/token';
import { useCurrentUser, useUpdatePrivacy } from '@/hooks/useCurrentUser';
import EditProfileModal from './edit-modal';
import ChangePasswordModal from './change-password-modal';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { Monitor } from 'lucide-react';
import { Pagination } from '@/components/ui/Pagination';
import { TwoFactorCard } from '@/components/account/TwoFactorCard';

const SESSIONS_PER_PAGE = 5;

interface ActiveSession {
  deviceName: string;
  ip: string;
  lastActiveAt: string;
}

/**
 * Hồ sơ cá nhân (14/09/2026, hợp nhất) — trước đây tự `fetch()` thô + tự đọc token, không
 * đồng bộ với Header (xem `hooks/useCurrentUser.ts`). Giờ dùng chung 1 nguồn sự thật:
 * `useCurrentUser()` — đổi avatar/tên/quyền riêng tư ở đây thì Header cập nhật ngay (cùng
 * React Query cache), không cần refresh trang.
 *
 * `?edit=1` (từ link "tên" ở dropdown Header — kiểu Udemy "click tên → vào thẳng edit profile")
 * tự mở `EditProfileModal` khi vào trang — `useSearchParams` bắt buộc nằm trong `<Suspense>`
 * (yêu cầu Next.js App Router), theo đúng khuôn đã dùng ở `app/(public)/courses/page.tsx`.
 */
export default function ProfilePage() {
  const t = useTranslations('pages.account');
  return (
    <Suspense fallback={<div className="p-10 text-center">{t('loading')}</div>}>
      <ProfilePageContent />
    </Suspense>
  );
}

function ProfilePageContent() {
  const t = useTranslations('pages.account');
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: user, isLoading } = useCurrentUser();
  const updatePrivacy = useUpdatePrivacy();

  const [showEditModal, setShowEditModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [sessionsPage, setSessionsPage] = useState(1);

  const { data: sessions } = useQuery({
    queryKey: ['my-sessions'],
    queryFn: () => api.get<ActiveSession[]>('/api/v1/users/me/sessions', { token: getAccessToken() ?? undefined }),
  });

  const sessionsTotalPages = Math.ceil((sessions?.length || 0) / SESSIONS_PER_PAGE);
  const pagedSessions = sessions?.slice((sessionsPage - 1) * SESSIONS_PER_PAGE, sessionsPage * SESSIONS_PER_PAGE);

  useEffect(() => {
    if (!getAccessToken()) {
      router.push('/login');
    }
  }, [router]);

  useEffect(() => {
    if (searchParams.get('edit') === '1') setShowEditModal(true);
  }, [searchParams]);

  if (isLoading) return <div className="p-10 text-center">{t('loading')}</div>;
  if (!user) return <div className="p-10 text-center">{t('loadError')}</div>;

  return (
    <div className="mx-auto max-w-4xl p-6 md:p-10">
      <h1 className="mb-6 font-display text-3xl font-bold text-ink">{t('title')}</h1>

      <div className="grid gap-8 md:grid-cols-2">
        {/* Cột 1: Thông tin cá nhân */}
        <div className="rounded-card border border-line bg-surface-raised p-6 shadow-card">
          <div className="mb-6 flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/10 font-display text-2xl font-bold text-accent-dark">
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.fullName} className="h-16 w-16 rounded-full object-cover" />
              ) : (
                user.fullName?.charAt(0).toUpperCase()
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-ink">{user.fullName}</h2>
              <span className="inline-block rounded-full bg-surface-hover px-3 py-1 text-xs font-semibold text-ink-muted">
                {t('role', { role: user.role })}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <div>
              <label className="text-xs font-bold text-ink-muted uppercase tracking-wider">Email</label>
              <div className="mt-1 font-medium text-ink">{user.email}</div>
            </div>
            <div>
              <label className="text-xs font-bold text-ink-muted uppercase tracking-wider">{t('preferredLanguage')}</label>
              <div className="mt-1 font-medium text-ink">
                {user.preferredLanguage === 'en' ? 'English' : user.preferredLanguage === 'ja' ? '日本語' : 'Tiếng Việt'}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-ink-muted uppercase tracking-wider">{t('joinedAt')}</label>
              <div className="mt-1 font-medium text-ink">
                {new Date(user.createdAt).toLocaleDateString('vi-VN')}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                onClick={() => setShowEditModal(true)}
                className="flex-1 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark transition-colors"
              >
                {t('editProfile')}
              </button>
              {user.authProvider !== 'GOOGLE' && (
                <button
                  onClick={() => setShowPasswordModal(true)}
                  className="flex-1 rounded-lg bg-ink-muted px-4 py-2 text-sm font-semibold text-white hover:bg-ink transition-colors"
                >
                  {t('changePassword')}
                </button>
              )}
            </div>
            <Link
              href={`/u/${user.id}`}
              className="rounded-lg border border-line px-4 py-2 text-center text-sm font-semibold text-ink hover:border-accent hover:text-accent transition-colors no-underline"
            >
              {t('viewPublic')}
            </Link>
          </div>
        </div>

        {/* Cột 2: Quyền riêng tư + Đăng ký làm giảng viên */}
        <div className="flex flex-col gap-8">
          {/* "View public profile" (14/09/2026, mở rộng) — 2 công tắc tách riêng, xem User.java */}
          <div className="rounded-card border border-line bg-surface-raised p-6 shadow-card">
            <h2 className="mb-1 font-display text-lg font-bold text-ink">{t('privacyTitle')}</h2>
            <p className="mb-4 text-sm text-ink-muted">
              {t.rich('privacyDesc', {
                link: (chunks) => (
                  <Link href={`/u/${user.id}`} className="text-accent underline-offset-4 hover:underline">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
            <div className="flex flex-col gap-3">
              <PrivacyToggle
                label={t('showCourses')}
                checked={user.coursesPublic}
                disabled={updatePrivacy.isPending}
                onChange={(checked) => updatePrivacy.mutate({ coursesPublic: checked, wishlistPublic: user.wishlistPublic })}
              />
              <PrivacyToggle
                label={t('showWishlist')}
                checked={user.wishlistPublic}
                disabled={updatePrivacy.isPending}
                onChange={(checked) => updatePrivacy.mutate({ coursesPublic: user.coursesPublic, wishlistPublic: checked })}
              />
            </div>
          </div>

          {/* Task 10: Quản lý thiết bị & Bảo mật */}
          <div className="rounded-card border border-line bg-surface-raised p-6 shadow-card">
            <h2 className="mb-2 font-display text-lg font-bold text-ink">{t('securityTitle')}</h2>
            <p className="mb-4 text-sm text-ink-muted">
              {t('securityDesc')}
            </p>

            {pagedSessions && pagedSessions.length > 0 && (
              <div className="mb-4 flex flex-col gap-2">
                {pagedSessions.map((s, idx) => (
                  <div key={idx} className="flex items-center gap-3 rounded-card border border-line bg-surface px-3 py-2 text-sm">
                    <Monitor className="w-4 h-4 text-ink-muted flex-shrink-0" strokeWidth={1.75} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink truncate">{s.deviceName}</p>
                      <p className="text-[11px] text-ink-faint">
                        {s.ip ? `IP: ${s.ip} · ` : ''}{t('lastActive', { time: new Date(s.lastActiveAt).toLocaleString('vi-VN') })}
                      </p>
                    </div>
                  </div>
                ))}
                <Pagination currentPage={sessionsPage} totalPages={sessionsTotalPages} onPageChange={setSessionsPage} />
              </div>
            )}

            <button
              onClick={async () => {
                try {
                  // Trước đây dùng fetch('/api/...') đường dẫn tương đối — trên Vercel sẽ resolve
                  // vào domain của chính FE thay vì backend thật, gây 404 (cùng lỗi đã sửa ở nút
                  // xuất PDF/chứng chỉ). Đổi sang `api.post` để tự đi qua resolveBaseUrl() đúng.
                  await api.post('/api/v1/users/me/logout-all', undefined, { token: getAccessToken() ?? undefined });
                  toast.success(t('logoutAllDone'));
                } catch {
                  toast.error(t('genericError'));
                }
              }}
              className="w-full rounded-lg border border-line bg-surface-raised py-2.5 text-sm font-bold text-ink hover:bg-surface-hover transition-colors"
            >
              {t('logoutAll')}
            </button>
          </div>

          {/* Xác thực hai bước (TOTP) — tự ẩn nếu không phải Giảng viên/Quản trị */}
          <TwoFactorCard />

        </div>
      </div>

      {showEditModal && (
        <EditProfileModal
          user={user}
          onClose={() => setShowEditModal(false)}
          onSuccess={() => setShowEditModal(false)}
        />
      )}

      {showPasswordModal && (
        <ChangePasswordModal
          onClose={() => setShowPasswordModal(false)}
          onSuccess={() => setShowPasswordModal(false)}
        />
      )}
    </div>
  );
}

function PrivacyToggle({
  label, checked, disabled, onChange,
}: {
  label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="text-sm font-medium text-ink">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
          checked ? 'bg-accent' : 'bg-line'
        }`}
      >
        <span
          // eslint-disable-next-line no-restricted-syntax -- núm công tắc luôn trắng
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

