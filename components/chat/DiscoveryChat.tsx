'use client';

import { TypingDots } from '@/components/ui/TypingDots';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { api, ApiError } from '@/lib/api/client';
import { getAccessToken } from '@/lib/auth/token';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';

/** Ẩn chatbot khi đang làm bài thi chính thức (`/exam/{quizId}`, KHÔNG phải `/exam/{quizId}/history`
 * — lịch sử làm bài không phải lúc đang thi) — sót lại trước đây vì layout `(student)` mount
 * `DiscoveryChat` cho MỌI trang trong nhóm, kể cả trang thi, cho học viên hỏi AI khi đang làm
 * bài (gian lận). Trang thi không có layout riêng để tách component này ra cấp layout, nên check
 * trực tiếp theo pathname ở đây. */
const EXAM_TAKING_PATH = /^\/exam\/[^/]+\/?$/;

interface DiscoveryCourseCard {
  id: number;
  title: string;
  slug: string;
  instructor_name: string;
  price_label: string;
  is_free: boolean;
  rating: number;
  level_label: string;
  /** Ảnh bìa khóa học (17/12/2026); null khi khóa chưa có ảnh. */
  thumbnail_url?: string | null;
}

interface DiscoveryChatResponse {
  reply?: string;
  courses?: DiscoveryCourseCard[];
}

export function DiscoveryChat() {
  const t = useTranslations('discovery.chat');
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<{role: 'user' | 'assistant', text: string, courses?: DiscoveryCourseCard[]}[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const maxLengthToastShownRef = useRef(false);

  const MAX_MESSAGE_LENGTH = 1000;

  const handleInputChange = (value: string) => {
    setInput(value);
    if (value.length >= MAX_MESSAGE_LENGTH) {
      if (!maxLengthToastShownRef.current) {
        toast.warning(t('maxLength', { max: MAX_MESSAGE_LENGTH }));
        maxLengthToastShownRef.current = true;
      }
    } else {
      maxLengthToastShownRef.current = false;
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  if (EXAM_TAKING_PATH.test(pathname)) return null;

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMsg = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    try {
      const data = await api.post<DiscoveryChatResponse>('/api/v1/discovery/chat', { message: userMsg }, {
        token: getAccessToken() || undefined
      });
      
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        text: data.reply || t('noReply'), 
        courses: data.courses 
      }]);
    } catch (err) {
      // (23/10/2026, sửa bug thật) — trước đây nuốt mọi lỗi thành 1 câu "sự cố kết nối" chung
      // chung, kể cả khi lý do thật là bị khóa AI/đánh dấu spam (403) — user tưởng hệ thống lỗi,
      // không biết mình bị hạn chế. Giờ hiện đúng lý do thật khi là lỗi nghiệp vụ từ BE.
      const text = err instanceof ApiError
        ? err.message
        : t('connectionError');
      setMessages(prev => [...prev, { role: 'assistant', text }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating Button */}
      <button 
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? t('toggleClose') : t('toggleOpen')}
        aria-expanded={isOpen}
        className="fixed bottom-6 right-6 flex h-14 w-14 items-center justify-center rounded-xl border border-accent-dark bg-accent text-white shadow-md z-50 btn-tactile"
      >
        {isOpen ? (
          <span className="text-xl">✕</span>
        ) : (
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
        )}
      </button>

      {/* Chat Window — (26/09/2026, sửa lỗi) trước đây `w-[400px]` cố định RỘNG HƠN cả màn hình
          điện thoại (375–414px), lòi hẳn ra khỏi mép trái. Giờ co theo viewport, chỉ đạt đúng
          400px từ `sm:` trở lên. */}
      <div
        className={`fixed bottom-24 right-6 flex h-[min(500px,70vh)] w-[calc(100vw-2rem)] max-w-[400px] flex-col overflow-hidden rounded-2xl bg-surface-raised shadow-card-hover border border-line z-50 origin-bottom-right transition-[transform,opacity] duration-200 ease-soft ${
          isOpen ? 'scale-100 opacity-100 translate-y-0' : 'pointer-events-none translate-y-3 scale-95 opacity-0'
        }`}
      >
        <div className="bg-accent px-4 py-3 text-white flex justify-between items-center">
          <div>
            <h3 className="font-display font-semibold">AI Course Discovery</h3>
            <p className="text-xs opacity-90">{t('subtitle')}</p>
          </div>
          <button 
            onClick={() => setIsOpen(false)} 
            className="h-8 w-8 rounded-full hover:bg-white/20 flex items-center justify-center transition-colors text-lg"
          >
            ✕
          </button>
        </div>
        
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 bg-surface">
            {messages.length === 0 && (
              <div className="text-center text-sm text-ink-muted mt-4">
                {t('welcome')}
              </div>
            )}
            
            {messages.map((msg, i) => (
              <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${
                  msg.role === 'user' ? 'bg-accent text-white rounded-br-none whitespace-pre-wrap' : 'bg-surface-raised border border-line text-ink rounded-bl-none shadow-sm'
                }`}>
                  {msg.role === 'user' ? msg.text : <MarkdownRenderer content={msg.text} />}
                </div>
                
                {msg.courses && msg.courses.length > 0 && (
                  <div className="mt-2 flex w-full max-w-full overflow-x-auto gap-3 pb-2 pt-1 no-scrollbar">
                    {msg.courses.map(c => (
                      <Link key={c.id} href={`/courses/${c.slug}`} className="min-w-[220px] max-w-[220px] flex-shrink-0 bg-surface-raised border border-line rounded-xl p-3 flex flex-col gap-2 no-underline hover:border-accent shadow-sm transition-colors">
                        <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-surface">
                          {c.thumbnail_url ? (
                            <Image src={c.thumbnail_url} alt={c.title} fill sizes="220px" className="object-cover" />
                          ) : (
                            <BookOpen className="h-6 w-6 text-ink-faint" aria-hidden />
                          )}
                        </div>
                        <span className="font-semibold text-sm line-clamp-2 text-ink">{c.title}</span>
                        <span className="text-xs text-ink-muted">GV. {c.instructor_name}</span>
                        <div className="flex items-center justify-between mt-auto pt-2 border-t border-line-soft">
                          <span className={`text-sm font-bold ${c.is_free ? 'text-success' : 'text-ink'}`}>{c.price_label}</span>
                          <span className="text-[10px] bg-surface-raised font-semibold px-2 py-1 rounded-full text-ink-muted">{c.level_label === 'ALL' ? t('allLevels') : c.level_label}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-start">
                <div className="bg-surface-raised border border-line text-ink rounded-2xl rounded-bl-none px-4 py-2 text-sm shadow-sm flex items-center gap-2">
                  <TypingDots />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-line p-3 bg-surface-raised">
            <form 
              onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
              className="flex items-end gap-2"
            >
              <div className="flex-1 rounded-2xl border border-line bg-surface-raised flex overflow-hidden focus-within:border-accent focus-within:bg-surface-raised transition-colors">
                <textarea
                  value={input}
                  onChange={e => handleInputChange(e.target.value)}
                  placeholder={t('placeholder')}
                  maxLength={MAX_MESSAGE_LENGTH}
                  rows={1}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      sendMessage();
                      e.currentTarget.style.height = '42px'; // Reset height
                    }
                  }}
                  onInput={(e) => {
                    const target = e.target as HTMLTextAreaElement;
                    target.style.height = '42px';
                    target.style.height = `${Math.min(target.scrollHeight, 120)}px`;
                  }}
                  className="w-full resize-none bg-transparent px-4 py-2.5 text-sm focus:outline-none"
                  style={{ height: '42px' }}
                />
              </div>
              <button 
                type="submit" 
                disabled={loading || !input.trim()}
                className="flex shrink-0 h-10 w-10 items-center justify-center rounded-full bg-accent text-white disabled:opacity-50 transition-colors hover:bg-accent-hover mb-0.5"
              >
                ↑
              </button>
            </form>
            <p className="mt-1.5 text-center text-[11px] text-ink-faint">{t('aiNotice')}</p>
          </div>
        </div>
    </>
  );
}
