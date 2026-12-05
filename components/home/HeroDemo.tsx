'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { DEMO_COURSES, DEMO_LANGUAGES, DEMO_LESSONS, DEMO_PICKED_INDEX, DEMO_PICKS } from '@/lib/home/demoScenes';
import { prefersReducedMotion } from '@/lib/motion/reducedMotion';
import { showHeroDemoFinal, startHeroDemo, type DemoTexts } from './heroDemoTimeline';
import './heroDemo.css';

const PICKED = DEMO_COURSES[DEMO_PICKED_INDEX];
const formatPrice = (vnd: number) => `${vnd.toLocaleString('vi-VN')}đ`;

const STAGE_W = 800;

/** Video demo ở hero trang chủ (dữ liệu khóa học và bài học lấy từ production, xem DEMO_COURSES): mô phỏng lướt danh sách khóa, vào bài học, đổi giọng lồng tiếng AI rồi hỏi gia sư
 * và bấm mốc thời gian để tua video. Là kịch bản cố định, không gọi API. Người bật "giảm chuyển động" thấy
 * cảnh tĩnh ở cuối kịch bản. */
export function HeroDemo() {
  const t = useTranslations('home.demo');
  const rootRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [scale, setScale] = useState(1);

  const stepLabels = [t('step1'), t('step2'), t('step3')];

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const update = () => setScale((root.clientWidth || STAGE_W) / STAGE_W);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const texts: DemoTexts = {
      captions: {
        pick: t('captions.pick'),
        play: t('captions.play'),
        original: t('captions.original'),
        chooseLang: t('captions.chooseLang'),
        askTutor: t('captions.askTutor'),
        clickTime: t('captions.clickTime'),
        jumped: t('captions.jumped'),
      },
      chatQuestion: t('chatQuestion'),
      chatAnswer: t('chatAnswer'),
      aiName: t('aiName'),
      aiThinking: t('aiThinking'),
      jumpToast: t('jumpToast', { time: '02:15' }),
      badgeOriginal: t('badgeOriginal'),
      badgeReady: t('badgeReady'),
      originalSuffix: t('originalSuffix'),
    };
    const vi = DEMO_LANGUAGES[1];
    if (prefersReducedMotion()) {
      showHeroDemoFinal(root, texts, vi ?? { name: '', subtitle: '' });
      setStep(2);
      return;
    }
    return startHeroDemo(root, { texts, menuLangs: DEMO_LANGUAGES, picks: DEMO_PICKS, onStep: setStep });
  }, [t]);

  return (
    <div>
      <div ref={rootRef} className="hd-frame" role="img" aria-label={t('ariaLabel')} data-hd="frame">
        <div data-hd="stage" style={{ transform: `scale(${scale})` }}>
          <div className="hd-cap" data-hd="cap" />
          <div data-hd="cam">
            <div className="hd-scene hd-show" data-hd="s1">
              <div className="hd-topbar">
                <div className="hd-logo">
                  <b>L</b>LinguaLearn
                </div>
                <div className="hd-search">{t('header.search')}</div>
                <div className="hd-avatar">N</div>
              </div>
              <div className="hd-head">
                {t('header.title')}
                <span>{t('header.subtitle')}</span>
              </div>
              <div data-hd="list">
                <div data-hd="grid">
                  {DEMO_COURSES.map((course) => (
                    <div key={course.title} className="hd-card">
                      <div className="hd-img" style={{ backgroundImage: `url(${course.thumbnail})` }}>
                        <span className="hd-tag">{t('card.aiDub')}</span>
                      </div>
                      <div className="hd-body">
                        <h4>{course.title}</h4>
                        <p>
                          {t('card.instructor', { name: course.instructor })} ·{' '}
                          {course.level === 'ADVANCED'
                            ? t('card.advanced')
                            : course.level === 'INTERMEDIATE'
                              ? t('card.intermediate')
                              : t('card.beginner')}
                        </p>
                        <div className="hd-row">
                          <span>
                            <span className="hd-stars">★★★★★</span> {course.rating.toFixed(1)}
                          </span>
                          <em>{course.price === 0 ? t('card.free') : formatPrice(course.price)}</em>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div data-hd="zoom">
                <div className="hd-img" style={{ backgroundImage: `url(${PICKED?.thumbnail})` }} />
              </div>
            </div>

            <div data-hd="player">
              <div className="hd-lhead">
                <span className="hd-back">{t('player.back')}</span>
                <span>{PICKED?.title}</span>
                <div className="hd-prog">
                  {t('player.progress')}{' '}
                  <i>
                    <b />
                  </i>
                </div>
              </div>
              <div className="hd-lbody">
                <div className="hd-main">
                  <div className="hd-video" data-hd="video">
                    <div className="hd-art" style={{ backgroundImage: `url(${PICKED?.thumbnail})` }} />
                    <div className="hd-bigplay" data-hd="bigplay">
                      ▶
                    </div>
                    <div className="hd-sub" data-hd="sub" style={{ opacity: 0 }}>
                      {DEMO_LANGUAGES[0]?.subtitle}
                    </div>
                    <div className="hd-vbar">
                      <span data-hd="tcur">0:42</span>
                      <div className="hd-track" data-hd="track">
                        <b data-hd="tfill" />
                        <u data-hd="tknob" />
                        <i className="hd-trail" data-hd="trail" />
                      </div>
                      <span>8:30</span>
                    </div>
                    <div className="hd-flash" data-hd="flash" />
                    <div className="hd-toast" data-hd="toast" />
                  </div>
                  <div className="hd-dub">
                    <div data-hd="menu" />
                    <div className="hd-lang" data-hd="langBtn">
                      <span>🌐</span>
                      <div>
                        <small>{t('player.dubLabel')}</small>
                        <strong data-hd="langName">
                          {DEMO_LANGUAGES[0]?.name}
                          {t('originalSuffix')}
                        </strong>
                      </div>
                      <span className="hd-caretdown">▾</span>
                    </div>
                    <div className="hd-sw">
                      {t('player.listenOriginal')} <i />
                    </div>
                  </div>
                </div>
                <div className="hd-side" data-hd="side">
                  <div className="hd-tabs">
                    <div className="hd-on" data-hd="tabLessons">
                      {t('player.tabLessons')}
                    </div>
                    <div data-hd="tabTutor">{t('player.tabTutor')}</div>
                  </div>
                  <div className="hd-pane">
                    <div className="hd-lessons">
                      {DEMO_LESSONS.map((name, i) => (
                        <div key={name} className={`hd-les${i === 0 ? ' hd-done' : ''}${i === 1 ? ' hd-cur' : ''}`}>
                          <i>{i === 0 ? '✓' : ''}</i>
                          {name}
                        </div>
                      ))}
                    </div>
                    <div className="hd-chat">
                      <div className="hd-msgs" data-hd="msgs" />
                      <div className="hd-input" data-hd="input">
                        <span data-hd="typed" />
                        <b data-hd="send">➤</b>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div data-hd="ring" />
            <div data-hd="cursor">
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 2l15 9-6.5 1.5L9.5 19z" fill="#0A2540" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-center gap-3 text-xs text-ink-muted">
        <div className="flex gap-1.5" aria-hidden="true">
          {stepLabels.map((label, i) => (
            <i
              key={label}
              className={`block h-1 w-7 rounded-sm transition-colors duration-300 ${i === step ? 'bg-accent' : 'bg-line'}`}
            />
          ))}
        </div>
        <span data-testid="step-badge">
          {step + 1}. {stepLabels[step]}
        </span>
      </div>
    </div>
  );
}

