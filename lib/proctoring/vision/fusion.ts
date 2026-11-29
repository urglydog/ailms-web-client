/**
 * Kết hợp khẩu hình miệng với mic để phân loại "nói chuyện". HÀM THUẦN.
 *
 * | Môi mấp máy | Có giọng nói | Kết quả |
 * |---|---|---|
 * | có | có | TALKING_DETECTED (nghi nói chuyện) |
 * | có | không | LIP_MOVEMENT (đọc thầm / nói rất nhỏ) |
 * | không | có | null — đã có tín hiệu AUDIO_VOICE_DETECTED riêng (đo âm lượng mic) ở trang thi, không ghi trùng |
 * | không | không | null |
 */
export type TalkingSignal = 'TALKING_DETECTED' | 'LIP_MOVEMENT';

export function fuseTalking(lipMoving: boolean, voiceActive: boolean): TalkingSignal | null {
  if (!lipMoving) return null;
  return voiceActive ? 'TALKING_DETECTED' : 'LIP_MOVEMENT';
}
