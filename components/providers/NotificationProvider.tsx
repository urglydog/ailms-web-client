'use client';

import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { useQueryClient } from '@tanstack/react-query';
import { getAccessToken, decodeAccessToken } from '@/lib/auth/token';
import { notificationApi } from '@/lib/api/notifications';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';

type Notification = {
  id: number;
  title: string;
  content: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
  type?: string;
};

type NotificationContextType = {
  notifications: Notification[];
  unreadCount: number;
  markAsRead: (id: number) => void;
  markAllAsRead: () => void;
};

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

/**
 * (20/09/2026, sửa lỗi) — trước đây dropdown chuông chỉ hiện 1 dòng "Chào mừng bạn" giả lập,
 * KHÔNG gọi `GET /api/v1/notifications` nên mất hết lịch sử đã lưu (vi phạm BR-NOTIFY-01: mọi
 * sự kiện phải lưu DB để xem lại được). Tin nhắn/thông báo thật đến qua WebSocket cũng hiển thị
 * rỗng vì đọc field `data.message` không tồn tại (BE trả `content`) và tiêu đề bị GHI ĐÈ cứng
 * thành "Thông báo mới" thay vì `data.title` thật — xem lịch sử trao đổi.
 *
 * Riêng `SRS_REMINDER` (nhắc ôn Flashcard, `FlashcardNotificationJob`) vẫn bắn payload dạng Map
 * thô KHÔNG qua `NotificationService.notify()` (không lưu DB, không có `title`/`content`) — giữ
 * nhánh xử lý riêng cho đúng loại này, không phải bug ở đây.
 */
export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const queryClient = useQueryClient();
  const t = useTranslations('common.notifications');
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!getAccessToken()) return;
    notificationApi.listMine()
      .then((data) => setNotifications(data))
      .catch(() => {
        // best-effort — dropdown vẫn dùng được, chỉ thiếu lịch sử cũ nếu API lỗi
      });
  }, []);

  const clientRef = useRef<Client | null>(null);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) return;

    const user = decodeAccessToken();
    const userId = user?.id;
    if (!userId) return;

    const client = new Client({
      webSocketFactory: () => new SockJS(`${process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:8080'}/ws`),
      connectHeaders: {
        Authorization: `Bearer ${token}`,
      },
      reconnectDelay: 3000,
      // Mỗi lần (tái) kết nối phải lấy token MỚI NHẤT: trước đây token chụp 1 lần lúc mount, hết hạn rồi thì
      // cứ 3 giây lại gửi đúng token cũ lên (log BE "Expired JWT token" lặp mãi, không bao giờ nối lại được).
      // Token hết hạn → gọi 1 API thường (đi qua fetchWithRefresh, tự refresh) để làm mới trước khi nối.
      beforeConnect: async () => {
        const exp = decodeAccessToken()?.exp;
        if (typeof exp === 'number' && exp * 1000 <= Date.now() + 5000) {
          await notificationApi.listMine().catch(() => {});
        }
        const fresh = getAccessToken();
        if (fresh) client.connectHeaders = { Authorization: `Bearer ${fresh}` };
      },
    });

    client.onConnect = () => {
      client.subscribe(`/topic/notifications/${userId}`, (message) => {
        try {
          const data = JSON.parse(message.body);

          // SRS_REMINDER nay đi qua NotificationService.notify() như mọi thông báo khác (có id/tiêu đề/nội dung/liên kết) — trước đây
          // nhánh riêng này đọc `data.message` (không tồn tại) nên nội dung rỗng và không có liên kết khi bấm.
          if (data.type === 'SRS_REMINDER') {
            const content = data.content ?? data.message ?? '';
            setNotifications(prev => [{
              id: data.id ?? Date.now(),
              title: data.title ?? tRef.current('flashcardReminder'),
              content,
              linkUrl: data.linkUrl ?? null,
              isRead: false,
              createdAt: data.createdAt ?? new Date().toISOString(),
              type: data.type,
            }, ...prev]);
            if (content) {
              toast.info(content, { duration: 10000, icon: '📚' });
            }
            return;
          }

          // Hiệu năng đợt 5: tin nhắn mới → làm mới danh sách hội thoại ngay (thay polling 15 giây).
          if (data.type === 'NEW_MESSAGE') {
            queryClient.invalidateQueries({ queryKey: ['messages', 'conversations'] });
          }

          // Giảng viên đổi điểm hoặc hủy kết quả → tải lại điểm ngay, để trang đang mở không còn hiện điểm cũ cạnh thông báo mới.
          if (data.type === 'PROCTORING_REVIEW') {
            queryClient.invalidateQueries({ queryKey: ['quizHistory'] });
            queryClient.invalidateQueries({ queryKey: ['attemptDetail'] });
          }

          // Payload thật từ NotificationService.notify() — NotificationRes đầy đủ.
          setNotifications(prev => [{
            id: data.id ?? Date.now(),
            title: data.title ?? tRef.current('newNotification'),
            content: data.content ?? '',
            linkUrl: data.linkUrl ?? null,
            isRead: false,
            createdAt: data.createdAt ?? new Date().toISOString(),
            type: data.type,
          }, ...prev]);

          // (20/09/2026, theo phản hồi) — tin nhắn mới KHÔNG hiện toast nữa, đã có nhãn xem
          // trước kiểu Messenger cạnh icon chat nổi (`MessageInstructorFloatingButton.tsx`).
          // Các loại thông báo khác vẫn giữ toast như cũ.
          if (data.title && data.type !== 'NEW_MESSAGE') {
            toast.info(data.title, { description: data.content || undefined });
          }
        } catch {
          // Ignore invalid message
        }
      });
    };

    client.activate();
    clientRef.current = client;

    return () => {
      client.deactivate();
      clientRef.current = null;
    };
  }, [queryClient]);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  /** (26/09/2026, sửa lỗi) — trước đây chỉ đổi state ở FE, không gọi API lưu DB nên tải lại
   * trang là mất trạng thái "đã đọc", badge số chưa đọc không giảm. Cập nhật state ngay (phản
   * hồi tức thời) rồi gọi API best-effort — lỗi mạng không nên chặn UI. */
  const markAsRead = (id: number) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    notificationApi.markAsRead(id).catch(() => {});
  };

  const markAllAsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    notificationApi.markAllAsRead().catch(() => {});
  };

  return (
    <NotificationContext.Provider value={{ notifications, unreadCount, markAsRead, markAllAsRead }}>
      {children}
    </NotificationContext.Provider>
  );
}

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};
