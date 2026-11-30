/**
 * Khởi tạo MediaPipe (Face Landmarker + Object Detector) — singleton, tự host wasm/model, ưu tiên GPU và tự
 * rơi về CPU. Mọi lỗi đều được ném ra cho nơi gọi xử lý: trang thi bắt lỗi rồi QUAY VỀ đường face-api cũ, tuyệt
 * đối không để lỗi ở đây chặn học viên làm bài.
 */
import type { FaceLandmarker, FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';
import { PROCTORING_THRESHOLDS, VISION_PATHS } from './config';

type VisionModule = typeof import('@mediapipe/tasks-vision');
type WasmFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
export type VisionDelegate = 'GPU' | 'CPU';

let modulePromise: Promise<{ mod: VisionModule; fileset: WasmFileset }> | null = null;
let landmarker: FaceLandmarker | null = null;
let landmarkerPromise: Promise<FaceLandmarker> | null = null;
let landmarkerDelegate: VisionDelegate | null = null;
let detector: ObjectDetector | null = null;
let detectorPromise: Promise<ObjectDetector> | null = null;

/** Kiểm tra nhanh trình duyệt có đủ nền tảng (WebAssembly, camera) trước khi tốn công tải model. */
export function isVisionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof WebAssembly !== 'object') return false;
  if (!navigator.mediaDevices?.getUserMedia) return false;
  return true;
}

async function loadRuntime(): Promise<{ mod: VisionModule; fileset: WasmFileset }> {
  if (!modulePromise) {
    modulePromise = (async () => {
      const mod = await import('@mediapipe/tasks-vision');
      const fileset = await mod.FilesetResolver.forVisionTasks(VISION_PATHS.wasm);
      return { mod, fileset };
    })().catch((err: unknown) => {
      modulePromise = null; // cho phép thử lại ở lần sau
      throw err;
    });
  }
  return modulePromise;
}

async function createLandmarker(delegate: VisionDelegate): Promise<FaceLandmarker> {
  const { mod, fileset } = await loadRuntime();
  return mod.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: VISION_PATHS.faceLandmarker, delegate },
    runningMode: 'VIDEO',
    numFaces: 2, // cần >1 để biết có nhiều người trong khung
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}

/**
 * Face Landmarker dùng chung. `forceCpu` dùng khi GPU đã tạo được nhưng lỗi lúc chạy (một số GPU/driver): đóng
 * bản GPU và dựng lại bản CPU.
 */
export async function loadFaceLandmarker(options: { forceCpu?: boolean } = {}): Promise<{ landmarker: FaceLandmarker; delegate: VisionDelegate }> {
  if (options.forceCpu && landmarkerDelegate === 'GPU') {
    disposeFaceLandmarker();
  }
  if (!landmarkerPromise) {
    landmarkerPromise = (async () => {
      let delegate: VisionDelegate = options.forceCpu ? 'CPU' : 'GPU';
      let instance: FaceLandmarker;
      try {
        instance = await createLandmarker(delegate);
      } catch (gpuErr) {
        if (delegate === 'CPU') throw gpuErr;
        console.info('[Proctoring] GPU delegate không dùng được, chuyển sang CPU:', gpuErr);
        delegate = 'CPU';
        instance = await createLandmarker(delegate);
      }
      landmarker = instance;
      landmarkerDelegate = delegate;
      return instance;
    })().catch((err: unknown) => {
      landmarkerPromise = null;
      throw err;
    });
  }
  const instance = await landmarkerPromise;
  return { landmarker: instance, delegate: landmarkerDelegate ?? 'CPU' };
}

/** Object Detector chỉ tải khi cần (sau khi Face Landmarker đã chạy ổn) để học viên vào thi nhanh hơn. */
export async function loadObjectDetector(): Promise<ObjectDetector> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { mod, fileset } = await loadRuntime();
      // Model là bản int8 (lượng tử hóa): GPU delegate không chạy đúng loại này (trả kết quả rỗng thay vì báo lỗi — thấy
      // ở lần thử 29/11/2026: 65 lượt quét, điểm điện thoại/sách luôn 0), nên dùng CPU. Mỗi 3 giây một lượt nên rất nhẹ.
      // Không đặt allowlist: lọc điện thoại/sách ở `summarizeObjects`, để bảng chẩn đoán thấy cả vật khác (vd person).
      const instance = await mod.ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: VISION_PATHS.objectDetector, delegate: 'CPU' },
        runningMode: 'VIDEO',
        scoreThreshold: PROCTORING_THRESHOLDS.objectDetectorFloor,
        maxResults: 8,
      });
      detector = instance;
      return instance;
    })().catch((err: unknown) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

function disposeFaceLandmarker(): void {
  try {
    landmarker?.close();
  } catch {
    // đã đóng hoặc lỗi lúc đóng — bỏ qua
  }
  landmarker = null;
  landmarkerPromise = null;
  landmarkerDelegate = null;
}

/** Giải phóng bộ nhớ GPU/wasm khi kết thúc bài thi hoặc rời trang. */
export function disposeVision(): void {
  disposeFaceLandmarker();
  try {
    detector?.close();
  } catch {
    // bỏ qua
  }
  detector = null;
  detectorPromise = null;
}
