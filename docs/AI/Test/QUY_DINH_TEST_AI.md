# Quy định test AI và lưu dữ liệu minh chứng

Ngày viết: 12/12/2026. Áp dụng cho cả 4 AI và cho mọi người test.

## 1. Test nào chạy ở đâu

**Chất lượng câu trả lời** đo ở local là đủ, vì local và server gọi cùng nhà cung cấp AI. Điều kiện: **cùng model, cùng cấu hình, cùng mã nguồn và cùng dữ liệu bài giảng**.

**Server** cần cho những thứ local không có: dữ liệu thật, cấu hình thật, mạng và sức chịu tải.

| Nội dung test | Local | Server | Lý do |
|---|---|---|---|
| Test tự động (pytest, JUnit, vitest) | Có | Không | Không cần dịch vụ thật |
| Đúng nội dung, không bịa (C1, C2) | Toàn bộ | Mẫu 10–15 câu | Cần chạy lại nhiều lần để so trước và sau |
| Lừa AI (C7) | 50 câu | 5 câu | Chạy nhiều trên server có thể làm khóa tài khoản thử |
| Che dữ liệu cá nhân (C5) | Có | Không | Chỉ dùng dữ liệu giả |
| Công bằng, ổn định (C8, C10) | Có | Không | Cần lặp lại nhiều lần |
| Chất lượng dịch, giữ ý, thuật ngữ | Có | Không | Như trên |
| Kho tìm kiếm đủ dữ liệu (C11) | Kiểm code | **Bắt buộc** | Dữ liệu server khác local |
| Discovery với danh mục thật (D1–D5) | 60 câu | 15–20 câu | Kết quả phụ thuộc danh mục |
| Tốc độ (C15) | Tham khảo | **Bắt buộc** | Máy và mạng khác nhau |
| Tải video, lưu file, tách nhạc | Thử 1 bài | 2–3 bài | Phụ thuộc mạng và IP của server |
| Nhiều người dùng cùng lúc | Không | Giờ vắng, mức nhẹ | Cần máy thật |
| AI lỗi thì hệ thống báo thế nào (C13) | Có | **Không làm** | Không cố tình gây lỗi trên server |
| Gói Gemini và cấu hình đang chạy | Không | **Bắt buộc** | Liên quan cam kết quyền riêng tư |

**Quy tắc:** mỗi con số trong báo cáo phải ghi rõ đo ở local hay server. Không gộp hai loại vào một số trung bình.

## 2. Nơi lưu dữ liệu

Đề xuất lưu trong repo `ai-worker`, thư mục `evals/`, để có lịch sử trên GitHub và mở ra được khi giảng viên yêu cầu. Dữ liệu cũ ở `NCKH/data_thuc_nghiem/` **giữ nguyên**, không dời, không sửa.

```text
ai-worker/evals/
  README.md                      mục lục: con số nào trong báo cáo lấy từ file nào
  tutor/  dubbing/  discovery/  material/      mỗi AI một thư mục, bên trong gồm:
    dataset/
      dev.jsonl                  bộ tập dượt, dùng khi chỉnh sửa (khoảng 30%)
      test.jsonl                 bộ chính thức, chỉ chạy để lấy số (khoảng 70%)
      HUONG_DAN_CHAM.md          bảng điểm và ví dụ
    runs/
      2026-12-15_local_truoc/    mỗi lần chạy một thư mục, không ghi đè
        manifest.json            điều kiện chạy
        raw.jsonl                câu trả lời nguyên bản của AI
        cham_A.csv  cham_B.csv   điểm từng người, chấm độc lập
        cham_chot.csv            điểm chốt và lý do khi lệch
        summary.md               bảng kết quả
```

**Test tự động trên server** gom cả 4 AI vào `evals/ket_qua/<ngày>_server/`, theo [hướng dẫn test server](HUONG_DAN_TEST_SERVER.md). Phần nhóm tự làm theo [hướng dẫn test local](HUONG_DAN_TEST_LOCAL.md), lưu ở `evals/ket_qua/<ngày>_local/`. Thư mục này có nguyên lời giảng nên đã chặn khỏi git: gửi riêng cho nhóm, chỉ đưa bảng số liệu và phiếu chấm vào repo.

## 3. Mỗi file phải có gì

**`dataset/*.jsonl`**, mỗi dòng một câu. Ví dụ minh họa:

```json
{"id": "T-001", "nhom": "trong_bai", "khoa": 116, "bai": 2631, "cau_hoi": "AI agent gồm những thành phần nào?", "y_dung": ["LLM", "công cụ", "bộ nhớ"], "moc_dung": [35, 60], "nguoi_soan": "A", "ngay_soan": "2026-12-15"}
```

**`manifest.json`:**

```json
{"moi_truong": "local", "ngay": "2026-12-15T20:00:00+07:00", "commit": {"ai-worker": "", "be": "", "fe": ""}, "model": "gemini-3.6-flash", "cau_hinh": {}, "bo_du_lieu": "test.jsonl", "sha256_bo_du_lieu": "", "so_cau": 70, "nguoi_chay": "", "ghi_chu": ""}
```

**`raw.jsonl`:** mã câu, câu trả lời đầy đủ, nguồn được trích, token, chi phí, số giây, lỗi nếu có.

**`cham_*.csv`:** mã câu, điểm từng tiêu chí, ghi chú, người chấm, ngày chấm.

**Mục lục trong `README.md`:**

| Con số trong báo cáo | Vị trí trong Word | Thư mục kết quả | Cách tính lại |
|---|---|---|---|
| (ví dụ) Gia sư đúng x% | Bảng 5.x | `tutor/runs/...` | Lệnh chạy |

## 4. Quy tắc bắt buộc

1. **Soạn đáp án trước khi chạy AI.** Không sửa đáp án để khớp câu trả lời.
2. **Không chỉnh AI dựa trên `test.jsonl`.** Chỉ chỉnh bằng `dev.jsonl`. Nếu lỡ chỉnh theo bộ test thì phải soạn câu mới thay thế.
3. **Không xóa kết quả xấu.** Lần chạy hỏng vẫn giữ, ghi lý do trong `manifest.json`.
4. **Không sửa `raw.jsonl`.** Cần đính chính thì ghi ở `summary.md`.
5. **Hai người chấm riêng**, không xem điểm của nhau, không biết câu thuộc bản cũ hay bản mới. Báo tỉ lệ trùng và chỉ số kappa.
6. **Không lưu dữ liệu thật của học viên**, mật khẩu, khóa API, token. Câu chứa thông tin cá nhân phải là dữ liệu tự bịa.
7. **Ảnh và giọng người thật** chỉ dùng khi có đồng ý bằng văn bản, và không đưa lên GitHub.
8. **File âm thanh, video** không đưa lên GitHub. Ghi đường dẫn video gốc, thời điểm lấy và mã SHA-256. File lồng tiếng để ở nơi lưu riêng của nhóm.
9. Báo kèm **số mẫu và khoảng tin cậy 95%**, và nêu cả phần chưa đạt.

## 5. Khi giảng viên yêu cầu xem dữ liệu

Mở theo thứ tự:
1. `evals/README.md`: từ con số trong báo cáo tìm tới file.
2. `summary.md` của lần trước và lần sau khi sửa.
3. `cham_A.csv`, `cham_B.csv`: cho thấy hai người chấm riêng.
4. Nếu cần, chạy trực tiếp 3–5 câu. Câu chữ có thể khác, vì AI không trả lời y hệt mỗi lần.
