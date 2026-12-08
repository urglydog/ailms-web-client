"""Convert AI-Powered_LMS.pptx into a static HTML deck (1280x720 per slide).

Usage: py pptx2html.py <deck.pptx> <bg_png_dir> <out_dir>
bg_png_dir holds SlideN.PNG exports of the deck with every slide shape removed
(so only the layout/master artwork remains).
"""
import html
import os
import re
import shutil
import sys
import zipfile

from lxml import etree

NS = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "rel": "http://schemas.openxmlformats.org/package/2006/relationships",
}
EMU = 9525  # EMU per px at 1280px width
A = "{%s}" % NS["a"]


def px(v):
    return round(int(v) / EMU, 2)


class Deck:
    def __init__(self, path):
        self.z = zipfile.ZipFile(path)
        theme = self.xml("ppt/theme/theme1.xml")
        self.scheme = {}
        for el in theme.find(".//a:clrScheme", NS):
            c = el[0]
            self.scheme[etree.QName(el).localname] = c.get("lastClr") or c.get("val")
        alias = {"tx1": "dk1", "bg1": "lt1", "tx2": "dk2", "bg2": "lt2"}
        for k, v in alias.items():
            self.scheme[k] = self.scheme[v]
        self.scheme["phClr"] = "000000"

    def xml(self, name):
        return etree.fromstring(self.z.read(name))

    def rels(self, part):
        d, f = part.rsplit("/", 1)
        name = f"{d}/_rels/{f}.rels"
        out = {}
        if name in self.z.namelist():
            for r in self.xml(name):
                tgt = r.get("Target")
                if r.get("TargetMode") != "External":
                    tgt = os.path.normpath(os.path.join(d, tgt)).replace("\\", "/")
                out[r.get("Id")] = (r.get("Type").rsplit("/", 1)[1], tgt)
        return out

    # ---------- colours ----------
    def color(self, holder):
        """holder: element that may contain solidFill/srgbClr/schemeClr child."""
        if holder is None:
            return None
        c = holder.find("a:srgbClr", NS)
        if c is None:
            c = holder.find("a:schemeClr", NS)
        if c is None:
            c = holder.find("a:sysClr", NS)
        if c is None:
            return None
        tag = etree.QName(c).localname
        if tag == "srgbClr":
            hexv = c.get("val")
        elif tag == "sysClr":
            hexv = c.get("lastClr", "000000")
        else:
            hexv = self.scheme.get(c.get("val"), "000000")
        r, g, b = (int(hexv[i:i + 2], 16) for i in (0, 2, 4))
        alpha = 1.0
        for m in c:
            n, v = etree.QName(m).localname, int(m.get("val", "0")) / 100000
            if n == "lumMod":
                r, g, b = (x * v for x in (r, g, b))
            elif n == "lumOff":
                r, g, b = (x + 255 * v for x in (r, g, b))
            elif n == "tint":
                r, g, b = (x + (255 - x) * (1 - v) for x in (r, g, b))
            elif n == "shade":
                r, g, b = (x * v for x in (r, g, b))
            elif n == "alpha":
                alpha = v
        r, g, b = (max(0, min(255, round(x))) for x in (r, g, b))
        if alpha < 1:
            return f"rgba({r},{g},{b},{alpha:.2f})"
        return f"#{r:02x}{g:02x}{b:02x}"


class SlideConv:
    def __init__(self, deck, idx, part, out_dir):
        self.d = deck
        self.idx = idx
        self.part = part
        self.out = out_dir
        self.root = deck.xml(part)
        self.rels = deck.rels(part)
        self.layout_part = next(t for k, (ty, t) in self.rels.items() if ty == "slideLayout")
        self.layout = deck.xml(self.layout_part)
        lrels = deck.rels(self.layout_part)
        self.master_part = next(t for ty, t in lrels.values() if ty == "slideMaster")
        self.master = deck.xml(self.master_part)
        self.html = []

    # placeholder lookup
    def ph_of(self, sp):
        ph = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
        return ph

    def find_ph(self, tree, ph):
        typ, idx = ph.get("type", "body"), ph.get("idx")
        for sp in tree.iter("{%s}sp" % NS["p"]):
            q = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
            if q is None:
                continue
            if idx is not None and q.get("idx") == idx:
                return sp
        for sp in tree.iter("{%s}sp" % NS["p"]):
            q = sp.find("p:nvSpPr/p:nvPr/p:ph", NS)
            if q is not None and q.get("type", "body") == typ:
                return sp
        return None

    def inherited(self, sp):
        ph = self.ph_of(sp)
        if ph is None:
            return []
        chain = []
        lsp = self.find_ph(self.layout, ph)
        if lsp is not None:
            chain.append(lsp)
            lph = self.ph_of(lsp)
            msp = self.find_ph(self.master, lph if lph is not None else ph)
            if msp is not None:
                chain.append(msp)
        return chain

    def xfrm(self, sp):
        for el in [sp] + self.inherited(sp):
            x = el.find(".//a:xfrm", NS)
            if x is None:
                x = el.find("p:xfrm", NS)
            if x is not None and x.find("a:off", NS) is not None:
                return x
        return None

    # ---------- style helpers ----------
    def fill_css(self, sppr, style):
        if sppr is None:
            return ""
        if sppr.find("a:noFill", NS) is not None:
            return ""
        sf = sppr.find("a:solidFill", NS)
        if sf is not None:
            return self.d.color(sf) or ""
        gf = sppr.find("a:gradFill", NS)
        if gf is not None:
            stops = []
            for gs in gf.findall("a:gsLst/a:gs", NS):
                stops.append(f"{self.d.color(gs)} {int(gs.get('pos')) / 1000:.0f}%")
            ang = gf.find("a:lin", NS)
            deg = (int(ang.get("ang")) / 60000 + 90) if ang is not None else 180
            return f"linear-gradient({deg:.0f}deg,{','.join(stops)})"
        if style is not None and sppr.find("a:blipFill", NS) is None:
            fr = style.find("a:fillRef", NS)
            if fr is not None and fr.get("idx") != "0":
                return self.d.color(fr) or ""
        return ""

    def line(self, sppr, style):
        """return (width_px, color, dash) or None"""
        ln = sppr.find("a:ln", NS) if sppr is not None else None
        if ln is not None and ln.find("a:noFill", NS) is not None:
            return None
        col = None
        if ln is not None:
            sf = ln.find("a:solidFill", NS)
            if sf is not None:
                col = self.d.color(sf)
        if col is None and style is not None:
            lr = style.find("a:lnRef", NS)
            if lr is not None and lr.get("idx") != "0":
                col = self.d.color(lr)
        if col is None:
            return None
        w = int(ln.get("w", "12700")) if ln is not None else 9525
        dash = ln.find("a:prstDash", NS) if ln is not None else None
        return (max(0.5, round(w / EMU, 2)), col, dash.get("val") if dash is not None else "solid")

    # ---------- text ----------
    def lvl_props(self, sp, lvl, kind):
        """Collect inherited pPr/defRPr for a paragraph level from layout/master."""
        out = []
        for el in self.inherited(sp):
            ls = el.find("p:txBody/a:lstStyle", NS)
            if ls is not None:
                p = ls.find(f"a:lvl{lvl + 1}pPr", NS)
                if p is not None:
                    out.append(p)
        tx = self.master.find("p:txStyles", NS)
        ph = self.ph_of(sp)
        if ph is not None and tx is not None:
            t = ph.get("type", "body")
            key = "titleStyle" if t in ("title", "ctrTitle") else "bodyStyle"
            p = tx.find(f"p:{key}/a:lvl{lvl + 1}pPr", NS)
            if p is not None:
                out.append(p)
        elif tx is not None and kind == "other":
            p = tx.find(f"p:otherStyle/a:lvl{lvl + 1}pPr", NS)
            if p is not None:
                out.append(p)
        return out

    def text_html(self, sp, txbody, font_color_default):
        parts = []
        own_ls = txbody.find("a:lstStyle", NS)
        for p in txbody.findall("a:p", NS):
            ppr = p.find("a:pPr", NS)
            lvl = int(ppr.get("lvl", "0")) if ppr is not None else 0
            chain = []
            if ppr is not None:
                chain.append(ppr)
            if own_ls is not None:
                q = own_ls.find(f"a:lvl{lvl + 1}pPr", NS)
                if q is not None:
                    chain.append(q)
            chain += self.lvl_props(sp, lvl, "other")

            def pget(attr, default=None):
                for c in chain:
                    if c.get(attr) is not None:
                        return c.get(attr)
                return default

            def pchild(path):
                for c in chain:
                    e = c.find(path, NS)
                    if e is not None:
                        return e
                return None

            algn = {"ctr": "center", "r": "right", "just": "justify"}.get(pget("algn", "l"), "left")
            marl = px(pget("marL", "0"))
            indent = px(pget("indent", "0"))
            css = [f"text-align:{algn}", f"padding-left:{marl}px", f"text-indent:{indent}px"]
            ls = pchild("a:lnSpc")
            if ls is not None:
                pct = ls.find("a:spcPct", NS)
                pts = ls.find("a:spcPts", NS)
                if pct is not None:
                    css.append(f"line-height:{int(pct.get('val')) / 100000 * 1.2:.3f}")
                elif pts is not None:
                    css.append(f"line-height:{int(pts.get('val')) / 100 * 4 / 3:.1f}px")
            else:
                css.append("line-height:1.2")
            for tag, prop in (("a:spcBef", "margin-top"), ("a:spcAft", "margin-bottom")):
                e = pchild(tag)
                if e is not None and e.find("a:spcPts", NS) is not None:
                    css.append(f"{prop}:{int(e.find('a:spcPts', NS).get('val')) / 100 * 4 / 3:.1f}px")
            defr = [c.find("a:defRPr", NS) for c in chain]
            defr = [x for x in defr if x is not None]

            def rprop(rpr, attr, default=None):
                for c in ([rpr] if rpr is not None else []) + defr:
                    if c.get(attr) is not None:
                        return c.get(attr)
                return default

            def rcolor(rpr):
                for c in ([rpr] if rpr is not None else []) + defr:
                    sf = c.find("a:solidFill", NS)
                    if sf is not None:
                        return self.d.color(sf)
                return font_color_default

            bullet = ""
            bu = pchild("a:buChar")
            if bu is not None and pchild("a:buNone") is None or (bu is not None and ppr is not None and ppr.find("a:buNone", NS) is None):
                if ppr is None or ppr.find("a:buNone", NS) is None:
                    bc = pchild("a:buClr")
                    bcol = self.d.color(bc) if bc is not None else None
                    bullet = f'<span class="bu" style="width:{-indent}px;margin-left:0{";color:" + bcol if bcol else ""}">{html.escape(bu.get("char"))}</span>'
            runs = []
            first_sz = None
            for r in p:
                n = etree.QName(r).localname
                if n == "br":
                    runs.append("<br>")
                    continue
                if n not in ("r", "fld"):
                    continue
                rpr = r.find("a:rPr", NS)
                sz = int(rprop(rpr, "sz", "1800")) / 100
                first_sz = first_sz or sz
                st = [f"font-size:{sz * 4 / 3:.2f}px"]
                if rprop(rpr, "b") == "1":
                    st.append("font-weight:700")
                if rprop(rpr, "i") == "1":
                    st.append("font-style:italic")
                if rprop(rpr, "strike", "noStrike") != "noStrike":
                    st.append("text-decoration:line-through")
                col = rcolor(rpr)
                if col:
                    st.append(f"color:{col}")
                spc = rprop(rpr, "spc")
                if spc:
                    st.append(f"letter-spacing:{int(spc) / 100 * 4 / 3:.2f}px")
                t = r.find("a:t", NS)
                runs.append(f'<span style="{";".join(st)}">{html.escape(t.text or "") if t is not None else ""}</span>')
            if not runs:
                epr = p.find("a:endParaRPr", NS)
                sz = int(rprop(epr, "sz", "1800")) / 100
                runs.append(f'<span style="font-size:{sz * 4 / 3:.2f}px">&#8203;</span>')
            if bullet:
                css = [c for c in css if not c.startswith("text-indent")]
                css.append(f"padding-left:{marl + indent}px")
                parts.append(f'<p class="bp" style="{";".join(css)}">{bullet}<span class="bt">{"".join(runs)}</span></p>')
            else:
                parts.append(f'<p style="{";".join(css)}">{"".join(runs)}</p>')
        return "".join(parts)

    def body_box(self, sp, txbody, w, h, font_col):
        bp = txbody.find("a:bodyPr", NS)
        chain = [bp] + [e.find("p:txBody/a:bodyPr", NS) for e in self.inherited(sp)]
        chain = [c for c in chain if c is not None]

        def g(a, d):
            for c in chain:
                if c.get(a) is not None:
                    return c.get(a)
            return d

        l, r, t, b = (px(g(k, dv)) for k, dv in (("lIns", 91440), ("rIns", 91440), ("tIns", 45720), ("bIns", 45720)))
        anchor = {"ctr": "center", "b": "flex-end"}.get(g("anchor", "t"), "flex-start")
        vert = g("vert", "horz")
        wrap = g("wrap", "square")
        inner = self.text_html(sp, txbody, font_col)
        style = f"padding:{t}px {r}px {b}px {l}px;justify-content:{anchor}"
        if wrap == "none":
            style += ";white-space:nowrap"
        if vert in ("vert270", "vert"):
            return f'<div class="tx" style="{style};writing-mode:vertical-rl;transform:rotate({"180deg" if vert == "vert270" else "0"})">{inner}</div>'
        return f'<div class="tx" style="{style}">{inner}</div>'

    # ---------- geometry ----------
    def geom_clip(self, geom, w, h, av):
        if geom == "rightArrow":
            a1 = av.get("adj1", 50000) / 100000
            a2 = av.get("adj2", 50000) / 100000 * min(w, h)
            y1, y2 = h * (1 - a1) / 2, h * (1 + a1) / 2
            x = w - a2
            return f"polygon(0 {y1}px,{x}px {y1}px,{x}px 0,{w}px 50%,{x}px {h}px,{x}px {y2}px,0 {y2}px)"
        if geom == "triangle":
            return "polygon(50% 0,100% 100%,0 100%)"
        if geom == "flowChartOffpageConnector":
            return "polygon(0 0,100% 0,100% 80%,50% 100%,0 80%)"
        if geom == "chevron":
            return "polygon(0 0,75% 0,100% 50%,75% 100%,0 100%,25% 50%)"
        return None

    def emit_sp(self, sp, z):
        x = self.xfrm(sp)
        if x is None:
            return
        off, ext = x.find("a:off", NS), x.find("a:ext", NS)
        L, T, W, H = px(off.get("x")), px(off.get("y")), px(ext.get("cx")), px(ext.get("cy"))
        rot = int(x.get("rot", "0")) / 60000
        sppr = sp.find("p:spPr", NS)
        style = sp.find("p:style", NS)
        pg = sppr.find("a:prstGeom", NS) if sppr is not None else None
        geom = pg.get("prst") if pg is not None else "rect"
        av = {}
        if pg is not None:
            for gd in pg.findall("a:avLst/a:gd", NS):
                m = re.search(r"val (-?\d+)", gd.get("fmla", ""))
                if m:
                    av[gd.get("name")] = int(m.group(1))
        fill = self.fill_css(sppr, style)
        ln = self.line(sppr, style)
        css = [f"left:{L}px", f"top:{T}px", f"width:{W}px", f"height:{H}px", f"z-index:{z}"]
        tr = []
        if rot:
            tr.append(f"rotate({rot}deg)")
        if x.get("flipH") == "1":
            tr.append("scaleX(-1)")
        if x.get("flipV") == "1":
            tr.append("scaleY(-1)")
        if tr:
            css.append("transform:" + " ".join(tr))
        shape_html = ""
        clip = self.geom_clip(geom, W, H, av)
        if geom == "can":
            col = fill or "transparent"
            ry = av.get("adj", 25000) / 100000 * min(W, H) / 2
            shape_html = (f'<svg class="geo" viewBox="0 0 {W} {H}" preserveAspectRatio="none"><path d="M0 {ry} A{W / 2} {ry} 0 0 1 {W} {ry} V{H - ry} A{W / 2} {ry} 0 0 1 0 {H - ry} Z" fill="{col}"/>'
                          f'<ellipse cx="{W / 2}" cy="{ry}" rx="{W / 2}" ry="{ry}" fill="rgba(255,255,255,.25)"/></svg>')
        elif clip:
            if fill:
                shape_html = f'<div class="geo" style="background:{fill};clip-path:{clip}"></div>'
        else:
            gcss = []
            if fill:
                gcss.append(f"background:{fill}")
            if ln:
                gcss.append(f"border:{ln[0]}px {'dashed' if 'ash' in ln[2] else ('dotted' if 'ot' in ln[2] else 'solid')} {ln[1]}")
            if geom == "roundRect":
                gcss.append(f"border-radius:{av.get('adj', 16667) / 100000 * min(W, H):.1f}px")
            elif geom == "ellipse":
                gcss.append("border-radius:50%")
            elif geom not in ("rect",):
                gcss.append("outline:1px dashed red")  # unknown geometry marker
            if gcss:
                shape_html = f'<div class="geo" style="{";".join(gcss)}"></div>'
        txbody = sp.find("p:txBody", NS)
        text_html = ""
        if txbody is not None and "".join(txbody.itertext()).strip():
            fr = style.find("a:fontRef", NS) if style is not None else None
            fcol = self.d.color(fr) if fr is not None else None
            text_html = self.body_box(sp, txbody, W, H, fcol)
        if not shape_html and not text_html:
            return
        name = sp.find("p:nvSpPr/p:cNvPr", NS).get("name", "")
        self.html.append(f'<div class="el" data-name="{html.escape(name)}" style="{";".join(css)}">{shape_html}{text_html}</div>')

    def emit_cxn(self, sp, z):
        x = sp.find("p:spPr/a:xfrm", NS)
        off, ext = x.find("a:off", NS), x.find("a:ext", NS)
        L, T, W, H = px(off.get("x")), px(off.get("y")), px(ext.get("cx")), px(ext.get("cy"))
        x1, y1, x2, y2 = 0, 0, W, H
        if x.get("flipH") == "1":
            x1, x2 = x2, x1
        if x.get("flipV") == "1":
            y1, y2 = y2, y1
        sppr = sp.find("p:spPr", NS)
        ln = self.line(sppr, sp.find("p:style", NS)) or (1, "#000", "solid")
        lnel = sppr.find("a:ln", NS)
        mk = ""
        defs = ""
        mid = f"m{self.idx}_{z}"
        for tag, attr in (("a:headEnd", "marker-start"), ("a:tailEnd", "marker-end")):
            e = lnel.find(tag, NS) if lnel is not None else None
            if e is not None and e.get("type", "none") != "none":
                orient = "auto-start-reverse" if attr == "marker-start" else "auto"
                defs += (f'<marker id="{mid}{attr}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="{orient}">'
                         f'<path d="M0 0L10 5L0 10z" fill="{ln[1]}"/></marker>')
                mk += f' {attr}="url(#{mid}{attr})"'
        dash = ' stroke-dasharray="6 4"' if "ash" in ln[2] else (' stroke-dasharray="2 3"' if "ot" in ln[2] else "")
        pad = 10
        self.html.append(
            f'<svg class="el" style="left:{L - pad}px;top:{T - pad}px;width:{W + 2 * pad}px;height:{H + 2 * pad}px;z-index:{z};overflow:visible">'
            f'<defs>{defs}</defs><line x1="{x1 + pad}" y1="{y1 + pad}" x2="{x2 + pad}" y2="{y2 + pad}" stroke="{ln[1]}" stroke-width="{ln[0]}"{dash}{mk}/></svg>')

    def emit_pic(self, sp, z):
        x = self.xfrm(sp)
        off, ext = x.find("a:off", NS), x.find("a:ext", NS)
        L, T, W, H = px(off.get("x")), px(off.get("y")), px(ext.get("cx")), px(ext.get("cy"))
        blip = sp.find(".//a:blip", NS)
        rid = blip.get("{%s}embed" % NS["r"])
        src = self.rels[rid][1]
        os.makedirs(os.path.join(self.out, "assets", "img"), exist_ok=True)
        fname = f"s{self.idx}_{os.path.basename(src)}"
        with open(os.path.join(self.out, "assets", "img", fname), "wb") as f:
            f.write(self.d.z.read(src))
        sr = sp.find(".//a:srcRect", NS)
        l_, t_, r_, b_ = (int(sr.get(k, 0)) / 100000 if sr is not None else 0 for k in ("l", "t", "r", "b"))
        iw, ih = W / (1 - l_ - r_), H / (1 - t_ - b_)
        ln = self.line(sp.find("p:spPr", NS), None)
        border = f"outline:{ln[0]}px solid {ln[1]};" if ln else ""
        self.html.append(
            f'<div class="el pic" style="left:{L}px;top:{T}px;width:{W}px;height:{H}px;z-index:{z};{border}">'
            f'<img src="assets/img/{fname}" style="width:{iw:.1f}px;height:{ih:.1f}px;left:{-l_ * iw:.1f}px;top:{-t_ * ih:.1f}px"></div>')

    def emit_table(self, gf, z):
        x = gf.find("p:xfrm", NS)
        off = x.find("a:off", NS)
        L, T = px(off.get("x")), px(off.get("y"))
        tbl = gf.find(".//a:tbl", NS)
        cols = [px(c.get("w")) for c in tbl.findall("a:tblGrid/a:gridCol", NS)]
        rows = []
        for tr in tbl.findall("a:tr", NS):
            cells = []
            for tc in tr.findall("a:tc", NS):
                if tc.get("hMerge") == "1" or tc.get("vMerge") == "1":
                    continue
                tcpr = tc.find("a:tcPr", NS)
                st = []
                if tcpr is not None:
                    f = self.fill_css(tcpr, None)
                    if f:
                        st.append(f"background:{f}")
                    for side, tag in (("left", "a:lnL"), ("right", "a:lnR"), ("top", "a:lnT"), ("bottom", "a:lnB")):
                        e = tcpr.find(tag, NS)
                        if e is not None and e.find("a:solidFill", NS) is not None:
                            st.append(f"border-{side}:{max(0.5, int(e.get('w', 12700)) / EMU):.1f}px solid {self.d.color(e.find('a:solidFill', NS))}")
                    st.append(f"padding:{px(tcpr.get('marT', 45720))}px {px(tcpr.get('marR', 91440))}px {px(tcpr.get('marB', 45720))}px {px(tcpr.get('marL', 91440))}px")
                    st.append("vertical-align:" + {"ctr": "middle", "b": "bottom"}.get(tcpr.get("anchor", "t"), "top"))
                span = f' colspan="{tc.get("gridSpan")}"' if tc.get("gridSpan") else ""
                cells.append(f'<td{span} style="{";".join(st)}">{self.text_html(gf, tc.find("a:txBody", NS), "#000")}</td>')
            rows.append(f'<tr style="height:{px(tr.get("h"))}px">{"".join(cells)}</tr>')
        colg = "".join(f'<col style="width:{w}px">' for w in cols)
        self.html.append(f'<table class="el tbl" style="left:{L}px;top:{T}px;width:{sum(cols):.1f}px;z-index:{z}"><colgroup>{colg}</colgroup>{"".join(rows)}</table>')

    def convert(self):
        tree = self.root.find("p:cSld/p:spTree", NS)
        for z, el in enumerate(tree, start=1):
            n = etree.QName(el).localname
            if n == "sp":
                self.emit_sp(el, z)
            elif n == "cxnSp":
                self.emit_cxn(el, z)
            elif n == "pic":
                self.emit_pic(el, z)
            elif n == "graphicFrame" and el.find(".//a:tbl", NS) is not None:
                self.emit_table(el, z)
            elif n == "grpSp":
                print("WARN group on slide", self.idx)
        return "\n".join(self.html)


def main(deck_path, bg_dir, out_dir):
    d = Deck(deck_path)
    pres = d.xml("ppt/presentation.xml")
    prels = d.rels("ppt/presentation.xml")
    parts = [prels[s.get("{%s}id" % NS["r"])][1] for s in pres.find("p:sldIdLst", NS)]
    os.makedirs(os.path.join(out_dir, "assets", "bg"), exist_ok=True)
    slides = []
    bg_by_layout = {}
    for i, part in enumerate(parts, start=1):
        sc = SlideConv(d, i, part, out_dir)
        if sc.layout_part not in bg_by_layout:
            name = f"bg{len(bg_by_layout) + 1}.png"
            shutil.copy(os.path.join(bg_dir, f"Slide{i}.PNG"), os.path.join(out_dir, "assets", "bg", name))
            bg_by_layout[sc.layout_part] = name
        body = sc.convert()
        slides.append(f'<section class="slide" id="s{i}" data-n="{i}"><img class="bg" src="assets/bg/{bg_by_layout[sc.layout_part]}" alt="">\n{body}\n</section>')
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "template.html"), encoding="utf-8") as f:
        tpl = f.read()
    with open(os.path.join(out_dir, "index.html"), "w", encoding="utf-8") as f:
        f.write(tpl.replace("<!--SLIDES-->", "\n".join(slides)))
    print("slides:", len(slides), "backgrounds:", len(bg_by_layout))


if __name__ == "__main__":
    main(*sys.argv[1:4])
