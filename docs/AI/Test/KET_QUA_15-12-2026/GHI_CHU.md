# Ghi chú đợt test 15/12/2026 (server)

Người chạy: Claude trên server, theo yêu cầu của chủ project. Chỉ test Discovery, Học liệu, Giám sát thi (Gia sư và lồng tiếng do bạn của chủ project làm).
Commit lúc test: be b021879, ai-worker ffc2e0a, fe 8a5cc24. Migration V182–V185 đều thành công.
Cấu hình AI: model gemini-3.6-flash, embedding gemini-embedding-001; mức suy nghĩ Gia sư/Học liệu/Lồng tiếng = low/low/minimal; ngưỡng 0,7 và 0,65 — khớp local ngày 12/12.
Kho tìm kiếm Supabase mã f5bb63f529: DÙNG CHUNG với local (đã biết từ 13/12).
Trước khi test, đã dọn khóa Unity: ẩn mềm 5 bộ chưa gắn vào đâu (flashcard 21, 79; sơ đồ 31; quiz 57, 80). Đã sao lưu DB trước khi dọn (đường dẫn nội bộ không ghi ở đây).

## Chọn 5 bài học liệu (3.1)
Chỉ có 12 bài có lời giảng trong DB; 4 bài đạt điều kiện (>=40 câu, 5–25 phút) đều cùng khóa 92. Nới điều kiện để có nhiều lĩnh vực:
2285 (Khoa học máy tính lec02, 13,6 phút, nhiều số liệu: 29 câu có số), 2288 (Khoa học máy tính lec04, 15 phút, bài dài nhất),
6540 (Angular, 4,2 phút), 21 (AI Agent B1, 1,3 phút), 25 (Unity B1, 1,3 phút — để học liệu sinh ra dùng luôn cho khóa Unity).
4 lĩnh vực: khoa học máy tính, lập trình web, AI, làm game. Bài 21 và 25 ngắn (17 câu) vì dữ liệu hiện có chỉ vậy.

## Đáp án Discovery (3.3)
Soạn từ `danh_muc_khoa.tsv` (259 khóa PUBLISHED) TRƯỚC khi chạy, không sửa sau. Quy tắc: khóa đúng khi chủ đề, trình độ và giá khớp câu hỏi.
Câu danh mục không có khóa khớp ghi []: D-007 (căng thẳng; gần nhất là 353 Emotional Intelligence nhưng không nói về căng thẳng), D-011 (tiếng Anh nâng cao),
D-012 (marketing 200k–500k; khóa gần nhất 551 giá 199k, ngoài khoảng), D-016, D-017, D-018, D-019, D-020.
D-010 có 19 khóa đúng nhưng hệ thống trả tối đa 6 khóa, nên độ phủ của câu này bị chặn trên bởi thiết kế.
