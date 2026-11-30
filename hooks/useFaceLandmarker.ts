import { useCallback, useEffect, useRef, useState } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';

/** Cặp chỉ số điểm mốc nối thành 1 đoạn đường viền (cùng dạng `Connection` của MediaPipe). */
export interface LandmarkConnection {
  start: number;
  end: number;
}

export interface FaceVisionAssets {
  landmarker: FaceLandmarker;
  connections: {
    leftEye: LandmarkConnection[];
    rightEye: LandmarkConnection[];
    lips: LandmarkConnection[];
  };
}

export type FaceVisionStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface FaceVisionState {
  status: FaceVisionStatus;
  assets: FaceVisionAssets | null;
  /** Gọi khi chạy thật bị lỗi liên tục (vd GPU hỏng giữa chừng) để trang quay về cách giám sát cũ. */
  markFailed: () => void;
}

const WASM_BASE_PATH = '/mediapipe/wasm';
const MODEL_PATH = '/mediapipe/models/face_landmarker.task';

/**
 * Nạp MediaPipe Face Landmarker (478 điểm mặt gồm tròng mắt + blendshape) chạy hoàn toàn trên máy
 * học viên — không gửi dữ liệu nào lên server. Tài nguyên (~18MB) tự host trong `public/mediapipe`
 * và CHỈ được tải khi `enabled` (bài có giám sát + học viên đã đồng ý quy định).
 *
 * Thất bại (trình duyệt cũ, thiếu WebGL/WASM, mất mạng...) → `status = 'failed'`; trang tự dùng
 * lại cơ chế face-api cũ, không mất tính năng giám sát nào. Thử GPU trước, lỗi thì chuyển CPU.
 */
export function useFaceLandmarker(enabled: boolean): FaceVisionState {
  const [status, setStatus] = useState<FaceVisionStatus>('idle');
  const [assets, setAssets] = useState<FaceVisionAssets | null>(null);
  // Giữ bộ nhận diện đang chạy để đóng đúng 1 lần (khi tắt hook, hoặc khi `markFailed`).
  const landmarkerRef = useRef<FaceLandmarker | null>(null);

  const closeLandmarker = useCallback(() => {
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    setStatus('loading');

    (async () => {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE_PATH);

        const create = (delegate: 'GPU' | 'CPU') =>
          vision.FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_PATH, delegate },
            runningMode: 'VIDEO',
            numFaces: 2,
            outputFaceBlendshapes: true,
          });

        let created: FaceLandmarker;
        try {
          created = await create('GPU');
        } catch {
          created = await create('CPU');
        }

        if (cancelled) {
          created.close();
          return;
        }

        landmarkerRef.current = created;
        setAssets({
          landmarker: created,
          connections: {
            leftEye: vision.FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
            rightEye: vision.FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
            lips: vision.FaceLandmarker.FACE_LANDMARKS_LIPS,
          },
        });
        setStatus('ready');
      } catch (err) {
        console.error('[Proctor] Không nạp được MediaPipe, dùng giám sát dự phòng:', err);
        if (!cancelled) setStatus('failed');
      }
    })();

    return () => {
      cancelled = true;
      closeLandmarker();
      setAssets(null);
      setStatus('idle');
    };
  }, [enabled, closeLandmarker]);

  const markFailed = useCallback(() => {
    closeLandmarker();
    setStatus('failed');
    setAssets(null);
  }, [closeLandmarker]);

  return { status, assets, markFailed };
}
