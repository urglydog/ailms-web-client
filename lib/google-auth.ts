import { toast } from 'sonner';
import { ApiError } from '@/lib/api/client';
import type { ProblemDetail } from '@/types/domain';
import { tr } from '@/lib/i18n/translate';

interface GoogleCredentialResponse {
  credential?: string;
}

export async function handleGoogleSuccess(credentialResponse: GoogleCredentialResponse) {
  const idToken = credentialResponse.credential;

  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';
    const res = await fetch(
      `${apiUrl}/api/v1/auth/oauth/google/callback`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken })
      }
    );

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as Partial<ProblemDetail>;
      throw new ApiError({
        type: err.type ?? 'about:blank',
        title: err.title ?? '',
        status: err.status ?? res.status,
        detail: err.detail || tr('errors.toast.google.failed'),
        instance: err.instance ?? '',
        code: err.code ?? 'UNKNOWN',
        timestamp: err.timestamp ?? '',
        fieldErrors: err.fieldErrors,
      });
    }

    const data = await res.json();

    // Tài khoản bật xác thực hai bước: chưa có token, chỉ có mã tạm → chuyển sang bước nhập mã 6 số.
    // Trang đang mở có LoginForm thì nó nhận sự kiện (preventDefault = "tôi lo"); không có thì lưu tạm rồi về /login.
    if (data.mfaRequired && data.mfaToken) {
      const handled = !window.dispatchEvent(
        new CustomEvent('lms:mfa-required', { cancelable: true, detail: { mfaToken: data.mfaToken } }),
      );
      if (!handled) {
        try {
          sessionStorage.setItem('mfaPendingToken', data.mfaToken);
        } catch {
          /* Safari riêng tư chặn sessionStorage — người dùng sẽ phải đăng nhập lại */
        }
        window.location.href = '/login';
      }
      return;
    }

    localStorage.setItem('accessToken', data.accessToken);
    localStorage.setItem('refreshToken', data.refreshToken);

    // Determine redirect URL based on role in token
    let targetUrl = '/';
    try {
      const payload = data.accessToken.split('.')[1];
      if (payload) {
        const decoded: unknown = JSON.parse(atob(payload));
        const decodedPayload =
          typeof decoded === 'object' && decoded !== null
            ? (decoded as Record<string, unknown>)
            : {};
        let roleStr = '';
        if (typeof decodedPayload.role === 'string') roleStr = decodedPayload.role;
        else if (Array.isArray(decodedPayload.roles)) roleStr = String(decodedPayload.roles[0] || '');
        else if (typeof decodedPayload.roles === 'string') roleStr = decodedPayload.roles;
        else if (Array.isArray(decodedPayload.authorities)) roleStr = decodedPayload.authorities.map((a: Record<string, unknown> | string) => (typeof a === 'string' ? a : (a as {authority?: string}).authority || '')).join(',');
        else if (typeof decodedPayload.authorities === 'string') roleStr = decodedPayload.authorities;

        if (roleStr.includes('ADMIN')) {
          targetUrl = '/admin';
        } else if (roleStr.includes('INSTRUCTOR')) {
          targetUrl = '/instructor';
        }
      }
    } catch (e) {
      console.error('Lỗi giải mã token lúc đăng nhập Google:', e);
    }

    // `?next=` (chỉ nhận đường dẫn nội bộ, chặn `//host` và `/\\host` — open redirect)
    const next = new URLSearchParams(window.location.search).get('next');
    if (next && /^\/(?![/\\])/.test(next)) targetUrl = next;

    toast.success(tr('errors.toast.google.success'));
    setTimeout(() => {
      window.location.href = targetUrl;
    }, 1000);
  } catch (error: unknown) {
    toast.error(tr('errors.toast.google.error', { message: error instanceof Error ? error.message : tr('errors.toast.google.generic') }));
  }
}
