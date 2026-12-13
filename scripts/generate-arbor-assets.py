# -*- coding: utf-8 -*-
"""
离线生成 Lilac Arbor 紫藤花棚 WebGL 引擎所需的全部高清贴图资源：
- public/arbor/atlas-a.png (1500x1312, 8x7 精灵图集，倒置存储供 scaleY(-1) 镜像后自然下垂)
- public/arbor/atlas-b.png (1500x1312, 每格独立水平镜像)
- public/arbor/terrain.png (100x129 RGB 地形与花池分布图)
- public/arbor/godray-1.png, godray-2.png, godray-3.png (丁达尔光束贴图)
- public/arbor/dust.png (柔和浮尘光斑贴图)
"""

import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "arbor")
os.makedirs(OUT_DIR, exist_ok=True)

ATLAS_W = 1500
ATLAS_H = 1312
COLS = 8
ROWS = 7

# 调色板（严格按规范，绝不使用任何绿色）
LILAC_PALETTE = [
    (156, 123, 224),  # #9C7BE0
    (184, 152, 244),
    (206, 178, 255),
    (220, 200, 255),  # #DCC8FF
]
VIOLET_PALETTE = [
    (110, 79, 200),   # #6E4FC8
    (138, 102, 224),
    (174, 144, 245),
    (205, 184, 255),
]
PINK_ROSE_PALETTE = [
    (216, 70, 110),   # #D8466E
    (242, 104, 154),
    (255, 127, 176),  # #FF7FB0
    (255, 194, 222),  # #FFC2DE
]
PEACH_GRAPE_PALETTE = [
    (216, 128, 72),
    (240, 160, 96),   # #F0A060
    (250, 192, 134),
    (255, 216, 168),  # #FFD8A8
]
WHITE_BLOSSOM_PALETTE = [
    (234, 204, 232),
    (250, 228, 242),
    (255, 242, 248),
]
# 无绿藤叶三基色：酒红、古铜、梅紫
FOLIAGE_TINTS = [
    (118, 38, 72),    # #762648 wine
    (112, 62, 40),    # #703E28 bronze
    (78, 40, 96),     # #4E2860 plum
]
SPARKLE_COLOR = (255, 196, 140)  # #FFC48C


def lerp_color(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )


def pick_grad(palette, t):
    t = max(0.0, min(1.0, t))
    pos = t * (len(palette) - 1)
    idx = min(int(pos), len(palette) - 2)
    return lerp_color(palette[idx], palette[idx + 1], pos - idx)


def draw_rotated_ellipse(base_img, cx, cy, rx, ry, angle_rad, color_rgba):
    """在透明层上绘制旋转椭圆并合成到 base_img，避免硬锯齿。"""
    pad = int(max(rx, ry) * 1.5) + 4
    w = pad * 2
    tmp = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    d.ellipse((pad - rx, pad - ry, pad + rx, pad + ry), fill=color_rgba)
    if abs(angle_rad) > 1e-3:
        tmp = tmp.rotate(math.degrees(angle_rad), resample=Image.BICUBIC, expand=False)
    base_img.alpha_composite(tmp, (int(cx - pad), int(cy - pad)))


def draw_soft_glow(base_img, cx, cy, radius, rgb, max_alpha):
    """添加柔和径向微光。"""
    r = max(4, int(radius))
    w = r * 2 + 1
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    dist2 = (x * x + y * y) / float(r * r)
    falloff = np.exp(-dist2 * 3.0) * np.clip(1.0 - dist2, 0.0, 1.0)
    arr = np.zeros((w, w, 4), dtype=np.uint8)
    arr[..., 0] = rgb[0]
    arr[..., 1] = rgb[1]
    arr[..., 2] = rgb[2]
    arr[..., 3] = np.clip(falloff * max_alpha, 0, 255).astype(np.uint8)
    glow = Image.fromarray(arr, "RGBA")
    base_img.alpha_composite(glow, (int(cx - r), int(cy - r)))


def draw_wisteria_raceme(size, rng, palette, dense=1.0, dual=False):
    """
    绘制倒置的紫藤花穗（单元格底部宽、顶部尖）。
    经过 CSS scaleY(-1) 后，在屏幕上呈「顶部宽大、向下垂吊变尖」的优雅紫藤长穗。
    """
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 主穗 + 可选副穗，填满单元格约 88-92%
    stems = [(0.50 + rng.uniform(-0.04, 0.04), 0.93, 0.07, 1.0)]
    if dual:
        side = rng.choice([-1, 1])
        stems.append((0.50 + side * rng.uniform(0.14, 0.20), 0.91, 0.24, 0.68))

    # 1) 柔和背景微光（倒置水滴包络）
    for sx, y_bot, y_top, weight in stems:
        for step in range(8):
            t = step / 7.0  # 0=底部宽端, 1=顶部尖端
            y = size * (y_bot - t * (y_bot - y_top))
            sway = math.sin(t * math.pi * 1.3 + rng.uniform(0, 1.5)) * size * 0.04
            x = size * sx + sway
            rad = size * (0.20 * (1.0 - 0.68 * t) + 0.04) * weight
            col = pick_grad(palette, 0.35 + 0.45 * (1.0 - t))
            draw_soft_glow(img, x, y, rad, col, int(36 * weight))

    # 2) 细暗紫褐花茎（绝不含绿）
    for sx, y_bot, y_top, weight in stems:
        pts = []
        phase = rng.uniform(0, math.pi * 2)
        bend = rng.uniform(-0.05, 0.05)
        for i in range(16):
            t = i / 15.0
            y = size * (y_bot - t * (y_bot - y_top))
            x = size * sx + (math.sin(t * math.pi + phase) * 0.03 + bend * (t ** 1.5)) * size
            pts.append((x, y))
        draw.line(pts, fill=(84, 52, 92, 165), width=max(2, int(size * 0.012 * weight)))

        # 3) 沿花茎自底向上分层排列蝶形小花苞（底层宽大浓密，顶层细嫩明亮）
        count = int(58 * dense * weight)
        for i in range(count):
            # t=0 在单元格底部（最终屏幕上方，最宽），t=1 在顶部（最终屏幕尖端）
            t = (i / float(max(1, count - 1))) ** 0.92
            y = size * (y_bot - t * (y_bot - y_top)) + rng.uniform(-0.018, 0.018) * size
            # 锥形宽度包络：底部宽（~0.29），中段丰满，尖端收窄到 ~0.04
            envelope = (1.0 - t) ** 0.72 * (0.85 + 0.25 * math.sin(t * math.pi))
            half_w = size * (0.28 * envelope + 0.025) * weight
            # 偏向边缘更有空气感
            radial = rng.uniform(-1.0, 1.0)
            radial = math.copysign(abs(radial) ** 0.72, radial)
            center_x = size * sx + (math.sin(t * math.pi + phase) * 0.03 + bend * (t ** 1.5)) * size
            x = center_x + radial * half_w

            # 花瓣大小：底端大，尖端成小花蕾
            petal_rx = size * (0.048 * (1.0 - 0.55 * t) + 0.016) * rng.uniform(0.82, 1.25) * weight
            petal_ry = petal_rx * rng.uniform(1.15, 1.55)
            angle = rng.uniform(-0.55, 0.55) + radial * 0.45

            # 阴影层花瓣
            c_deep = pick_grad(palette, max(0.0, 0.15 + 0.25 * (1.0 - abs(radial)) + rng.uniform(-0.1, 0.1)))
            draw_rotated_ellipse(img, x, y + petal_ry * 0.12, petal_rx * 1.05, petal_ry * 1.02, angle, (*c_deep, 225))

            # 主亮瓣
            c_mid = pick_grad(palette, min(1.0, 0.45 + 0.45 * t + rng.uniform(-0.12, 0.12)))
            draw_rotated_ellipse(img, x - petal_rx * 0.12, y - petal_ry * 0.08, petal_rx * 0.82, petal_ry * 0.84, angle * 0.7, (*c_mid, 238))

            # 顶层高光花心
            if rng.random() < 0.75:
                c_hi = pick_grad(palette, min(1.0, 0.80 + 0.20 * rng.random()))
                draw_rotated_ellipse(
                    img,
                    x - petal_rx * 0.18,
                    y - petal_ry * 0.20,
                    petal_rx * 0.42,
                    petal_ry * 0.48,
                    angle,
                    (*c_hi, 210),
                )

    return img


def draw_blossom_flower(img, cx, cy, radius, rng, palette, stamen_color=(255, 216, 168)):
    """绘制一朵五瓣微光粉樱/蔷薇花。"""
    base_ang = rng.uniform(0, math.pi * 2)
    draw_soft_glow(img, cx, cy, radius * 1.45, palette[2], 55)
    for k in range(5):
        a = base_ang + k * (2.0 * math.pi / 5.0) + rng.uniform(-0.08, 0.08)
        px = cx + math.cos(a) * radius * 0.48
        py = cy + math.sin(a) * radius * 0.48
        c_outer = pick_grad(palette, rng.uniform(0.25, 0.75))
        c_inner = pick_grad(palette, rng.uniform(0.75, 1.0))
        draw_rotated_ellipse(img, px, py, radius * 0.46, radius * 0.34, -a, (*c_outer, 230))
        draw_rotated_ellipse(img, px + math.cos(a) * radius * 0.12, py + math.sin(a) * radius * 0.12, radius * 0.30, radius * 0.22, -a, (*c_inner, 220))
    # 花蕊核心
    draw_soft_glow(img, cx, cy, radius * 0.38, stamen_color, 210)
    d = ImageDraw.Draw(img)
    r_core = max(2, int(radius * 0.14))
    d.ellipse((cx - r_core, cy - r_core, cx + r_core, cy + r_core), fill=(255, 240, 214, 245))


def draw_blossom_spray(size, rng, palette):
    """
    绘制倒置垂坠的粉色与玫瑰花簇（底部粗枝宽簇，顶部嫩芽收尾）。
    """
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # 弯曲暗紫棕花枝（无绿）
    x0 = size * (0.48 + rng.uniform(-0.08, 0.08))
    pts = []
    curve = rng.uniform(-0.18, 0.18)
    for i in range(14):
        t = i / 13.0
        y = size * (0.92 - t * 0.82)
        x = x0 + math.sin(t * math.pi * 0.9) * curve * size
        pts.append((x, y))
    draw.line(pts, fill=(98, 44, 68, 185), width=max(2, int(size * 0.014)))

    # 附着 2-3 片极暗酒红小芽叶（无绿）
    for _ in range(3):
        idx = rng.randint(1, 7)
        bx, by = pts[idx]
        side = rng.choice([-1, 1])
        draw_rotated_ellipse(
            img,
            bx + side * size * 0.09,
            by,
            size * 0.075,
            size * 0.036,
            side * rng.uniform(0.3, 0.9),
            (114, 42, 68, 175),
        )

    # 7-10 朵错落绽放的粉/玫瑰花朵
    n_flowers = rng.randint(7, 10)
    for i in range(n_flowers):
        t = i / float(max(1, n_flowers - 1))
        bx = x0 + math.sin(t * math.pi * 0.9) * curve * size
        by = size * (0.86 - t * 0.72)
        spread = size * (0.24 * (1.0 - 0.52 * t) + 0.04)
        fx = bx + rng.uniform(-spread, spread)
        fy = by + rng.uniform(-0.04, 0.04) * size
        rad = size * (0.14 * (1.0 - 0.42 * t) + 0.045) * rng.uniform(0.85, 1.18)
        draw_blossom_flower(img, fx, fy, rad, rng, palette)

    return img


def draw_peach_grapes(size, rng):
    """
    绘制倒置的蜜桃葡萄串：
    木质果梗在单元格底部（y≈0.93），饱满透光的蜜桃果粒向顶部（y≈0.10）收尖聚拢。
    经过 CSS scaleY(-1) 后，果梗位于上方、葡萄串自然下垂！
    """
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    cx = size * (0.50 + rng.uniform(-0.04, 0.04))
    # 底部古铜果梗（倒置后在最上方）
    stem_pts = [
        (cx + rng.uniform(-0.05, 0.05) * size, size * 0.96),
        (cx, size * 0.85),
        (cx + rng.uniform(-0.03, 0.03) * size, size * 0.65),
    ]
    draw.line(stem_pts, fill=(122, 68, 44, 235), width=max(3, int(size * 0.022)))
    # 两侧小枝
    draw.line([(cx, size * 0.86), (cx - size * 0.14, size * 0.78)], fill=(116, 62, 40, 210), width=max(2, int(size * 0.013)))
    draw.line([(cx, size * 0.86), (cx + size * 0.14, size * 0.78)], fill=(116, 62, 40, 210), width=max(2, int(size * 0.013)))

    # 温暖发光衬底
    draw_soft_glow(img, cx, size * 0.56, size * 0.34, (240, 160, 96), 72)

    # 生成倒三角排列的葡萄果粒（底部 5 颗宽 -> 顶部 1 颗尖）
    berries = []
    rows_spec = [
        (0.80, 5, 0.25),
        (0.70, 5, 0.24),
        (0.60, 4, 0.21),
        (0.50, 4, 0.18),
        (0.40, 3, 0.14),
        (0.30, 3, 0.11),
        (0.21, 2, 0.065),
        (0.13, 1, 0.015),
    ]
    for y_frac, cnt, half_w_frac in rows_spec:
        for k in range(cnt):
            u = 0.0 if cnt == 1 else (k / float(cnt - 1)) * 2.0 - 1.0
            bx = cx + u * half_w_frac * size + rng.uniform(-0.022, 0.022) * size
            by = y_frac * size + rng.uniform(-0.022, 0.022) * size
            r = size * rng.uniform(0.068, 0.086) * (0.88 + 0.18 * y_frac)
            depth = rng.random()
            berries.append((depth, bx, by, r))

    berries.sort(key=lambda b: b[0])
    for depth, bx, by, r in berries:
        # 逐颗绘制立体透光蜜桃果粒
        pad = int(r * 1.4) + 3
        w = pad * 2
        yy, xx = np.ogrid[-pad:pad, -pad:pad]
        nx = xx / float(r)
        ny = yy / float(r)
        d2 = nx * nx + ny * ny
        mask = d2 <= 1.0

        arr = np.zeros((w, w, 4), dtype=np.uint8)
        # 光照方向（暗部红橙，亮部暖蜜桃，次表面底部透光）
        nz = np.sqrt(np.clip(1.0 - d2, 0.0, 1.0))
        diffuse = np.clip(0.35 + 0.65 * (-0.35 * nx - 0.35 * ny + 0.85 * nz), 0.0, 1.0)
        # 晶莹高光点
        hx = nx + 0.32
        hy = ny + 0.32
        spec = np.exp(-(hx * hx + hy * hy) * 14.0) * 0.78
        # 边缘次表面暖光
        rim = np.power(1.0 - nz, 2.2) * 0.35

        base_t = np.clip(diffuse * (0.72 + 0.28 * depth) + rim, 0.0, 1.0)
        c0 = np.array(PEACH_GRAPE_PALETTE[0], dtype=np.float32)
        c1 = np.array(PEACH_GRAPE_PALETTE[1], dtype=np.float32)
        c2 = np.array(PEACH_GRAPE_PALETTE[3], dtype=np.float32)

        rgb = np.where(
            base_t[..., None] < 0.55,
            c0 + (c1 - c0) * (base_t[..., None] / 0.55),
            c1 + (c2 - c1) * ((base_t[..., None] - 0.55) / 0.45),
        )
        rgb = np.clip(rgb + spec[..., None] * np.array([255.0, 244.0, 224.0]), 0, 255)
        alpha = np.clip((1.0 - np.sqrt(d2)) * 8.0, 0.0, 1.0) * 245.0

        arr[..., :3] = rgb.astype(np.uint8)
        arr[..., 3] = np.where(mask, alpha, 0).astype(np.uint8)
        berry_img = Image.fromarray(arr, "RGBA")
        img.alpha_composite(berry_img, (int(bx - pad), int(by - pad)))

    return img


def draw_mixed_spray(size, rng):
    """Row 4: 混合花穗（紫藤 + 暖白花簇 + 蜜桃小葡萄点缀）。"""
    img = draw_wisteria_raceme(size, rng, LILAC_PALETTE if rng.random() < 0.6 else VIOLET_PALETTE, dense=0.85, dual=False)
    # 叠 3-4 朵奶白花
    for _ in range(rng.randint(3, 4)):
        fx = size * rng.uniform(0.28, 0.72)
        fy = size * rng.uniform(0.32, 0.80)
        draw_blossom_flower(img, fx, fy, size * rng.uniform(0.09, 0.13), rng, WHITE_BLOSSOM_PALETTE)
    # 叠数颗蜜桃果粒点缀在底部宽区
    d = ImageDraw.Draw(img)
    for _ in range(rng.randint(4, 7)):
        gx = size * rng.uniform(0.32, 0.68)
        gy = size * rng.uniform(0.60, 0.84)
        gr = size * rng.uniform(0.04, 0.055)
        draw_soft_glow(img, gx, gy, gr * 1.5, (255, 198, 138), 90)
        d.ellipse((gx - gr, gy - gr, gx + gr, gy + gr), fill=(246, 178, 112, 235))
        d.ellipse((gx - gr * 0.45, gy - gr * 0.45, gx, gy), fill=(255, 232, 198, 220))
    return img


def draw_foliage_cluster(size, rng, tint_idx):
    """
    Row 5 (前 7 列): 无绿藤叶簇，严格遵守公式 color = tint * (0.35 + 1.1 * luminance)
    色调仅限酒红 #762648、古铜 #703E28、梅紫 #4E2860。
    """
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    tint = FOLIAGE_TINTS[tint_idx % len(FOLIAGE_TINTS)]

    n_leaves = rng.randint(5, 7)
    cx = size * 0.5
    cy = size * 0.54
    for i in range(n_leaves):
        ang = (i / float(n_leaves)) * math.pi * 2.0 + rng.uniform(-0.35, 0.35)
        dist = size * rng.uniform(0.10, 0.25)
        lx = cx + math.cos(ang) * dist
        ly = cy + math.sin(ang) * dist
        rx = size * rng.uniform(0.14, 0.21)
        ry = rx * rng.uniform(0.46, 0.68)
        lum = rng.uniform(0.28, 0.72)
        factor = 0.35 + 1.1 * lum
        col = (
            min(255, int(tint[0] * factor)),
            min(255, int(tint[1] * factor)),
            min(255, int(tint[2] * factor)),
        )
        draw_rotated_ellipse(img, lx, ly, rx, ry, -ang, (*col, 210))
        # 中央柔亮叶脉
        lum_hi = min(1.0, lum + 0.25)
        f_hi = 0.35 + 1.1 * lum_hi
        col_hi = (
            min(255, int(tint[0] * f_hi)),
            min(255, int(tint[1] * f_hi)),
            min(255, int(tint[2] * f_hi)),
        )
        draw_rotated_ellipse(img, lx, ly, rx * 0.72, ry * 0.16, -ang, (*col_hi, 145))

    return img.filter(ImageFilter.GaussianBlur(radius=0.8))


def draw_sparkle_cell(size):
    """
    Row 5 第 8 列（index 7）: 程序化暖白星芒 #FFC48C
    规范：a gaussian core of radius 0.1 cell plus a 0.35 halo at 3.2x radius.
    """
    y, x = np.ogrid[0:size, 0:size]
    cx = (size - 1) * 0.5
    cy = (size - 1) * 0.5
    dx = (x - cx) / float(size)
    dy = (y - cy) / float(size)
    r2 = dx * dx + dy * dy

    sigma_core = 0.10
    sigma_halo = 0.10 * 3.2
    core = np.exp(-r2 / (2.0 * sigma_core * sigma_core))
    halo = 0.35 * np.exp(-r2 / (2.0 * sigma_halo * sigma_halo))
    # 柔和四角微芒提升通透感，外缘平滑衰减到 0 防止任何矩形切边
    rays = 0.18 * (np.exp(-(dx * dx) / (2.0 * 0.015 ** 2) - (dy * dy) / (2.0 * 0.16 ** 2)) +
                   np.exp(-(dy * dy) / (2.0 * 0.015 ** 2) - (dx * dx) / (2.0 * 0.16 ** 2)))
    r = np.sqrt(r2)
    edge_window = np.clip((0.48 - r) / 0.16, 0.0, 1.0)
    edge_window = edge_window * edge_window * (3.0 - 2.0 * edge_window)
    intensity = np.clip((core + halo + rays) * edge_window, 0.0, 1.0)

    # 核心更接近暖白，外晕偏向 #FFC48C
    core_w = np.clip(core, 0.0, 1.0)[..., None]
    warm = np.array(SPARKLE_COLOR, dtype=np.float32)
    white = np.array([255.0, 246.0, 232.0], dtype=np.float32)
    rgb = warm * (1.0 - core_w * 0.65) + white * (core_w * 0.65)

    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    arr[..., 3] = np.clip(intensity * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def build_atlases():
    rng = random.Random(20261213)
    atlas_a = Image.new("RGBA", (ATLAS_W, ATLAS_H), (0, 0, 0, 0))
    atlas_b = Image.new("RGBA", (ATLAS_W, ATLAS_H), (0, 0, 0, 0))

    ss_size = 376  # 2x 超采样，边缘丝滑

    for row in range(ROWS):
        y0 = round(row * ATLAS_H / ROWS)
        y1 = round((row + 1) * ATLAS_H / ROWS)
        ch = y1 - y0
        for col in range(COLS):
            x0 = round(col * ATLAS_W / COLS)
            x1 = round((col + 1) * ATLAS_W / COLS)
            cw = x1 - x0

            if row == 0:
                # 蜜桃葡萄与粉色花簇交替
                cell = draw_peach_grapes(ss_size, rng) if col % 2 == 0 else draw_blossom_spray(ss_size, rng, PINK_ROSE_PALETTE)
            elif row == 1:
                # 粉与玫瑰花簇
                cell = draw_blossom_spray(ss_size, rng, PINK_ROSE_PALETTE)
            elif row == 2:
                # 主角：淡紫藤花穗
                cell = draw_wisteria_raceme(ss_size, rng, LILAC_PALETTE, dense=1.08, dual=(col % 3 == 0))
            elif row == 3:
                # 粉花与深紫藤交替
                cell = draw_blossom_spray(ss_size, rng, PINK_ROSE_PALETTE) if col % 2 == 0 else draw_wisteria_raceme(ss_size, rng, VIOLET_PALETTE, dense=1.02, dual=(col % 4 == 1))
            elif row == 4:
                # 混合花穗（紫藤 + 白花 + 葡萄）
                cell = draw_mixed_spray(ss_size, rng)
            elif row == 5:
                # 7 个无绿酒红/古铜/梅紫藤叶 + 1 个暖白星芒
                cell = draw_sparkle_cell(ss_size) if col == 7 else draw_foliage_cluster(ss_size, rng, col)
            else:
                # Row 6: 顶棚花簇（粉花与淡紫藤交替）
                cell = draw_blossom_spray(ss_size, rng, PINK_ROSE_PALETTE) if col % 2 == 0 else draw_wisteria_raceme(ss_size, rng, LILAC_PALETTE, dense=0.95, dual=False)

            resized = cell.resize((cw, ch), Image.Resampling.LANCZOS)
            mirrored = resized.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            atlas_a.paste(resized, (x0, y0))
            atlas_b.paste(mirrored, (x0, y0))

    atlas_a.save(os.path.join(OUT_DIR, "atlas-a.png"), optimize=True)
    atlas_b.save(os.path.join(OUT_DIR, "atlas-b.png"), optimize=True)
    print("Generated atlas-a.png and atlas-b.png")


def build_terrain():
    """
    生成 100x129 RGB 地形与花池分布图：
    - pool 0: rgb(216,176,88)  (蜜桃葡萄 + 粉花点缀)
    - pool 1: rgb(210,190,201) (最大区：淡紫藤花穗)
    - pool 2: rgb(152,190,190) (深紫藤 + 混合花簇)
    - 其余区域：暗色代表藤叶（leaf）与顶棚点（floor）
    沿 Y 方向保持无缝周期循环，使虚拟滚动穿行花棚时完全无缝衔接。
    """
    w, h = 100, 129
    arr = np.zeros((h, w, 3), dtype=np.uint8)
    rng = np.random.default_rng(2026)

    y_idx = np.arange(h)[:, None]
    x_idx = np.arange(w)[None, :]

    # 归一化坐标：u in [-1, 1]（横向），v in [0, 2pi)（纵向无缝循环）
    u = (x_idx / float(w - 1)) * 2.0 - 1.0
    v = (y_idx / float(h)) * 2.0 * math.pi

    # 多频周期噪声（无缝沿 v 循环）
    n1 = (
        np.sin(u * 4.5 + v * 2.0) * 0.45
        + np.cos(u * 7.2 - v * 3.0) * 0.30
        + np.sin(u * 11.0 + v * 5.0) * 0.15
        + np.cos(v * 4.0 + u * 2.5) * 0.10
    )
    n2 = (
        np.cos(u * 5.8 + v * 3.0 + 1.2) * 0.50
        + np.sin(u * 9.4 - v * 4.0 + 0.7) * 0.30
        + np.cos(u * 14.0 + v * 6.0) * 0.20
    )
    jitter = rng.uniform(-0.18, 0.18, size=(h, w))

    # 拱门分布：中间 |u| < 0.26 偏向稀疏顶棚（保持中央暗色开放）；两侧 |u| >= 0.26 为繁盛花廊
    abs_u = np.broadcast_to(np.abs(u), (h, w))

    # 默认底色为藤叶（暗紫红）
    arr[...] = (42, 24, 48)

    # 中央带顶部：floor/顶棚（暗酒红，在引擎里会被映射成高空垂吊的顶棚花帘）
    center_mask = abs_u < 0.28
    arr[center_mask] = (18, 12, 24)

    # 花朵生长带（主要是两侧拱壁和上方内檐）
    flower_zone = (abs_u >= 0.24) & ((n1 + jitter) > -0.22)

    # Pool 1: 淡紫藤（最大区域）
    pool1 = flower_zone & ((n2 + jitter) > -0.18)
    arr[pool1] = (210, 190, 201)

    # Pool 2: 深紫藤与混合花穗
    pool2 = flower_zone & ((n2 + jitter) <= -0.18) & ((n2 + jitter) > -0.58)
    arr[pool2] = (152, 190, 190)

    # Pool 0: 蜜桃葡萄与粉花（点缀在两侧中上部）
    pool0 = flower_zone & (abs_u >= 0.34) & (abs_u <= 0.86) & ((n1 - n2 + jitter) > 0.52)
    arr[pool0] = (216, 176, 88)

    # 少量顶棚也穿插淡紫藤花帘垂挂
    canopy_drape = (abs_u < 0.28) & ((n1 + n2 + jitter) > 0.55)
    arr[canopy_drape] = (210, 190, 201)

    img = Image.fromarray(arr, "RGB")
    img.save(os.path.join(OUT_DIR, "terrain.png"))
    print("Generated terrain.png (100x129)")


def build_godrays_and_dust():
    """生成 3 张柔和丁达尔光束贴图与 1 张浮尘贴图。"""
    size = 512
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / float(size - 1)

    configs = [
        ("godray-1.png", (226, 198, 255), 0.30, 0.14, 0.25),
        ("godray-2.png", (255, 202, 224), 0.52, 0.18, -0.15),
        ("godray-3.png", (255, 214, 176), 0.72, 0.15, -0.30),
    ]
    for name, color, center_x, width, tilt in configs:
        # 顶部亮、向下柔和渐散的斜向光束
        shifted_x = xx - (center_x + tilt * yy)
        beam = np.exp(-(shifted_x * shifted_x) / (2.0 * width * width * (0.65 + 0.9 * yy)))
        # 细微光丝纹理
        rays = 0.75 + 0.25 * np.sin(shifted_x * 46.0 + yy * 4.0)
        # 垂直柔和衰减（顶部略柔、底部完全消失）
        v_fade = np.clip(np.sin(np.clip(yy, 0.0, 1.0) * math.pi), 0.0, 1.0) ** 0.75 * (1.0 - yy * 0.55)
        edge_fade = np.clip(1.0 - np.abs(xx * 2.0 - 1.0) ** 3.0, 0.0, 1.0)
        alpha = np.clip(beam * rays * v_fade * edge_fade * 0.42, 0.0, 1.0)

        arr = np.zeros((size, size, 4), dtype=np.uint8)
        arr[..., 0] = color[0]
        arr[..., 1] = color[1]
        arr[..., 2] = color[2]
        arr[..., 3] = (alpha * 255.0).astype(np.uint8)
        Image.fromarray(arr, "RGBA").save(os.path.join(OUT_DIR, name), optimize=True)

    # 浮尘贴图 128x128
    dsize = 128
    dy, dx = np.mgrid[0:dsize, 0:dsize].astype(np.float32)
    c = (dsize - 1) * 0.5
    r2 = ((dx - c) ** 2 + (dy - c) ** 2) / ((dsize * 0.45) ** 2)
    alpha = np.exp(-r2 * 2.8) * np.clip(1.0 - r2, 0.0, 1.0)
    arr = np.zeros((dsize, dsize, 4), dtype=np.uint8)
    arr[..., 0] = 255
    arr[..., 1] = 228
    arr[..., 2] = 212
    arr[..., 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(arr, "RGBA").save(os.path.join(OUT_DIR, "dust.png"), optimize=True)
    print("Generated godray-1..3.png and dust.png")


if __name__ == "__main__":
    build_atlases()
    build_terrain()
    build_godrays_and_dust()
    for fn in sorted(os.listdir(OUT_DIR)):
        fp = os.path.join(OUT_DIR, fn)
        print(f"  {fn}: {os.path.getsize(fp) / 1024:.1f} KB")
