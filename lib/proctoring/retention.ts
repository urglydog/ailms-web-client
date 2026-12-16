/**
 * Thời hạn lưu video giám sát bài thi, tính bằng ngày kể từ ngày thi.
 *
 * Đây là nguồn duy nhất của con số này trên web: quy định thi (`exam.rule4`, trang làm bài) và chính sách riêng tư
 * (`legal.privacy.s4p4`) đều đọc từ đây. Đổi số ở đây là đổi chữ hiển thị ở cả hai nơi.
 *
 * 365 ngày: đủ để giảng viên xem lại và giải quyết khiếu nại về kết quả trong một năm học, đồng thời không giữ hình ảnh
 * khuôn mặt người thi lâu hơn mức cần thiết.
 *
 * Hiện chưa có tác vụ tự động xóa video quá hạn trên Backblaze B2 (video cũ nhất ghi ngày 25/09/2026, nên hạn sớm nhất là
 * 25/09/2027). Tác vụ xóa phải có trước mốc đó.
 */
export const PROCTORING_RECORDING_RETENTION_DAYS = 365;
