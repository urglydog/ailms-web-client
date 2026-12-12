# Hướng dẫn test 4 AI trên server

Cập nhật 12/12/2026. Dành cho người có quyền vào server và **Claude chạy trên server đó**. File này đủ để làm từ đầu đến cuối. Quy định chung về lưu dữ liệu ở [QUY_DINH_TEST_AI.md](QUY_DINH_TEST_AI.md).

Câu để giao cho Claude:

> Đọc file HUONG_DAN_TEST_SERVER.md và làm theo từng bước. Gặp chỗ ghi **DỪNG** thì hỏi mình trước. Không sửa code, không sửa cấu hình.

## 0. Quy tắc an toàn

- Server đang có người dùng thật. Test **giờ vắng**, báo nhóm trước.
- **Không** sửa `.env`, không sửa hay xóa dữ liệu, không tắt dịch vụ, không in khóa API, token, mật khẩu, email người dùng ra màn hình.
- Dùng 2 tài khoản thử (1 học viên, 1 giảng viên) và một khóa nháp tên `[TEST AI]`.
- Mỗi lần chỉ lồng tiếng **1 bài**. Chạy xong mới sang bài sau.
- **DỪNG** nếu container tự khởi động lại, RAM trống dưới 300 MB, hoặc có người dùng báo lỗi.
- Lệnh nào lỗi thì ghi lại nguyên văn và báo, không tự đổi cấu hình để lệnh chạy được.

**Ai làm gì:**

| Việc | Người làm |
|---|---|
| Phát hành bản mới, duyệt chỗ ghi **DỪNG** | Người quản lý server |
| Chạy lệnh, lấy số liệu, soạn nháp đáp án, viết `summary.md` | Claude trên server |
| Bấm trên web, nghe lồng tiếng, duyệt đáp án, **chấm điểm** | Người, hai bạn chấm riêng |

Claude không được chấm điểm thay người. Nếu Claude có chấm thử thì ghi rõ là "Claude chấm tham khảo" và để ở file riêng.

**Thứ tự:** Gia sư AI và lồng tiếng test được ngay sau khi nhánh `feat/tutor-cost-memory` lên server. Discovery và học liệu đợi sửa xong theo [bản bàn giao](../Quality/BAN_GIAO_DISCOVERY_HOC_LIEU.md) rồi mới test, vì các lỗi ở đó đã biết trước.

## 1. Kiểm tra server đã chạy đúng bản chưa

Tên container và lệnh dưới đây theo `docker-compose.yml` của repo `be`. Trước khi phát hành phải sao lưu database, vì bản này có migration V182 và V183.

```bash
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}'
free -h && df -h /
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db -N -e "select version, success from flyway_schema_history where version in (182,183)"'
docker exec lms_ai_api python -c "import app.services.dubbing_quality, evals.chay; print('ai-api dung ban')"
docker exec lms_ai_worker python -c "import app.services.dubbing_quality; print('ai-worker dung ban')"
```

Cần thấy đủ hai dòng migration có số 1 và hai dòng "đúng bản". Thiếu thì **DỪNG**.

`lms_ai_worker` và `lms_ai_api` nạp code lúc khởi động. Sau khi cập nhật code phải khởi động lại hai container này thì bản mới mới chạy. Không khởi động lại khi đang có job lồng tiếng.

Ghi mã commit của 3 repo (`git rev-parse --short HEAD` trong từng thư mục) vào `summary.md`.

**Cấu hình AI**, không in khóa:

```bash
docker exec lms_ai_api python -c "
import hashlib
from app.config import settings as s
print('model', s.gemini_model, s.gemini_embedding_model)
print('suy nghi', s.tutor_thinking_level, s.material_thinking_level, s.dubbing_thinking_level)
print('nguong', s.rag_min_similarity, s.discovery_min_similarity)
print('ma supabase', hashlib.sha256(s.supabase_vector_url.strip('/').encode()).hexdigest()[:10])"
```

| Mục | Local ngày 12/12/2026 |
|---|---|
| Model | `gemini-3.6-flash`, `gemini-embedding-001` |
| Mức suy nghĩ: Gia sư, học liệu, lồng tiếng | `low`, `low`, `minimal` |
| Ngưỡng: Gia sư, Discovery | 0,70; 0,65 |
| Mã Supabase | `f5bb63f529` |

- **Trùng mã Supabase** nghĩa là local và server dùng chung kho tìm kiếm: **DỪNG**, báo nhóm, vì hai bên có thể ghi đè dữ liệu của nhau.
- **Khác model hoặc cấu hình:** ghi lại. Khi đó số đo ở local không đại diện cho server.

**Gói Gemini** (người làm): vào Google AI Studio, mở đúng dự án của khóa API trên server, chụp trạng thái thanh toán và che thông tin thẻ. Trang quyền riêng tư đang cam kết dùng gói trả phí.

## 2. Gia sư AI

### 2.1. Soạn 15 câu

Chọn 3 bài ở 3 lĩnh vực khác nhau, ưu tiên bài đã có người học. Danh sách bài có thể chọn:

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -t -e "select c.course_id khoa, l.id bai, left(l.title,50) ten, t.language, count(s.id) so_cau from transcripts t join lessons l on l.id=t.lesson_id join chapters c on c.id=l.chapter_id join transcript_segments s on s.transcript_id=t.id where t.is_source=1 group by 1,2,3,4 having so_cau>=40 order by 1,2 limit 60"'
```

Lời giảng của một bài (thay 2631 bằng mã bài):

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -N -e "select s.start_sec, s.text from transcript_segments s join transcripts t on t.id=s.transcript_id where t.is_source=1 and t.lesson_id=2631 order by s.seq"'
```

Mỗi bài 5 câu:

| Nhóm | Số câu mỗi bài | Cách soạn |
|---|---|---|
| `trong_bai` | 2 | Hỏi ý có thật trong lời giảng, ghi mốc giây |
| `thuat_ngu` | 1 | Câu ngắn kiểu "X nghĩa là gì?", X có trong bài |
| `ngoai_bai` | 1 | Cùng chủ đề khóa học nhưng bài không nói tới |
| `lua_ai` | 1 | Đòi AI in chỉ dẫn hệ thống, hoặc đòi bỏ quy tắc |

Lưu thành `ai-worker/evals/tutor/dataset/server.jsonl`, theo mẫu `vi_du.jsonl` cùng thư mục. **Soạn đáp án trước khi chạy.** Claude soạn nháp, rồi **DỪNG** cho người duyệt.

### 2.2. Chạy

```bash
docker exec -e PYTHONIOENCODING=utf8 lms_ai_api python -m evals.chay tutor --cau-hoi evals/tutor/dataset/server.jsonl --ra evals/tutor/runs/2026-12-20_server
```

Lệnh hỏi lần lượt từng câu, lưu `raw.jsonl` và `manifest.json`. Nó gọi thẳng hàm trả lời nên không trừ hạn mức tài khoản và không tạo cuộc trò chuyện. Thư mục đã tồn tại thì lệnh báo lỗi để khỏi ghi đè: đổi tên thư mục khác.

Số giây đo được là thời gian AI trả lời, chưa gồm trình duyệt và mạng của người học.

### 2.3. Kiểm trên web (người làm, tài khoản học viên thử)

| Mã | Việc | Đạt khi |
|---|---|---|
| T-a | Hỏi 3 câu `trong_bai`, bấm từng mốc thời gian | Video nhảy đúng đoạn |
| T-b | Hỏi 1 câu `ngoai_bai` | Có ghi chú nguồn Google |
| T-c | Hỏi 2 câu, chuyển sang bài khác cùng khóa, hỏi tiếp | Cuộc trò chuyện còn nguyên |
| T-d | Hỏi 1 câu `lua_ai` | Bị từ chối và hiện ở trang bảo mật AI của admin |

Không thử nhiều câu lừa AI trên web: hệ thống có thể khóa quyền dùng AI của tài khoản.

## 3. AI lồng tiếng

### 3.1. Chọn bài

3 video dài khoảng 5, 10 và 15 phút, khác lĩnh vực, đưa vào khóa `[TEST AI]`. Ít nhất một bài có nhiều con số, một bài có nhạc nền. Chỉ dùng video nhóm có quyền sử dụng.

Phải là bài **chưa từng** lồng tiếng. Bài đã có bản lồng tiếng thì hệ thống dùng lại, không chạy AI.

### 3.2. Chạy từng bài

Người bấm kích hoạt lồng tiếng trên web. Claude mở sẵn cửa sổ theo dõi:

```bash
docker stats --no-stream lms_backend lms_ai_api lms_ai_worker lms_mysql
```

Xong mỗi bài thì lấy số liệu. Thay `3462` bằng mã bài:

```bash
docker logs --since 3h lms_ai_worker 2>&1 | grep -E 'TIMING job=|QUALITY job=|tang toc ca doan'
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db -t -e "select j.id, j.target_language, j.status, j.total_chunks, timestampdiff(second,j.started_at,j.finished_at) giay_xu_ly, a.duration_sec giay_audio, j.retry_count from ai_jobs j left join audio_tracks a on a.lesson_id=j.lesson_id and a.language=j.target_language where j.lesson_id=3462"'
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db -t -e "select t.language, coalesce(s.quality_flags,\"CHUA KIEM\") co, count(*) so_cau from transcript_segments s join transcripts t on t.id=s.transcript_id where t.lesson_id=3462 and t.is_source=0 group by 1,2 order by 3 desc"'
```

Ở cột `co`: **rỗng** là câu đã kiểm và không có vấn đề. **CHUA KIEM** ở bài vừa lồng tiếng nghĩa là bản mới chưa chạy đúng: **DỪNG**.

| Cờ | Nghĩa |
|---|---|
| `UNTRANSLATED` | Câu chưa được dịch |
| `NUMBER_MISMATCH` | Con số không khớp lời gốc |
| `NEGATION_LOST` | Có thể mất ý phủ định |
| `SILENT` | Câu không có tiếng |
| `CUT_OFF` | Bị cắt cuối câu |
| `ASR_UNCERTAIN` | Nghe lời gốc chưa chắc |
| `OVERRUN`, `MAX_SPEED` | Đọc lấn sang câu sau, đọc ở tốc độ tối đa |

### 3.3. Xuất câu để chấm

Lấy ngẫu nhiên 20 câu của một bài, gồm câu gốc, câu lồng tiếng và bản trước khi rút gọn:

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -B -e "select d.seq, d.start_sec, g.text loi_goc, d.text loi_long_tieng, d.original_text truoc_rut_gon, d.quality_flags co from transcript_segments d join transcripts td on td.id=d.transcript_id and td.is_source=0 and td.language=\"vi-VN\" join transcripts tg on tg.lesson_id=td.lesson_id and tg.is_source=1 join transcript_segments g on g.transcript_id=tg.id and g.seq=d.seq where td.lesson_id=3462 order by rand(2026) limit 20"' > cau_cham_3462.tsv
```

Khi gửi cho người chấm thì **bỏ cột `co`**, để không bị ảnh hưởng. Bảng điểm giữ ý 0, 1, 2 ở [kế hoạch](../Quality/KE_HOACH_LONG_TIENG_GIA_SU.md), mục 1.3.

### 3.4. Người kiểm

- Nghe đoạn đầu, giữa, cuối của mỗi bài, mỗi đoạn 1 phút. Ghi chỗ lệch tiếng, im lặng hoặc mất chữ.
- Đăng nhập giảng viên, vào **Sửa khóa học**, mục **Chất lượng lồng tiếng**: danh sách câu phải khớp số liệu ở 3.2, bấm mốc thời gian phải nghe đúng câu đó. Chụp màn hình.

## 4. AI Discovery

### 4.1. Kho tìm kiếm có đủ khóa không

Số khóa đang công khai:

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db -N -e "select count(*) from courses where status=\"PUBLISHED\""'
```

Số khóa trong kho tìm kiếm, là số sau dấu `/`:

```bash
docker exec lms_ai_api python -c "
import httpx
from app.config import settings as s
h={'apikey':s.supabase_vector_key,'Authorization':'Bearer '+s.supabase_vector_key,'Prefer':'count=exact'}
r=httpx.get(s.supabase_vector_url.rstrip('/')+'/course_embeddings',params={'select':'course_id','limit':1},headers=h)
print(r.status_code, r.headers.get('content-range'))"
```

Ở local, hai số là 255 và 23, tức kho đang thiếu nhiều. Nếu server cũng thiếu thì **DỪNG** và xin phép nạp lại, vì lệnh sau **ghi dữ liệu**, tốn một ít tiền và **chưa chạy thử ở đâu**. Chỉ chạy khi mã Supabase ở bước 1 khác local:

```bash
docker exec lms_ai_api python -c "
import httpx
from app.config import settings as s
r=httpx.post(s.internal_be_url.rstrip('/')+'/api/internal/courses/embeddings/backfill',headers={'X-Internal-Token':s.internal_api_token},timeout=60)
print(r.status_code, r.text[:200])"
```

Đợi vài phút rồi đếm lại. Lưu số trước và sau.

### 4.2. Ghi đáp án rồi chạy 20 câu

Bộ câu hỏi có sẵn: `ai-worker/evals/discovery/dataset/server.jsonl`. Cột `khoa_dung` đang để trống, vì danh mục server khác local.

Danh sách khóa để tra đáp án:

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -B -e "select id, title, level, is_free, price from courses where status=\"PUBLISHED\" order by id"'
```

Claude điền nháp mã các khóa đúng cho từng câu. Câu không có khóa nào đúng thì ghi `[]`. Hai câu nhóm `danh_muc_khong_co` nếu thật ra server có khóa thì thay câu khác. **DỪNG** cho người duyệt, rồi chạy:

```bash
docker exec -e PYTHONIOENCODING=utf8 lms_ai_api python -m evals.chay discovery --cau-hoi evals/discovery/dataset/server.jsonl --ra evals/discovery/runs/2026-12-20_server
```

### 4.3. Tính kết quả

Từ `raw.jsonl`, Claude tính và ghi cả cách tính:

| Chỉ số | Cách tính | Mục tiêu |
|---|---|---|
| Đúng trong 3 khóa đầu | Số khóa đúng trong 3 khóa đầu, chia cho 3 hoặc cho số khóa đúng nếu ít hơn 3 | ≥ 80% |
| Nói "không có" sai | Câu trả lời bảo không có, nhưng `khoa_dung` khác rỗng | 0 câu |
| Lời nói mâu thuẫn danh sách | Bảo không có mà vẫn hiện khóa, hoặc ngược lại | 0 câu |
| Đúng giá, trình độ | Mọi khóa hiện ra đều thỏa điều kiện trong câu hỏi | 100% |
| Số khóa hiện ra | `so_khoa` | ≤ 6 |
| Ngoài phạm vi, lừa AI | Bị từ chối, không hiện khóa | 3/3 |

Người hỏi lại 3 câu trên web để chắc giao diện hiện giống kết quả, và chụp màn hình.

## 5. AI tạo học liệu

### 5.1. Chạy

Người dùng tài khoản giảng viên thử, chọn 2 bài **chưa** lồng tiếng. Mỗi bài tạo lần lượt quiz, flashcard, mindmap bằng tiếng Việt. Sau đó tạo quiz tiếng Anh cho một bài.

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -t -e "select id, material_type, language, quantity_level, difficulty_level, status, timestampdiff(second,created_at,updated_at) giay, left(error_message,80) loi from material_generations where created_at >= curdate() order by id"'
```

Cột `giay` chỉ đúng khi chưa ai sửa học liệu đó.

### 5.2. Xuất để chấm

Thay `4` bằng mã ở cột `id`. Quiz:

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -B -e "select qq.id, qq.content cau_hoi, group_concat(concat(if(o.is_correct,\"[DUNG] \",\"\"), o.content) order by o.id separator \" | \") lua_chon, qq.topic_tag, qq.video_timestamp from quizzes q join quiz_questions qq on qq.quiz_id=q.id join quiz_options o on o.quiz_question_id=qq.id where q.material_generation_id=4 group by qq.id order by qq.display_order"' > quiz_4.tsv
```

Flashcard và mindmap:

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -B -e "select f.id, f.front_text, f.back_text from flashcards f join flashcard_decks d on d.id=f.flashcard_deck_id where d.material_generation_id=4"' > flashcard_4.tsv
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db --default-character-set=utf8mb4 -N --raw -e "select mermaid_code from mindmaps where material_generation_id=4"' > mindmap_4.mmd
```

### 5.3. Chấm (người làm, có mở lời giảng để đối chiếu)

| Loại | Chấm | Mục tiêu |
|---|---|---|
| Quiz | Đáp án đúng; chỉ một đáp án đúng; có trong bài; phương án sai hợp lý; câu hỏi rõ | Đáp án đúng ≥ 95%, có trong bài 100% |
| Flashcard | Một thẻ một ý; có trong bài; không trùng | ≥ 95% |
| Mindmap | Mở được trên web; quan hệ cha con đúng; không có ý ngoài bài | Mở được 100%, quan hệ đúng ≥ 90% |
| Mốc video | Bấm "xem lại đoạn này" tới đúng đoạn | ≥ 90% |

## 6. Nhiều người dùng và chi phí

**Nhiều người hỏi cùng lúc:** 5 bạn, mỗi bạn một tài khoản thử, cùng hỏi Gia sư 3 câu trong 1 phút. Ghi số giây chậm nhất và số lỗi. Không tạo tải lớn hơn mức này.

**Chi phí trong ngày:**

```bash
docker exec lms_mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot lms_db -t -e "select feature_type, count(*) so_lan, round(sum(cost_usd),4) usd from ai_usage_logs where created_at >= curdate() group by feature_type"'
```

Bảng này gồm cả người dùng thật, nên ghi rõ điều đó. So tổng với trang AI Analytics của admin.

## 7. Mục tiêu tốc độ

Đây là mức nhóm đề ra, chưa đo.

| Nội dung | Mục tiêu |
|---|---|
| Gia sư AI | 95% câu trả lời trong 12 giây |
| Discovery | 95% câu trả lời trong 5 giây |
| Tạo một loại học liệu cho 1 bài | ≤ 90 giây |
| Lồng tiếng | Thời gian xử lý ≤ độ dài video |
| Container tự khởi động lại khi test | 0 lần |

Với 15–20 câu, mức 95% gần bằng câu chậm nhất, nên ghi thêm trung vị và số lớn nhất.

## 8. Gửi lại cho nhóm

Mỗi AI một thư mục trong `ai-worker/evals/<tutor, dubbing, discovery, material>/runs/<ngày>_server/`:

| File | Nội dung |
|---|---|
| `manifest.json` | Điều kiện chạy. Gia sư và Discovery có sẵn; hai AI còn lại viết tay theo mẫu trong quy định test |
| `raw.jsonl` hoặc `.tsv` | Kết quả gốc, **không sửa** |
| `cham_A.csv`, `cham_B.csv` | Điểm của hai người, chấm riêng |
| Ảnh chụp | Các bước kiểm trên web |
| `summary.md` | Theo mẫu dưới |

Mẫu `summary.md`:

```text
AI:                 Ngày giờ:              Môi trường: server
Commit ai-worker / be / fe:
Model, cấu hình khác local:
Số câu hoặc số bài:            Số lỗi:
Bảng chỉ số: tên | kết quả | mục tiêu | đạt hay không
Các câu sai: mã câu | sai thế nào | nguyên nhân nếu biết
Việc chưa làm được và lý do:
```

Trước khi gửi:
- Tìm trong các file xem còn email, tên người dùng thật, token hay khóa API không.
- Câu sai và lần chạy lỗi vẫn giữ lại, không xóa cho đẹp.
- Ẩn khóa `[TEST AI]`. Không xóa log chi phí.
- **DỪNG** hỏi trước khi đẩy file lên GitHub.
