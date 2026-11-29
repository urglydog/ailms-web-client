'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision';
import { PROCTORING_THRESHOLDS as TH } from '@/lib/proctoring/vision/config';
import { createCalibrator } from '@/lib/proctoring/vision/calibration';
import { blendshapeMap, computeGazeSample, isGazeAway, type GazeSample } from '@/lib/proctoring/vision/gaze';
import { extractHeadPose, isHeadTurned, type HeadPose } from '@/lib/proctoring/vision/headPose';
import { createLipTracker } from '@/lib/proctoring/vision/mouth';
import { fuseTalking } from '@/lib/proctoring/vision/fusion';
import { nextStreak, summarizeObjects } from '@/lib/proctoring/vision/objects';
import { createSustained, createThrottle } from '@/lib/proctoring/vision/timing';
import { disposeVision, loadFaceLandmarker, loadObjectDetector } from '@/lib/proctoring/vision/loadVision';

export type VisionStatus = 'DETECTING' | 'FACE_FOUND' | 'NO_FACE' | 'MULTIPLE_FACES' | 'HEAD_TURNED' | 'EYE_AWAY' | 'TALKING' | 'OBJECT';
export type VisionViolationType = 'EYE_GAZE_AWAY' | 'TALKING_DETECTED' | 'LIP_MOVEMENT' | 'PHONE_DETECTED' | 'BOOK_DETECTED';

interface Options {
  enabled: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Micro có giọng nói trong khoảng gần đây không (trang thi đo âm lượng, xem `voiceWindowMs`). */
  isVoiceActive: () => boolean;
  onStatus: (status: VisionStatus) => void;
  /** Mất mặt / nhiều người / quay đầu kéo dài: trang thi gửi 1 khung hình lên Gemini để SERVER xác minh. */
  onEscalate: () => void;
  /** Tín hiệu thị giác mới: ghi nhận vi phạm (BE xếp các loại này ở chế độ "chỉ ghi nhận" cho tới khi hiệu chỉnh). */
  onViolation: (type: VisionViolationType, detail: string) => void;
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

      if (faces === 0) {
        multiFace.reset();
        headTurn.reset();
        gazeAway.reset();
        lip.reset();
        setStatus('NO_FACE');
        if (noFace.update(true, now)) cbRef.current.onEscalate();
        return;
      }
      noFace.reset();

      if (faces > 1) {
        headTurn.reset();
        gazeAway.reset();
        lip.reset();
        setStatus('MULTIPLE_FACES');
        if (multiFace.update(true, now)) cbRef.current.onEscalate();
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

      const baseline = calibrator.get() ?? (pose ? calibrator.add(now, { yaw: pose.yaw, pitch: pose.pitch, gaze }) : null);

      let turned = false;
      if (baseline && pose) {
        try {
          turned = isHeadTurned(pose, baseline, { yawDeg: TH.headYawDeg, pitchDeg: TH.headPitchDeg });
        } catch (err) {
          console.error('[Proctoring] head-turn (bỏ qua, fail-open):', err);
        }
      }
      if (headTurn.update(turned, now)) cbRef.current.onEscalate();

      // Ánh mắt chỉ xét khi đầu KHÔNG quay (tránh đếm trùng với HEAD_TURNED).
      if (baseline?.gaze && gaze && !turned) {
        try {
          const away = isGazeAway(gaze, baseline.gaze, {
            ratioDelta: TH.gazeRatioDelta,
            blendDelta: TH.gazeBlendDelta,
            downDelta: TH.gazeDownDelta,
            blinkScore: TH.blinkScore,
          });
          if (gazeAway.update(away, now)) {
            emit('EYE_GAZE_AWAY', 'Ánh mắt rời khỏi màn hình liên tục trên 3 giây (đo bằng vị trí mống mắt, so với tư thế ngồi lúc bắt đầu bài thi).', 'EYE_AWAY', now);
          }
        } catch (err) {
          console.error('[Proctoring] gaze-away (bỏ qua, fail-open):', err);
        }
      } else {
        gazeAway.reset();
      }

      try {
        const signal = fuseTalking(lip.moving(now), cbRef.current.isVoiceActive());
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
          adaptRate(Date.now(), performance.now() - startedAt);
        }
      } catch (err) {
        consecutiveErrors += 1;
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
      timer = setTimeout(tick, interval);
    };

    // --- Điện thoại / sách: chạy riêng, thưa hơn, lỗi ở đây không bao giờ làm hỏng phần còn lại ---
    let objectErrors = 0;
    let phoneStreak = 0;
    let bookStreak = 0;
    const objectTick = (detector: Awaited<ReturnType<typeof loadObjectDetector>>): void => {
      if (cancelled) return;
      try {
        if (!document.hidden && video.readyState >= 2 && !video.paused && video.videoWidth > 0) {
          const out = detector.detectForVideo(video, performance.now());
          const hits = summarizeObjects(out.detections, { phoneScore: TH.phoneScore, bookScore: TH.bookScore });
          phoneStreak = nextStreak(phoneStreak, hits.phone > 0);
          bookStreak = nextStreak(bookStreak, hits.book > 0);
          const now = Date.now();
          if (phoneStreak >= TH.objectConsecutive) {
            emit('PHONE_DETECTED', `Phát hiện vật giống điện thoại trong khung hình ở ${phoneStreak} lần quét liên tiếp (độ tin cậy cao nhất ${pct(hits.phone)}%).`, 'OBJECT', now);
          }
          if (bookStreak >= TH.objectConsecutive) {
            emit('BOOK_DETECTED', `Phát hiện vật giống sách hoặc tài liệu trong khung hình ở ${bookStreak} lần quét liên tiếp (độ tin cậy cao nhất ${pct(hits.book)}%).`, 'OBJECT', now);
          }
          objectErrors = 0;
        }
      } catch (err) {
        objectErrors += 1;
        console.error('[Proctoring] lỗi nhận diện vật thể:', err);
        if (objectErrors >= 3) {
          console.info('[Proctoring] tắt nhận diện điện thoại/sách do lỗi liên tục (các tín hiệu khác vẫn chạy).');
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
