'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ShieldCheck } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { authApi } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/client';

interface MfaResult {
  accessToken?: string;
  refreshToken?: string;
}

interface MfaStepProps {
  mfaToken: string;
  onVerified: (data: MfaResult) => void;
  onCancel: () => void;
}

/** Bước đăng nhập thứ hai (TOTP): mật khẩu hoặc Google đã đúng, tài khoản bật xác thực hai bước nên cần thêm mã 6 số/mã khôi phục. */
export function MfaStep({ mfaToken, onVerified, onCancel }: MfaStepProps) {
  const t = useTranslations('mfa.login');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      const data = (await authApi.verifyMfa({ mfaToken, code: code.trim() })) as MfaResult;
      onVerified(data);
    } catch (err) {
      setError(err instanceof ApiError && err.message ? err.message : t('generic'));
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex items-center gap-2 text-ink">
        <ShieldCheck className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden />
        <h2 className="font-display text-lg font-bold">{t('title')}</h2>
      </div>
      <p className="text-sm text-ink-muted">{t('desc')}</p>
      {error && (
        <div role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-center text-sm font-medium text-danger">
          {error}
        </div>
      )}
      <Input
        id="mfa-code"
        label={t('codeLabel')}
        required
        autoFocus
        autoComplete="one-time-code"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={32}
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <Button type="submit" disabled={pending || code.trim().length < 6} className="w-full" size="lg">
        {pending ? t('submitting') : t('submit')}
      </Button>
      <button type="button" onClick={onCancel} className="text-sm font-semibold text-accent-dark hover:underline">
        {t('back')}
      </button>
    </form>
  );
}
