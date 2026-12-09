'use client';

import { formatDistanceToNow } from 'date-fns';
import { useLocale, useTranslations } from 'next-intl';
import { getDateFnsLocale } from '@/lib/dateFnsLocale';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { useTutorChat } from '@/hooks/useTutorChat';
import { ApiError } from '@/lib/api/client';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import type { TutorAttachment, TutorSession } from '@/types/domain';
import { AiDisclaimer, TutorSuggestions } from '@/components/tutor/TutorSuggestions';

/** UC30 mở rộng — giới hạn tệp đính kèm (khớp `lms.rules.max-tutor-attachments-per-turn`/
 * `max-tutor-attachment-size-mb` bên be/, kiểm ở đây chỉ để phản hồi sớm cho học viên). */
const MAX_ATTACHMENTS = 3;
const MAX_ATTACHMENT_SIZE_MB = 8;
const ACCEPTED_FILE_TYPES = 'image/*,.txt,.md,.py,.js,.jsx,.ts,.tsx,.java,.c,.cpp,.h,.cs,.go,.rs,.json,.csv,.pdf,application/pdf';

/** Ảnh render TRỰC TIẾP trong khung chat (chỉ để xem, không phải link "tải xuống") — tệp khác
 * hiện dạng nhãn tên file, không có gì để bấm tải lại (đỡ tốn hạn mức băng thông B2). */
function AttachmentThumb({ attachment }: { attachment: TutorAttachment }) {
  if (attachment.mimeType.startsWith('image/')) {
    // eslint-disable-next-line @next/next/no-img-element -- anh tu B2/blob URL dong, khong hop voi next/image tinh
    return <img src={attachment.previewUrl} alt={attachment.fileName} className="max-h-40 rounded-lg border border-line/50 object-cover" />;
  }
  return (
    <div className="flex max-w-[220px] items-center gap-1.5 rounded-lg border border-line bg-surface-raised px-2.5 py-1.5 text-xs text-ink-muted shadow-sm">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" />
      </svg>
      <span className="truncate">{attachment.fileName}</span>
    </div>
  );
}

interface SessionRowProps {
  session: TutorSession;
  isActive: boolean;
  menuOpen: boolean;
  isEditing: boolean;
  onOpen: () => void;
  onToggleMenu: () => void;
  onStartRename: () => void;
  onSubmitRename: (title: string) => void;
  onCancelRename: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}

function SessionRow({
  session, isActive, menuOpen, isEditing, onOpen, onToggleMenu,
  onStartRename, onSubmitRename, onCancelRename, onTogglePin, onDelete,
}: SessionRowProps) {
  const t = useTranslations('learn.tutor');
  const locale = useLocale();
  const [draftTitle, setDraftTitle] = useState(session.title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing) {
      setDraftTitle(session.title);
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing, session.title]);

  if (isEditing) {
    return (
      <li className="px-4 py-2">
        <input
          ref={inputRef}
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onSubmitRename(draftTitle);
            if (e.key === 'Escape') onCancelRename();
          }}
          onBlur={() => onSubmitRename(draftTitle)}
          className="w-full rounded-lg border border-accent bg-surface-raised px-2 py-1.5 text-sm text-ink outline-none"
        />
      </li>
    );
  }

  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onOpen}
        className={`flex w-full flex-col items-start gap-0.5 py-2.5 pl-4 pr-9 text-left transition-colors hover:bg-surface ${
          isActive ? 'bg-accent/10' : ''
        }`}
      >
        <span className="flex w-full items-center gap-1.5 truncate text-sm text-ink">
          {session.isPinned && <span aria-hidden title={t('pinned')} className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
          <span className="truncate">{session.title}</span>
        </span>
        <span className="text-xs text-ink-faint">
          {formatDistanceToNow(new Date(session.lastActivityAt), { addSuffix: true, locale: getDateFnsLocale(locale) })}
        </span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu();
        }}
        title={t('options')}
        aria-label={t('optionsAria')}
        className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-ink-faint opacity-0 transition-opacity hover:bg-line-soft group-hover:opacity-100 data-[open=true]:opacity-100"
        data-open={menuOpen}
      >
        ⋮
      </button>

      {menuOpen && (
        <div className="absolute right-1.5 top-9 z-10 w-40 overflow-hidden rounded-lg border border-line bg-surface-raised py-1 shadow-card-hover">
          <button
            type="button"
            onClick={onTogglePin}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-surface"
          >
            {session.isPinned ? t('unpin') : t('pin')}
          </button>
          <button
            type="button"
            onClick={onStartRename}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-ink hover:bg-surface"
          >
            {t('rename')}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-danger hover:bg-danger/5"
          >
            {t('delete')}
          </button>
        </div>
      )}
    </li>
  );
}

interface TutorEmbeddedProps {
  courseId: number;
  lessonId: number;
  /** `contextLessonId` = bài học câu trả lời đó thực sự nói tới (thường trùng bài đang mở, có
   * thể khác nếu học viên hỏi rõ về 1 bài khác trong khóa) — trang cha quyết định tua video
   * đang mở hay điều hướng sang bài khác rồi mới tua, xem `learn/[lessonId]/page.tsx`. */
  onSeek: (seconds: number, contextLessonId: number | null) => void;
  /** UC30 mở rộng (13/09/2026) — tên các bài trong khóa, CHỈ để hiện kèm trong nút mốc thời gian
   * khi trích dẫn thuộc bài khác (vd "▶ 01:30 · Bài 1") — xem `MarkdownRenderer`. */
  lessonTitleById?: Record<number, string>;
  /** Nút ✕ ở đầu khung gia sư — trang cha quyết định "đóng" nghĩa là gì (desktop: thu gọn thanh bên,
   * mobile: quay về tab Bài giảng). Không truyền thì không hiện nút. */
  onClose?: () => void;
}

/**
 * UC30 — Gia sư AI Socratic, NHÚNG làm nội dung 1 tab trong sidebar bài học (giao diện tham khảo
 * Udemy — tab "AI Assistant" đứng cạnh "Course content", không che video nữa).
 *
 * BUG THẬT (06/09/2026): trước đây đây là `TutorPanel` — panel TRƯỢT TỪ CẠNH PHẢI, che lên trên
 * video khi mở (`fixed inset-y-0 right-0` + backdrop + `isOpen`/`onClose`). Đổi sang tab nhúng
 * theo đúng ảnh mẫu Udemy bạn gửi — bỏ hẳn phần "khung nổi" (backdrop, dịch chuyển ngang, nút ✕),
 * giữ NGUYÊN VẸN phần lõi (lịch sử hội thoại, gửi câu hỏi, đính kèm tệp, mốc thời gian) không đổi
 * hành vi gì cả — chỉ đổi "cái khung bọc quanh nó". Cao đúng bằng chiều cao khối cha (`h-full`) do
 * trang cha (`learn/[lessonId]/page.tsx`) cấp, không tự set `fixed`/chiều cao tuyệt đối nữa.
 *
 * BUG THẬT (06/09/2026 — sửa lần 2): danh sách lịch sử trò chuyện giờ dùng CHUNG cho cả khóa học
 * (`courseId`), không còn tách riêng theo từng bài (`lessonId` chỉ còn là "bài đang mở", truyền
 * làm ngữ cảnh MẶC ĐỊNH cho từng lượt hỏi — xem `useTutorChat`).
 */
export function TutorEmbedded({ courseId, lessonId, onSeek, lessonTitleById, onClose }: TutorEmbeddedProps) {
  const {
    messages, sendQuestion, isSending, isRestoring,
    sessions, activeSessionId, switchSession, startNewChat,
    renameSession, togglePin, removeSession,
  } = useTutorChat(courseId, lessonId);
  const t = useTranslations('learn.tutor');
  const [input, setInput] = useState('');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // UC30 mở rộng — phân biệt "chuyển/phục hồi cả cuộc trò chuyện" (cuộn NGAY tới cuối, không
  // hoạt hình) với "vừa gửi 1 tin mới" (cuộn TRƯỢT mượt) — trước đây luôn cuộn mượt nên mở lại
  // 1 cuộc trò chuyện dài trông như đang "chạy" từ đầu xuống cuối, gây khó chịu.
  const lastSeenSessionRef = useRef<number | null>(null);

  useEffect(() => {
    const sessionChanged = lastSeenSessionRef.current !== activeSessionId;
    lastSeenSessionRef.current = activeSessionId;
    if (sessionChanged) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, activeSessionId]);

  const handleSend = () => {
    const question = input.trim();
    if (!question || isSending) return;
    setInput('');
    sendQuestion(question, pendingFiles);
    setPendingFiles([]);
  };

  /** UC30 mở rộng — 1 hàm dùng chung cho cả 3 cách đính kèm: bấm "+", dán (Ctrl+V), kéo thả. */
  const addFiles = (incoming: File[]) => {
    if (incoming.length === 0) return;
    const combined = [...pendingFiles, ...incoming];
    if (combined.length > MAX_ATTACHMENTS) {
      toast.error(t('maxAttachments', { max: MAX_ATTACHMENTS }));
      return;
    }
    const oversized = incoming.find((f) => f.size > MAX_ATTACHMENT_SIZE_MB * 1024 * 1024);
    if (oversized) {
      toast.error(t('oversized', { name: oversized.name, max: MAX_ATTACHMENT_SIZE_MB }));
      return;
    }
    setPendingFiles(combined);
  };

  const removePendingFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    addFiles(Array.from(e.dataTransfer.files));
  };

  const filteredSessions = searchQuery.trim()
    ? sessions.filter((s) => s.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : sessions;

  const handleDelete = async (session: TutorSession) => {
    setOpenMenuId(null);
    setOpenMenuId(null);
    try {
      await removeSession(session.id);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t('deleteFailed'));
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line bg-accent px-4 py-3 text-white">
        <div>
          <h3 className="font-display text-sm font-semibold">{t('title')}</h3>
          <p className="text-[11px] opacity-90">{t('subtitle')}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setShowHistory(false);
              void startNewChat();
            }}
            title={t('newChat')}
            aria-label={t('newChatAria')}
            className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/20"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowHistory((v) => !v);
              setOpenMenuId(null);
            }}
            title={t('history')}
            aria-label={t('historyAria')}
            aria-expanded={showHistory}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/20 ${showHistory ? 'bg-white/20' : ''}`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></svg>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title={t('close')}
              aria-label={t('closeAria')}
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/20"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          )}
        </div>
      </div>

      {showHistory ? (
        <div className="flex flex-1 flex-col overflow-hidden bg-surface-raised" onClick={() => setOpenMenuId(null)}>
          <div className="border-b border-line p-3">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchAria')}
              className="w-full rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink outline-none placeholder:text-ink-faint focus:border-accent"
            />
          </div>
          <div className="flex-1 overflow-y-auto">
            {filteredSessions.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-ink-faint">
                {sessions.length === 0 ? t('noHistory') : t('noMatch')}
              </p>
            ) : (
              <ul>
                {filteredSessions.map((s) => (
                  <SessionRow
                    key={s.id}
                    session={s}
                    isActive={s.id === activeSessionId}
                    menuOpen={openMenuId === s.id}
                    isEditing={editingId === s.id}
                    onOpen={() => {
                      void switchSession(s.id);
                      setShowHistory(false);
                    }}
                    onToggleMenu={() => setOpenMenuId((cur) => (cur === s.id ? null : s.id))}
                    onStartRename={() => {
                      setOpenMenuId(null);
                      setEditingId(s.id);
                    }}
                    onSubmitRename={(title) => {
                      setEditingId(null);
                      const trimmed = title.trim();
                      if (trimmed && trimmed !== s.title) void renameSession(s.id, trimmed);
                    }}
                    onCancelRename={() => setEditingId(null)}
                    onTogglePin={() => {
                      setOpenMenuId(null);
                      void togglePin(s.id, !s.isPinned);
                    }}
                    onDelete={() => void handleDelete(s)}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <>
          <div
            ref={messagesContainerRef}
            className="relative flex-1 overflow-y-auto bg-surface p-4"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={handleDrop}
          >
            {isDraggingFile && (
              <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-accent bg-accent/5 text-sm font-medium text-accent">
                {t('dropFiles')}
              </div>
            )}
            {isRestoring && (
              <p className="mt-4 text-center text-sm text-ink-faint">{t('restoring')}</p>
            )}
            {!isRestoring && messages.length === 0 && (
              <>
                <p className="mt-4 text-center text-sm text-ink-muted">
                  {t('greeting')}
                </p>
                <TutorSuggestions
                  lessonId={lessonId}
                  disabled={isSending}
                  onPick={(q) => sendQuestion(q, [])}
                />
              </>
            )}
            <div className="flex flex-col gap-3">
              {messages.map((msg) => (
                <div key={msg.id} className={`flex flex-col ${msg.sender === 'USER' ? 'items-end' : 'items-start'}`}>
                  {msg.attachments.length > 0 && (
                    <div className="mb-1 flex max-w-[90%] flex-wrap justify-end gap-1.5">
                      {msg.attachments.map((att) => (
                        <AttachmentThumb key={att.id} attachment={att} />
                      ))}
                    </div>
                  )}
                  {msg.content && (
                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-2 text-sm ${
                        msg.sender === 'USER'
                          ? 'rounded-br-none bg-accent text-white whitespace-pre-wrap'
                          : 'rounded-bl-none border border-line bg-surface-raised text-ink shadow-sm'
                      }`}
                    >
                      {msg.sender === 'AI' ? (
                        <MarkdownRenderer
                          content={msg.content}
                          onSeek={(sec, citedLessonId) => onSeek(sec, citedLessonId ?? msg.contextLessonId)}
                          currentLessonId={lessonId}
                          lessonTitleById={lessonTitleById}
                        />
                      ) : (
                        msg.content
                      )}
                    </div>
                  )}
                </div>
              ))}
              {isSending && (
                <div className="flex items-start">
                  <div className="flex items-center gap-2 rounded-2xl rounded-bl-none border border-line bg-surface-raised px-4 py-2 text-sm text-ink shadow-sm">
                    <span className="animate-pulse">●</span>
                    <span className="animate-pulse delay-75">●</span>
                    <span className="animate-pulse delay-150">●</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex flex-col gap-2 border-t border-line bg-surface-raised p-3"
          >
            {pendingFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pendingFiles.map((file, i) => (
                  <div
                    key={`${file.name}-${i}`}
                    className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-xs text-ink-muted"
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
                      {file.type.startsWith('image/') ? (
                        <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m21 15-5-5L5 21" /></>
                      ) : (
                        <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></>
                      )}
                    </svg>
                    <span className="max-w-[140px] truncate">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => removePendingFile(i)}
                      aria-label={t('removeAttachment', { name: file.name })}
                      className="text-ink-faint hover:text-danger"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPTED_FILE_TYPES}
                onChange={(e) => {
                  addFiles(Array.from(e.target.files ?? []));
                  e.target.value = ''; // cho chon lai dung 1 tep vua bo neu can
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={pendingFiles.length >= MAX_ATTACHMENTS}
                title={t('attach')}
                aria-label={t('attach')}
                className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface disabled:opacity-40"
              >
                ＋
              </button>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData.files);
                  if (files.length > 0) {
                    e.preventDefault();
                    addFiles(files);
                  }
                }}
                placeholder={t('inputPlaceholder')}
                rows={1}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                className="h-[42px] max-h-[120px] flex-1 resize-none rounded-2xl border border-line bg-surface-raised px-4 py-2.5 text-sm transition-colors focus:border-accent focus:bg-surface-raised focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSending || !input.trim()}
                className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-hover disabled:opacity-50"
              >
                ↑
              </button>
            </div>
          </form>
          <AiDisclaimer />
        </>
      )}
    </div>
  );
}
