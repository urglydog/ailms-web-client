'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { VisionFrame, VisionObject, VisionObjectScan } from '@/hooks/useProctoringVision';
import { PROCTORING_THRESHOLDS } from '@/lib/proctoring/vision/config';
import { PartTracker, trackerConfigs, type Level, type PartId, type Severity } from '@/lib/proctoring/vision/levels';

/** Bộ phận lớp phủ tô màu: 4 bộ phận trên khuôn mặt + vật thể (điện thoại/sách). */
export type OverlayPart = PartId | 'objects';

/** Chữ hiển thị trên từng hình — do trang truyền vào (đã dịch) để component không phụ thuộc i18n. */
export interface ProctorOverlayLabels {
  /** Thẻ cố định trên khung mặt khi mọi thứ bình thường (vd "Bạn"). */
  you: string;
  headTurn: string;
  headTilt: string;
  gazeSide: string;
  gazeDown: string;
  talking: string;
  noFace: string;
  multiFace: string;
  objPhone: string;
  objBook: string;
  recHead: string;
  recEyes: string;
  recMouth: string;
  recPresence: string;
  recObject: string;
}

export interface ProctorOverlayHandle {
  /** Engine vừa xử lý xong 1 khung hình. */
  pushFrame: (frame: VisionFrame) => void;
  /** Engine vừa quét vật thể xong (kể cả không thấy gì). */
  pushObjects: (scan: VisionObjectScan) => void;
  /** Một khung hình vừa được gửi lên server xác minh: nhớ các bộ phận đang đỏ lúc đó để gán kết quả về sau. */
  noteFrameSent: () => void;
  /** Server xác nhận khung hình đã gửi có vi phạm → nhãn "Đã ghi nhận" trên đúng các bộ phận đó. */
  markRecorded: () => void;
  /** Vi phạm đã ghi nhận theo nguồn khác (ánh mắt, nói chuyện, vật thể...) → tô đỏ đúng bộ phận. */
  markRecordedParts: (parts: OverlayPart[]) => void;
}

interface Props {
  labels: ProctorOverlayLabels;
}

const FACE_PARTS: readonly PartId[] = ['presence', 'head', 'eyes', 'mouth'];

/** Giữ nhãn "Đã ghi nhận" trên hình bao lâu. */
const RECORDED_HOLD_MS = 8000;
/** Khung hình đã gửi chỉ được gán cho các bộ phận đỏ lúc gửi nếu kết quả về trong khoảng này. */
const PENDING_TTL_MS = 30_000;
/** Không có khung mới quá lâu (engine dừng/chậm) thì xoá hình, tránh để hình cũ đứng yên đánh lừa học viên. */
const STALE_MS = 1500;
/** Lần quét vật thể cách nhau ~2s; vật coi như còn thấy trong khoảng này sau lần quét cuối. */
const OBJECT_VISIBLE_MS = 3000;
/** Hằng số thời gian làm mượt chuyển động giữa 2 khung (engine ~5 khung/giây). */
const SMOOTH_TAU_MS = 70;

// Chỉ số điểm mốc MediaPipe (mô hình mặt 478 điểm).
const LM_NOSE_TIP = 1;
const LM_RIGHT_IRIS_CENTER = 468;
const LM_LEFT_IRIS_CENTER = 473;
const LM_COUNT_WITH_IRIS = 478;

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
interface Connection {
  start: number;
  end: number;
}
interface Connections {
  leftEye: Connection[];
  rightEye: Connection[];
  lips: Connection[];
}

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
  anchor: Pt;
  placement: 'above-left' | 'above-center' | 'below-center' | 'center';
}

type Reasons = Partial<Record<OverlayPart, string>>;

function labelText(part: OverlayPart, reason: string | undefined, recorded: boolean, L: ProctorOverlayLabels): string | null {
  if (recorded) {
    switch (part) {
      case 'head':
        return L.recHead;
      case 'eyes':
        return L.recEyes;
      case 'mouth':
        return L.recMouth;
      case 'presence':
        return L.recPresence;
      case 'objects':
        return L.recObject;
    }
  }
  switch (`${part}:${reason ?? ''}`) {
    case 'presence:none':
      return L.noFace;
    case 'presence:multi':
      return L.multiFace;
    case 'head:turn':
      return L.headTurn;
    case 'head:tilt':
      return L.headTilt;
    case 'eyes:side':
      return L.gazeSide;
    case 'eyes:down':
      return L.gazeDown;
    case 'mouth:talk':
      return L.talking;
    default:
      return null;
  }
}

/**
 * Lớp phủ giám sát phủ lên khung camera học viên: vẽ khung mặt, viền mắt + tròng mắt, viền môi, đầu mũi và khung
 * quanh điện thoại/sách. Mỗi bộ phận tự đổi màu xanh → vàng → đỏ và hiện nhãn NGAY TẠI bộ phận gây ra.
 *
 * Component này CHỈ HIỂN THỊ. Việc đo và quyết định vi phạm do `useProctoringVision` + BE đảm nhận; trang thi đẩy
 * dữ liệu vào qua `ProctorOverlayHandle`. Ý nghĩa màu: xanh = bình thường; vàng = đáng ngờ (đang theo dõi);
 * đỏ = bất thường đã kéo dài tới ngưỡng của engine (cùng lúc engine leo thang/ghi nhận) hoặc đã được ghi nhận.
 * Nhãn "Đã ghi nhận" chỉ hiện khi server thực sự lưu vi phạm.
 */
export const ProctorOverlay = forwardRef<ProctorOverlayHandle, Props>(function ProctorOverlay({ labels }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef(labels);
  useEffect(() => {
    labelsRef.current = labels;
  }, [labels]);

  // Trạng thái dùng chung giữa phần nhận dữ liệu (theo nhịp engine) và vòng vẽ (theo nhịp màn hình).
  const targetRef = useRef<{ faces: readonly (readonly Pt[])[]; vw: number; vh: number; at: number } | null>(null);
  const smoothRef = useRef<Pt[][]>([]);
  const levelsRef = useRef<Record<PartId, Level>>({ presence: 'safe', head: 'safe', eyes: 'safe', mouth: 'safe' });
  const reasonsRef = useRef<Reasons>({});
  const objectsRef = useRef<{ list: readonly VisionObject[]; vw: number; vh: number; at: number } | null>(null);
  const recordedUntilRef = useRef<Partial<Record<OverlayPart, number>>>({});
  const pendingRef = useRef<{ parts: OverlayPart[]; at: number } | null>(null);
  const trackersRef = useRef<Record<PartId, PartTracker> | null>(null);

  useImperativeHandle(
    ref,
    () => {
      const trackers = (): Record<PartId, PartTracker> => {
        if (!trackersRef.current) {
          const cfg = trackerConfigs(PROCTORING_THRESHOLDS);
          trackersRef.current = {
            presence: new PartTracker(cfg.presence),
            head: new PartTracker(cfg.head),
            eyes: new PartTracker(cfg.eyes),
            mouth: new PartTracker(cfg.mouth),
          };
        }
        return trackersRef.current;
      };

      /** Các bộ phận đang đỏ; nếu chưa có đỏ thì các bộ phận đang bất thường (kể cả vật thể còn thấy). */
      const currentProblemParts = (now: number): OverlayPart[] => {
        const faceProblems = FACE_PARTS.filter((p) => levelsRef.current[p] !== 'safe');
        const reds = faceProblems.filter((p) => levelsRef.current[p] === 'violation');
        if (reds.length > 0) return reds;
        const objs = objectsRef.current;
        const objectSeen = objs !== null && objs.list.length > 0 && now - objs.at < OBJECT_VISIBLE_MS;
        return objectSeen ? [...faceProblems, 'objects'] : faceProblems;
      };

      return {
        pushFrame: (frame) => {
          const now = performance.now();
          const sev: Record<PartId, Severity> = { presence: 0, head: 0, eyes: 0, mouth: 0 };
          const reasons = reasonsRef.current;

          if (frame.faces.length === 0) {
            sev.presence = 1;
            reasons.presence = 'none';
          } else if (frame.faces.length > 1) {
            sev.presence = 2;
            reasons.presence = 'multi';
          } else {
            if (frame.headReason) {
              sev.head = 1;
              reasons.head = frame.headReason;
            }
            if (frame.gazeReason) {
              sev.eyes = 1;
              reasons.eyes = frame.gazeReason;
            }
            if (frame.lipMoving) {
              sev.mouth = 1;
              reasons.mouth = 'talk';
            }
          }

          const t = trackers();
          for (const p of FACE_PARTS) levelsRef.current[p] = t[p].update(now, sev[p]);

          const prev = targetRef.current;
          targetRef.current = { faces: frame.faces, vw: frame.videoWidth, vh: frame.videoHeight, at: now };
          // Số mặt đổi (hoặc mới có mặt đầu tiên) thì đặt thẳng vị trí, không trượt từ chỗ cũ.
          if (!prev || prev.faces.length !== frame.faces.length) smoothRef.current = [];
        },
        pushObjects: (scan) => {
          objectsRef.current = { list: scan.objects, vw: scan.videoWidth, vh: scan.videoHeight, at: performance.now() };
        },
        noteFrameSent: () => {
          const now = performance.now();
          pendingRef.current = { parts: currentProblemParts(now), at: now };
        },
        markRecorded: () => {
          const now = performance.now();
          const pending = pendingRef.current;
          const parts = pending && now - pending.at < PENDING_TTL_MS ? pending.parts : currentProblemParts(now);
          pendingRef.current = null;
          for (const p of parts) recordedUntilRef.current[p] = now + RECORDED_HOLD_MS;
        },
        markRecordedParts: (parts) => {
          const now = performance.now();
          for (const p of parts) recordedUntilRef.current[p] = now + RECORDED_HOLD_MS;
        },
      };
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let stopped = false;
    let raf = 0;
    let lastTs = performance.now();
    let palette = readPalette();
    let paletteAt = 0;
    let connections: Connections | null = null;

    // Đường nối viền mắt/môi lấy từ chính thư viện (module đã được engine nạp sẵn nên gần như tức thì).
    void import('@mediapipe/tasks-vision')
      .then((mod) => {
        if (stopped) return;
        connections = {
          leftEye: mod.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
          rightEye: mod.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
          lips: mod.FaceLandmarker.FACE_LANDMARKS_LIPS,
        };
      })
      .catch(() => {
        // Không nạp được: bỏ viền mắt/môi, khung mặt + khung vật thể vẫn vẽ.
      });

    const clear = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    const recordedActive = (part: OverlayPart, now: number): boolean => (recordedUntilRef.current[part] ?? 0) > now;

    const draw = (ts: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(draw);
      const dt = Math.min(ts - lastTs, 200);
      lastTs = ts;
      const now = performance.now();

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

      if (now - paletteAt > 2000) {
        palette = readPalette();
        paletteAt = now;
      }
      const colorOf = (level: Level) => palette[level];
      const L = labelsRef.current;
      const target = targetRef.current;
      const fresh = target !== null && now - target.at < STALE_MS;

      // Mức hiển thị từng bộ phận = mức máy trạng thái, đè bằng "đã ghi nhận" còn hiệu lực.
      const level = (p: PartId): Level => (recordedActive(p, now) ? 'violation' : fresh ? levelsRef.current[p] : 'safe');
      const labelFor = (p: PartId): string | null =>
        level(p) === 'safe' ? null : labelText(p, reasonsRef.current[p], recordedActive(p, now), L);

      const labelReqs: LabelRequest[] = [];
      // Khung (mặt/vật thể) đậm vừa phải; đường nét mắt/môi/mũi MẢNH và mờ khi bình thường để không che mặt thật.
      const lw = Math.max(2, cw / 110);
      const thin = Math.max(1, cw / 260);

      // Video dùng `object-cover`: phóng to cho phủ kín khung rồi cắt phần thừa — toạ độ phải khớp.
      const mapper = (vw: number, vh: number) => {
        const scale = Math.max(cw / vw, ch / vh);
        const ox = (cw - vw * scale) / 2;
        const oy = (ch - vh * scale) / 2;
        return {
          pt: (p: Pt): Pt => ({ x: p.x * vw * scale + ox, y: p.y * vh * scale + oy }),
          rect: (r: Rect): Rect => ({ x: r.x * scale + ox, y: r.y * scale + oy, w: r.w * scale, h: r.h * scale }),
        };
      };

      const drawBox = (box: Rect, color: string, dashed = false) => {
        ctx.save();
        ctx.setLineDash(dashed ? [6, 4] : []);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        roundedRectPath(ctx, box.x, box.y, box.w, box.h, 4);
        ctx.stroke();
        ctx.restore();
      };

      /** Nét đặc trưng (mắt/môi): bình thường rất mảnh và mờ; có cảnh báo thì rõ hơn để học viên thấy đúng chỗ. */
      const featureStyle = (lv: Level) => ({ width: lv === 'safe' ? thin : thin * 1.6, alpha: lv === 'safe' ? 0.45 : 1 });

      const strokeConnections = (pts: readonly Pt[], conns: readonly Connection[], lv: Level) => {
        const st = featureStyle(lv);
        ctx.save();
        ctx.globalAlpha = st.alpha;
        ctx.beginPath();
        for (const c of conns) {
          const a = pts[c.start];
          const b = pts[c.end];
          if (!a || !b) continue;
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
        }
        ctx.strokeStyle = colorOf(lv);
        ctx.lineWidth = st.width;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      };

      /** Trung bình x và cạnh y trên/dưới của một nhóm đường nối (để đặt nhãn). */
      const extent = (pts: readonly Pt[], conns: readonly Connection[]) => {
        let sumX = 0;
        let n = 0;
        let minY = Infinity;
        let maxY = -Infinity;
        for (const c of conns) {
          for (const i of [c.start, c.end]) {
            const p = pts[i];
            if (!p) continue;
            sumX += p.x;
            n += 1;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
          }
        }
        return n > 0 ? { cx: sumX / n, minY, maxY } : null;
      };

      // ── Khuôn mặt ───────────────────────────────────────────────────────────────────────────
      if (target && fresh) {
        const m = mapper(target.vw, target.vh);

        // Làm mượt: trượt dần các điểm hiện tại tới điểm mới nhất (engine chỉ ~5 khung/giây).
        const alpha = 1 - Math.exp(-dt / SMOOTH_TAU_MS);
        const smooth = smoothRef.current;
        target.faces.forEach((face, fi) => {
          const cur = smooth[fi];
          if (!cur || cur.length !== face.length) {
            smooth[fi] = face.map((p) => ({ x: p.x, y: p.y }));
            return;
          }
          for (let i = 0; i < face.length; i++) {
            const c = cur[i];
            const t = face[i];
            if (!c || !t) continue;
            c.x += (t.x - c.x) * alpha;
            c.y += (t.y - c.y) * alpha;
          }
        });

        smooth.slice(0, target.faces.length).forEach((norm, fi) => {
          const pts = norm.map(m.pt);
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const p of pts) {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
          }
          // Khung bao trọn cả khuôn mặt (kể cả trán/tóc) và rộng hơn đường viền điểm mốc một chút, giống khung nhận diện mặt quen thuộc.
          const fw = maxX - minX;
          const fh = maxY - minY;
          const padX = fw * 0.14;
          const padTop = fh * 0.2;
          const padBottom = fh * 0.07;
          const box: Rect = { x: minX - padX, y: minY - padTop, w: fw + padX * 2, h: fh + padTop + padBottom };

          if (fi > 0) {
            // Người thứ hai trở đi: chỉ vẽ khung, màu theo mức "có người lạ".
            drawBox(box, colorOf(level('presence')));
            const text = labelFor('presence');
            if (text) labelReqs.push({ text, level: level('presence'), anchor: { x: box.x, y: box.y }, placement: 'above-left' });
            return;
          }

          drawBox(box, colorOf(level('head')));
          // Thẻ trên khung: bình thường là "Bạn" (xanh); có cảnh báo thì đổi thành lý do ngay tại khung.
          const headText = labelFor('head') ?? L.you;
          labelReqs.push({ text: headText, level: level('head'), anchor: { x: box.x, y: box.y }, placement: 'above-left' });

          if (connections) {
            strokeConnections(pts, connections.leftEye, level('eyes'));
            strokeConnections(pts, connections.rightEye, level('eyes'));
            strokeConnections(pts, connections.lips, level('mouth'));
          }

          // Tròng mắt (chỉ có khi mô hình trả đủ 478 điểm).
          if (pts.length >= LM_COUNT_WITH_IRIS) {
            for (const center of [LM_RIGHT_IRIS_CENTER, LM_LEFT_IRIS_CENTER]) {
              const c = pts[center];
              const e = pts[center + 1];
              if (!c || !e) continue;
              const st = featureStyle(level('eyes'));
              const radius = Math.max(1.5, Math.hypot(e.x - c.x, e.y - c.y));
              ctx.save();
              ctx.globalAlpha = st.alpha;
              ctx.beginPath();
              ctx.arc(c.x, c.y, radius, 0, Math.PI * 2);
              ctx.strokeStyle = colorOf(level('eyes'));
              ctx.lineWidth = st.width;
              ctx.stroke();
              ctx.restore();
            }
          }

          // Chấm đầu mũi chỉ hiện khi đầu đang bị cảnh báo (chỉ hướng quay), bình thường ẩn cho đỡ rối.
          const nose = pts[LM_NOSE_TIP];
          if (nose && level('head') !== 'safe') {
            ctx.beginPath();
            ctx.arc(nose.x, nose.y, Math.max(2, lw * 1.2), 0, Math.PI * 2);
            ctx.fillStyle = colorOf(level('head'));
            ctx.fill();
          }

          const eyesText = labelFor('eyes');
          if (eyesText && connections) {
            const e = extent(pts, [...connections.leftEye, ...connections.rightEye]);
            if (e) labelReqs.push({ text: eyesText, level: level('eyes'), anchor: { x: e.cx, y: e.minY - lw * 4 }, placement: 'above-center' });
          }

          const mouthText = labelFor('mouth');
          if (mouthText && connections) {
            const e = extent(pts, connections.lips);
            if (e) labelReqs.push({ text: mouthText, level: level('mouth'), anchor: { x: e.cx, y: e.maxY + lw * 2 }, placement: 'below-center' });
          }
        });

        if (target.faces.length === 0 && level('presence') !== 'safe') {
          // Không thấy mặt: vẽ khung gợi ý ở giữa để học viên biết cần đưa mặt vào đâu.
          drawBox({ x: cw * 0.28, y: ch * 0.12, w: cw * 0.44, h: ch * 0.76 }, colorOf(level('presence')), true);
          const text = labelFor('presence');
          if (text) labelReqs.push({ text, level: level('presence'), anchor: { x: cw / 2, y: ch / 2 }, placement: 'center' });
        }
      }

      // ── Điện thoại / sách ──────────────────────────────────────────────────────────────────
      const objs = objectsRef.current;
      if (objs && objs.list.length > 0 && now - objs.at < OBJECT_VISIBLE_MS) {
        const m = mapper(objs.vw, objs.vh);
        const recorded = recordedActive('objects', now);
        const objLevel: Level = recorded ? 'violation' : 'suspicious';
        for (const o of objs.list) {
          const base = m.rect(o.box);
          // Phóng khung vật thể ra ~12% mỗi phía cho dễ thấy.
          const grow = Math.max(base.w, base.h) * 0.12;
          const r: Rect = { x: base.x - grow, y: base.y - grow, w: base.w + grow * 2, h: base.h + grow * 2 };
          drawBox(r, colorOf(objLevel));
          const text = recorded ? L.recObject : o.kind === 'phone' ? L.objPhone : L.objBook;
          labelReqs.push({ text, level: objLevel, anchor: { x: r.x, y: r.y }, placement: 'above-left' });
        }
      }

      // ── Nhãn: vẽ sau cùng, tránh đè lên nhau ──────────────────────────────────────────────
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
        let rect: Rect = { x: clampX(x), y: clampY(y), w, h };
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

    raf = requestAnimationFrame(draw);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      clear();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
});
