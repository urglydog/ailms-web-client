"""Apply the agreed content changes on top of the converted deck.

Pipeline: pptx2html.py -> base.html ; edit.py base.html -> index.html
Every change to the deck lives here so it can be replayed and later ported to the PPTX.
"""
import copy
import os
import sys

from lxml import html as LH

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

NAVY, BLUE, TEXT, RED, GREEN, ORANGE, TEAL = "#21409a", "#2a4ba0", "#22283b", "#d32f2f", "#2e7d32", "#e8590c", "#0b8574"
CARD = "background:#eef2fb;border:1.33px solid #d3dbf0;border-radius:15px"

doc = LH.parse(os.path.join(ROOT, "base.html"))
stage = doc.getroot().get_element_by_id("stage")
S = {int(s.get("data-n")): s for s in stage.findall("section")}


def el(slide, name):
    for e in slide.iter():
        if e.get("data-name") == name:
            return e
    raise KeyError(f"{name} not on slide {slide.get('data-n')}")


def set_text(e, text):
    """Replace the text of the first run inside element e, drop the other runs of that paragraph."""
    p = e.find(".//p")
    spans = [s for s in p.iter("span") if not s.get("class")]
    spans[0].text = text
    for s in spans[1:]:
        s.getparent().remove(s)


def title(slide, text):
    for e in slide.iter():
        n = e.get("data-name") or ""
        if n.startswith("Title"):
            set_text(e, text)
            return


def frag(s):
    return LH.fragment_fromstring(s)


def add(slide, s):
    slide.append(frag(s))


def style_of(e, **kw):
    st = dict(x.split(":", 1) for x in e.get("style").split(";") if ":" in x)
    st.update({k.replace("_", "-"): v for k, v in kw.items()})
    e.set("style", ";".join(f"{k}:{v}" for k, v in st.items()))


def pic(slide, idx=0):
    return [e for e in slide.iter() if "pic" in (e.get("class") or "").split()][idx]


def new_slide(base_n, text):
    """Clone a content slide keeping background, nav pills and title only."""
    s = copy.deepcopy(S[base_n])
    for e in list(s):
        n = e.get("data-name") or ""
        if e.tag == "img" or n.startswith("Title") or (n.startswith("Phan ") and "top:40.32px" in (e.get("style") or "")):
            continue
        s.remove(e)
    title(s, text)
    return s


def card(x, y, w, h, head, body, color=NAVY, bar=None):
    b = f'<div style="position:absolute;left:0;top:0;bottom:0;width:7px;background:{bar};border-radius:15px 0 0 15px"></div>' if bar else ""
    return (f'<div class="el" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;{CARD};padding:10px 16px 10px {22 if bar else 16}px;'
            f'font-family:Arial;color:{TEXT};font-size:16px;line-height:1.3">{b}'
            f'<div style="font-size:18px;font-weight:700;color:{color};margin-bottom:4px">{head}</div>{body}</div>')


def image(x, y, w, h, src, fit="contain", bg="transparent"):
    return (f'<div class="el" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;background:{bg};border-radius:8px;overflow:hidden">'
            f'<img src="{src}" style="width:100%;height:100%;object-fit:{fit}"></div>')


R = lambda t: f'<b style="color:{RED}">{t}</b>'  # noqa: E731

# ---------------- slide 2: mục lục ----------------
toc = {
    "I": "Bối cảnh",
    "II": "Chức năng chính · Kiến trúc",
    "III": "Bản đồ AI · Lồng tiếng · Gia sư · Học liệu · Giám sát thi",
    "IV": "Mối đe dọa và biện pháp",
    "V": "Giám sát · Sao lưu · Hiệu năng",
    "VI": "Kết quả · Hạn chế · Hướng phát triển",
}
for k, v in toc.items():
    p = el(S[2], f"Muc {k}").find(".//p")
    spans = [s for s in p.iter("span") if not s.get("class")]
    spans[-1].text = v
    style_of(spans[-1], margin_left="18px")

# ---------------- new I.2: chi phí (gộp slide 4 và 5) ----------------
cost = new_slide(4, "I.2 Chi phí AI: lồng tiếng một lần, cả lớp dùng chung")
rows = [("Lồng tiếng video 10 phút (lần đầu)", "≈ 5.250 đ", "ước tính"), ("Hỏi gia sư AI", "≈ 250 đ / câu", "đo"),
        ("Tư vấn chọn khóa học", "≈ 40 đ / tin", "đo"), ("Tạo học liệu", "155 – 370 đ / lần", "đo"),
        ("Giám sát thi, bài 30 phút", "≈ 1.000 – 2.000 đ", "đo, tính")]
trs = "".join(f'<tr><td style="padding:7px 10px;border-bottom:1px solid #d3dbf0">{a}</td>'
              f'<td style="padding:7px 10px;border-bottom:1px solid #d3dbf0;color:{RED};font-weight:700">{b}</td>'
              f'<td style="padding:7px 10px;border-bottom:1px solid #d3dbf0;color:#6b7a8f">{c}</td></tr>' for a, b, c in rows)
add(cost, f'<div class="el" style="left:88px;top:192px;width:560px;font-family:Arial;font-size:16px;color:{TEXT}">'
          f'<div style="font-size:18px;font-weight:700;color:{NAVY};margin-bottom:6px">Mỗi lượt dùng tốn bao nhiêu?</div>'
          f'<table style="border-collapse:collapse;width:100%"><tr style="background:{NAVY};color:#fff;font-weight:700">'
          f'<td style="padding:7px 10px">Dịch vụ AI</td><td style="padding:7px 10px">Mỗi lượt</td><td style="padding:7px 10px">Loại số</td></tr>{trs}</table></div>')
for i, (head, big, sub, col) in enumerate([
        ("Lồng tiếng lần đầu", "≈ 525 đ", "mỗi phút video: chép lời, dịch, đọc giọng, tách nhạc", RED),
        ("Thêm ngôn ngữ thứ hai", "≈ 448 đ", "mỗi phút: dùng lại chép lời và nhạc nền đã tách", NAVY),
        ("Học viên xem sau", "0 đ", "nghe bản đã làm sẵn, không gọi AI nữa", GREEN)]):
    add(cost, card(680, 192 + i * 82, 512, 74, f'{head} <span style="font-size:24px;color:{col};margin-left:8px">{big}</span>',
                   f'<span style="color:#55607a">{sub}</span>', color=col, bar=col))
add(cost, card(88, 480, 560, 150, "Đã tối ưu lồng tiếng",
               f'<div style="font-size:28px;font-weight:700;color:{RED}">770 → 525 đ <span style="font-size:16px;color:#55607a">mỗi phút</span>'
               f' <span style="font-size:20px;color:{GREEN};margin-left:10px">giảm 32%</span></div>'
               f'Bỏ phần lệnh thừa gửi kèm khi đọc giọng, vì nhà cung cấp tính tiền theo ký tự', bar=GREEN))
bars = ""
for i, (n, v, red_w, grey_w) in enumerate([("10 học viên", "≈ 19.900 đ", 150, 160), ("100 học viên", "≈ 11.100 đ", 16, 160), ("1.000 học viên", "≈ 10.200 đ", 2, 160)]):
    bars += (f'<div style="margin-top:6px"><b>{n}</b><div style="display:flex;align-items:center;gap:8px;margin-top:2px">'
             f'<div style="width:{red_w}px;height:16px;background:{RED}"></div><div style="width:{grey_w}px;height:16px;background:#7b8aa0;margin-left:-8px"></div>'
             f'<b style="color:{RED}">{v}</b></div></div>')
add(cost, card(680, 440, 512, 196, "Chi phí AI trên mỗi học viên",
               bars))
add(cost, f'<div class="el" style="left:88px;top:420px;width:560px;font-family:Arial;font-size:14px;color:#55607a;line-height:1.35">'
          f'<span style="color:{RED}">■</span> lồng tiếng, chia đều cho cả lớp &nbsp; <span style="color:#7b8aa0">■</span> AI dùng hằng ngày<br>'
          f'Giả định: 1 khóa 10 video × 10 phút, lồng 2 ngôn ngữ; mỗi học viên hỏi 30 câu, tạo học liệu 5 lần, tư vấn 10 tin, thi 1 lần</div>')

# ---------------- II: gộp chức năng chính vào use case ----------------
title(S[7], "II.1 Chức năng chính: 8 nhóm use case")
title(S[8], "II.2 Kiến trúc hệ thống: sơ đồ C4 mức container")
title(S[9], "Phụ lục: Thanh toán, rút tiền, hoàn tiền và chứng từ")

# ---------------- III. bản đồ AI: làm nổi bật 4 chức năng cốt lõi ----------------
for n in ["Chuc nang Lồng tiếng", "Chuc nang Gia sư", "Chuc nang Học liệu", "Chuc nang Giám sát thi"]:
    g = el(S[10], n).find("div")
    style_of(g, box_shadow="0 0 0 6px #ffc20e")
set_text(el(S[10], "Text Placeholder 4"), "Viền vàng: 4 chức năng AI cốt lõi")

# ---------------- III.1 lồng tiếng: thuật toán (mới) ----------------
algo = new_slide(11, "III.1 Lồng tiếng AI: pipeline và thuật toán")
add(algo, image(130, 184, 1020, 346, "assets/diagrams/slide_dubbing.png"))
for i, (h, b) in enumerate([
        ("Layered Chunking", "Cắt video thành đoạn 10 phút có gối đầu; " + R("học ngay đoạn đầu") + ", đoạn sau chạy nền"),
        ("Tốc độ đọc thích ứng", "Đọc xong mới đo R; dài hơn " + R("tối đa 30%") + " thì tăng tốc, quá mức đó AI rút gọn câu rồi đọc lại"),
        ("Dual Player", "Video gốc tắt tiếng + file MP3 lồng tiếng; " + R("lệch quá 0,2 giây") + " thì trình phát tự chỉnh lại tiếng")]):
    add(algo, card(88 + i * 372, 538, 360, 98, h, f'<span style="font-size:15px">{b}</span>', bar=[NAVY, ORANGE, GREEN][i]))

# ---------------- III.2 lồng tiếng: giao diện ----------------
title(S[11], "III.2 Lồng tiếng AI: giao diện và kết quả đo")
p = pic(S[11])
for c in list(p):
    p.remove(c)
p.append(frag('<img src="assets/img/trinh_phat_crop.png" style="position:static;width:100%;height:100%;object-fit:contain;background:#f3f5fa">'))
set_text(el(S[11], "Co so do"), "Kết quả đo trên 4 bài tiếng Việt (≈ 50 phút)")
for n in ("Xử lý mỗi phút video", "Lệch thời gian mỗi câu", "Lần gọi AI dịch", "Nghe được đoạn đầu sau"):
    ps = el(S[11], "So " + n).findall(".//p")
    sp = ps[1].findall("span")
    for x in sp[:-1]:
        ps[1].remove(x)
for e in [e for e in S[11] if (e.get("data-name") or "").startswith("Giam ")]:
    S[11].remove(e)

# ---------------- III.3 gia sư: thay ảnh bằng sơ đồ RAG ----------------
title(S[12], "III.3 Gia sư AI và tư vấn khóa học")
p = pic(S[12])
p.getparent().remove(p)
add(S[12], image(88, 190, 1104, 267, "assets/diagrams/slide_tutor.png"))
style_of(el(S[12], "Gia su AI"), left="88px", top="466px", width="640px", height="84px")
gs = el(S[12], "Gia su AI").find('div[@class="tx"]')
for c in list(gs):
    gs.remove(c)
gs.append(frag(f'<div style="font-family:Arial;font-size:16px;color:{TEXT};line-height:1.35"><b style="font-size:18px;color:{NAVY}">Gia sư AI</b> '
               f'trả lời theo {R("lời thoại bài đang học")}, kèm mốc thời gian bấm để tua; nhớ {R("10 lượt")} gần nhất, nhận tệp đính kèm</div>'))
style_of(gs, padding="8px 14px", justify_content="center")
style_of(el(S[12], "Tu van"), left="744px", top="466px", width="448px", height="84px")
for n in ("Dung chung chep loi", "Vach chep loi"):
    style_of(el(S[12], n), top="562px", height="70px")

# ---------------- III.4 học liệu: luồng tạo (mới) + III.5 giao diện ----------------
mat = new_slide(13, "III.4 Học liệu AI: Creator Agent tạo từ bản chép lời")
add(mat, image(140, 188, 1000, 338, "assets/diagrams/slide_materials.png"))
for i, (h, b, c) in enumerate([
        ("Không chép lời lại", "Dùng bản chép lời đã có khi tải video lên", TEAL),
        ("Chọn phạm vi", "Tạo học liệu cho " + R("cả khóa, một chương hoặc một bài") + " tùy nhu cầu", ORANGE),
        ("Giảng viên giữ quyền", "Quiz AI phải được giảng viên xem, sửa rồi mới phân phối", GREEN)]):
    add(mat, card(88 + i * 372, 548, 360, 82, h, f'<span style="font-size:15px">{b}</span>', color=c, bar=c))
title(S[13], "III.5 Học liệu AI: Mindmap, Flashcard, Quiz")

# ---------------- III.6 giám sát thi: luồng (mới) + III.7 giao diện ----------------
pro = new_slide(14, "III.6 Giám sát thi AI: luồng xử lý")
add(pro, image(140, 190, 1000, 289, "assets/diagrams/slide_proctor.png"))
for i, (h, b, c) in enumerate([
        ("Phần lớn chạy trên trình duyệt", "Chuyển tab, sao chép dán, MediaPipe: " + R("không tốn tiền"), NAVY),
        ("Chỉ gửi ảnh khi cần", "Gemini xem " + R("khung hình ngẫu nhiên") + " hoặc khi trình duyệt thấy bất thường; không lưu ảnh", ORANGE),
        ("Con người quyết định", "Máy chỉ tự nộp khi chạm ngưỡng; " + R("giảng viên xem video rồi kết luận"), GREEN)]):
    add(pro, card(88 + i * 372, 520, 360, 100, h, f'<span style="font-size:15px">{b}</span>', color=c, bar=c))
title(S[14], "III.7 Giám sát thi AI: giao diện")
for n in ("Chi phi giam sat", "TextBox 24"):
    S[14].remove(el(S[14], n))

# ---------------- IV: một slide bảo mật ----------------
title(S[16], "IV. Bảo mật: mối đe dọa và biện pháp")

# ---------------- VI.1: thêm số liệu kiểm thử ----------------
t = el(S[18], "TextBox 18")
ps = t.findall(".//p")
set_text(t, "Chạy thật, kiểm thử đầy đủ")
sub = [s for s in ps[-1].iter("span") if not s.get("class")]
sub[0].text = "Máy chủ riêng + Vercel · test FE 800/800, BE 1.299/1.299"
for s in sub[1:]:
    s.getparent().remove(s)
sp = el(S[18], "TextBox 67").findall(".//p")[1].findall("span")
sp[1].text = "16,2 s"

# ---------------- thứ tự mới ----------------
order = [S[1], S[2], S[3], S[7], S[8], S[10], algo, S[11], S[12], mat, S[13], pro, S[14],
         S[16], S[17], S[18], S[19], S[20], S[9]]
for s in list(stage.findall("section")):
    stage.remove(s)
for i, s in enumerate(order, 1):
    s.set("id", f"s{i}")
    s.set("data-n", str(i))
    stage.append(s)

out = os.path.join(ROOT, "index.html")
doc.write(out, encoding="utf-8", method="html", doctype="<!doctype html>")
print("slides:", len(order))


