import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithIntl } from '@/test/renderWithIntl';
import { MfaStep } from './MfaStep';

const verifyMfa = vi.fn();
vi.mock('@/lib/api/auth', () => ({ authApi: { verifyMfa: (d: unknown) => verifyMfa(d) } }));

beforeEach(() => verifyMfa.mockReset());

describe('MfaStep', () => {
  it('nút Xác nhận bị khóa khi mã chưa đủ 6 ký tự', () => {
    renderWithIntl(<MfaStep mfaToken="t1" onVerified={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Xác nhận' })).toBeDisabled();
  });

  it('gửi mã tạm cùng mã 6 số rồi trả token cho trang cha', async () => {
    verifyMfa.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    const onVerified = vi.fn();
    renderWithIntl(<MfaStep mfaToken="t1" onVerified={onVerified} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Mã xác thực hoặc mã khôi phục'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(onVerified).toHaveBeenCalledWith({ accessToken: 'a', refreshToken: 'r' }));
    expect(verifyMfa).toHaveBeenCalledWith({ mfaToken: 't1', code: '123456' });
  });

  it('nút Quay lại đăng nhập gọi onCancel', () => {
    const onCancel = vi.fn();
    renderWithIntl(<MfaStep mfaToken="t1" onVerified={vi.fn()} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại đăng nhập' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
