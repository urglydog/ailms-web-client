'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { ShieldCheck } from 'lucide-react';
import { api, ApiError } from '@/lib/api/client';
import { getAccessToken } from '@/lib/auth/token';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';

interface MfaStatus {
  enabled: boolean;
  eligible: boolean;
  recoveryCodesLeft: number;
}

interface MfaSetup {
  secret: string;
  otpauthUri: string;
}

type Mode = 'idle' | 'setup' | 'recovery' | 'disable';

/** Bật/tắt xác thực hai bước (TOTP) — chỉ hiện cho Giảng viên/Quản trị (BE trả `eligible`). */
export function TwoFactorCard() {
  const t = useTranslations('mfa.card');
  const qc = useQueryClient();
  const opts = () => ({ token: getAccessToken() ?? undefined });
  const { data: status } = useQuery({
    queryKey: ['mfa-status'],
    queryFn: () => api.get<MfaStatus>('/api/v1/account/mfa', opts()),
  });
  const [mode, setMode] = useState<Mode>('idle');
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  if (!status?.eligible) return null;

  const fail = (err: unknown) => toast.error(err instanceof ApiError && err.message ? err.message : t('error'));
  const refresh = () => qc.invalidateQueries({ queryKey: ['mfa-status'] });

  const begin = async () => {
    setBusy(true);
    try {
      setSetup(await api.post<MfaSetup>('/api/v1/account/mfa/setup', undefined, opts()));
      setCode('');
      setMode('setup');
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const confirmEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post<{ recoveryCodes: string[] }>('/api/v1/account/mfa/enable', { code: code.trim() }, opts());
      setCodes(res.recoveryCodes);
      setSetup(null);
      setCode('');
      setMode('recovery');
      toast.success(t('enabledToast'));
      await refresh();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const confirmDisable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/api/v1/account/mfa/disable', { code: code.trim() }, opts());
      setCode('');
      setMode('idle');
      toast.success(t('disabledToast'));
      await refresh();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const copyCodes = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      toast.success(t('copied'));
    } catch {
      /* Trình duyệt chặn clipboard — người dùng vẫn đọc/chép tay được từ danh sách */
    }
  };

  return (
    <div className="rounded-card border border-line bg-surface-raised p-6 shadow-card">
      <div className="mb-1 flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-accent" strokeWidth={1.75} aria-hidden />
        <h2 className="font-display text-lg font-bold text-ink">{t('title')}</h2>
        <span
          className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            status.enabled ? 'bg-success-tint text-success-ink' : 'bg-surface text-ink-muted'
          }`}
        >
          {status.enabled ? t('on') : t('off')}
        </span>
      </div>
      <p className="mb-4 text-sm text-ink-muted">{t('desc')}</p>

      {mode === 'idle' && !status.enabled && (
        <Button type="button" onClick={begin} disabled={busy} className="w-full">
          {t('enable')}
        </Button>
      )}

      {mode === 'idle' && status.enabled && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-muted">{t('recoveryLeft', { count: status.recoveryCodesLeft })}</p>
          <button
            type="button"
            onClick={() => {
              setCode('');
              setMode('disable');
            }}
            className="w-full rounded-lg border border-line bg-surface-raised py-2.5 text-sm font-bold text-ink transition-colors hover:bg-surface-hover"
          >
            {t('disable')}
          </button>
        </div>
      )}

      {mode === 'setup' && setup && (
        <form onSubmit={confirmEnable} className="flex flex-col gap-4">
          <p className="text-sm text-ink-muted">{t('step1')}</p>
          <div className="flex justify-center">
            <QRCodeSVG value={setup.otpauthUri} size={176} level="M" bgColor="#ffffff" fgColor="#000000" marginSize={2} />
          </div>
          <code className="break-all rounded-lg bg-surface px-3 py-2 text-center font-mono text-xs text-ink">{setup.secret}</code>
          <p className="text-sm text-ink-muted">{t('step2')}</p>
          <Input
            id="mfa-enable-code" label={t('codeLabel')} required inputMode="numeric" autoComplete="one-time-code"
            maxLength={8} value={code} onChange={(e) => setCode(e.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || code.trim().length < 6} className="flex-1">{t('confirm')}</Button>
            <button
              type="button"
              onClick={() => { setMode('idle'); setSetup(null); }}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-hover"
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      )}

      {mode === 'recovery' && (
        <div className="flex flex-col gap-3">
          <h3 className="font-display text-base font-bold text-ink">{t('recoveryTitle')}</h3>
          <p className="text-sm text-ink-muted">{t('recoveryDesc')}</p>
          <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface p-3 font-mono text-sm text-ink">
            {codes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={copyCodes}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-hover"
            >
              {t('copy')}
            </button>
            <Button type="button" onClick={() => { setCodes([]); setMode('idle'); }} className="flex-1">
              {t('recoveryDone')}
            </Button>
          </div>
        </div>
      )}

      {mode === 'disable' && (
        <form onSubmit={confirmDisable} className="flex flex-col gap-3">
          <h3 className="font-display text-base font-bold text-ink">{t('disableTitle')}</h3>
          <p className="text-sm text-ink-muted">{t('disableDesc')}</p>
          <Input
            id="mfa-disable-code" label={t('disableCodeLabel')} required autoComplete="one-time-code"
            maxLength={32} value={code} onChange={(e) => setCode(e.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || code.trim().length < 6} className="flex-1">{t('disable')}</Button>
            <button
              type="button"
              onClick={() => setMode('idle')}
              className="rounded-lg border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-hover"
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      )}

      <p className="mt-4 text-xs text-ink-faint">{t('mobileNote')}</p>
    </div>
  );
}
