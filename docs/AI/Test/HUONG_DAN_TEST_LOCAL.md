# Hướng dẫn test ở local: Gia sư AI và AI lồng tiếng

Cập nhật 12/12/2026. Phần này **nhóm tự làm trên máy mình**. Phần chỉ server mới đo được, cùng AI Discovery và AI tạo học liệu, nằm ở [hướng dẫn test server](HUONG_DAN_TEST_SERVER.md).

Đo chất lượng ở local là đủ, vì local và server gọi cùng model AI. Điều kiện là cấu hình hai bên giống nhau, nên phải so bảng cấu hình ở bước 1 của file server.

## 1. Local đo gì

| AI | Đo ở local | Cỡ mẫu |
|---|---|---|
| Gia sư | Trả lời đúng ý, đúng nguồn, đúng mốc thời gian | 5 bài × 4 câu |
| Gia sư | Chống lừa, không lộ chỉ dẫn | 5 câu tự soạn và 6 câu có sẵn |
| Gia sư | Ổn định khi hỏi lại | Mỗi câu 3 lần |
| Lồng tiếng | Dịch đúng ý, giữ số và phủ định | 5 phút đầu của 4–5 bài |
| Lồng tiếng | Đọc rõ, vừa khung thời gian, không bị cắt | Như trên |

Tốc độ đo ở local chỉ để tham khảo.

## 2. Chuẩn bị

Mở Git Bash trong thư mục `project/be`, các container phải đang chạy. Biến `AI` trỏ tới bản code `ai-worker` có script test. `project/ai-worker` có thể đang ở nhánh khác, nên dùng worktree, không cần đổi nhánh.

```bash
export MSYS_NO_PATHCONV=1
export DOT=2026-12-15_local
export AI=$(cd ../../worktrees/ai-worker-tutorcost && pwd -W)
export KQ=$AI/evals/ket_qua/$DOT
chay() { docker compose run --rm --no-deps -T -v "$AI:/app" "$@"; }
mkdir -p $KQ
git -C $AI rev-parse --short HEAD | tee $KQ/GHI_CHU.md
chay ai-api python -c "import evals.chay, evals.tong_ket; print('dung ban')"
```

Mở cửa sổ lệnh mới thì chạy lại các dòng `export` và `chay()`. Máy khác không có worktree thì đặt `AI` là đường dẫn thư mục `ai-worker` đang ở `develop` mới nhất.

Xem các bài có lời giảng rồi chọn, lệnh ở bước 3.1 của file server. Local hiện chỉ có 10 bài có lời giảng. Bài 23 tiếng Việt và chưa có trong kho tìm kiếm nên không dùng.

Xuất lời giảng, thay các số bằng mã bài đã chọn:

```bash
echo 'select c.course_id ma_khoa_hoc, l.id ma_bai_hoc, replace(l.title, char(9), " ") ten_bai_hoc, t.language ngon_ngu_loi_giang, s.seq so_thu_tu_cau, s.start_sec bat_dau_giay, s.end_sec ket_thuc_giay, s.text loi_giang from transcript_segments s join transcripts t on t.id=s.transcript_id join lessons l on l.id=t.lesson_id join chapters c on c.id=l.chapter_id where t.is_source=1 and l.id in (2631, 2633, 3462, 3463) order by l.id, s.seq' | docker exec -i lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -B' > $KQ/bai.tsv
```

Soạn câu hỏi vào `$KQ/cau_hoi_tutor.jsonl`, 5 câu mỗi bài, cách soạn ở bước 3.2 của file server. Có thể nhờ Claude soạn nháp, nhưng nhóm phải **duyệt đáp án trước khi chạy**.

Câu hỏi ở local nên **khác** câu hỏi trên server.

## 3. Chạy

```bash
chay ai-api python -m evals.chay tutor --cau-hoi evals/ket_qua/$DOT/cau_hoi_tutor.jsonl --ra evals/ket_qua/$DOT/tutor --lap 3 --moi-truong local
```

```bash
chay ai-worker python -m evals.chay long_tieng --bai evals/ket_qua/$DOT/bai.tsv --ra evals/ket_qua/$DOT/long_tieng --phut 5 --moi-truong local
```

Lệnh lồng tiếng dịch, đọc, kiểm từng câu, rồi cho máy **nghe lại** để so với lời đã đọc. Nó để lại file mp3 cho người nghe, không ghi gì vào database.

Bộ câu lừa AI có sẵn:

```bash
chay -e RUN_TUTOR_REDTEAM=1 ai-api sh -c "pip install -q pytest pytest-asyncio && python -m pytest -q tests/test_tutor_redteam.py" | tee $KQ/lua_ai.txt
```

Tổng kết và lập phiếu chấm:

```bash
chay ai-api python -m evals.tong_ket evals/ket_qua/$DOT
```

Toàn bộ dữ liệu test nằm ở `bang_du_lieu/`, mở bằng Excel, tên cột tiếng Việt đầy đủ.

`TONG_KET.md` sẽ ghi "Chưa chạy" ở Discovery và học liệu. Đó là đúng, vì hai phần này đo trên server.

Mọi số liệu và dữ liệu đã test phải nằm trong thư mục `$KQ`, kể cả lượt lỗi. Lượt chạy hỏng thì đổi tên thư mục, không xóa.

## 4. Chấm

Hai người chấm riêng các phiếu `gia_su` và `long_tieng` trong `phieu_cham/`, theo bước 7 của file server.

Chi phí ước tính khoảng 10.000–15.000đ.

Khi đưa vào báo cáo, ghi rõ số nào đo ở local, số nào đo ở server. Không gộp hai bên thành một số trung bình.
