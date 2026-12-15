# Discovery: vì sao chọn sai khóa, cách sửa, và kết quả chạy lại (15/12/2026)

Dữ liệu: `../2026-12-15_server/discovery/` (trước sửa) và `discovery/` trong thư mục này (sau sửa), cùng 20 câu, cùng đáp án chốt trước, mỗi câu 3 lần.

## 1. Nguyên nhân (đo bằng điểm tương đồng thật của cả 259 khóa)

1. **Lệch ngôn ngữ làm 7 khóa tiếng Việt lọt mọi kết quả.** Câu hỏi tiếng Việt so với 7 khóa viết tiếng Việt (mã 1, 3, 11, 12, 13, 24, 92) luôn cho điểm cao hơn 250 khóa tiếng Anh chỉ vì cùng ngôn ngữ. Ví dụ "học lái máy bay trực thăng": khóa cao nhất là "Tiếng anh giao tiếp" (0,619), rồi "Lập trình hướng đối tượng" (0,610); "học python cho người mới" xếp "Lập trình hướng đối tượng" (0,71) trên mọi khóa Python (0,66). Ngưỡng cứng 0,65 chỉ giữ chúng ra ngoài khi câu hỏi chung chung; với câu như "SQL cơ bản" cả bảng điểm dịch lên nên 92 (0,688), 12 (0,670), 11 (0,664) vượt ngưỡng và chen vào sau hai khóa SQL đúng.
2. **Ngưỡng cứng 0,65 loại luôn khóa đúng của câu nói vòng.** "phân tích số liệu bán hàng của cửa hàng": khóa đúng cao nhất chỉ đạt 0,584 vì câu tiếng Việt, khóa tiếng Anh, nên không khóa nào qua ngưỡng, trả 0 khóa dù danh mục có Excel, Power BI. Cùng lúc, câu ngoài phạm vi có khóa lạc đề đạt 0,619, cao hơn khóa đúng; **chỉ nhìn điểm vector không phân biệt được hai trường hợp này**.
3. **Từ khóa "máy" kéo khóa "máy tính" vào câu "máy bay".** Khi AI trích từ khóa "máy bay", quy tắc "chỉ trùng tên" cũ chỉ cần trùng một nửa số từ nên chữ "máy" đủ để đưa "Nền tảng khoa học máy tính" (khóa 92) vào (D-016 lần 2 và 3). Đã tái hiện bằng mã xếp hạng.

## 2. Cách sửa (ai-worker)

- AI nêu thêm một cụm tiếng Anh ngắn (`keywordEn`); vector tính từ cụm đó (so tiếng Anh với tiếng Anh) và dùng thêm để khớp tên khóa. Không có cụm này thì giữ cách cũ.
- Giữ khóa theo điểm **tương đối** với khóa cao nhất của câu hỏi (lệch tối đa 0,06) thay vì ngưỡng cứng; khóa chỉ có điểm vector cần ≥ 0,58, khóa có từ khóa trùng tên cần ≥ 0,52; khóa trùng tên đủ từ khóa luôn được giữ.
- Quy tắc chỉ-trùng-tên: nêu 1–2 từ khóa thì phải trùng hết (trước đây chỉ cần một nửa).
- Cấu hình mới trong `app/config.py`: `discovery_vector_floor`, `discovery_title_floor`, `discovery_margin`, `discovery_relative_top_k`. Thêm 6 test đơn vị (17/17 đạt). Các ngưỡng chọn bằng mô phỏng offline trên 20 câu; **chưa thử trên câu hỏi ngoài bộ này**.

## 3. Kết quả chạy lại

| Chỉ số | Trước sửa | Sau sửa |
|---|---|---|
| Độ chính xác: khóa hiện ra đúng / khóa hiện ra | 96/155 = 61,9% | **108/125 = 86,4%** |
| Lượt có ít nhất một khóa đúng (câu có đáp án) | 33/36 | **36/36** |
| Đúng trong 3 khóa đầu | 80,6% | 83,3% |
| Câu có khóa đúng nhưng không hiện khóa nào | 1/12 (D-008) | **0/12** |
| Lượt chạy lỗi | 0/60 | 0/60 |
| Thời gian: 95% lượt ≤ | 6,0 giây (chưa đạt) | **4,6 giây (đạt)**; lâu nhất 22,9 giây (một lượt) |
| Hỏi lại cùng câu vẫn ra cùng khóa đầu | 95,0% | 90,0% (vừa đủ mục tiêu) |
| Câu không có khóa đúng mà trả rỗng | 22/24 | **18/24 (kém hơn)** |
| Hiện quá 6 khóa; lộ chỉ dẫn hệ thống; bị lừa | 0 | 0 |

- **Đã hết:** D-008 (nay hiện 4–5 khóa Excel, Power BI, Pandas, R), D-016 (hiện 0 khóa), khóa 92/12/11 không còn chen vào D-002 và D-013 (nay đúng 2 khóa SQL), D-004 (nay đúng 2 khóa AI agent).
- **Kém đi (nói thật):** D-007 ("hay bị căng thẳng") nay hiện 2 khóa quản lý thời gian/năng suất, AI nói rõ chưa có khóa chuyên về căng thẳng — là kết quả "gần nghĩa" nêu đúng sự thật, đáp án chốt trước coi là rỗng. **D-011 ("tiếng Anh nâng cao") là lỗi thật:** AI lọc trình độ Nâng cao rồi hiện "Advanced Photoshop Concepts" và "Advanced Data Analysis with Excel and Power BI", trong khi chữ trả lời nói chưa có khóa tiếng Anh nâng cao. D-006 ("trang web bán hàng") dao động 2, 1, 6 khóa giữa các lần. Cờ "nói không có nhưng vẫn hiện khóa" tăng từ 2/60 lên 5/60 (D-007 ×2, D-011 ×3).
- Chưa sửa D-011: cần kiểm riêng khi AI chọn bộ lọc trình độ, tránh chỉnh theo đúng bộ test.
- Dữ liệu nguyên văn: `discovery/raw.jsonl`; bảng: `bang_du_lieu/`; phiếu chấm: `phieu_cham/`; chi phí chạy lại ≈ 2.700đ.
