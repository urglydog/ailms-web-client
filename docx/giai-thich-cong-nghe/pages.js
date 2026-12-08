/* Các trang chủ đề + menu bên. Dùng lại Flow(), el(), esc() trong core.js */
const $ = id => document.getElementById(id);
const main = $('main');
const inits = {};

function page(id, title, lead, html, init) {
  const s = document.createElement('section');
  s.className = 'tab'; s.id = id;
  s.innerHTML = '<h1>' + title + '</h1><p class="lead">' + lead + '</p>' + html;
  main.appendChild(s);
  if (init) inits[id] = init;
}
const card = (h, body) => '<div class="card"><h2>' + h + '</h2>' + body + '</div>';
const theory = (what, life, inProject) => '<div class="three">' + card('Là gì', '<p>' + what + '</p>') + card('Ví dụ đời thường', '<p>' + life + '</p>') + card('Trong project mình', inProject) + '</div>';
const chain = items => '<div class="chain">' + items.map(([b, s, c]) => '<div class="box ' + (c ? 'c-' + c : '') + '"><b>' + b + '</b><span>' + (s || '') + '</span></div>').join('<span class="arr">→</span>') + '</div>';
const table = (head, rows) => '<div class="scroll"><table class="sim"><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr>' + rows.map(r => '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</table></div>';
const qa = list => card('Hội đồng có thể hỏi', list.map(([q, a]) => '<details class="qa"><summary>' + q + '</summary><p>' + a + '</p></details>').join(''));

/* ══════════ Tổng quan ══════════ */
page('overview', 'Bản đồ công nghệ', 'Nhìn một lần để biết món nào đứng ở đâu. Bấm menu bên trái để xem từng món.',
  card('Một vòng đi của hệ thống',
    chain([['Next.js', 'giao diện, Dual Player', 'http'], ['Spring Boot', 'nghiệp vụ, đăng nhập, quyền', 'http'], ['Redis', 'hàng đợi + báo tiến độ', 'redis'], ['AI Worker', 'FastAPI + Celery + FFmpeg', 'ai'], ['Mô hình AI', 'Groq · Gemini · Azure TTS', 'ai']]) +
    '<p class="muted">Dữ liệu nằm ở: <b>MySQL</b> (nghiệp vụ) · <b>Supabase pgvector</b> (vector cho Gia sư) · <b>Backblaze B2</b> (file video, MP3) · <b>Redis</b> (tạm thời: hàng đợi, refresh token).</p>') +
  card('Mỗi món làm một việc', table(['Nhóm', 'Công nghệ', 'Một câu để nhớ'], [
    ['Kiến trúc', 'Event-Driven, Dual-Service, Multi-Agent', 'Việc lâu thì gửi phiếu rồi làm sau; hai service chia theo kiểu việc'],
    ['Giao diện', 'Next.js, React, Tailwind, Mermaid', 'Dựng trang, tô giao diện, vẽ sơ đồ tư duy từ chữ'],
    ['Backend', 'Spring Boot, Security, JWT, Bcrypt, RBAC, JPA, MySQL', 'Ai được làm gì, và lưu lại'],
    ['AI Worker', 'FastAPI, Celery, FFmpeg', 'Nhận việc, chạy nền, cắt ghép âm thanh'],
    ['Realtime', 'Redis, WebSocket STOMP', 'Chuyển việc và đẩy tiến độ xuống trình duyệt'],
    ['Mô hình AI', 'Whisper (Groq), Gemini, Azure TTS', 'Nghe, hiểu và viết, đọc'],
    ['Thuật toán', 'Hệ số R, Layered Chunking', 'Khớp giọng với video; cắt 10 phút để xem sớm']
  ])));

/* ══════════ Dual-Service ══════════ */
page('dual', 'Dual-Service: hai service chia theo kiểu việc', 'Một bên lo trả lời nhanh, một bên lo xử lý lâu.',
  theory('Tách hệ thống thành 2 chương trình chạy riêng. <b>I/O-bound</b>: việc chủ yếu là chờ DB, chờ mạng. <b>CPU-bound / việc dài</b>: tính toán, cắt ghép âm thanh, gọi mô hình hàng phút.',
    'Quán cà phê: thu ngân nhận đơn rất nhanh, quầy pha làm lâu hơn. Nếu thu ngân tự pha thì cả hàng người phải đứng đợi.',
    '<p><b>Core Web Service</b>: Spring Boot (Java).<br><b>AI Worker</b>: Python, gồm 3 container <code>lms_ai_api</code>, <code>lms_ai_worker</code>, <code>lms_ai_beat</code>.</p>') +
  card('Hai bên nói chuyện thế nào',
    chain([['Spring Boot', 'đẩy việc', 'http'], ['Redis List', 'lms:dubbing:jobs…', 'redis'], ['AI Worker', 'làm việc', 'ai']]) +
    chain([['AI Worker', 'báo tiến độ', 'ai'], ['Redis Pub/Sub', 'phát ngay', 'redis'], ['Spring Boot', 'chuyển tiếp', 'http'], ['Trình duyệt', 'WebSocket', 'ws']]) +
    '<p class="muted">Kết quả cuối (transcript, học liệu) được worker gửi về Spring Boot bằng HTTP để Spring Boot ghi MySQL.</p>') +
  card('So sánh', table(['', 'Gộp một service', 'Tách hai service (mình chọn)'], [
    ['Ngôn ngữ', 'Một ngôn ngữ cho mọi thứ', 'Java cho nghiệp vụ, Python cho thư viện AI'],
    ['Khi AI chạy nặng', 'Web chậm theo', 'Web vẫn trả lời'],
    ['Khi worker sập', 'Cả hệ thống sập', 'Vẫn đăng nhập, học bài được; job nằm chờ'],
    ['Giá phải trả', 'Đơn giản', 'Thêm Redis, thêm container, khó dò lỗi hơn']
  ])) +
  qa([['Vì sao không gọi đây là microservices?', 'Chỉ có 2 service chia theo đặc tính xử lý, backend nghiệp vụ vẫn là một khối. Gọi "Dual-Service" là đúng mức.']]));

/* ══════════ Giao diện ══════════ */
page('fe', 'Next.js, React, Tailwind', 'Ba lớp của giao diện: khung trang, mảnh ghép, và cách tô.',
  theory('<b>React</b>: dựng giao diện từ các component, dữ liệu đổi thì giao diện tự vẽ lại. <b>Next.js</b>: framework trên React, lo chia trang theo thư mục, render phía server, tối ưu. <b>Tailwind</b>: viết style bằng các class nhỏ ngay trên thẻ.',
    'React là gạch Lego, Next.js là bản thiết kế ngôi nhà (phòng nào ở đâu), Tailwind là hộp bút màu có sẵn đúng bộ màu.',
    '<p>Next.js 15 (App Router), React 19, Tailwind 3.4. Thêm <b>React Query</b> giữ dữ liệu lấy từ server và <b>Zustand</b> giữ trạng thái phía client.</p>') +
  card('Thử: một component phản ứng theo dữ liệu',
    '<div class="row"><button class="btn primary" id="feAdd">Học xong 1 bài</button><button class="btn" id="feReset">Làm lại</button></div>' +
    '<div class="bar-row"><span>Tiến độ khóa</span><div class="track"><div class="fill ok" id="feBar"></div></div><b id="fePct"></b></div>' +
    '<pre id="feCode"></pre><p class="muted">Bạn chỉ đổi biến <code>done</code>; thanh và số phần trăm tự đổi theo. Đó là ý chính của React.</p>') +
  card('Server Component và Client Component', table(['', 'Server Component', 'Client Component ("use client")'], [
    ['Chạy ở đâu', 'Trên server, gửi HTML về', 'Chạy được trong trình duyệt'],
    ['Dùng khi', 'Trang chủ yếu hiển thị', 'Có bấm nút, state, video, WebSocket'],
    ['Ví dụ', 'Khung trang tĩnh', 'Dual Player, khung chat Gia sư']
  ])),
  () => {
    let done = 0; const total = 8;
    const draw = () => { const p = Math.round(done / total * 100); $('feBar').style.width = p + '%'; $('fePct').textContent = p + '%';
      $('feCode').textContent = 'const [done, setDone] = useState(' + done + ');\n<div className="h-2 rounded bg-emerald-500" style={{ width: "' + p + '%" }} />'; };
    $('feAdd').onclick = () => { done = Math.min(total, done + 1); draw(); };
    $('feReset').onclick = () => { done = 0; draw(); };
    draw();
  });

/* ══════════ Dual Player ══════════ */
page('player', 'Dual Player: đồng bộ hình và tiếng', 'Video gốc tắt tiếng, tiếng lồng là file MP3 riêng, một đoạn JavaScript giữ hai bên đi cùng nhau.',
  theory('Hai trình phát chạy song song. <b>Video là đồng hồ chủ</b>, audio phải đi theo. Không ghép tiếng mới vào file video.',
    'Hai người đi bộ: người dẫn đường (video) và người đi theo (audio). Cứ một lát người sau liếc lên, lệch quá một bước thì nhảy tới cạnh, lệch ít thì kệ.',
    '<p><code>hooks/useDualPlayerSync.ts</code>: cứ <b>250 ms</b> kiểm một lần, lệch quá <b>0,2 giây</b> thì kéo audio về. Tốc độ phát audio luôn bằng video. Có bản riêng cho YouTube.</p>') +
  card('Luồng mỗi nhịp 250 ms',
    chain([['Đọc video.currentTime', 'đồng hồ chủ', 'http'], ['Tính vị trí audio cần có', 'trừ mốc bắt đầu đoạn', 'ai'], ['Lệch > 0,2 s ?', 'so với audio.currentTime', 'redis'], ['Có: gán lại', 'audio.currentTime = đích', 'ws']]) +
    '<pre>if (Math.abs(targetAudioTime - audio.currentTime) &gt; DRIFT_TOLERANCE_SEC) {\n  audio.currentTime = targetAudioTime;\n}\naudio.playbackRate = video.playbackRate;</pre>') +
  card('Mô phỏng (bấm chạy, rồi làm cho audio bị trễ)',
    '<div class="row"><button class="btn primary" id="dpRun">▶ Chạy</button><button class="btn" id="dpLag">Mạng chậm: audio trễ 0,6 s</button><button class="btn" id="dpSmall">Trễ nhẹ 0,1 s</button>' +
    '<label class="f"><input type="checkbox" id="dpSync" checked> bật đồng bộ</label></div>' +
    '<div class="bar-row"><span>🎬 Video</span><div class="track"><div class="fill" id="dpV"></div></div><b id="dpVt"></b></div>' +
    '<div class="bar-row"><span>🔊 Audio lồng</span><div class="track"><div class="fill ai" id="dpA"></div></div><b id="dpAt"></b></div>' +
    '<div class="verdict" id="dpMsg">Chưa chạy.</div><ul class="log" id="dpLog"></ul>') +
  qa([['Vì sao không ghép tiếng vào video rồi phát một file?', 'Mỗi ngôn ngữ sẽ cần một bản video riêng, tốn dung lượng và thời gian mã hóa. Tách riêng thì video giữ nguyên, thêm ngôn ngữ chỉ thêm MP3, đổi tiếng ngay lúc đang xem. Video YouTube cũng không cho mình sửa file.'],
      ['Vì sao ngưỡng 0,2 s chứ không kéo liên tục?', 'Gán currentTime liên tục làm tiếng bị giật. Lệch nhỏ tai khó nhận ra nên bỏ qua.']]),
  () => {
    let v = 0, a = 0, timer = null, fixes = 0;
    const draw = () => { const d = v - a; $('dpV').style.width = (v % 20) * 5 + '%'; $('dpA').style.width = (Math.max(0, a) % 20) * 5 + '%';
      $('dpVt').textContent = v.toFixed(2) + ' s'; $('dpAt').textContent = a.toFixed(2) + ' s';
      const m = $('dpMsg'); m.className = 'verdict' + (Math.abs(d) > 0.2 ? ' bad' : '');
      m.textContent = 'Đang lệch ' + Math.abs(d).toFixed(2) + ' s (ngưỡng 0,20 s). Số lần đã kéo về: ' + fixes + '.'; };
    const add = t => { const li = document.createElement('li'); li.className = 'ok'; li.textContent = t; $('dpLog').prepend(li); while ($('dpLog').children.length > 5) $('dpLog').lastChild.remove(); };
    const tick = () => { v += 0.25; a += 0.25;
      if ($('dpSync').checked && Math.abs(v - a) > 0.2) { add('giây ' + v.toFixed(2) + ': lệch ' + (v - a).toFixed(2) + ' s → gán audio.currentTime = ' + v.toFixed(2)); a = v; fixes++; }
      draw(); };
    $('dpRun').onclick = () => { if (timer) { clearInterval(timer); timer = null; $('dpRun').textContent = '▶ Chạy'; } else { timer = setInterval(tick, 250); $('dpRun').textContent = '⏸ Dừng'; } };
    $('dpLag').onclick = () => { a -= 0.6; draw(); };
    $('dpSmall').onclick = () => { a -= 0.1; draw(); };
    draw();
  });

/* ══════════ Mermaid ══════════ */
page('mermaid', 'Mermaid.js: vẽ sơ đồ từ chữ', 'AI chỉ cần viết ra văn bản, trình duyệt tự vẽ thành mindmap.',
  theory('Thư viện JavaScript đọc một đoạn chữ theo cú pháp riêng và vẽ thành sơ đồ.', 'Giống viết công thức trong Excel: gõ chữ, máy hiện kết quả.',
    '<p>Creator Agent nhờ Gemini sinh <code>mermaidCode</code> từ transcript, Spring Boot lưu <b>chuỗi chữ</b> đó, frontend (mermaid 11) vẽ lại khi mở tab.</p>') +
  card('Luồng', chain([['Transcript', 'lời giảng', 'http'], ['Gemini', 'viết mã Mermaid', 'ai'], ['Spring Boot', 'lưu chuỗi', 'http'], ['Trình duyệt', 'vẽ SVG', 'ws']])) +
  card('Thử (bản vẽ rút gọn do mình viết, chỉ để minh họa ý)',
    '<div class="two"><textarea id="mmIn" rows="7">Unity AI --> Cài đặt\nUnity AI --> Hỏi đáp\nUnity AI --> Sinh code\nSinh code --> Kiểm tra lại</textarea><div class="stage"><svg id="mmSvg"></svg></div></div>' +
    '<p class="muted">Sửa chữ bên trái, hình bên phải đổi theo. Vì lưu bằng chữ nên rất nhẹ và sửa được.</p>') +
  qa([['Nếu Gemini sinh sai cú pháp thì sao?', 'Mã không vẽ được. Worker có bước dọn rào <code>```mermaid</code> mà mô hình hay chèn thêm; đây vẫn là rủi ro của nội dung do LLM sinh.']]),
  () => {
    const draw = () => {
      const edges = $('mmIn').value.split('\n').map(l => l.split('-->').map(s => s.trim())).filter(p => p.length === 2 && p[0] && p[1]);
      const depth = {}; edges.forEach(([a, b]) => { if (!(a in depth)) depth[a] = 0; depth[b] = Math.max(depth[b] || 0, depth[a] + 1); });
      const cols = {}; Object.keys(depth).forEach(n => (cols[depth[n]] = cols[depth[n]] || []).push(n));
      const pos = {}; let rows = 1;
      Object.keys(cols).forEach(d => cols[d].forEach((n, i) => { pos[n] = [10 + d * 160, 12 + i * 46]; rows = Math.max(rows, i + 1); }));
      const svg = $('mmSvg'); svg.innerHTML = '';
      svg.setAttribute('viewBox', '0 0 ' + (Math.max(1, Object.keys(cols).length) * 160) + ' ' + (rows * 46 + 16));
      edges.forEach(([a, b]) => el('line', { x1: pos[a][0] + 130, y1: pos[a][1] + 16, x2: pos[b][0], y2: pos[b][1] + 16, stroke: 'var(--muted)' }, svg));
      Object.keys(pos).forEach(n => { const [x, y] = pos[n]; el('rect', { x, y, width: 130, height: 32, rx: 8, class: 'n-rect', stroke: 'var(--ai)' }, svg); el('text', { x: x + 65, y: y + 20, 'text-anchor': 'middle', class: 'n-title', style: 'font-size:12px' }, svg).textContent = n.slice(0, 18); });
    };
    $('mmIn').oninput = draw; draw();
  });

/* ══════════ Spring Boot / JPA / MySQL ══════════ */
page('spring', 'Spring Boot, Spring Data JPA, MySQL 8.0', 'Phần xử lý nghiệp vụ: nhận request, kiểm luật, lưu dữ liệu.',
  theory('<b>Spring Boot</b>: framework Java dựng API nhanh. <b>JPA/Hibernate</b>: ánh xạ bảng thành class Java, khỏi viết SQL cho việc thường. <b>MySQL</b>: cơ sở dữ liệu quan hệ.',
    'Nhà hàng: Controller là phục vụ nhận món, Service là bếp trưởng quyết định theo quy định, Repository là thủ kho lấy nguyên liệu.',
    '<p>Kiến trúc 3 tầng Controller → Service → Repository. MySQL là <b>nơi giữ sự thật</b>: người dùng, khóa học, ghi danh, <code>ai_jobs</code>.</p>') +
  card('Một request đi qua các tầng (ví dụ ghi danh khóa miễn phí)',
    chain([['Filter bảo mật', 'đọc JWT', 'redis'], ['Controller', 'nhận request, kiểm dữ liệu', 'http'], ['Service', 'luật: đã ghi danh chưa?', 'http'], ['Repository', 'JPA sinh SQL', 'ai'], ['MySQL', 'bảng enrollments', 'ws']])) +
  card('JPA đỡ việc gì (ví dụ minh họa)', '<div class="two"><div><h3>Mình viết</h3><pre>boolean existsByStudentIdAndCourseId(\n    Long studentId, Long courseId);</pre></div><div><h3>Hibernate chạy giúp</h3><pre>SELECT 1 FROM enrollments\nWHERE student_id = ? AND course_id = ?\nLIMIT 1;</pre></div></div>') +
  qa([['Vì sao MySQL mà vector lại để ở PostgreSQL (Supabase)?', 'Dữ liệu nghiệp vụ cần quan hệ và giao dịch, MySQL làm tốt. Tìm theo độ giống vector thì pgvector là phần mở rộng của PostgreSQL. Đổi lại phải chạy hai nơi lưu và đồng bộ bằng lessonId.'],
      ['N+1 là gì?', 'Lấy 1 danh sách rồi mỗi phần tử lại bắn thêm 1 câu SQL. Khắc phục bằng fetch join hoặc EntityGraph.']]));

/* ══════════ JWT + Bcrypt ══════════ */
page('jwt', 'Đăng nhập: Bcrypt và JWT', 'Bcrypt giữ mật khẩu, JWT giữ phiên đăng nhập.',
  theory('<b>Bcrypt</b>: băm mật khẩu một chiều, có muối ngẫu nhiên, cố tình chạy chậm. <b>JWT</b>: chuỗi 3 phần <code>header.payload.chữ_ký</code>; server kiểm chữ ký là biết ai, không cần tra phiên.',
    'JWT như vòng tay khu vui chơi: ghi hạng vé, có dấu của quầy. Ai cũng đọc được chữ trên vòng, nhưng sửa là lộ vì dấu không khớp.',
    '<p><code>BCryptPasswordEncoder(12)</code> (2¹² = 4096 vòng). Access token <b>15 phút</b>, refresh token <b>7 ngày</b>, refresh lưu trong Redis và đổi mới mỗi lần dùng.</p>') +
  card('Luồng đăng nhập và làm mới', '<div id="flowJwt"></div>') +
  card('Thử: tự sửa quyền trong token', '<div class="row"><label class="f">Vai trò trong payload <select class="in" id="jwRole"><option>STUDENT</option><option>INSTRUCTOR</option><option>ADMIN</option></select></label><button class="btn primary" id="jwSign">Server cấp token</button><button class="btn" id="jwHack">Kẻ gian sửa thành ADMIN</button></div><div class="jwt" id="jwOut"></div><pre id="jwPay"></pre><div class="verdict" id="jwVer"></div><p class="muted">Payload chỉ mã hóa Base64, <b>không giấu được</b>. Đừng bỏ mật khẩu hay thông tin nhạy cảm vào JWT.</p>') +
  card('Thử: vì sao cần muối', '<div class="row"><input type="text" id="bcPw" value="123456" aria-label="mật khẩu thử"><button class="btn primary" id="bcGo">Hai người cùng đặt mật khẩu này</button></div><pre id="bcOut"></pre><p class="muted">Minh họa bằng SHA-256 trong trình duyệt, không phải thuật toán Bcrypt thật. Ý cần thấy: cùng mật khẩu, khác muối thì ra chuỗi khác.</p>') +
  qa([['Đăng xuất thế nào khi JWT không tra phiên?', 'Xóa refresh token trong Redis. Access token cũ còn sống tối đa 15 phút rồi hết hạn.'],
      ['Token đang để ở đâu phía trình duyệt, có an toàn không?', 'Hiện frontend lưu cả access và refresh token trong <b>localStorage</b>. Điểm yếu: nếu bị XSS thì script đọc được. Giảm thiểu: access sống ngắn, refresh xoay vòng. Hướng cải tiến: để refresh token trong cookie HttpOnly. Nên trả lời thẳng như vậy.'],
      ['Mã hóa và băm khác nhau sao?', 'Mã hóa giải ngược được nếu có khóa. Băm thì không; khi đăng nhập chỉ băm lại rồi so.']]),
  () => {
    Flow($('flowJwt'), { w: 1000, h: 330, nodes: [
      { id: 'b', x: 20, y: 110, w: 180, h: 100, title: 'Trình duyệt', sub: 'giữ 2 token', color: 'http' },
      { id: 's', x: 400, y: 110, w: 200, h: 100, title: 'Spring Boot', sub: 'Spring Security', color: 'http' },
      { id: 'd', x: 780, y: 20, w: 200, h: 90, title: 'MySQL', sub: 'users: mật khẩu đã băm', color: 'plain' },
      { id: 'r', x: 780, y: 220, w: 200, h: 90, title: 'Redis', sub: 'refresh token, TTL 7 ngày', color: 'redis' }],
      scenarios: { a: { label: 'Đăng nhập rồi làm mới', steps: [
        { from: 'b', to: 's', color: 'http', tag: 'HTTPS', label: 'email + mật khẩu', title: '1. Gửi thông tin đăng nhập', desc: 'Mật khẩu chỉ đi lúc này.' },
        { from: 's', to: 'd', color: 'plain', tag: 'Bcrypt', label: 'so với chuỗi băm', title: '2. Kiểm mật khẩu', desc: 'Không giải mã. Bcrypt lấy muối trong chuỗi đã lưu, băm mật khẩu vừa gõ rồi so.' },
        { from: 's', to: 'r', color: 'redis', tag: 'Redis', label: 'lưu refresh token', title: '3. Tạo cặp token', desc: 'Access token (15 phút) mang email, id, roles. Refresh token (7 ngày) được ghi vào Redis để thu hồi được.', set: { r: '1 refresh token' } },
        { from: 's', to: 'b', off: 16, color: 'http', tag: 'Trả về', label: 'access + refresh', title: '4. Trình duyệt nhận token', desc: 'Các request sau gắn <code>Authorization: Bearer …</code>.', set: { b: 'đã đăng nhập' } },
        { from: 'b', to: 's', color: 'bad', tag: '401', label: 'access đã hết hạn', title: '5. Sau 15 phút', desc: 'Server từ chối. Frontend tự gọi làm mới, người dùng không phải đăng nhập lại.' },
        { from: 's', to: 'r', color: 'redis', tag: 'Xoay vòng', label: 'xóa token cũ, ghi token mới', title: '6. Mỗi refresh token chỉ dùng một lần', desc: 'Token cũ bị xóa ngay, nên kẻ lấy được token đã dùng không làm gì được.', set: { r: 'token mới' } }
      ] } } });

    const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    const sign = async data => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('khoa-bi-mat-chi-de-minh-hoa'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return b64(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))))); };
    let token = null;
    const show = async () => {
      const [h, p, s] = token; $('jwOut').innerHTML = '<span class="h">' + h + '</span>.<span class="p">' + p + '</span>.<span class="s">' + s + '</span>';
      $('jwPay').textContent = decodeURIComponent(escape(atob(p.replace(/-/g, '+').replace(/_/g, '/'))));
      const ok = (await sign(h + '.' + p)) === s; $('jwVer').className = 'verdict' + (ok ? '' : ' bad');
      $('jwVer').textContent = ok ? '✔ Chữ ký khớp: server chấp nhận.' : '✖ Chữ ký không khớp: payload đã bị sửa, server từ chối (401).';
    };
    const payload = role => b64(JSON.stringify({ sub: 'hocvien@example.com', id: 7, roles: 'ROLE_' + role, exp: 'sau 15 phút' }));
    $('jwSign').onclick = async () => { const h = b64('{"alg":"HS256"}'), p = payload($('jwRole').value); token = [h, p, await sign(h + '.' + p)]; show(); };
    $('jwHack').onclick = async () => { if (!token) await $('jwSign').onclick(); token = [token[0], payload('ADMIN'), token[2]]; show(); };
    $('jwSign').onclick();

    $('bcGo').onclick = async () => {
      const lines = [];
      for (const who of ['Người A', 'Người B']) {
        const salt = [...crypto.getRandomValues(new Uint8Array(6))].map(x => x.toString(16).padStart(2, '0')).join('');
        const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + $('bcPw').value)))].map(x => x.toString(16).padStart(2, '0')).join('');
        lines.push(who + ': muối ' + salt + ' → ' + h.slice(0, 40) + '…');
      }
      $('bcOut').textContent = lines.join('\n');
    };
    $('bcGo').onclick();
  });

/* ══════════ RBAC ══════════ */
page('rbac', 'RBAC: phân quyền theo vai trò', 'Đăng nhập trả lời "bạn là ai". Phân quyền trả lời "bạn được làm gì".',
  theory('Role-Based Access Control: gán quyền cho vai trò, gán vai trò cho người dùng.', 'Công ty: bảo vệ, nhân viên, giám đốc mở được các cửa khác nhau theo thẻ.',
    '<p><code>enum Role { STUDENT, INSTRUCTOR, ADMIN }</code>, chưa đăng nhập là Khách. Kiểm bằng <code>@PreAuthorize</code> trên API.</p>') +
  card('Hai lớp kiểm tra', chain([['Có token hợp lệ?', 'không: 401', 'redis'], ['Đúng vai trò?', 'không: 403', 'http'], ['Có phải của bạn?', 'ownership / đã ghi danh', 'ai'], ['Cho làm', '', 'ws']]) +
    '<pre>@PreAuthorize("hasRole(\'INSTRUCTOR\')")   // lớp vai trò\n// trong Service: course.getInstructor().getId() phải bằng id người đang đăng nhập   // lớp sở hữu (ví dụ minh họa)</pre>') +
  card('Thử', '<div class="row"><label class="f">Bạn là <select class="in" id="rbWho"><option value="guest">Khách</option><option value="STUDENT" selected>Học viên</option><option value="INSTRUCTOR">Giảng viên</option><option value="ADMIN">Admin</option></select></label><label class="f">muốn <select class="in" id="rbAct"><option value="list">xem danh sách khóa học</option><option value="learn">học bài trong khóa trả phí</option><option value="edit">sửa một khóa học</option><option value="approve">duyệt khóa học lên sàn</option></select></label><label class="f"><input type="checkbox" id="rbOwn"> khóa này của tôi / tôi đã mua</label></div><div class="verdict" id="rbOut"></div>') +
  qa([['Chỉ kiểm vai trò đã đủ chưa?', 'Chưa. Giảng viên A có vai trò INSTRUCTOR vẫn không được sửa khóa của giảng viên B. Phải kiểm thêm quyền sở hữu, nếu thiếu là lỗi IDOR.'],
      ['Ẩn nút trên giao diện có phải bảo mật không?', 'Không. Gọi API trực tiếp vẫn được, nên kiểm ở backend là bắt buộc.']]),
  () => {
    const run = () => {
      const w = $('rbWho').value, a = $('rbAct').value, own = $('rbOwn').checked;
      let code = 200, why = 'Được phép.';
      if (a !== 'list' && w === 'guest') { code = 401; why = 'Chưa đăng nhập.'; }
      else if (a === 'learn' && !own && w !== 'ADMIN') { code = 403; why = 'Chưa mua / chưa ghi danh khóa này.'; }
      else if (a === 'edit') { if (w !== 'INSTRUCTOR') { code = 403; why = 'Sai vai trò.'; } else if (!own) { code = 403; why = 'Đúng vai trò nhưng không phải khóa của bạn.'; } }
      else if (a === 'approve' && w !== 'ADMIN') { code = 403; why = 'Chỉ Admin.'; }
      $('rbOut').className = 'verdict' + (code === 200 ? '' : ' bad');
      $('rbOut').innerHTML = '<b>HTTP ' + code + '</b> · ' + why + ' <span class="muted">(luật rút gọn để minh họa nguyên tắc)</span>';
    };
    ['rbWho', 'rbAct', 'rbOwn'].forEach(i => $(i).onchange = run); run();
  });

/* ══════════ Celery vs Redis Queue ══════════ */
page('celery', 'Celery khác Redis Queue chỗ nào', 'Redis List là cái hộp đựng phiếu. Celery là cả đội thợ cùng quy trình làm việc.',
  theory('<b>Redis List</b>: cấu trúc dữ liệu, bỏ vào một đầu (<code>LPUSH</code>), lấy ra đầu kia (<code>BRPOP</code>). <b>Celery</b>: framework chạy tác vụ nền của Python, dùng một broker (ở đây cũng là Redis) để chuyển việc.',
    'Redis List là cái kẹp phiếu order. Celery là đội bếp: mấy người cùng làm, hỏng thì làm lại, có ca làm định kỳ.',
    '<p>Spring Boot <code>LPUSH</code> JSON → <b>consumer</b> trong FastAPI <code>BRPOP</code> → <code>.delay()</code> → Celery worker (<code>--concurrency=8</code>, <code>prefetch=1</code>, <code>acks_late=True</code>).</p>') +
  card('Vì sao có hai chặng', chain([['Spring Boot (Java)', 'chỉ biết ghi JSON', 'http'], ['Redis List', 'lms:dubbing:jobs', 'redis'], ['FastAPI consumer', 'người phiên dịch', 'ai'], ['Hàng của Celery', 'định dạng Celery, cũng trên Redis', 'redis'], ['Celery worker', 'làm thật', 'ai']]) +
    '<p class="muted">Tin của Celery có định dạng riêng. Để Java gửi JSON đơn giản rồi Python tự giao cho Celery thì hai bên không dính chặt nhau.</p>') +
  card('So sánh', table(['Việc cần', 'Chỉ Redis List', 'Celery (trên Redis)'], [
    ['Giữ việc đang chờ', 'Có', 'Có (nhờ broker)'], ['Chạy nhiều việc cùng lúc', 'Tự viết', 'Cấu hình <code>--concurrency</code>'],
    ['Thử lại khi lỗi', 'Tự viết', 'Có sẵn cơ chế retry'], ['Lấy ra rồi mà worker chết', 'Việc mất luôn khỏi List', 'Chưa xác nhận nên có thể được giao lại'],
    ['Việc định kỳ', 'Không', 'Celery Beat']])) +
  card('Thử: 8 chỗ làm, nhiều job cùng đến', '<div class="row"><label class="f">Số job đến cùng lúc <input type="range" id="ceN" min="1" max="20" value="11"></label><b id="ceNv"></b><label class="f">concurrency <input type="range" id="ceC" min="1" max="12" value="8"></label><b id="ceCv"></b></div><div id="ceOut"></div><p class="muted">Đây là số việc chạy đồng thời. Tăng cao hơn thì tốn RAM/CPU hơn, phải hợp với cấu hình máy chủ (container worker đang giới hạn 1280 MB).</p>') +
  qa([['Vì sao không dùng RabbitMQ hoặc Kafka?', 'Hệ thống đã cần Redis cho Pub/Sub và token, dùng luôn làm broker là đủ cho quy mô khóa luận, đỡ thêm hạ tầng. Đổi lại độ bảo đảm giao tin không mạnh bằng RabbitMQ.'],
      ['Job không bao giờ mất đúng không?', 'Không nên khẳng định vậy. Chặng đầu: consumer lấy ra rồi chết trước khi giao cho Celery thì tin đó mất khỏi List; bản ghi AiJob trong MySQL vẫn còn để phát hiện và chạy lại.']]),
  () => {
    const run = () => {
      const n = +$('ceN').value, c = +$('ceC').value; $('ceNv').textContent = n; $('ceCv').textContent = c;
      const box = (i, cls, sub) => '<div class="box ' + cls + '"><b>Job ' + i + '</b><span>' + sub + '</span></div>';
      let r = '', w = ''; for (let i = 1; i <= n; i++) i <= c ? r += box(i, 'c-ws', 'đang chạy') : w += box(i, 'c-redis', 'chờ');
      $('ceOut').innerHTML = '<h3>Đang chạy</h3><div class="chain">' + r + '</div><h3>Nằm chờ trong hàng</h3><div class="chain">' + (w || '<span class="muted">không có ai phải chờ</span>') + '</div>';
    };
    $('ceN').oninput = run; $('ceC').oninput = run; run();
  });

/* ══════════ Function Calling ══════════ */
page('fc', 'Function Calling: AI chọn hàm, code chạy hàm', 'Cách để LLM dùng dữ liệu thật của hệ thống thay vì bịa.',
  theory('Mình mô tả cho LLM danh sách "công cụ" (tên hàm, tham số). LLM đọc câu hỏi rồi trả về <b>muốn gọi hàm nào với tham số gì</b>. Nó không tự chạy gì cả; code của mình chạy.',
    'Khách nói "tìm quán chay rẻ gần đây", trợ lý điền vào phiếu tìm kiếm: loại = chay, giá = rẻ. Người khác cầm phiếu đi tra.',
    '<p>Trợ lý gợi ý khóa học (<code>api/discovery.py</code>) khai báo hàm <code>search_courses(categorySlug, level, priceType, keyword)</code>. <code>categorySlug</code> chỉ được chọn trong danh mục thật.</p>') +
  card('Luồng hai lượt gọi Gemini', '<div id="flowFc"></div>') +
  card('Thử đóng vai LLM', '<div class="row"><input type="text" id="fcQ" size="46" value="Có khóa lập trình miễn phí cho người mới không?" aria-label="câu hỏi"><button class="btn primary" id="fcGo">Phân tích</button></div><pre id="fcOut"></pre><p class="muted">Ô này chỉ dò từ khóa bằng JavaScript để minh họa hình dạng kết quả, không gọi Gemini.</p>') +
  qa([['Sao không để AI viết SQL luôn?', 'Nguy hiểm: có thể bị dụ chạy lệnh phá dữ liệu hoặc đọc dữ liệu không được phép. Function calling giới hạn AI trong vài tham số đã định.'],
      ['<code>keyword</code> có được gửi xuống backend không?', 'Không. Backend lọc theo categorySlug, level, priceType; sau đó worker xếp hạng lại ứng viên theo độ giống embedding.']]),
  () => {
    Flow($('flowFc'), { w: 1000, h: 300, nodes: [
      { id: 'u', x: 10, y: 100, w: 170, h: 100, title: 'Người dùng', sub: 'hỏi bằng lời', color: 'http' },
      { id: 'w', x: 330, y: 100, w: 200, h: 100, title: 'AI Worker', sub: 'discovery.py', color: 'ai' },
      { id: 'g', x: 760, y: 10, w: 220, h: 90, title: 'Gemini', sub: 'chọn hàm / viết lời', color: 'ai' },
      { id: 'be', x: 760, y: 200, w: 220, h: 90, title: 'Spring Boot', sub: 'GET /api/v1/courses', color: 'http' }],
      scenarios: { a: { label: 'Gợi ý khóa học', steps: [
        { from: 'u', to: 'w', color: 'http', tag: 'Câu hỏi', label: 'khóa lập trình free?', title: '1. Nhận câu hỏi', desc: 'Trước tiên dò dấu hiệu chèn lệnh (prompt injection).' },
        { from: 'w', to: 'g', color: 'ai', tag: 'Lượt 1', label: 'câu hỏi + mô tả hàm', title: '2. Gửi kèm danh sách công cụ', desc: 'Gemini biết nó có một hàm tìm khóa học.' },
        { from: 'g', to: 'w', off: 16, color: 'ai', tag: 'FunctionCall', label: 'search_courses(...)', title: '3. Gemini trả về lời gọi hàm', desc: 'Chưa phải câu trả lời, chỉ là "phiếu yêu cầu".', code: 'search_courses(categorySlug="lap-trinh", level="BEGINNER", priceType="FREE")' },
        { from: 'w', to: 'be', color: 'http', tag: 'Code chạy', label: 'lọc khóa thật', title: '4. Code của mình gọi API thật', desc: 'Chỉ khóa có trong hệ thống mới được trả về.' },
        { from: 'be', to: 'w', off: 16, color: 'http', tag: 'Dữ liệu', label: 'danh sách khóa', title: '5. Xếp hạng lại', desc: 'Sắp các ứng viên theo độ gần nghĩa với câu hỏi.' },
        { from: 'w', to: 'g', off: -16, color: 'ai', tag: 'Lượt 2', label: 'kết quả hàm', title: '6. Gemini viết câu trả lời', desc: 'Dựa trên đúng danh sách vừa lấy.' }
      ] } } });
    const run = () => {
      const q = $('fcQ').value.toLowerCase(), a = {};
      if (/lập trình|code|java|python/.test(q)) a.categorySlug = 'lap-trinh';
      if (/mới|cơ bản|bắt đầu/.test(q)) a.level = 'BEGINNER'; else if (/nâng cao/.test(q)) a.level = 'ADVANCED';
      if (/miễn phí|free/.test(q)) a.priceType = 'FREE'; else if (/trả phí/.test(q)) a.priceType = 'PAID';
      $('fcOut').textContent = JSON.stringify({ functionCall: { name: 'search_courses', args: a } }, null, 2);
    };
    $('fcGo').onclick = run; run();
  });

/* ══════════ Mô hình AI ══════════ */
page('models', 'Chọn mô hình: Whisper qua Groq, Gemini, Azure TTS', 'Ba việc khác nhau: nghe, hiểu và viết, đọc.',
  card('Ba "giác quan" của hệ thống', chain([['Nghe (ASR)', 'whisper-large-v3-turbo trên Groq', 'ai'], ['Hiểu và viết (LLM)', 'Gemini: dịch, rút gọn, mindmap, quiz, gia sư, embedding', 'ai'], ['Đọc (TTS)', 'Azure Speech', 'ai']])) +
  card('Vì sao Groq thay vì WhisperX chạy tại chỗ', table(['Tiêu chí', 'Groq (đang dùng)', 'WhisperX tự chạy'], [
    ['Cần GPU', 'Không, gọi API', 'Nên có, CPU thì rất chậm'], ['Kích thước image', 'khoảng 400 MB', 'khoảng 8 GB'],
    ['Mốc thời gian', 'Theo câu và theo từ', 'Theo từ, rất chính xác (forced alignment)'],
    ['Điểm yếu', 'Phụ thuộc mạng, hạn mức; audio gửi ra ngoài', 'Tốn máy, tự vận hành']]) +
    '<p class="muted">Code vẫn giữ lựa chọn <code>asr_backend = groq | whisperx_local</code> (mặc định groq); bản local chỉ dùng để so sánh.</p>') +
  card('Vì sao Azure Speech thay vì edge-tts', table(['Tiêu chí', 'Azure Speech (đang dùng)', 'edge-tts'], [
    ['Bản chất', 'Dịch vụ chính thức, có khóa API', 'Thư viện dùng ké đường đọc to của trình duyệt Edge, không chính thức'],
    ['Cam kết', 'Có SLA', 'Không, có thể ngừng chạy bất cứ lúc nào'], ['Chi phí', 'Có hạn mức miễn phí, vượt thì trả', 'Miễn phí'], ['Đưa vào sản phẩm', 'Được', 'Rủi ro điều khoản sử dụng']])) +
  qa([['Whisper và Groq khác gì nhau?', 'Whisper là mô hình. Groq là công ty cho thuê phần cứng chạy mô hình đó rất nhanh qua API.'],
      ['Nếu Groq sập thì sao?', 'Công đoạn được thử lại tối đa 3 lần rồi job FAILED, Admin chạy lại được. Không tự chuyển sang WhisperX.'],
      ['Có đo độ chính xác không?', 'Chỉ nêu số có trong báo cáo/bài báo của nhóm. Đừng tự nói một con số WER nếu nhóm chưa đo.']]));

/* ══════════ FFmpeg + Layered Chunking ══════════ */
page('chunk', 'Layered Chunking và FFmpeg', 'Cắt video thành khúc 10 phút để người học nghe được sớm, thay vì chờ cả bài.',
  theory('<b>FFmpeg</b>: công cụ dòng lệnh xử lý âm thanh/video. <b>Layered Chunking</b>: chia bài dài thành từng khúc, xong khúc nào phát khúc đó.',
    'Quán ra món nào bưng món đó, không đợi đủ cả bàn.',
    '<p><code>chunk_minutes = 10</code>. FFmpeg dùng để tách audio, cắt, đổi tốc độ (<code>atempo</code>, giữ nguyên cao độ) và ghép <code>final.mp3</code>. File lên B2: <code>dubbing/{lessonId}/{lang}/chunk_{i}.mp3</code>.</p>') +
  card('Bên trong một khúc', chain([['Cắt audio', 'FFmpeg', 'ai'], ['Nghe', 'Groq Whisper', 'ai'], ['Dịch', 'Gemini', 'ai'], ['Đọc', 'Azure TTS', 'ai'], ['Đo, tính R', 'rút gọn / atempo', 'redis'], ['Ghép theo mốc giờ', 'đệm lặng', 'ai'], ['Tải B2, báo tiến độ', '', 'ws']])) +
  card('So sánh thời điểm bắt đầu nghe được', '<div class="row"><label class="f">Độ dài video <input type="range" id="ckLen" min="10" max="90" step="5" value="40"></label><b id="ckLenV"></b></div><div id="ckOut"></div><p class="muted">Giả sử mỗi khúc 10 phút xử lý hết 2,5 phút (số minh họa, gần với mức 148 đến 181 giây cho khúc đầu mà nhóm đo trong bài báo). Các khúc trong một job chạy <b>lần lượt</b>, chỉ chuẩn bị trước khúc kế tiếp, không phải tất cả cùng lúc.</p>') +
  qa([['Cắt ngang giữa câu thì sao?', 'Đây là rủi ro của việc cắt theo thời gian cố định; trả lời đúng theo những gì nhóm đã xử lý, đừng khẳng định cắt luôn trúng khoảng lặng.'],
      ['Vì sao 10 phút?', 'Cân bằng: ngắn quá thì mất ngữ cảnh khi dịch và gọi API nhiều lần, dài quá thì người học chờ lâu. Là tham số cấu hình được.']]),
  () => {
    const run = () => {
      const len = +$('ckLen').value, n = Math.ceil(len / 10), per = 2.5, total = n * per;
      $('ckLenV').textContent = len + ' phút';
      let h = '';
      for (let i = 0; i < n; i++) h += '<div class="chunk"><b>Khúc ' + (i + 1) + '</b><div class="track"><div class="fill ai" style="left:' + (i / n * 100) + '%;width:' + (100 / n) + '%"></div></div><span>nghe được ở phút ' + ((i + 1) * per).toFixed(1) + '</span></div>';
      h += '<div class="verdict"><b>Không chia khúc:</b> chờ khoảng ' + total.toFixed(1) + ' phút mới nghe được. <b>Chia khúc:</b> nghe được sau khoảng ' + per + ' phút.</div>';
      $('ckOut').innerHTML = h;
    };
    $('ckLen').oninput = run; run();
  });

/* ══════════ Hệ số R ══════════ */
page('rate', 'Công thức R và ngưỡng 1,3', 'Tiếng Việt thường dài hơn tiếng Anh. R cho biết câu đọc dài gấp mấy lần khung thời gian gốc.',
  card('Công thức', '<p class="big">R = T<sub>đọc</sub> / T<sub>gốc</sub></p><p><b>T<sub>đọc</sub></b>: độ dài file giọng đọc, <b>đo thật</b> (số mẫu âm thanh ÷ tần số, pydub trả <code>len(audio)/1000</code>). <b>T<sub>gốc</sub></b>: thời lượng người giảng nói câu đó (end − start). Code tính, không phải AI tính.</p><p class="muted">Ví dụ: câu gốc 4,0 s, giọng Việt đọc 4,8 s → R = 1,2 → tăng tốc 1,2 lần là vừa khung.</p>') +
  card('Luồng quyết định', chain([['Đọc TTS', 'tốc độ thường', 'ai'], ['Đo, tính R', '', 'redis'], ['R > 1,3 và khung ≥ 2 s', 'Gemini rút gọn cả lô, tối đa 2 vòng, đọc lại', 'ai'], ['R > 1,0', 'FFmpeg atempo = min(R; 1,3)', 'http'], ['Ghép', 'theo mốc giờ gốc', 'ws']])) +
  card('Thử', '<div class="row"><label class="f">T gốc <input type="range" id="rtO" min="1" max="10" step="0.1" value="4"></label><b id="rtOv"></b><label class="f">T đọc <input type="range" id="rtT" min="1" max="12" step="0.1" value="4.8"></label><b id="rtTv"></b></div>' +
    '<div class="bar-row"><span>Khung gốc</span><div class="track"><div class="fill ok" id="rtB1"></div></div><b></b></div><div class="bar-row"><span>Giọng đọc</span><div class="track"><div class="fill ai" id="rtB2"></div></div><b></b></div><div class="bar-row"><span>Sau tăng tốc</span><div class="track"><div class="fill" id="rtB3"></div><div class="limit" id="rtL"></div></div><b id="rtV3"></b></div><div class="verdict" id="rtOut"></div>') +
  card('Vì sao ngưỡng 1,3', '<p>Tăng tốc đến khoảng 30% thì người nghe vẫn theo kịp; nhanh hơn nữa tiếng bị dồn, khó hiểu, nhất là bài giảng. Nên quá 1,3 thì <b>sửa nội dung</b> (rút gọn câu) thay vì ép giọng.</p><div class="note warn">Nói đúng mức khi bảo vệ: 1,3 là <b>tham số thiết kế, cấu hình được</b> (BR-DUB-03). Báo cáo không trình bày thí nghiệm người nghe để chứng minh 1,3 là tối ưu.</div>') +
  card('Nếu vẫn không vừa', '<p>Sau rút gọn mà R còn > 1,3: chỉ tăng tốc tối đa 1,3, ghi log cảnh báo. Phần dư đẩy câu sau lùi lại và được bù bằng khoảng lặng. Nếu cả khúc 10 phút vẫn dài hơn khung: tăng tốc cả khúc thêm một chút (có trần), phần còn dư mới cắt, để <b>trễ không lan sang khúc sau</b>.</p>') +
  qa([['Sao dùng atempo mà không bảo TTS đọc nhanh hơn?', 'Bản cũ gọi lại TTS cho từng câu, tốn lượt gọi và thời gian. Bản mới xử lý ngay trên file đã có, giữ cao độ giọng.']]),
  () => {
    const run = () => {
      const o = +$('rtO').value, t = +$('rtT').value, r = t / o, f = Math.min(Math.max(r, 1), 1.3), after = t / f, max = 12;
      $('rtOv').textContent = o.toFixed(1) + ' s'; $('rtTv').textContent = t.toFixed(1) + ' s';
      $('rtB1').style.width = o / max * 100 + '%'; $('rtB2').style.width = t / max * 100 + '%'; $('rtB3').style.width = after / max * 100 + '%';
      $('rtL').style.left = o / max * 100 + '%'; $('rtV3').textContent = after.toFixed(2) + ' s';
      $('rtB3').className = 'fill' + (after > o + 0.01 ? ' bad' : ' ok');
      let msg, cls = '';
      if (r <= 1) msg = 'Vừa khung: giữ nguyên, phần thiếu đệm lặng.';
      else if (r <= 1.3) msg = 'Tăng tốc ' + r.toFixed(2) + ' lần bằng atempo là vừa khung.';
      else if (o >= 2) { msg = 'Quá 1,3 → gửi Gemini rút gọn câu rồi đọc lại (tối đa 2 vòng). Thanh đỏ là trường hợp rút không được.'; cls = ' warn'; }
      else { msg = 'Quá 1,3 nhưng khung dưới 2 s nên không rút gọn: tăng tốc tối đa 1,3, phần dư lấn sang khoảng sau.'; cls = ' warn'; }
      $('rtOut').className = 'verdict' + cls; $('rtOut').innerHTML = '<b>R = ' + r.toFixed(2) + '</b> · ' + msg;
    };
    $('rtO').oninput = run; $('rtT').oninput = run; run();
  });

/* ══════════ Lưu trữ ══════════ */
page('storage', 'Lưu trữ: mỗi loại dữ liệu một chỗ', 'Không có một cơ sở dữ liệu nào giỏi mọi việc.',
  theory('<b>Object storage</b> (Backblaze B2): kho chứa file lớn, truy cập bằng đường dẫn. <b>pgvector</b>: tìm theo độ giống nghĩa. <b>MySQL</b>: dữ liệu có quan hệ. <b>Redis</b>: nhớ tạm, rất nhanh.',
    'Hồ sơ giấy để tủ hồ sơ, hàng cồng kềnh để nhà kho, giấy nhắc việc dán trên bàn.',
    '<p>B2 giữ video và MP3 lồng tiếng; MySQL chỉ giữ <b>đường dẫn</b>. Supabase giữ vector 768 chiều.</p>') +
  card('Cái gì nằm đâu', table(['Dữ liệu', 'Nơi lưu', 'Lý do'], [
    ['Tài khoản, khóa học, ghi danh, AiJob, transcript', 'MySQL', 'Cần quan hệ và giao dịch'], ['Vector của từng câu transcript', 'Supabase pgvector', 'Tìm đoạn gần nghĩa'],
    ['Video, MP3 lồng tiếng', 'Backblaze B2', 'File lớn, rẻ, không làm phình DB'], ['Hàng đợi, tiến độ, refresh token', 'Redis', 'Tạm thời, có hạn dùng']])) +
  card('Đường đi của một file MP3', chain([['AI Worker', 'tạo chunk_0.mp3', 'ai'], ['Backblaze B2', 'lưu file', 'redis'], ['MySQL', 'lưu đường dẫn', 'http'], ['Trình duyệt', 'Dual Player tải từ B2', 'ws']])) +
  qa([['Sao không dùng Pinecone hay vector DB chuyên dụng?', 'Quy mô khóa luận nhỏ, pgvector đủ dùng, lọc theo lesson_id bằng SQL quen thuộc, có sẵn trên Supabase.'],
      ['Sao không lưu video trong DB?', 'DB phình, backup nặng, phát video chậm.']]));

/* ══════════ Menu bên ══════════ */
const MENU = [
  ['', [['overview', 'Bản đồ công nghệ']]],
  ['Kiến trúc', [['t1', 'Event-Driven: luồng lồng tiếng'], ['dual', 'Dual-Service'], ['t4', 'Multi-Agent: agent hay code?']]],
  ['Giao diện', [['fe', 'Next.js, React, Tailwind'], ['player', 'Dual Player'], ['mermaid', 'Mermaid.js']]],
  ['Backend', [['spring', 'Spring Boot, JPA, MySQL'], ['jwt', 'Bcrypt và JWT'], ['rbac', 'RBAC']]],
  ['Hàng đợi, realtime', [['celery', 'Celery và Redis Queue'], ['t2', 'WebSocket và STOMP']]],
  ['AI', [['t3', 'RAG và pgvector (Gia sư)'], ['fc', 'Function Calling'], ['models', 'Groq, Gemini, Azure TTS']]],
  ['Lưu trữ', [['storage', 'Supabase và Backblaze B2']]],
  ['Thuật toán', [['rate', 'Hệ số R, ngưỡng 1,3'], ['chunk', 'Layered Chunking, FFmpeg']]]
];
const done = {};
function show(id) {
  if (!$(id)) id = 'overview';
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === id));
  document.querySelectorAll('#menu button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === id));
  if (inits[id] && !done[id]) { done[id] = 1; inits[id](); }
  if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
  window.scrollTo(0, 0);
}
MENU.forEach(([group, items]) => {
  if (group) { const h = document.createElement('h4'); h.textContent = group; $('menu').appendChild(h); }
  items.forEach(([id, label]) => { const b = document.createElement('button'); b.dataset.tab = id; b.textContent = label; b.onclick = () => show(id); $('menu').appendChild(b); });
});
window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1) || 'overview');

/* ══════════ Ẩn menu, đổi sáng/tối (nhớ lựa chọn) ══════════ */
function paintTools() {
  const hidden = document.body.classList.contains('noside'), dark = document.documentElement.dataset.theme === 'dark';
  $('btnSide').textContent = hidden ? '☰ Hiện menu' : '⟨ Ẩn menu';
  $('btnSide').setAttribute('aria-expanded', !hidden);
  $('btnTheme').textContent = dark ? '☀ Giao diện sáng' : '🌙 Giao diện tối';
}
$('btnSide').onclick = () => { localStorage.setItem('noside', document.body.classList.toggle('noside') ? '1' : ''); paintTools(); };
$('btnTheme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); paintTools(); };
document.body.classList.toggle('noside', localStorage.getItem('noside') === '1');
paintTools();
