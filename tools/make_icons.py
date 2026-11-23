#!/usr/bin/env python3
"""生成扩展图标。设计：蓝色圆角底 + 白色虚线选框 + 框内三条链接占位横线。

用法：python tools/make_icons.py
输出：icons/icon-{16,32,48,128,512}.png
所有尺寸都由 4 倍超采样后 LANCZOS 缩放，保证 16px 下不糊。
"""

from pathlib import Path
from PIL import Image, ImageDraw

S = 4                     # 超采样倍数
BASE = 512                # 设计尺寸
ACCENT = (0, 122, 255, 255)   # #007AFF
WHITE = (255, 255, 255, 255)

OUT = Path(__file__).resolve().parent.parent / "edge-extension" / "icons"


def px(*v):
    return [x * S for x in v]


def dashed_line(draw, x1, y1, x2, y2, width, dash, gap):
    """沿直线画虚线段，从 (x1,y1) 到 (x2,y2)。"""
    length = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
    if length == 0:
        return
    ux, uy = (x2 - x1) / length, (y2 - y1) / length
    pos = 0.0
    while pos < length:
        end = min(pos + dash, length)
        draw.line(
            px(x1 + ux * pos, y1 + uy * pos) + px(x1 + ux * end, y1 + uy * end),
            fill=WHITE, width=int(width * S), joint="curve",
        )
        pos += dash + gap


def build():
    img = Image.new("RGBA", (BASE * S, BASE * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # 底板：满幅圆角方块（接近 Apple 的 squircle 比例）
    d.rounded_rectangle(px(0, 0, BASE, BASE), radius=115 * S, fill=ACCENT)

    # 选框
    x0, y0, x1, y1 = 104, 112, 408, 396
    r, w = 30, 13
    # 四个圆角画实线弧，四条边画虚线：虚线折角很难看，这样折角干净
    d.arc(px(x0, y0, x0 + 2 * r, y0 + 2 * r), 180, 270, fill=WHITE, width=w * S)
    d.arc(px(x1 - 2 * r, y0, x1, y0 + 2 * r), 270, 360, fill=WHITE, width=w * S)
    d.arc(px(x0, y1 - 2 * r, x0 + 2 * r, y1), 90, 180, fill=WHITE, width=w * S)
    d.arc(px(x1 - 2 * r, y1 - 2 * r, x1, y1), 0, 90, fill=WHITE, width=w * S)

    dash, gap = 26, 17
    dashed_line(d, x0 + r, y0, x1 - r, y0, w, dash, gap)   # 上
    dashed_line(d, x0 + r, y1, x1 - r, y1, w, dash, gap)   # 下
    dashed_line(d, x0, y0 + r, x0, y1 - r, w, dash, gap)   # 左
    dashed_line(d, x1, y0 + r, x1, y1 - r, w, dash, gap)   # 右

    # 框内三条链接占位横线
    bars = [(152, 200, 360), (152, 254, 360), (152, 308, 288)]
    for bx1, by, bx2 in bars:
        d.rounded_rectangle(
            px(bx1, by - 11, bx2, by + 11), radius=11 * S, fill=WHITE
        )

    OUT.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128, 512):
        img.resize((size, size), Image.LANCZOS).save(OUT / f"icon-{size}.png")
        print(f"  icon-{size}.png")


if __name__ == "__main__":
    build()
