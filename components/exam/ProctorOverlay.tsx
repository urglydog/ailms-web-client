'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, type RefObject } from 'react';
import type { FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FaceVisionAssets, LandmarkConnection } from '@/hooks/useFaceLandmarker';
import {
  BaselineCollector,
  LM_COUNT_WITH_IRIS,
  LM_LEFT_EYE_INNER,
  LM_LEFT_EYE_OUTER,
  LM_LEFT_IRIS_CENTER,
  LM_NOSE_TIP,
  LM_RIGHT_EYE_INNER,
  LM_RIGHT_EYE_OUTER,
  LM_RIGHT_IRIS_CENTER,
  PartTracker,
  TALK_WINDOW_MS,
  TRACKER_CONFIG,
  assessGaze,
  assessHead,
  blendshapeScores,
  headPoseFromLandmarks,
  isTalking,
  type Level,
  type PartId,
  type Severity,
  type TalkSample,
} from '@/lib/proctor/faceSignals';

/** Trạng thái tóm tắt cho thanh badge phía trên khung camera (cùng tập giá trị với trang thi). */
export type OverlayFaceStatus = 'DETECTING' | 'FACE_FOUND' | 'NO_FACE' | 'MULTIPLE_FACES' | 'HEAD_TURNED';

/** Chữ hiển thị trên từng hình — do trang truyền vào (đã dịch) để component không phụ thuộc i18n. */
export interface ProctorOverlayLabels {
  headTurn: string;
  headTilt: string;
  gazeSide: string;
  gazeDown: string;
  gazeUp: string;
  talking: string;
  noFace: string;
  multiFace: string;
  recHead: string;
  recEyes: string;
  recMouth: string;
  recPresence: string;
}

export interface ProctorOverlayHandle {
  /**
   * Server vừa xác nhận có vi phạm: tô đỏ + nhãn "Đã ghi nhận" lên đúng các bộ phận đã gây ra khung
   * hình đó (hoặc các bộ phận đang bất thường nếu khung hình do chu kỳ ngẫu nhiên gửi đi).
   */
  markRecorded: () => void;
  /** Vi phạm đã ghi nhận theo nguồn khác (vd giọng nói kéo dài) → tô đỏ đúng bộ phận đó. */
  markRecordedParts: (parts: PartId[]) => void;
}

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  vision: FaceVisionAssets;
  labels: ProctorOverlayLabels;
  onFaceStatus: (status: OverlayFaceStatus) => void;
  /**
   * Có bộ phận đã lên đỏ → trang gửi khung hình lên server xác minh NGAY (không chờ chu kỳ). Trả về
   * `true` nếu khung hình thực sự được gửi (không bị throttle).
   */
  onViolationTrigger: (parts: PartId[]) => boolean;
  /** Lỗi chạy nhận diện liên tục → trang quay về cơ chế giám sát dự phòng. */
  onFailure: () => void;
}

const PART_IDS: readonly PartId[] = ['presence', 'head', 'eyes', 'mouth'];

/** Giữ nhãn "Đã ghi nhận" trên hình bao lâu. */
const RECORDED_HOLD_MS = 8000;
/** Khung hình đã gửi chỉ được gán cho các bộ phận đỏ lúc gửi nếu kết quả về trong khoảng này. */
const PENDING_TTL_MS = 30_000;
/** Tối thiểu giữa 2 lần báo "có bộ phận đỏ" cho trang. */
const TRIGGER_MIN_INTERVAL_MS = 1000;
const MAX_CONSECUTIVE_ERRORS = 5;
/** Tốc độ nhận diện: máy cảm ứng (điện thoại/tablet) chậm hơn để đỡ nóng máy, hao pin. */
const DETECT_INTERVAL_DESKTOP_MS = 66;
const DETECT_INTERVAL_TOUCH_MS = 125;

interface Palette {
  safe: string;
  suspicious: string;
  violation: string;
  /** Màu chữ trên nền vàng (nền vàng luôn đi với chữ tối). */
  darkText: string;
}

const FALLBACK_PALETTE: Palette = {
  safe: 'rgb(18,117,63)',
  suspicious: 'rgb(217,119,6)',
  violation: 'rgb(192,48,42)',
  darkText: 'rgb(16,24,40)',
};

/** Lấy màu theo design token (`--c-success`...) để đổi theo chế độ sáng/tối; thiếu thì dùng màu dự phòng. */
function readPalette(): Palette {
  const cs = getComputedStyle(document.documentElement);
  const channel = (name: string, fallback: string) => {
    const v = cs.getPropertyValue(name).trim();
    return v ? `rgb(${v.split(/\s+/).join(',')})` : fallback;
  };
  return {
    safe: channel('--c-success', FALLBACK_PALETTE.safe),
    suspicious: channel('--c-warning', FALLBACK_PALETTE.suspicious),
    violation: channel('--c-danger', FALLBACK_PALETTE.violation),
    darkText: channel('--c-night', FALLBACK_PALETTE.darkText),
  };
}

interface Pt {
  x: number;
  y: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Đường bo góc tự vẽ — `ctx.roundRect` chưa có ở Safari cũ. */
function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

interface LabelRequest {
  text: string;
  level: Level;
  /** Điểm neo + hướng đặt nhãn so với điểm đó. */
  anchor: Pt;
  placement: 'above-left' | 'above-center' | 'below-center' | 'center';
}

function labelText(
  part: PartId,
  reason: string | undefined,
  recorded: boolean,
  labels: ProctorOverlayLabels,
): string | null {
  if (recorded) {
    switch (part) {
      case 'head':
        return labels.recHead;
      case 'eyes':
        return labels.recEyes;
      case 'mouth':
        return labels.recMouth;
      case 'presence':
        return labels.recPresence;
    }
  }
  switch (`${part}:${reason ?? ''}`) {
    case 'presence:none':
      return labels.noFace;
    case 'presence:multi':
      return labels.multiFace;
    case 'head:turn':
      return labels.headTurn;
    case 'head:tilt':
      return labels.headTilt;
    case 'eyes:side':
      return labels.gazeSide;
    case 'eyes:down':
      return labels.gazeDown;
    case 'eyes:up':
      return labels.gazeUp;
    case 'mouth:talk':
      return labels.talking;
    default:
      return null;
  }
}

/**
 * Lớp phủ giám sát phủ lên khung camera học viên: vẽ khung mặt, viền mắt + tròng mắt, viền môi và
 * đầu mũi từ điểm mốc MediaPipe; mỗi bộ phận tự đổi màu xanh → vàng → đỏ và hiện nhãn NGAY TẠI
 * bộ phận gây ra, để học viên biết chính xác mình đang bị cảnh báo điều gì.
 *
 * Ý nghĩa màu: xanh = bình thường; vàng = đáng ngờ (đang theo dõi); đỏ = vi phạm — lên đỏ khi bất
 * thường kéo dài (đồng thời gửi khung hình cho server xác minh ngay) hoặc khi server/mic đã ghi nhận.
 * Nhãn "Đã ghi nhận" chỉ hiện khi server thực sự ghi vi phạm. Toàn bộ nhận diện chạy trên máy học viên.
 */
export const ProctorOverlay = forwardRef<ProctorOverlayHandle, Props>(function ProctorOverlay(
  { videoRef, vision, labels, onFaceStatus, onViolationTrigger, onFailure },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Callback/nhãn đổi identity mỗi lần trang render — giữ qua ref để vòng lặp không bị khởi động lại.
  const labelsRef = useRef(labels);
  const onFaceStatusRef = useRef(onFaceStatus);
  const onTriggerRef = useRef(onViolationTrigger);
  const onFailureRef = useRef(onFailure);
  useEffect(() => {
    labelsRef.current = labels;
    onFaceStatusRef.current = onFaceStatus;
    onTriggerRef.current = onViolationTrigger;
    onFailureRef.current = onFailure;
  }, [labels, onFaceStatus, onViolationTrigger, onFailure]);

  const recordedUntilRef = useRef<Partial<Record<PartId, number>>>({});
  const pendingRef = useRef<{ parts: PartId[]; at: number } | null>(null);
  const levelsRef = useRef<Record<PartId, Level>>({ presence: 'safe', head: 'safe', eyes: 'safe', mouth: 'safe' });

  useImperativeHandle(
    ref,
    () => ({
      markRecorded: () => {
        const now = performance.now();
        const pending = pendingRef.current;
        const parts =
          pending && now - pending.at < PENDING_TTL_MS
            ? pending.parts
            : PART_IDS.filter((p) => levelsRef.current[p] !== 'safe');
        pendingRef.current = null;
        for (const p of parts) recordedUntilRef.current[p] = now + RECORDED_HOLD_MS;
      },
      markRecordedParts: (parts) => {
        const now = performance.now();
        for (const p of parts) recordedUntilRef.current[p] = now + RECORDED_HOLD_MS;
      },
    }),
    [],
  );

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!video || !canvas || !ctx) return;

    const { landmarker, connections } = vision;
    const trackers: Record<PartId, PartTracker> = {
      presence: new PartTracker(TRACKER_CONFIG.presence),
      head: new PartTracker(TRACKER_CONFIG.head),
      eyes: new PartTracker(TRACKER_CONFIG.eyes),
      mouth: new PartTracker(TRACKER_CONFIG.mouth),
    };
    const calibration = new BaselineCollector();
    const talkSamples: TalkSample[] = [];
    const reasons: Partial<Record<PartId, string>> = {};

    const coarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const minInterval = coarsePointer ? DETECT_INTERVAL_TOUCH_MS : DETECT_INTERVAL_DESKTOP_MS;

    let palette = readPalette();
    let paletteAt = 0;
    let raf = 0;
    let lastDetectAt = 0;
    let lastVideoTime = -1;
    let lastTriggerAt = 0;
    let lastStatus: OverlayFaceStatus | null = null;
    let errors = 0;
    let stopped = false;

    const emitStatus = (s: OverlayFaceStatus) => {
      if (s === lastStatus) return;
      lastStatus = s;
      onFaceStatusRef.current(s);
    };

    const clear = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    const tick = (ts: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);

      if (video.readyState < 2 || video.paused || video.ended || !video.videoWidth || !video.videoHeight) {
        clear();
        return;
      }
      if (ts - lastDetectAt < minInterval) return;
      // Cùng 1 khung hình video thì không dò lại (rAF có thể nhanh hơn camera).
      if (video.currentTime === lastVideoTime) return;
      lastDetectAt = ts;
      lastVideoTime = video.currentTime;

      const now = performance.now();
      let result: FaceLandmarkerResult;
      try {
        result = landmarker.detectForVideo(video, now);
        errors = 0;
      } catch (err) {
        errors += 1;
        if (errors >= MAX_CONSECUTIVE_ERRORS) {
          console.error('[Proctor] MediaPipe lỗi liên tục, chuyển sang giám sát dự phòng:', err);
          stopped = true;
          clear();
          onFailureRef.current();
        }
        return;
      }

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const faces = result.faceLandmarks;
      const first = faces[0];

      // ── 1. Đánh giá độ nặng từng bộ phận ─────────────────────────────────────────────────
      const severity: Record<PartId, Severity> = { presence: 0, head: 0, eyes: 0, mouth: 0 };
      const nextReasons: Partial<Record<PartId, string>> = {};

      if (faces.length === 0) {
        severity.presence = 1;
        nextReasons.presence = 'none';
      } else if (faces.length > 1) {
        severity.presence = 2;
        nextReasons.presence = 'multi';
      }

      if (first) {
        const pose = headPoseFromLandmarks(first, vw, vh);
        if (pose && faces.length === 1) {
          const baseline = calibration.add(pose, now);
          if (baseline) {
            const head = assessHead(pose, baseline);
            severity.head = head.severity;
            if (head.reason) nextReasons.head = head.reason;
          }
        }

        const scores = blendshapeScores(result.faceBlendshapes[0]?.categories ?? []);
        const gaze = assessGaze(scores);
        severity.eyes = gaze.severity;
        if (gaze.reason) nextReasons.eyes = gaze.reason;

        talkSamples.push({ t: now, v: scores['jawOpen'] ?? 0 });
        while (talkSamples.length > 0 && now - (talkSamples[0]?.t ?? now) > TALK_WINDOW_MS) talkSamples.shift();
        if (isTalking(talkSamples, now)) {
          severity.mouth = 1;
          nextReasons.mouth = 'talk';
        }
      } else {
        talkSamples.length = 0;
      }

      // ── 2. Máy trạng thái 3 mức + đè bằng các vi phạm server/mic đã ghi nhận ───────────────
      const levels: Record<PartId, Level> = { presence: 'safe', head: 'safe', eyes: 'safe', mouth: 'safe' };
      const recordedActive: Record<PartId, boolean> = { presence: false, head: false, eyes: false, mouth: false };
      for (const p of PART_IDS) {
        levels[p] = trackers[p].update(now, severity[p]);
        if (nextReasons[p]) reasons[p] = nextReasons[p];

        const until = recordedUntilRef.current[p];
        if (until !== undefined && until > now) {
          levels[p] = 'violation';
          recordedActive[p] = true;
        }
      }
      levelsRef.current = levels;

      // ── 3. Đỏ (chưa được server ghi nhận) → nhờ trang gửi khung hình xác minh ngay ──────────
      const reds = PART_IDS.filter((p) => levels[p] === 'violation' && !recordedActive[p]);
      if (reds.length > 0 && now - lastTriggerAt >= TRIGGER_MIN_INTERVAL_MS) {
        lastTriggerAt = now;
        if (onTriggerRef.current(reds)) pendingRef.current = { parts: reds, at: now };
      }

      // ── 4. Badge tóm tắt phía trên camera ─────────────────────────────────────────────────
      if (levels.presence !== 'safe') emitStatus(faces.length === 0 ? 'NO_FACE' : 'MULTIPLE_FACES');
      else if (levels.head === 'violation' || levels.eyes === 'violation') emitStatus('HEAD_TURNED');
      else if (!calibration.baseline) emitStatus('DETECTING');
      else emitStatus('FACE_FOUND');

      // ── 5. Vẽ ─────────────────────────────────────────────────────────────────────────────
      if (now - paletteAt > 2000) {
        palette = readPalette();
        paletteAt = now;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (cw === 0 || ch === 0) return;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // Video dùng `object-cover`: phóng to cho phủ kín khung rồi cắt phần thừa — toạ độ phải khớp.
      const scale = Math.max(cw / vw, ch / vh);
      const ox = (cw - vw * scale) / 2;
      const oy = (ch - vh * scale) / 2;
      const map = (p: Pt): Pt => ({ x: p.x * vw * scale + ox, y: p.y * vh * scale + oy });

      const colorOf = (level: Level) => palette[level];
      const labelReqs: LabelRequest[] = [];
      const lw = Math.max(1.5, cw / 160);

      const strokeConnections = (lm: readonly Pt[], conns: readonly LandmarkConnection[], color: string) => {
        ctx.beginPath();
        for (const c of conns) {
          const a = lm[c.start];
          const b = lm[c.end];
          if (!a || !b) continue;
          const pa = map(a);
          const pb = map(b);
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.stroke();
      };

      /** Các điểm mốc theo chỉ số (bỏ qua chỉ số thiếu), đã đổi sang toạ độ canvas. */
      const mappedPoints = (lm: readonly Pt[], indices: readonly number[]): Pt[] =>
        indices.flatMap((i) => {
          const p = lm[i];
          return p ? [map(p)] : [];
        });

      const faceBox = (lm: readonly Pt[]): Rect => {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const p of lm) {
          const m = map(p);
          if (m.x < minX) minX = m.x;
          if (m.y < minY) minY = m.y;
          if (m.x > maxX) maxX = m.x;
          if (m.y > maxY) maxY = m.y;
        }
        const padX = (maxX - minX) * 0.06;
        const padY = (maxY - minY) * 0.06;
        return { x: minX - padX, y: minY - padY, w: maxX - minX + padX * 2, h: maxY - minY + padY * 2 };
      };

      const drawBox = (box: Rect, color: string, dashed = false) => {
        ctx.save();
        ctx.setLineDash(dashed ? [6, 4] : []);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        roundedRectPath(ctx, box.x, box.y, box.w, box.h, 8);
        ctx.stroke();
        ctx.restore();
      };

      const L = labelsRef.current;
      const partLabel = (p: PartId): LabelRequest['text'] | null =>
        levels[p] === 'safe' ? null : labelText(p, reasons[p], recordedActive[p], L);

      faces.forEach((lm, index) => {
        const box = faceBox(lm);
        if (index === 0) {
          drawBox(box, colorOf(levels.head));
          const headText = partLabel('head');
          if (headText) {
            labelReqs.push({ text: headText, level: levels.head, anchor: { x: box.x, y: box.y }, placement: 'above-left' });
          }

          strokeConnections(lm, connections.leftEye, colorOf(levels.eyes));
          strokeConnections(lm, connections.rightEye, colorOf(levels.eyes));
          strokeConnections(lm, connections.lips, colorOf(levels.mouth));

          // Tròng mắt (chỉ có khi mô hình trả đủ 478 điểm).
          if (lm.length >= LM_COUNT_WITH_IRIS) {
            for (const [center, edge] of [
              [LM_RIGHT_IRIS_CENTER, LM_RIGHT_IRIS_CENTER + 1],
              [LM_LEFT_IRIS_CENTER, LM_LEFT_IRIS_CENTER + 1],
            ] as const) {
              const c = lm[center];
              const e = lm[edge];
              if (!c || !e) continue;
              const pc = map(c);
              const pe = map(e);
              const radius = Math.max(2, Math.hypot(pe.x - pc.x, pe.y - pc.y));
              ctx.beginPath();
              ctx.arc(pc.x, pc.y, radius, 0, Math.PI * 2);
              ctx.strokeStyle = colorOf(levels.eyes);
              ctx.lineWidth = lw;
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(pc.x, pc.y, Math.max(1.2, lw * 0.8), 0, Math.PI * 2);
              ctx.fillStyle = colorOf(levels.eyes);
              ctx.fill();
            }
          }

          const nose = lm[LM_NOSE_TIP];
          if (nose) {
            const pn = map(nose);
            ctx.beginPath();
            ctx.arc(pn.x, pn.y, Math.max(2, lw * 1.2), 0, Math.PI * 2);
            ctx.fillStyle = colorOf(levels.head);
            ctx.fill();
          }

          const eyesText = partLabel('eyes');
          const eyePts = mappedPoints(lm, [LM_RIGHT_EYE_OUTER, LM_RIGHT_EYE_INNER, LM_LEFT_EYE_INNER, LM_LEFT_EYE_OUTER]);
          if (eyesText && eyePts.length > 0) {
            const top = Math.min(...eyePts.map((p) => p.y));
            const cx = eyePts.reduce((s, p) => s + p.x, 0) / eyePts.length;
            labelReqs.push({ text: eyesText, level: levels.eyes, anchor: { x: cx, y: top - lw * 4 }, placement: 'above-center' });
          }

          const mouthText = partLabel('mouth');
          const lipPts = mappedPoints(lm, connections.lips.flatMap((c) => [c.start, c.end]));
          if (mouthText && lipPts.length > 0) {
            const bottom = Math.max(...lipPts.map((p) => p.y));
            const cx = lipPts.reduce((s, p) => s + p.x, 0) / lipPts.length;
            labelReqs.push({ text: mouthText, level: levels.mouth, anchor: { x: cx, y: bottom + lw * 2 }, placement: 'below-center' });
          }
        } else {
          // Người thứ hai trở đi: chỉ vẽ khung, màu theo mức "có người lạ".
          drawBox(box, colorOf(levels.presence));
          const text = partLabel('presence');
          if (text) {
            labelReqs.push({ text, level: levels.presence, anchor: { x: box.x, y: box.y }, placement: 'above-left' });
          }
        }
      });

      if (faces.length === 0 && levels.presence !== 'safe') {
        // Không thấy mặt: vẽ khung gợi ý ở giữa để học viên biết cần đưa mặt vào đâu.
        const guide: Rect = { x: cw * 0.28, y: ch * 0.12, w: cw * 0.44, h: ch * 0.76 };
        drawBox(guide, colorOf(levels.presence), true);
        const text = partLabel('presence');
        if (text) {
          labelReqs.push({ text, level: levels.presence, anchor: { x: cw / 2, y: ch / 2 }, placement: 'center' });
        }
      }

      // Nhãn: vẽ sau cùng, tránh đè lên nhau.
      ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textBaseline = 'middle';
      const placed: Rect[] = [];
      const padX = 6;
      const h = 18;
      for (const req of labelReqs) {
        const w = Math.min(ctx.measureText(req.text).width + padX * 2, cw - 4);
        let x = req.anchor.x;
        let y = req.anchor.y;
        if (req.placement === 'above-left') y -= h + 3;
        else if (req.placement === 'above-center') {
          x -= w / 2;
          y -= h;
        } else if (req.placement === 'below-center') x -= w / 2;
        else {
          x -= w / 2;
          y -= h / 2;
        }
        const clampX = (v: number) => Math.max(2, Math.min(v, cw - w - 2));
        const clampY = (v: number) => Math.max(2, Math.min(v, ch - h - 2));
        x = clampX(x);
        y = clampY(y);
        let rect: Rect = { x, y, w, h };
        for (let tries = 0; tries < 5 && placed.some((r) => intersects(r, rect)); tries++) {
          rect = { ...rect, y: clampY(rect.y + h + 2) };
        }
        placed.push(rect);

        ctx.fillStyle = colorOf(req.level);
        roundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, h / 2);
        ctx.fill();
        ctx.fillStyle = req.level === 'suspicious' ? palette.darkText : '#ffffff';
        ctx.fillText(req.text, rect.x + padX, rect.y + h / 2 + 0.5, rect.w - padX * 2);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      clear();
    };
  }, [videoRef, vision]);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
});
