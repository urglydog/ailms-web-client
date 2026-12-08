/* ───────────── Công cụ vẽ ───────────── */
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; }
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const COLORS = { http: 'var(--http)', redis: 'var(--redis)', ws: 'var(--ws)', ai: 'var(--ai)', bad: 'var(--bad)', plain: 'var(--muted)' };
function anchor(a, b) {
  const ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2, dx = bx - ax, dy = by - ay;
  const sx = dx ? (a.w / 2) / Math.abs(dx) : Infinity, sy = dy ? (a.h / 2) / Math.abs(dy) : Infinity, s = Math.min(sx, sy);
  return [ax + dx * s, ay + dy * s];
}

/* ───────────── Bộ máy "từng bước" dùng chung ───────────── */
function Flow(root, cfg) {
  root.innerHTML = '<div class="ctl"></div><div class="stage"><svg viewBox="0 0 ' + cfg.w + ' ' + cfg.h + '"></svg></div><div class="narr"></div>';
  const ctl = root.querySelector('.ctl'), svg = root.querySelector('svg'), narr = root.querySelector('.narr');
  const keys = Object.keys(cfg.scenarios);
  let scen = keys[0], idx = 0, timer = null, raf = null;
  const nodeById = {}; cfg.nodes.forEach(n => nodeById[n.id] = n);
  const steps = () => cfg.scenarios[scen].steps;

  let sel = null;
  if (keys.length > 1) {
    sel = document.createElement('select');
    keys.forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = cfg.scenarios[k].label; sel.appendChild(o); });
    sel.onchange = () => { scen = sel.value; idx = 0; stop(); render(); };
    ctl.appendChild(sel);
  }
  const mk = (txt, fn, cls) => { const b = document.createElement('button'); b.textContent = txt; b.onclick = fn; if (cls) b.className = cls; ctl.appendChild(b); return b; };
  mk('⏮ Về đầu', () => { stop(); idx = 0; render(); });
  mk('◀ Lùi', () => { stop(); if (idx > 0) idx--; render(); });
  mk('Bước tiếp ▶', () => { stop(); next(); }, 'primary');
  const playBtn = mk('⏯ Tự chạy', () => { if (timer) stop(); else { if (idx >= steps().length - 1) idx = 0; render(); timer = setInterval(() => { if (idx >= steps().length - 1) stop(); else next(); }, 3600); playBtn.textContent = '⏸ Dừng'; } });
  const cnt = document.createElement('span'); cnt.className = 'count'; ctl.appendChild(cnt);
  function stop() { if (timer) { clearInterval(timer); timer = null; } playBtn.textContent = '⏯ Tự chạy'; }
  function next() { if (idx < steps().length - 1) idx++; render(); }

  function render() {
    if (raf) cancelAnimationFrame(raf);
    svg.innerHTML = '';
    const S = steps(), s = S[idx];
    const gE = el('g', {}, svg), gN = el('g', {}, svg), gP = el('g', {}, svg);
    const badges = {};
    for (let k = 0; k <= idx; k++) Object.assign(badges, S[k].set || {});
    const active = new Set([s.from, s.to]);

    S.forEach((st, k) => {
      if (k > idx || st.from === st.to) return;
      const a = nodeById[st.from], b = nodeById[st.to];
      let p1 = anchor(a, b), p2 = anchor(b, a);
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy) || 1, off = st.off || 0;
      const ox = -dy / L * off, oy = dx / L * off;
      p1 = [p1[0] + ox, p1[1] + oy]; p2 = [p2[0] + ox, p2[1] + oy];
      const cur = k === idx, col = COLORS[st.color] || COLORS.plain;
      el('line', { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], stroke: col, 'stroke-width': cur ? 2.6 : 1.4, opacity: cur ? 1 : 0.28, 'stroke-dasharray': cur ? '7 5' : '' }, gE);
      const ux = dx / L, uy = dy / L;
      el('polygon', { points: [[p2[0], p2[1]], [p2[0] - ux * 11 - uy * 5, p2[1] - uy * 11 + ux * 5], [p2[0] - ux * 11 + uy * 5, p2[1] - uy * 11 - ux * 5]].map(q => q.join(',')).join(' '), fill: col, opacity: cur ? 1 : 0.28 }, gE);
      if (cur) {
        const t = el('text', { x: (p1[0] + p2[0]) / 2, y: (p1[1] + p2[1]) / 2 - 7, 'text-anchor': 'middle', class: 'e-label', fill: col }, gE);
        t.textContent = st.label;
        st._p = [p1, p2];
      }
    });

    cfg.nodes.forEach(n => {
      const on = active.has(n.id), col = COLORS[n.color] || COLORS.plain;
      el('rect', { x: n.x, y: n.y, width: n.w, height: n.h, rx: 10, class: 'n-rect', stroke: col, 'stroke-width': on ? 3 : 1.6, fill: on ? 'color-mix(in srgb, ' + col + ' 9%, var(--panel))' : 'var(--panel)' }, gN);
      if (s.from === s.to && s.from === n.id) el('rect', { x: n.x - 3, y: n.y - 3, width: n.w + 6, height: n.h + 6, rx: 12, class: 'pulse', stroke: COLORS[s.color] || col }, gN);
      let ty = n.y + 22;
      const t = el('text', { x: n.x + n.w / 2, y: ty, 'text-anchor': 'middle', class: 'n-title' }, gN); t.textContent = n.title;
      (n.sub || '').split('\n').forEach((line, i) => { const u = el('text', { x: n.x + n.w / 2, y: ty + 16 + i * 14, 'text-anchor': 'middle', class: 'n-sub' }, gN); u.textContent = line; });
      const b = badges[n.id];
      if (b) {
        const bw = Math.min(n.w - 12, b.length * 6.3 + 16), by = n.y + n.h - 26;
        el('rect', { x: n.x + (n.w - bw) / 2, y: by, width: bw, height: 20, rx: 10, class: 'n-badge-r' }, gN);
        const bt = el('text', { x: n.x + n.w / 2, y: by + 14, 'text-anchor': 'middle', class: 'n-badge-t' }, gN); bt.textContent = b;
      }
    });

    if (s._p) {
      const [p1, p2] = s._p, col = COLORS[s.color] || COLORS.plain;
      const dot = el('circle', { r: 8, fill: col, stroke: 'var(--panel)', 'stroke-width': 2 }, gP);
      const t0 = performance.now(), D = 1100;
      const tick = now => { const u = Math.min(1, (now - t0) / D), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        dot.setAttribute('cx', p1[0] + (p2[0] - p1[0]) * e); dot.setAttribute('cy', p1[1] + (p2[1] - p1[1]) * e);
        if (u < 1) raf = requestAnimationFrame(tick); else raf = null; };
      raf = requestAnimationFrame(tick);
    }
    cnt.textContent = 'Bước ' + (idx + 1) + ' / ' + S.length;
    narr.innerHTML = '<span class="tag" style="background:' + (COLORS[s.color] || COLORS.plain) + '">' + esc(s.tag || '') + '</span><h3>' + s.title + '</h3><p>' + s.desc + '</p>'
      + (s.code ? '<pre>' + esc(s.code) + '</pre>' : '') + (s.note ? '<div class="note ' + (s.noteKind || '') + '">' + s.note + '</div>' : '');
  }
  render();
}

/* ───────────── Cấu hình 1: luồng lồng tiếng ───────────── */
const nodesA = [
  { id: 'br', x: 10, y: 180, w: 150, h: 100, title: 'Trình duyệt', sub: 'Next.js', color: 'http' },
  { id: 'be', x: 250, y: 180, w: 160, h: 100, title: 'Spring Boot', sub: 'Core Web Service', color: 'http' },
  { id: 'db', x: 250, y: 370, w: 160, h: 90, title: 'MySQL', sub: 'bảng ai_jobs', color: 'plain' },
  { id: 'rq', x: 500, y: 30, w: 220, h: 110, title: 'Redis List', sub: 'lms:dubbing:jobs\n(hàng đợi việc)', color: 'redis' },
  { id: 'rp', x: 500, y: 340, w: 220, h: 110, title: 'Redis Pub/Sub', sub: 'kênh báo tiến độ\n(loa phát thanh)', color: 'redis' },
  { id: 'co', x: 780, y: 30, w: 200, h: 110, title: 'FastAPI consumer', sub: 'vòng lặp BRPOP\n(chờ, có việc thì lấy)', color: 'ai' },
  { id: 'ce', x: 780, y: 190, w: 200, h: 130, title: 'Celery worker', sub: 'FFmpeg · Groq · Gemini\nAzure TTS', color: 'ai' }
];
const commonStart = [
  { from: 'br', to: 'be', color: 'http', tag: 'HTTP', label: 'POST yêu cầu lồng tiếng', title: '1. Học viên bấm "Lồng tiếng AI"',
    desc: 'Trình duyệt gửi một request HTTP bình thường tới Spring Boot. Spring Boot kiểm tra quyền, hạn mức lồng tiếng và chống tạo trùng job cho cùng bài và ngôn ngữ.' },
  { from: 'be', to: 'db', color: 'plain', tag: 'MySQL', label: 'INSERT ai_jobs (PENDING)', title: '2. Ghi lại công việc vào MySQL',
    desc: 'Mỗi lượt lồng tiếng là một bản ghi <code>AiJob</code> với trạng thái <code>PENDING</code>. Đây là "sổ sách": dù Redis hay worker có chuyện gì, trạng thái thật vẫn nằm ở MySQL.',
    set: { db: 'job #47 · PENDING' } },
  { from: 'be', to: 'rq', color: 'redis', tag: 'Redis List', label: 'LPUSH job (JSON)', title: '3. Bỏ việc vào hàng đợi Redis',
    desc: 'Spring Boot chỉ đẩy một dòng JSON nhỏ (jobId, lessonId, videoUrl, ngôn ngữ đích) vào đầu hàng đợi rồi thôi. Nó không chờ ai làm.',
    code: 'redisTemplate.opsForList().leftPush(queueKey, toJson(job, lesson, ...))   // DubbingRequestService', set: { rq: '▮ 1 việc đang chờ' } },
  { from: 'be', to: 'br', off: 16, color: 'http', tag: 'HTTP', label: 'Đã nhận, đang xử lý', title: '4. Trả lời người dùng NGAY',
    desc: 'Spring Boot trả lời trình duyệt trong vài chục mili giây: "đã nhận". Trình duyệt không bị treo chờ vài phút. Đây là lợi ích lớn nhất của kiến trúc hướng sự kiện.',
    set: { br: 'Hiện "Đang lồng tiếng…"' } },
  { from: 'rq', to: 'co', color: 'redis', tag: 'Redis List', label: 'BRPOP (lấy việc ra)', title: '5. Worker lấy việc ra khỏi hàng',
    desc: 'Bên AI Worker có một vòng lặp nền chạy <code>BRPOP</code>. Chữ B là <i>blocking</i>: hàng rỗng thì nó ngủ chờ (tối đa 5 giây mỗi vòng), không hỏi dồn dập. Có việc thì lấy ra khỏi hàng.',
    code: 'job = await redis_client.brpop_job(timeout_sec=5)   # ai-worker/app/main.py', set: { rq: 'hàng trống', co: 'đã nhận job #47' } },
  { from: 'co', to: 'ce', color: 'ai', tag: 'Celery', label: 'run_pipeline.delay(...)', title: '6. Giao cho Celery chạy việc nặng',
    desc: 'Consumer chỉ làm người điều phối: giao sang Celery bằng <code>.delay(...)</code>. Celery chạy nền, thử lại khi lỗi, và mỗi worker chỉ nhận thêm việc khi xong việc hiện tại (<code>worker_prefetch_multiplier=1</code>).',
    set: { ce: 'nhận task' } }
];
const stepsOK = commonStart.concat([
  { from: 'ce', to: 'ce', color: 'ai', tag: 'Xử lý nặng', title: '7. Xử lý chunk 1 (10 phút đầu)',
    desc: 'Pipeline cho từng đoạn 10 phút: cắt bằng FFmpeg, nhận dạng giọng nói (Groq Whisper), dịch theo ngữ cảnh (Gemini), đọc bằng Azure TTS, đo file để tính hệ số R, tăng tốc bằng FFmpeg nếu cần, rồi ghép thành file MP3. Mỗi công đoạn tự thử lại tối đa 3 lần (chờ 2, 4, 8 giây).',
    set: { ce: 'Chunk 1: cắt→ASR→dịch→TTS' } },
  { from: 'ce', to: 'rp', color: 'redis', tag: 'Redis Pub/Sub', label: 'PUBLISH tiến độ chunk 1', title: '8. Báo tiến độ lên kênh phát thanh',
    desc: 'Xong chunk 1, worker không gọi thẳng Spring Boot mà phát một tin lên kênh Redis Pub/Sub. Pub/Sub khác List: ai đang nghe thì nhận, không lưu lại, vì tin tiến độ chỉ có giá trị ngay lúc đó.',
    code: 'await redis_client.publish_progress(job_id, lesson_id, ...)   # ai-worker', set: { rp: 'chunk 1 · 100%', ce: 'Chunk 1 xong' } },
  { from: 'rp', to: 'be', color: 'redis', tag: 'Redis Pub/Sub', label: 'Spring Boot đang lắng nghe', title: '9. Spring Boot nghe được tin tiến độ',
    desc: '<code>DubbingProgressSubscriber</code> bên Spring Boot đăng ký nghe kênh này nên nhận ngay tin vừa phát.' },
  { from: 'be', to: 'br', off: 16, color: 'ws', tag: 'WebSocket (STOMP)', label: '/topic/dubbing/{lessonId}', title: '10. Đẩy tin xuống trình duyệt qua WebSocket',
    desc: 'Spring Boot gửi tin vào kênh STOMP của bài học. Trình duyệt đã đăng ký kênh đó từ trước nên nhận ngay, không cần F5, và bật "Chunk 1 phát được".',
    code: 'messagingTemplate.convertAndSend("/topic/dubbing/" + lessonId, payload)   // DubbingProgressSubscriber', set: { br: '▶ Chunk 1 phát được!' } },
  { from: 'ce', to: 'ce', color: 'ai', tag: 'Lặp lại', title: '11. Cứ thế cho chunk 2, 3, … (Layered Chunking)',
    desc: 'Trong lúc học viên xem chunk 1, worker tiếp tục làm chunk 2, 3 phía sau. Mỗi chunk xong lại lặp bước 8 đến 10. Nhờ vậy không phải chờ cả bài mới xem được.',
    set: { ce: 'Chunk 2, 3, … đang chạy' } }
]);
const stepsCrash = commonStart.concat([
  { from: 'ce', to: 'ce', color: 'ai', tag: 'Xử lý nặng', title: '7. Đang xử lý chunk 2…',
    desc: 'Giả sử chunk 1 đã xong và gửi về trình duyệt. Worker đang làm chunk 2 thì…', set: { ce: 'Chunk 2 đang chạy', rp: 'chunk 1 · 100%' } },
  { from: 'ce', to: 'ce', color: 'bad', tag: 'Sự cố', title: '8. Worker bị sập giữa chừng',
    desc: 'Máy hết RAM hoặc container bị khởi động lại. Điểm mấu chốt: Celery chạy với <code>task_acks_late=True</code>, nghĩa là chỉ báo "đã xong" cho broker <b>sau khi chạy xong</b>. Task chưa được xác nhận nên broker vẫn còn giữ nó.',
    code: 'task_acks_late=True, worker_prefetch_multiplier=1   # ai-worker/app/celery_app.py', set: { ce: '✖ worker sập' } },
  { from: 'db', to: 'db', color: 'plain', tag: 'MySQL', title: '9. Trạng thái thật vẫn nằm ở MySQL',
    desc: 'Bản ghi <code>AiJob</code> vẫn là <code>PROCESSING</code> với <code>done_chunks = 1</code>. Chunk 1 đã xong nên vẫn dùng được, không mất công làm lại từ đầu.', set: { db: 'PROCESSING · 1/N chunk xong' } },
  { from: 'ce', to: 'ce', color: 'ai', tag: 'Phục hồi', title: '10. Worker sống lại, task được giao lại',
    desc: 'Vì chưa được xác nhận, task được broker giao lại sau một khoảng chờ (visibility timeout của Redis). Pipeline có thử lại theo từng công đoạn (tối đa 3 lần, <code>BR-CHUNK-04</code>).', set: { ce: 'nhận lại task, làm tiếp' } },
  { from: 'be', to: 'br', off: 16, color: 'http', tag: 'Giám sát', label: 'Admin xem danh sách job (UC45)', title: '11. Khi thật sự thất bại: Admin thử lại',
    desc: 'Job <code>FAILED</code> mà <code>retry_count &lt; 3</code> thì <code>AiJob.canRetry()</code> cho phép Admin bấm thử lại ở màn hình giám sát.',
    note: '<b>Chỗ cần kiểm chứng thêm:</b> mình chưa tìm thấy một bộ tự động chuyển job "treo" (kẹt PROCESSING quá lâu) sang FAILED. Có thể trả lời hội đồng rằng việc này hiện do Admin giám sát, và là hướng cải tiến.', noteKind: 'warn' }
]);
Flow(document.getElementById('flowA'), { w: 1000, h: 480, nodes: nodesA, scenarios: { ok: { label: 'Kịch bản: chạy bình thường', steps: stepsOK }, crash: { label: 'Kịch bản: worker sập giữa chừng', steps: stepsCrash } } });

/* ───────────── Cấu hình 2: RAG — nạp dữ liệu ───────────── */
Flow(document.getElementById('flowB'), {
  w: 1000, h: 360,
  nodes: [
    { id: 'v', x: 10, y: 110, w: 150, h: 100, title: 'Bài giảng', sub: 'video MP4 / YouTube', color: 'http' },
    { id: 'asr', x: 200, y: 110, w: 150, h: 100, title: 'Groq Whisper', sub: 'nhận dạng giọng nói', color: 'ai' },
    { id: 'seg', x: 390, y: 110, w: 170, h: 100, title: 'Các câu + mốc giờ', sub: 'start, end, nội dung', color: 'plain' },
    { id: 'gem', x: 600, y: 110, w: 170, h: 100, title: 'Gemini Embedding', sub: 'câu → 768 con số', color: 'ai' },
    { id: 'sb', x: 810, y: 110, w: 180, h: 120, title: 'Supabase pgvector', sub: 'bảng transcript_embeddings', color: 'redis' },
    { id: 'db', x: 390, y: 260, w: 170, h: 80, title: 'MySQL', sub: 'transcripts', color: 'plain' }
  ],
  scenarios: { a: { label: 'Nạp dữ liệu', steps: [
    { from: 'v', to: 'asr', color: 'http', tag: 'Tự động', label: 'âm thanh', title: '1. Giảng viên nạp video thì việc trích script tự chạy',
      desc: 'Khi giảng viên tải video lên hoặc gắn link YouTube qua giao diện, Spring Boot gọi <code>requestExtraction</code> và đẩy việc sang AI Worker. Worker tải audio rồi nhận dạng giọng nói.',
      note: 'Khóa nạp hàng loạt thẳng vào DB (không qua giao diện) <b>không</b> đi qua bước này, nên chưa có transcript và chưa có vector.', noteKind: 'warn' },
    { from: 'asr', to: 'seg', color: 'ai', tag: 'ASR', label: 'văn bản + mốc giờ', title: '2. Ra các câu kèm thời điểm',
      desc: 'Ví dụ: <code>[00:51 → 01:03] "Unity AI is free to try with a Unity account"</code>. Mốc giờ này về sau giúp Gia sư trích dẫn đúng chỗ.', set: { seg: '~120 câu' } },
    { from: 'seg', to: 'db', color: 'plain', tag: 'MySQL', label: 'lưu transcript', title: '3. Lưu transcript gốc',
      desc: 'Transcript lưu vào MySQL để hiển thị phụ đề, sinh học liệu AI (mindmap, quiz) và lồng tiếng sau này.' },
    { from: 'seg', to: 'gem', color: 'ai', tag: 'Embedding', label: 'gửi theo lô ≤ 100 câu', title: '4. Biến mỗi câu thành một vector',
      desc: 'Embedding là cách biến ý nghĩa của câu thành dãy số (ở đây 768 số) sao cho <b>câu nghĩa gần nhau thì dãy số gần nhau</b>. Gửi theo lô 100 câu một lần cho nhanh và đỡ tốn lượt gọi.',
      code: 'vectors = await gemini.embed_contents([seg.text for seg in segments])   # tutor_indexing.py', set: { gem: 'câu → [0.12, -0.03, …]' } },
    { from: 'gem', to: 'sb', color: 'redis', tag: 'pgvector', label: 'INSERT (lesson_id, start, end, content, vector)', title: '5. Lưu vector vào Supabase (PostgreSQL + pgvector)',
      desc: 'pgvector là phần mở rộng của PostgreSQL giúp lưu cột vector và tìm "gần nhất" rất nhanh. Mỗi dòng ứng với một câu: thuộc bài nào, từ giây nào đến giây nào, nội dung gì, và vector.',
      set: { sb: '~120 vector của bài này' }, note: 'Bài nào chưa qua bước này thì Supabase không có gì để tìm. Đây chính là chuyện khoảng 200 khóa mới nạp chưa có script cho Gia sư.' }
  ] } }
});

/* ───────────── Cấu hình 3: RAG — hỏi đáp ───────────── */
Flow(document.getElementById('flowC'), {
  w: 1000, h: 400,
  nodes: [
    { id: 'u', x: 10, y: 150, w: 130, h: 100, title: 'Học viên', sub: 'tab AI Gia sư', color: 'http' },
    { id: 'api', x: 230, y: 150, w: 200, h: 100, title: 'Gia sư AI (FastAPI)', sub: 'tutor_service.py', color: 'ai' },
    { id: 'emb', x: 230, y: 10, w: 200, h: 80, title: 'Gemini Embedding', sub: 'câu hỏi → vector', color: 'ai' },
    { id: 'sb', x: 560, y: 10, w: 230, h: 100, title: 'Supabase pgvector', sub: 'tìm đoạn gần nghĩa nhất', color: 'redis' },
    { id: 'llm', x: 560, y: 290, w: 230, h: 100, title: 'Gemini (LLM)', sub: 'viết câu trả lời', color: 'ai' }
  ],
  scenarios: { a: { label: 'Hỏi đáp', steps: [
    { from: 'u', to: 'api', color: 'http', tag: 'Câu hỏi', label: '"Unity AI có miễn phí không?"', title: '1. Học viên đặt câu hỏi', desc: 'Câu hỏi đi qua Spring Boot (kiểm quyền, chống lạm dụng) rồi tới AI Worker.' },
    { from: 'api', to: 'emb', color: 'ai', tag: 'Embedding', label: 'đổi câu hỏi thành vector', title: '2. Biến câu hỏi thành vector',
      desc: 'Phải dùng đúng mô hình đã dùng lúc nạp dữ liệu thì câu hỏi và các đoạn transcript mới nằm cùng "không gian" để so sánh được.', code: 'query_vector = await gemini.embed_content(question)' },
    { from: 'api', to: 'sb', color: 'redis', tag: 'pgvector', label: 'tìm đoạn gần nhất (top 5, giống ≥ 0,7)', title: '3. Tìm các đoạn có nghĩa gần câu hỏi nhất',
      desc: 'Gọi hàm <code>match_transcript_embeddings_by_lessons</code> trên Supabase. Nó đo độ giống (cosin) giữa vector câu hỏi và vector từng đoạn, trong <b>tất cả các bài của khóa</b>, lấy tối đa 5 đoạn có độ giống ≥ 0,7.',
      code: 'segments = await supabase_vector.match_segments_by_lessons(lesson_ids, query_vector)' },
    { from: 'sb', to: 'api', off: 16, color: 'redis', tag: 'Kết quả', label: '3 đoạn · giống 0,73 đến 0,78 · kèm mốc giờ', title: '4. Nhận lại các đoạn liên quan', desc: 'Mỗi đoạn kèm bài nào, giây nào và nội dung. Ví dụ ghi trong code: cài đặt Unity AI Assistant trả về 3 đoạn có độ giống 0,73 đến 0,78.' },
    { from: 'api', to: 'api', color: 'ai', tag: 'Ghép prompt', title: '5. Ghép "đề bài" cho Gemini',
      desc: 'Prompt gồm: quy tắc Socratic (gợi mở, đừng đưa đáp án ngay), tên khóa và bài, lịch sử trò chuyện, <b>các đoạn trích tìm được</b> và câu hỏi. Đây là chữ "Augmented" trong RAG: tăng cường câu hỏi bằng tài liệu thật.' },
    { from: 'api', to: 'llm', color: 'ai', tag: 'LLM', label: 'prompt + (công cụ tìm Google)', title: '6. Gemini viết câu trả lời',
      desc: 'Gemini dựa vào đoạn trích để trả lời và đánh dấu mốc giờ. Code không còn rẽ nhánh theo ngưỡng ở Python: Gemini tự theo quy tắc trong system prompt, và được cấp một công cụ duy nhất là tìm Google (chỉ đọc).',
      note: 'Nếu không đoạn nào đạt ngưỡng, prompt ghi "hệ thống không tìm thấy đoạn transcript nào liên quan". Với bài chưa nạp vector thì lúc nào cũng rơi vào trường hợp này.', noteKind: 'warn' },
    { from: 'llm', to: 'api', off: 16, color: 'ai', tag: 'Kết quả', label: 'câu trả lời có [MM:SS]', title: '7. Nhận câu trả lời', desc: 'Câu trả lời gợi mở, chèn các mốc giờ dạng <code>[MM:SS]</code> ở những chỗ trích dẫn.' },
    { from: 'api', to: 'u', off: 16, color: 'http', tag: 'Trả lời', label: 'trả lời + nút nhảy tới mốc giờ', title: '8. Học viên nhận câu trả lời',
      desc: 'Hệ thống tách các mốc giờ ra để giao diện biến thành nút bấm: bấm là video nhảy đúng tới đoạn giảng đó.', set: { u: 'Bấm [00:51] để xem lại' } }
  ] } }
});

/* ───────────── Tab 2: polling vs WebSocket ───────────── */
(function () {
  const DONE = 9, END = 12;
  let t = 0, tm = null;
  const $ = id => document.getElementById(id);
  const fmt = x => x.toFixed(1).replace('.', ',');
  function reset() { clearInterval(tm); tm = null; t = 0; $('pollLog').innerHTML = ''; $('wsLog').innerHTML = ''; $('pollN').textContent = '0'; $('wsN').textContent = '0'; $('pollT').textContent = 't = 0,0 s'; $('pollGo').textContent = 'Bắt đầu'; fired.clear(); }
  const fired = new Set();
  function add(ul, time, text, cls) { const li = document.createElement('li'); li.className = cls; li.innerHTML = '<span class="t">' + fmt(time) + ' s</span><span>' + text + '</span>'; ul.appendChild(li); }
  function step() {
    t = Math.round((t + 0.25) * 100) / 100;
    $('pollT').textContent = 't = ' + fmt(t) + ' s';
    if (t === 0.25 && !fired.has('open')) { fired.add('open'); add($('wsLog'), 0, 'Mở kết nối WebSocket, SUBSCRIBE /topic/dubbing/26', 'ok'); $('wsN').textContent = '1'; }
    for (let q = 0; q <= END; q += 2) if (t >= q && !fired.has('p' + q)) { fired.add('p' + q);
      const done = q > DONE; add($('pollLog'), q, done ? 'Hỏi "xong chưa?" → <b>xong!</b> (trễ ' + fmt(q - DONE) + ' s so với lúc thật sự xong)' : 'Hỏi "xong chưa?" → chưa', done ? 'ok' : 'no');
      $('pollN').textContent = String($('pollLog').children.length); }
    if (t >= DONE && !fired.has('push')) { fired.add('push'); add($('wsLog'), DONE, 'Server đẩy ngay: <b>"Chunk 1 phát được!"</b> (trễ 0 s)', 'push'); }
    if (t >= END) { clearInterval(tm); tm = null; $('pollGo').textContent = 'Chạy lại'; }
  }
  $('pollGo').onclick = () => { if (tm) return; if (t >= END) reset(); tm = setInterval(step, 140); $('pollGo').textContent = 'Đang chạy…'; };
  $('pollReset').onclick = reset;
  const members = { c3: [7, 8] };
  $('stGo').onclick = () => {
    const u = Number($('stUser').value), tp = $('stTopic').value, out = $('stOut'); let ok, why;
    if (tp[0] === 'n') { const owner = Number(tp.slice(1)); ok = owner === u; why = ok ? 'đúng chủ kênh thông báo' : 'kênh thông báo chỉ chính chủ (id ' + owner + ') được nghe'; }
    else if (tp[0] === 'c') { ok = members[tp].includes(u); why = ok ? 'là một trong hai người của hội thoại' : 'không thuộc hội thoại này'; }
    else { ok = true; why = 'kênh tiến độ của bài học (kiểm quyền theo bài học, chưa mô phỏng chi tiết)'; }
    out.className = 'note ' + (ok ? '' : 'bad'); out.style.borderLeftColor = ok ? 'var(--ws)' : 'var(--bad)';
    out.innerHTML = (ok ? '<b>✓ Cho phép</b> — ' : '<b>✗ Từ chối</b> — ') + why;
  };
})();

/* ───────────── Tab 3: vector toy ───────────── */
(function () {
  const segs = [
    { a: 14, t: 'Unity AI Assistant có gói miễn phí để dùng thử.' },
    { a: 26, t: 'Bạn cần đăng nhập tài khoản Unity để kích hoạt.' },
    { a: 40, t: 'Cài Unity AI trong Package Manager.' },
    { a: 55, t: 'Khi viết script, AI gợi ý code ngay trong editor.' },
    { a: 70, t: 'Prompt càng rõ thì kết quả càng tốt.' },
    { a: 88, t: 'Cuối bài: tổng kết và bài tập về nhà.' },
    { a: 150, t: 'Giới thiệu về giảng viên và kênh YouTube.' }
  ];
  const presets = [{ n: 'Unity AI có miễn phí không?', a: 18 }, { n: 'Cài đặt ở đâu?', a: 42 }, { n: 'Viết prompt sao cho tốt?', a: 68 }, { n: 'Hôm nay ăn gì cho trưa?', a: -110 }];
  const svg = document.getElementById('vqSvg'), sel = document.getElementById('vqSel');
  let qa = presets[0].a;
  presets.forEach((p, i) => { const o = document.createElement('option'); o.value = i; o.textContent = p.n; sel.appendChild(o); });
  const O = [70, 340], R = 250, rad = d => d * Math.PI / 180;
  const pt = (d, r) => [O[0] + Math.cos(rad(d)) * r, O[1] - Math.sin(rad(d)) * r];
  const $ = id => document.getElementById(id);
  function draw() {
    const th = Number($('vqTh').value), k = Number($('vqK').value), empty = $('vqEmpty').checked;
    $('vqThV').textContent = th.toFixed(2).replace('.', ','); $('vqKV').textContent = k;
    const list = empty ? [] : segs.map((s, i) => ({ i, t: s.t, a: s.a, sim: Math.cos(rad(qa - s.a)) })).sort((x, y) => y.sim - x.sim);
    let rank = 0; list.forEach(x => { if (x.sim >= th && rank < k) { x.pick = true; rank++; } else x.why = x.sim < th ? 'dưới ngưỡng' : 'quá số đoạn tối đa'; });
    const picked = new Set(list.filter(x => x.pick).map(x => x.i));
    svg.innerHTML = '';
    el('line', { x1: 20, y1: O[1], x2: 500, y2: O[1], stroke: 'var(--line)' }, svg);
    el('line', { x1: O[0], y1: 20, x2: O[0], y2: 380, stroke: 'var(--line)' }, svg);
    // cung ngưỡng
    const a1 = qa - Math.acos(th) * 180 / Math.PI, a2 = qa + Math.acos(th) * 180 / Math.PI, p1 = pt(a1, R), p2 = pt(a2, R);
    el('path', { d: 'M' + O + ' L' + p1 + ' A' + R + ' ' + R + ' 0 0 0 ' + p2 + ' Z', fill: 'var(--ws)', opacity: .13 }, svg);
    segs.forEach((s, i) => {
      const e = pt(s.a, 200), on = picked.has(i), c = empty ? 'var(--line)' : on ? 'var(--ws)' : 'var(--muted)';
      el('line', { x1: O[0], y1: O[1], x2: e[0], y2: e[1], stroke: c, 'stroke-width': on ? 2.4 : 1.4, opacity: empty ? .4 : 1 }, svg);
      el('circle', { cx: e[0], cy: e[1], r: on ? 7 : 5, fill: c }, svg);
      const t = el('text', { x: e[0] + 8, y: e[1] + 4, 'font-size': 11, fill: 'var(--ink)', opacity: empty ? .4 : 1 }, svg); t.textContent = 'đoạn ' + (i + 1);
    });
    const qe = pt(qa, 230);
    el('line', { x1: O[0], y1: O[1], x2: qe[0], y2: qe[1], stroke: 'var(--bad)', 'stroke-width': 3 }, svg);
    const h = el('circle', { cx: qe[0], cy: qe[1], r: 9, fill: 'var(--bad)', stroke: 'var(--panel)', 'stroke-width': 2, style: 'cursor:grab' }, svg);
    const qt = el('text', { x: qe[0] + 12, y: qe[1] - 8, 'font-size': 12, 'font-weight': 700, fill: 'var(--bad)' }, svg); qt.textContent = 'câu hỏi';
    h.addEventListener('pointerdown', ev => { h.setPointerCapture(ev.pointerId); const mv = e2 => {
      const r = svg.getBoundingClientRect(), x = (e2.clientX - r.left) * 520 / r.width - O[0], y = O[1] - (e2.clientY - r.top) * 400 / r.height;
      qa = Math.atan2(y, x) * 180 / Math.PI; $('vqSel').selectedIndex = -1; draw(); };
      h.addEventListener('pointermove', mv); h.addEventListener('pointerup', () => h.removeEventListener('pointermove', mv), { once: true }); });
    const tb = $('vqTbl');
    tb.innerHTML = '<tr><th>Đoạn transcript</th><th>Độ giống</th><th>Kết quả</th></tr>' + (empty ? '<tr><td colspan="3" class="muted">Chưa có vector nào cho bài này.</td></tr>'
      : list.map(x => '<tr class="' + (x.pick ? 'pick' : 'cut') + '"><td>' + esc(x.t) + '</td><td>' + x.sim.toFixed(2).replace('.', ',') + '</td><td>' + (x.pick ? '✓ đưa vào prompt' : '✗ ' + x.why) + '</td></tr>').join(''));
    const n = picked.size, out = $('vqOut');
    out.style.borderLeftColor = n ? 'var(--ws)' : 'var(--warn)';
    out.innerHTML = n ? '<b>' + n + ' đoạn</b> được đưa vào prompt cho Gemini, kèm mốc giờ để trích dẫn.' : '<b>Không có đoạn nào đạt.</b> Prompt sẽ ghi "không tìm thấy đoạn transcript liên quan". ' + (empty ? 'Bài chưa có transcript luôn rơi vào trường hợp này.' : 'Với câu hỏi lạc đề thì như vậy là đúng.');
  }
  sel.onchange = () => { qa = presets[sel.value].a; draw(); };
  ['vqTh', 'vqK', 'vqEmpty'].forEach(id => $(id).oninput = draw);
  draw();
})();

/* ───────────── Tab 4: thang agent + vòng R ───────────── */
(function () {
  const items = [{ p: 18, n: 'Orchestrator', s: 'workflow có vòng phản hồi' }, { p: 38, n: 'Creator', s: 'tự kiểm JSON, gọi lại ≤ 2 lần' }, { p: 68, n: 'Gia sư', s: 'AI tự quyết cách trả lời' }, { p: 88, n: 'Course Discovery', s: 'AI tự chọn công cụ + tham số' }];
  const sp = document.getElementById('spec');
  items.forEach(x => { const d = document.createElement('div'); d.className = 'mk'; d.style.left = x.p + '%'; d.innerHTML = '<i></i>' + x.n + '<br><span class="muted" style="font-weight:400">' + x.s + '</span>'; sp.appendChild(d); });
  sp.insertAdjacentHTML('beforeend', '<span class="end" style="left:0">← code / pipeline cố định</span><span class="end" style="right:0">AI tự quyết bước tiếp theo →</span>');

  const $ = id => document.getElementById(id), f1 = x => x.toFixed(1).replace('.', ','), f2 = x => x.toFixed(2).replace('.', ',');
  let eff = null, n = 0, log = [];
  function calc() {
    const o = Number($('rO').value), e0 = Number($('rE').value); if (eff === null) eff = e0;
    $('rOV').textContent = f1(o) + ' s'; $('rEV').textContent = f1(Number($('rE').value)) + ' s';
    const R = Math.max(1, eff / o); $('rR').textContent = 'R = ' + f2(R);
    let b; if (R <= 1) b = 'R = 1: giữ tốc độ chuẩn, chèn khoảng lặng'; else if (R <= 1.3) b = 'tăng tốc ' + Math.round((R - 1) * 100) + '% bằng FFmpeg atempo'; else if (o < 2) b = 'câu ngắn: không rút gọn, tăng tối đa +30%'; else if (n >= 2) b = 'đã rút gọn 2 lần: chấp nhận +30%'; else b = 'R > 1,3: phải gọi Gemini rút gọn';
    $('rBranch').textContent = b; $('rCnt').textContent = 'Đã rút gọn: ' + n + '/2 lần';
    $('rShort').disabled = !(R > 1.3 && o >= 2 && n < 2);
    $('rLog').innerHTML = log.map(l => '<li>' + l + '</li>').join('');
  }
  function restart() { eff = null; n = 0; log = []; calc(); }
  $('rO').oninput = restart; $('rE').oninput = restart; $('rReset').onclick = restart;
  $('rShort').onclick = () => { const o = Number($('rO').value), before = eff; eff = eff * 0.8; n++; log.push('Lần ' + n + ': gọi Gemini rút gọn câu, thời gian đọc ' + f1(before) + ' s → ' + f1(eff) + ' s, tính lại R = ' + f2(Math.max(1, eff / o))); calc(); };
  calc();
})();
