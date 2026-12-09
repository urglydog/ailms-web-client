"""Generate the slide diagrams as .drawio files and export PNG with draw.io desktop.

Usage: py diagrams.py
Writes diagrams/<name>.drawio and assets/diagrams/<name>.png next to this tools folder.
"""
import html
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
EXE = os.environ.get("DRAWIO_EXE", r"C:\Program Files\WindowsApps\draw.io.draw.ioDiagrams_32.8.0.0_x64__1zh33159kp73c\app\draw.io.exe")

BLUE, NAVY, TEAL, ORANGE, RED, GREY = "#2A4BA0", "#1B2A5E", "#0B8574", "#E8590C", "#D32F2F", "#6B7A8F"
KIND = {
    # fill, stroke, font colour
    "step": ("#EAF0FB", BLUE, "#14213D"),
    "ai": ("#FFF1E6", ORANGE, "#7A2E00"),
    "store": ("#E3F4F1", TEAL, "#0B4F45"),
    "user": (NAVY, NAVY, "#FFFFFF"),
    "out": ("#E8F5E9", "#2E7D32", "#1B5E20"),
    "warn": ("#FDECEA", RED, "#8E1B1B"),
}
SIDE = {"r": (1, 0.5), "l": (0, 0.5), "t": (0.5, 0), "b": (0.5, 1), "b1": (0.25, 1)}


def build(name, nodes, edges):
    cells = ['<mxCell id="0"/><mxCell id="1" parent="0"/>']
    for nid, (label, kind, x, y, w, h, *shape) in nodes.items():
        fill, stroke, font = KIND[kind]
        sh = shape[0] if shape else "rounded=1;arcSize=12;"
        style = (f"{sh}whiteSpace=wrap;html=1;fillColor={fill};strokeColor={stroke};fontColor={font};"
                 f"strokeWidth=2;fontFamily=Arial;fontSize=17;")
        cells.append(f'<mxCell id="{nid}" value="{html.escape(label)}" style="{style}" vertex="1" parent="1">'
                     f'<mxGeometry x="{x}" y="{y}" width="{w}" height="{h}" as="geometry"/></mxCell>')
    for i, (s, t, label, ex, en, *opt) in enumerate(edges):
        st = (f"edgeStyle=orthogonalEdgeStyle;rounded=1;html=1;strokeColor={BLUE};strokeWidth=2;endArrow=block;endFill=1;"
              f"fontFamily=Arial;fontSize=15;fontColor={NAVY};labelBackgroundColor=#FFFFFF;")
        if ex:
            st += f"exitX={SIDE[ex][0]};exitY={SIDE[ex][1]};exitDx=0;exitDy=0;"
        if en:
            st += f"entryX={SIDE[en][0]};entryY={SIDE[en][1]};entryDx=0;entryDy=0;"
        if opt and opt[0] == "dash":
            st += "dashed=1;"
        pts = opt[0] if opt and isinstance(opt[0], list) else []
        arr = ("<Array as=\"points\">" + "".join(f'<mxPoint x="{a}" y="{b}"/>' for a, b in pts) + "</Array>") if pts else ""
        cells.append(f'<mxCell id="e{i}" value="{html.escape(label)}" style="{st}" edge="1" parent="1" source="{s}" target="{t}">'
                     f'<mxGeometry relative="1" as="geometry">{arr}</mxGeometry></mxCell>')
    xml = (f'<mxfile host="slides"><diagram id="{name}" name="{name}"><mxGraphModel><root>'
           f'{"".join(cells)}</root></mxGraphModel></diagram></mxfile>')
    src = os.path.join(ROOT, "diagrams", f"{name}.drawio")
    os.makedirs(os.path.dirname(src), exist_ok=True)
    with open(src, "w", encoding="utf-8") as f:
        f.write(xml)
    out = os.path.join(ROOT, "assets", "diagrams", f"{name}.png")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run([EXE, "-x", "-f", "png", "-s", "2", "--crop", "-b", "6", "-o", out, src], capture_output=True, timeout=180)
    print(name, os.path.exists(out))


RHOMBUS = "rhombus;"
CYL = "shape=cylinder3;boundedLbl=1;size=10;"

# 1. Pipeline lồng tiếng (snake layout: row 1 left→right, row 2 right→left)
build("slide_dubbing", {
    "A": ("Video bài giảng<br>mp4 / YouTube", "user", 0, 0, 170, 76),
    "B": ("<b>Layered Chunking</b><br>cắt đoạn 10 phút, gối đầu", "step", 220, 0, 200, 76),
    "Q": ("Celery + Redis<br>mỗi bài 1 job", "store", 470, -4, 160, 84, CYL),
    "C": ("<b>Chép lời</b><br>Whisper · mốc từng từ", "ai", 680, 0, 210, 76),
    "D": ("<b>Dịch / rút gọn</b><br>Gemini · theo ngữ cảnh", "ai", 940, 0, 220, 76),
    "T": ("<b>Đọc giọng</b><br>Azure TTS", "ai", 970, 130, 160, 70),
    "X": ("<b>Đo thời lượng</b><br>R = D<sub>đọc</sub> / D<sub>gốc</sub>", "step", 950, 240, 200, 70),
    "R": ("<b>So sánh R</b>", "step", 720, 215, 150, 120, RHOMBUS),
    "R1": ("R ≤ 1,0: giữ tốc độ,<br>chèn khoảng lặng", "step", 440, 186, 240, 56),
    "R2": ("1,0 &lt; R ≤ 1,3: FFmpeg<br>tăng tốc (atempo)", "step", 440, 264, 240, 56),
    "S": ("Tách nhạc nền<br>(GPU thuê)", "ai", 220, 340, 160, 70),
    "M": ("<b>Ghép</b> tiếng + nhạc<br>chunk_i.mp3", "step", 215, 218, 180, 70),
    "P": ("<b>Dual Player</b><br>video tắt tiếng + MP3<br>học được từ đoạn đầu", "out", 0, 208, 180, 90),
}, [
    ("A", "B", "", "r", "l"), ("B", "Q", "", "r", "l"), ("Q", "C", "", "r", "l"), ("C", "D", "", "r", "l"),
    ("D", "T", "", "b", "t", [(1050, 100)]), ("T", "X", "", "b", "t"), ("X", "R", "", "l", "r"),
    ("R", "D", "R > 1,3: rút gọn câu, đọc lại", "t", "b1", [(795, 108), (995, 108)]),
    ("R", "R1", "", "l", "r"), ("R", "R2", "", "l", "r"),
    ("R1", "M", "", "l", "r", [(428, 214), (428, 253)]), ("R2", "M", "", "l", "r", [(428, 292), (428, 253)]),
    ("Q", "S", "", "b", "r", [(550, 120), (408, 120), (408, 375)]), ("S", "M", "", "t", "b"), ("M", "P", "", "l", "r"),
])

# 2. Gia sư AI (RAG)
build("slide_tutor", {
    "H": ("Học viên hỏi<br>khi đang xem bài", "user", 0, 0, 180, 80),
    "G": ("Kiểm quyền, hạn mức;<br>bọc tin nhắn<br>chống chèn lệnh", "step", 230, 0, 210, 80),
    "E": ("<b>Tìm lời thoại liên quan</b><br>pgvector · cosine ≥ 0,7<br>tối đa 5 đoạn", "store", 490, 0, 240, 80),
    "O": ("Tìm sang các bài<br>khác của khóa", "step", 790, 0, 190, 80),
    "L": ("<b>Gemini trả lời gợi mở</b><br>(Socratic)", "ai", 490, 150, 240, 76),
    "K": ("Câu trả lời kèm<br>mốc thời gian [04:15]", "step", 230, 150, 210, 76),
    "V": ("Bấm mốc: video<br>tua tới đúng giây", "out", 0, 150, 180, 76),
}, [
    ("H", "G", "", "r", "l"), ("G", "E", "", "r", "l"), ("E", "O", "không thấy", "r", "l"),
    ("E", "L", "có trong bài", "b", "t"), ("O", "L", "", "b", "r"), ("L", "K", "", "l", "r"), ("K", "V", "", "l", "r"),
])

# 3. Học liệu AI (multi-agent)
build("slide_materials", {
    "T": ("Bản chép lời<br>đã có sẵn", "store", 0, 100, 160, 90, CYL),
    "O": ("<b>Orchestrator</b><br>chọn phạm vi<br>khóa / chương / bài", "step", 210, 100, 200, 90),
    "C": ("<b>Creator Agent</b><br>Gemini", "ai", 460, 106, 180, 78),
    "M": ("<b>Mindmap</b><br>mã Mermaid → SVG", "out", 710, 0, 220, 70),
    "F": ("<b>Flashcard</b><br>ôn ngắt quãng SM-2", "out", 710, 110, 220, 70),
    "Q": ("<b>Quiz</b><br>giảng viên duyệt,<br>rồi phân phối", "out", 710, 220, 220, 80),
    "X": ("Sai định dạng:<br>kiểm lại, thử 1 lần", "warn", 460, 240, 180, 64),
}, [
    ("T", "O", "", "r", "l"), ("O", "C", "", "r", "l"),
    ("C", "M", "", "r", "l"), ("C", "F", "", "r", "l"), ("C", "Q", "", "r", "l"),
    ("C", "X", "", "b", "t", "dash"),
])

# 4. Giám sát thi
build("slide_proctor", {
    "S": ("Học viên làm bài<br>toàn màn hình", "user", 0, 30, 170, 80),
    "B": ("<b>Trên trình duyệt (miễn phí)</b><br>chuyển tab · thoát toàn màn hình<br>sao chép dán · MediaPipe mặt, vật thể", "step", 220, 20, 300, 100),
    "AI": ("<b>Gemini xem khung hình</b><br>ngẫu nhiên 30–60 giây, hoặc<br>ngay khi 3 lần quét liền bất thường", "ai", 580, 20, 290, 100),
    "V": ("Ghi vi phạm<br>+ video bằng chứng", "step", 620, 180, 210, 76),
    "N": ("Đạt ngưỡng<br>giảng viên đặt:<br>tự nộp bài", "warn", 330, 175, 200, 86),
    "GV": ("<b>Giảng viên</b><br>xem lại video,<br>rồi kết luận", "out", 40, 175, 200, 86),
}, [
    ("S", "B", "", "r", "l"), ("B", "AI", "", "r", "l"), ("AI", "V", "", "b", "t"),
    ("V", "N", "", "l", "r"), ("N", "GV", "", "l", "r"),
])

