import { describe, expect, it } from 'vitest';
import type { TutorSession } from '@/types/domain';
import { pickSessionToRestore } from './useTutorChat';

const session = (id: number, lastActivityAt: string, isPinned = false) => ({ id, title: `Phiên ${id}`, lastActivityAt, isPinned }) as TutorSession;

// Danh sách BE trả về: mục đã ghim đứng đầu dù cũ hơn.
const sessions = [session(1, '2026-12-01T08:00:00', true), session(3, '2026-12-12T09:00:00'), session(2, '2026-12-10T08:00:00')];

describe('pickSessionToRestore', () => {
  it('mở lại đúng phiên đang dở khi đổi bài trong cùng khóa', () => {
    expect(pickSessionToRestore(sessions, 2)?.id).toBe(2);
  });

  it('không nhớ phiên nào (hoặc phiên đã xóa) thì lấy phiên mới nhất, không phải phiên đã ghim', () => {
    expect(pickSessionToRestore(sessions, null)?.id).toBe(3);
    expect(pickSessionToRestore(sessions, 99)?.id).toBe(3);
  });

  it('chưa có phiên nào', () => {
    expect(pickSessionToRestore([], 5)).toBeUndefined();
  });
});
