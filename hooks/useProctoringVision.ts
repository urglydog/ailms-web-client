'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import { PROCTORING_THRESHOLDS as TH } from '@/lib/proctoring/vision/config';
import { createCalibrator } from '@/lib/proctoring/vision/calibration';
import { blendshapeMap, computeGazeSample, gazeDeltas, isGazeAway, type GazeSample } from '@/lib/proctoring/vision/gaze';
import { angleDelta, extractHeadPose, isHeadTurned, type HeadPose } from '@/lib/proctoring/vision/headPose';
import { createLipTracker } from '@/lib/proctoring/vision/mouth';
import { fuseTalking } from '@/lib/proctoring/vision/fusion';
import { bestScores, createHitWindow, summarizeObjects, topCategory } from '@/lib/proctoring/vision/objects';
import { createSustained, createThrottle } from '@/lib/proctoring/vision/timing';
import { disposeVision, loadFaceLandmarker, loadObjectDetector } from '@/lib/proctoring/vision/loadVision';

export type VisionStatus = 'DETECTING' | 'FACE_FOUND' | 'NO_FACE' | 'MULTIPLE_FACES' | 'HEAD_TURNED' | 'EYE_AWAY' | 'TALKING' | 'OBJECT';
export type VisionViolationType = 'NO_FACE' | 'MULTIPLE_FACES' | 'EYE_GAZE_AWAY' | 'TALKING_DETECTED' | 'LIP_MOVEMENT' | 'PHONE_DETECTED' | 'BOOK_DETECTED' | 'SOUND_DETECTED';

/** Dữ liệu từng khung hình cho lớp phủ hiển thị (ProctorOverlay) — chỉ để VẼ, không dùng để quyết định vi phạm. */
export interface VisionFrame {
  /** Điểm mốc chuẩn hoá (0..1) của từng khuôn mặt thấy được. */
  faces: readonly (readonly { x: number; y: number }[])[];
  videoWidth: number;
  videoHeight: number;
  /** Chỉ có giá trị khi đúng 1 khuôn mặt và đã hiệu chỉnh xong. `tilt` = cúi hoặc ngẩng. */
  headReason: 'turn' | 'tilt' | null;
  gazeReason: 'side' | 'down' | null;
  lipMoving: boolean;
  calibrated: boolean;
}

/** Vật thể (điện thoại/sách) vượt ngưỡng ở lượt quét vừa rồi; toạ độ ô bao tính bằng điểm ảnh của video. */
export interface VisionObject {
  kind: 'phone' | 'book';
  score: number;
  box: { x: number; y: number; w: number; h: number };
}

export interface VisionObjectScan {
  objects: readonly VisionObject[];
  videoWidth: number;
  videoHeight: number;
}

/** Số liệu thời gian thực để chẩn đoán (hiện bằng `?pvdebug=1` trên trang thi — không cần mở DevTools, vốn bị coi là vi phạm). */
export interface VisionDebug {
  delegate: 'GPU' | 'CPU' | '-';
  intervalMs: number;
  avgMs: number;
  fps: number;
  frames: number;
  errors: number;
  faces: number;
  calibrated: boolean;
  calibratingSec: number;
  yaw: number | null;
  pitch: number | null;
  dYaw: number | null;
  dPitch: number | null;
  headTurned: boolean;
  gazeRatioH: number | null;
  gazeBlendH: number | null;
  gazeBlendDown: number | null;
  gazeAway: boolean;
  /** Độ lệch so với baseline: ngang (hình học), blendshape ngang, nhìn xuống. */
  gazeDRatio: number | null;
  gazeDBlend: number | null;
  gazeDDown: number | null;
  jawOpen: number | null;
  lipMoving: boolean;
  voice: boolean;
  /** Tỉ lệ các lần đo mic gần đây có tiếng (0..1). */
  soundRatio: number;
  phone: number;
  book: number;
  objects: 'loading' | 'ready' | 'off';
  /** Số lượt quét vật thể đã chạy (0 mãi = bộ nhận diện chưa chạy). */
  objectScans: number;
  /** Vật có điểm cao nhất bộ nhận diện thấy (mọi loại). */
  objectTop: string;
  status: VisionStatus;
}

interface Options {
  enabled: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Micro có giọng nói trong khoảng gần đây không (trang thi đo âm lượng, xem `voiceWindowMs`). */
  isVoiceActive: () => boolean;
  /** Tỉ lệ các lần đo mic gần đây (~5 giây) có tiếng, 0..1 — để bắt âm thanh kéo dài khi KHÔNG thấy môi mấp máy. */
  voiceRatio: () => number;
  /** Cho phép tín hiệu "có tiếng mà không thấy môi mấp máy" không? (false khi nền ồn từ đầu, hoặc chưa đo xong nền). */
  soundOnlyAllowed: () => boolean;
  onStatus: (status: VisionStatus) => void;
  /** Mất mặt / nhiều người / quay đầu kéo dài: trang thi gửi 1 khung hình lên Gemini để SERVER xác minh. */
  onEscalate: () => void;
  /** Tín hiệu thị giác mới: ghi nhận vi phạm (BE xếp các loại này ở chế độ "chỉ ghi nhận" cho tới khi hiệu chỉnh). */
  onViolation: (type: VisionViolationType, detail: string) => void;
  /** Tùy chọn: nhận dữ liệu từng khung hình để lớp phủ vẽ khung mặt/mắt/môi (lỗi ở callback không ảnh hưởng giám sát). */
  onFrame?: (frame: VisionFrame) => void;
  /** Tùy chọn: nhận kết quả mỗi lượt quét vật thể (kể cả rỗng) để lớp phủ vẽ khung quanh điện thoại/sách. */
  onObjects?: (scan: VisionObjectScan) => void;
  /** Tùy chọn: nhận số liệu chẩn đoán khoảng 1 lần/giây. */
  onDebug?: (debug: VisionDebug) => void;
  /** Không chạy được nữa (không tải được model, hỏng liên tục): trang thi quay về face-api cũ. */
  onFatal: (reason: string) => void;
}

const SOFT_STATUS_MS = 5_000;
const pct = (score: number): number => Math.round(score * 100);

/**
 * Giám sát bằng thị giác chạy trên trình duyệt (MediaPipe) — thay cho vòng quét face-api khi bật cờ
 * `NEXT_PUBLIC_PROCTORING_VISION`. Phát hiện: mất mặt, nhiều người, quay đầu, ánh mắt rời màn hình, mấp máy môi
 * (kết hợp mic), điện thoại, sách.
 *
 * Nguyên tắc an toàn (giữ đúng bài học trong code cũ):
 *  - Mỗi bộ phát hiện bọc try/catch RIÊNG và fail-open: lỗi ở ánh mắt/miệng/vật thể không được nuốt mất cảnh báo NO_FACE.
 *  - Mọi callback đọc qua ref để effect KHÔNG chạy lại mỗi lần trang thi render (từng làm camera đóng băng).
 *  - Hỏng nặng (không tải được model, lỗi liên tiếp) → `onFatal`, trang thi quay về đường cũ; không bao giờ chặn thi.
 */
export function useProctoringVision(options: Options): void {
  const { enabled, videoRef } = options;
  const cbRef = useRef(options);
  useEffect(() => {
    cbRef.current = options;
  });

  useEffect(() => {
    if (!enabled) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let objectTimer: ReturnType<typeof setTimeout> | null = null;

    let landmarker: FaceLandmarker | null = null;
    let delegate: 'GPU' | 'CPU' = 'CPU';
    let lastTs = 0;
    let interval: number = TH.landmarkerIntervalMs;
    let degraded = false;
    let consecutiveErrors = 0;
    const costs: { at: number; ms: number }[] = [];
    let loggedNames = false;
    let totalErrors = 0;
    let framesTotal = 0;
    let framesInWindow = 0;
    let windowStartedAt = Date.now();
    let lastDebugAt = 0;
    let calibStartedAt: number | null = null;
    const dbg: VisionDebug = {
      delegate: '-', intervalMs: interval, avgMs: 0, fps: 0, frames: 0, errors: 0, faces: 0, calibrated: false,
      calibratingSec: 0, yaw: null, pitch: null, dYaw: null, dPitch: null, headTurned: false, gazeRatioH: null,
      gazeBlendH: null, gazeBlendDown: null, gazeAway: false, gazeDRatio: null, gazeDBlend: null, gazeDDown: null, jawOpen: null, lipMoving: false, voice: false, soundRatio: 0,
      phone: 0, book: 0, objects: 'loading', objectScans: 0, objectTop: '–', status: 'DETECTING',
    };

    const calibrator = createCalibrator(TH.calibrationMs, TH.calibrationMinSamples);
    const lip = createLipTracker({
      windowMs: TH.mouthWindowMs,
      minCrossings: TH.mouthMinCrossings,
      minAmplitude: TH.mouthMinAmplitude,
      hysteresis: TH.mouthHysteresis,
    });
    const noFace = createSustained(TH.noFaceMs);
    const multiFace = createSustained(TH.multiFaceMs);
    const headTurn = createSustained(TH.headTurnedMs);
    const gazeAway = createSustained(TH.gazeAwayMs);
    const soundOnly = createSustained(TH.soundSustainedMs);
    const emitGate: Record<string, ReturnType<typeof createThrottle>> = {};
    let soft: { status: VisionStatus; until: number } | null = null;
    let lastStatus: VisionStatus = 'DETECTING';

    const setStatus = (next: VisionStatus): void => {
      if (next !== lastStatus) {
        lastStatus = next;
        cbRef.current.onStatus(next);
      }
    };

    const emit = (type: VisionViolationType, detail: string, status: VisionStatus, now: number): void => {
      const gate = (emitGate[type] ??= createThrottle(TH.emitThrottleMs));
      if (!gate.allow(now)) return;
      soft = { status, until: now + SOFT_STATUS_MS };
      cbRef.current.onViolation(type, detail);
    };

    const processFrame = (res: FaceLandmarkerResult, now: number): void => {
      const faces = res.faceLandmarks.length;
      dbg.faces = faces;

      if (faces === 0) {
        multiFace.reset();
        headTurn.reset();
        gazeAway.reset();
        lip.reset();
        setStatus('NO_FACE');
        if (noFace.update(true, now)) {
          emit('NO_FACE', 'Không thấy khuôn mặt trong khung hình liên tục (trình duyệt đo, chỉ là gợi ý để giảng viên xem lại).', 'NO_FACE', now);
          cbRef.current.onEscalate();
        }
        return;
      }
      noFace.reset();

      if (faces > 1) {
        headTurn.reset();
        gazeAway.reset();
        lip.reset();
        setStatus('MULTIPLE_FACES');
        if (multiFace.update(true, now)) {
          emit('MULTIPLE_FACES', 'Có hơn một khuôn mặt trong khung hình liên tục (trình duyệt đo, chỉ là gợi ý để giảng viên xem lại).', 'MULTIPLE_FACES', now);
          cbRef.current.onEscalate();
        }
        return;
      }
      multiFace.reset();

      const landmarks = res.faceLandmarks[0] ?? [];
      const bs = blendshapeMap(res.faceBlendshapes[0]?.categories);
      if (!loggedNames && process.env.NODE_ENV !== 'production') {
        loggedNames = true;
        console.info('[Proctoring] blendshape khả dụng:', Object.keys(bs).length, 'jawOpen=', 'jawOpen' in bs, 'eyeLookInLeft=', 'eyeLookInLeft' in bs, 'delegate=', delegate);
      }

      // Mỗi nhánh cô lập riêng: lỗi nhánh này không được làm hỏng nhánh khác.
      let pose: HeadPose | null = null;
      try {
        const m = res.facialTransformationMatrixes[0]?.data;
        pose = m ? extractHeadPose(m) : null;
      } catch (err) {
        console.error('[Proctoring] head-pose (bỏ qua, fail-open):', err);
      }

      let gaze: GazeSample | null = null;
      try {
        gaze = computeGazeSample(landmarks, bs);
      } catch (err) {
        console.error('[Proctoring] gaze (bỏ qua, fail-open):', err);
      }

      try {
        lip.push(now, bs['jawOpen'] ?? 0);
      } catch (err) {
        console.error('[Proctoring] mouth (bỏ qua, fail-open):', err);
      }

      if (calibStartedAt === null && pose) calibStartedAt = now;
      const baseline = calibrator.get() ?? (pose ? calibrator.add(now, { yaw: pose.yaw, pitch: pose.pitch, gaze }) : null);
      dbg.calibrated = baseline !== null;
      dbg.calibratingSec = baseline || calibStartedAt === null ? 0 : Math.round((now - calibStartedAt) / 1000);
      dbg.yaw = pose ? pose.yaw : null;
      dbg.pitch = pose ? pose.pitch : null;
      dbg.dYaw = pose && baseline ? angleDelta(pose.yaw, baseline.yaw) : null;
      dbg.dPitch = pose && baseline ? angleDelta(pose.pitch, baseline.pitch) : null;
      dbg.gazeRatioH = gaze ? gaze.ratioH : null;
      dbg.gazeBlendH = gaze ? gaze.blendH : null;
      dbg.gazeBlendDown = gaze ? gaze.blendDown : null;
      dbg.jawOpen = bs['jawOpen'] ?? null;

      let turned = false;
      if (baseline && pose) {
        try {
          turned = isHeadTurned(pose, baseline, { yawDeg: TH.headYawDeg, pitchDeg: TH.headPitchDeg });
        } catch (err) {
          console.error('[Proctoring] head-turn (bỏ qua, fail-open):', err);
        }
      }
      dbg.headTurned = turned;
      if (headTurn.update(turned, now)) cbRef.current.onEscalate();

      // Ánh mắt chỉ xét khi đầu KHÔNG quay (tránh đếm trùng với HEAD_TURNED).
      if (baseline?.gaze && gaze && !turned) {
        try {
          const d = gazeDeltas(gaze, baseline.gaze);
          dbg.gazeDRatio = d.ratio;
          dbg.gazeDBlend = d.blend;
          dbg.gazeDDown = d.down;
          const away = isGazeAway(gaze, baseline.gaze, {
            ratioDelta: TH.gazeRatioDelta,
            blendDelta: TH.gazeBlendDelta,
            strongFactor: TH.gazeStrongFactor,
            downDelta: TH.gazeDownDelta,
            blinkScore: TH.blinkScore,
          });
          dbg.gazeAway = away;
          if (gazeAway.update(away, now)) {
            emit('EYE_GAZE_AWAY', 'Ánh mắt rời khỏi màn hình liên tục trên 3 giây (đo bằng vị trí mống mắt, so với tư thế ngồi lúc bắt đầu bài thi).', 'EYE_AWAY', now);
          }
        } catch (err) {
          console.error('[Proctoring] gaze-away (bỏ qua, fail-open):', err);
        }
      } else {
        dbg.gazeAway = false;
        dbg.gazeDRatio = null;
        dbg.gazeDBlend = null;
        dbg.gazeDDown = null;
        gazeAway.reset();
      }

      try {
        const lipMoving = lip.moving(now);
        const voice = cbRef.current.isVoiceActive();
        dbg.lipMoving = lipMoving;
        dbg.voice = voice;
        const ratio = cbRef.current.voiceRatio();
        dbg.soundRatio = ratio;
        // Có tiếng kéo dài mà KHÔNG thấy môi mấp máy: có thể người khác nói hoặc phát âm thanh gần máy (loa điện thoại).
        const soundAllowed = cbRef.current.soundOnlyAllowed();
        if (soundOnly.update(soundAllowed && !lipMoving && ratio >= TH.soundRatio, now)) {
          emit('SOUND_DETECTED', 'Micro ghi nhận âm thanh kéo dài nhưng không thấy môi học viên mấp máy (có thể có người khác nói hoặc âm thanh được phát gần máy).', 'TALKING', now);
        }
        const signal = fuseTalking(lipMoving, voice);
        if (signal === 'TALKING_DETECTED') {
          emit('TALKING_DETECTED', 'Môi mấp máy liên tục kèm có giọng nói từ micro.', 'TALKING', now);
        } else if (signal === 'LIP_MOVEMENT') {
          emit('LIP_MOVEMENT', 'Môi mấp máy liên tục nhưng micro không ghi nhận giọng nói (có thể đang đọc thầm hoặc nói rất nhỏ).', 'TALKING', now);
        }
      } catch (err) {
        console.error('[Proctoring] talking (bỏ qua, fail-open):', err);
      }

      if (turned) setStatus('HEAD_TURNED');
      else if (soft && now < soft.until) setStatus(soft.status);
      else setStatus('FACE_FOUND');
    };

    const emitFrame = (res: FaceLandmarkerResult): void => {
      const cb = cbRef.current.onFrame;
      if (!cb) return;
      try {
        const single = dbg.faces === 1;
        let headReason: VisionFrame['headReason'] = null;
        if (single && dbg.headTurned) {
          const yawRatio = Math.abs(dbg.dYaw ?? 0) / TH.headYawDeg;
          const pitchRatio = Math.abs(dbg.dPitch ?? 0) / TH.headPitchDeg;
          headReason = yawRatio >= pitchRatio ? 'turn' : 'tilt';
        }
        const gazeReason: VisionFrame['gazeReason'] =
          single && dbg.gazeAway ? ((dbg.gazeDDown ?? 0) >= TH.gazeDownDelta ? 'down' : 'side') : null;
        cb({
          faces: res.faceLandmarks,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
          headReason,
          gazeReason,
          lipMoving: single && dbg.lipMoving,
          calibrated: dbg.calibrated,
        });
      } catch (err) {
        console.error('[Proctoring] onFrame (bỏ qua, fail-open):', err);
      }
    };

    const adaptRate = (now: number, ms: number): void => {
      costs.push({ at: now, ms });
      while (costs.length > 0 && (costs[0]?.at ?? now) < now - TH.slowWindowMs) costs.shift();
      if (degraded || costs.length < 10) return;
      const avg = costs.reduce((s, c) => s + c.ms, 0) / costs.length;
      if (avg > TH.slowAvgMs) {
        degraded = true;
        interval = TH.slowIntervalMs;
        console.info(`[Proctoring] máy xử lý chậm (trung bình ${Math.round(avg)}ms/khung), hạ nhịp quét xuống ${Math.round(1000 / interval)} khung/giây.`);
      }
    };

    const tick = (): void => {
      if (cancelled || !landmarker) return;
      const startedAt = performance.now();
      try {
        if (!document.hidden && video.readyState >= 2 && !video.paused && !video.ended && video.videoWidth > 0) {
          lastTs = Math.max(performance.now(), lastTs + 1); // MediaPipe yêu cầu mốc thời gian tăng dần
          const res = landmarker.detectForVideo(video, lastTs);
          consecutiveErrors = 0;
          processFrame(res, Date.now());
          emitFrame(res);
          adaptRate(Date.now(), performance.now() - startedAt);
          framesTotal += 1;
          framesInWindow += 1;
        }
      } catch (err) {
        consecutiveErrors += 1;
        totalErrors += 1;
        console.error('[Proctoring] lỗi quét khung hình:', err);
        if (consecutiveErrors >= TH.fatalConsecutiveErrors) {
          if (delegate === 'GPU') {
            // GPU tạo được nhưng lỗi lúc chạy (một số driver): dựng lại bản CPU một lần rồi thử tiếp.
            consecutiveErrors = 0;
            void loadFaceLandmarker({ forceCpu: true })
              .then((r) => {
                if (cancelled) return;
                landmarker = r.landmarker;
                delegate = r.delegate;
                lastTs = 0;
                timer = setTimeout(tick, interval);
              })
              .catch((e: unknown) => {
                if (!cancelled) cbRef.current.onFatal(`cpu-retry-failed: ${String(e)}`);
              });
            return;
          }
          cbRef.current.onFatal('too-many-frame-errors');
          return;
        }
      }
      emitDebug();
      timer = setTimeout(tick, interval);
    };

    function emitDebug(): void {
      const cb = cbRef.current.onDebug;
      if (!cb) return;
      const now = Date.now();
      if (now - lastDebugAt < 1000) return;
      const elapsed = (now - windowStartedAt) / 1000;
      if (elapsed >= 1) {
        dbg.fps = Math.round((framesInWindow / elapsed) * 10) / 10;
        framesInWindow = 0;
        windowStartedAt = now;
      }
      lastDebugAt = now;
      dbg.delegate = delegate;
      dbg.intervalMs = interval;
      dbg.avgMs = costs.length > 0 ? Math.round(costs.reduce((sum, c) => sum + c.ms, 0) / costs.length) : 0;
      dbg.frames = framesTotal;
      dbg.errors = totalErrors;
      dbg.status = lastStatus;
      cb({ ...dbg });
    }

    // --- Điện thoại / sách: chạy riêng, thưa hơn, lỗi ở đây không bao giờ làm hỏng phần còn lại ---
    let objectErrors = 0;
    const phoneWindow = createHitWindow(TH.phoneWindowSize);
    const bookWindow = createHitWindow(TH.bookWindowSize);
    const objectTick = (detector: Awaited<ReturnType<typeof loadObjectDetector>>): void => {
      if (cancelled) return;
      try {
        if (!document.hidden && video.readyState >= 2 && !video.paused && video.videoWidth > 0) {
          const out = detector.detectForVideo(video, performance.now());
          const hits = summarizeObjects(out.detections, { phoneScore: TH.phoneScore, bookScore: TH.bookScore });
          // Hiện điểm cao nhất BẤT KỂ có vượt ngưỡng hay không, để biết model có "thấy gì đó" và chỉnh ngưỡng.
          const raw = bestScores(out.detections);
          dbg.objects = 'ready';
          dbg.objectScans += 1;
          dbg.objectTop = topCategory(out.detections);
          dbg.phone = raw.phone;
          dbg.book = raw.book;
          try {
            const onObjects = cbRef.current.onObjects;
            if (onObjects) {
              const found: VisionObject[] = [];
              for (const d of out.detections) {
                const b = d.boundingBox;
                if (!b) continue;
                for (const c of d.categories) {
                  const name = c.categoryName.trim().toLowerCase();
                  const kind = name === 'cell phone' && c.score >= TH.phoneScore ? 'phone' : name === 'book' && c.score >= TH.bookScore ? 'book' : null;
                  if (kind) found.push({ kind, score: c.score, box: { x: b.originX, y: b.originY, w: b.width, h: b.height } });
                }
              }
              onObjects({ objects: found, videoWidth: video.videoWidth, videoHeight: video.videoHeight });
            }
          } catch (err) {
            console.error('[Proctoring] onObjects (bỏ qua, fail-open):', err);
          }
          const phoneCount = phoneWindow.push(hits.phone > 0);
          const bookCount = bookWindow.push(hits.book > 0);
          const now = Date.now();
          if (phoneCount >= TH.phoneWindowRequired) {
            emit('PHONE_DETECTED', `Phát hiện vật giống điện thoại trong khung hình ở ${phoneCount}/${TH.phoneWindowSize} lần quét gần nhất (độ tin cậy cao nhất ${pct(hits.phone)}%).`, 'OBJECT', now);
          }
          if (bookCount >= TH.bookWindowRequired) {
            emit('BOOK_DETECTED', `Phát hiện vật giống sách hoặc tài liệu trong khung hình ở ${bookCount}/${TH.bookWindowSize} lần quét gần nhất (độ tin cậy cao nhất ${pct(hits.book)}%).`, 'OBJECT', now);
          }
          objectErrors = 0;
        }
      } catch (err) {
        objectErrors += 1;
        console.error('[Proctoring] lỗi nhận diện vật thể:', err);
        if (objectErrors >= 3) {
          console.info('[Proctoring] tắt nhận diện điện thoại/sách do lỗi liên tục (các tín hiệu khác vẫn chạy).');
          dbg.objects = 'off';
          return;
        }
      }
      objectTimer = setTimeout(() => objectTick(detector), TH.objectIntervalMs);
    };

    void (async () => {
      try {
        const loaded = await loadFaceLandmarker();
        if (cancelled) return;
        landmarker = loaded.landmarker;
        delegate = loaded.delegate;
      } catch (err) {
        if (!cancelled) cbRef.current.onFatal(`load-failed: ${String(err)}`);
        return;
      }
      timer = setTimeout(tick, interval);

      // Object Detector tải sau, không chặn vòng quét chính.
      try {
        const detector = await loadObjectDetector();
        if (!cancelled) objectTimer = setTimeout(() => objectTick(detector), TH.objectIntervalMs);
      } catch (err) {
        console.info('[Proctoring] không tải được model vật thể (bỏ qua điện thoại/sách, các tín hiệu khác vẫn chạy):', err);
        dbg.objects = 'off';
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (objectTimer) clearTimeout(objectTimer);
      disposeVision();
    };
  }, [enabled, videoRef]);
}
