#!/usr/bin/env python3
"""
Offline Asset Baker for Võ Lâm New (Xích Kiếm Sơn Hà).
Pre-processes raw JPG/RGB-PNG assets at build time:
  1. Removes solid backgrounds via 4-corner BFS flood-fill + anti-halo fringe decontamination
  2. Strips detached corner watermarks
  3. Tight-crops sprites & calculates footAnchorX / footRatioY
  4. Slices horizontal icon sprite sheets into standalone 128x128 WebP icons
  5. Resizes seamless ground tiles & compresses all assets to WebP
  6. Generates public/assets/manifest.json for instant zero-BFS runtime loading
"""

import json
import math
import os
import shutil
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "assets_baked"


def clamp(v, lo, hi):
    return lo if v < lo else (hi if v > hi else v)


def sample_four_corner_bg(pixels, w, h):
    coords = [(2, 2), (max(0, w - 3), 2), (2, max(0, h - 3)), (max(0, w - 3), max(0, h - 3))]
    transparent = 0
    samples = []
    for cx, cy in coords:
        r, g, b, a = pixels[cx, cy]
        if a < 25:
            transparent += 1
        else:
            samples.append((r, g, b))
    if transparent >= 2 or not samples:
        return True, (255, 255, 255)
    rs = sorted(s[0] for s in samples)
    gs = sorted(s[1] for s in samples)
    bs = sorted(s[2] for s in samples)
    mid = len(samples) // 2
    return False, (rs[mid], gs[mid], bs[mid])


def bake_clean_sprite(src_path: Path, out_rel: str, opts: dict) -> dict:
    img = Image.open(src_path).convert("RGBA")
    max_dim = opts.get("maxDim", 512)
    scale = min(1.0, max_dim / max(img.width, img.height))
    w = max(1, round(img.width * scale))
    h = max(1, round(img.height * scale))
    if w != img.width or h != img.height:
        img = img.resize((w, h), Image.Resampling.LANCZOS)

    px = img.load()
    already_transparent, (bg_r, bg_g, bg_b) = sample_four_corner_bg(px, w, h)
    hard_tol = opts.get("hardTolerance", 34)
    soft_tol = opts.get("softTolerance", 62)
    keep_jade = bool(opts.get("keepJadeGlow", False))
    keep_fire = bool(opts.get("keepFireGlow", False))
    rm_int_white = bool(opts.get("removeInteriorWhite", False))
    rm_pure_white = bool(opts.get("removePureInteriorWhite", False))

    if not already_transparent:
        visited = bytearray(w * h)
        q = deque()

        def is_bg_like(x, y):
            r, g, b, _ = px[x, y]
            dist_bg = math.sqrt((r - bg_r) ** 2 + (g - bg_g) ** 2 + (b - bg_b) ** 2)
            if dist_bg <= soft_tol:
                return True
            if keep_jade and g > 198 and r > 158 and b > 158 and (r + g + b) > 555 and g >= r and g >= b:
                return True
            if keep_fire and r > 224 and g > 186 and b > 142 and (r + g + b) > 575 and r >= g and r >= b:
                return True
            return False

        def enqueue(x, y):
            idx = y * w + x
            if visited[idx]:
                return
            if not is_bg_like(x, y):
                return
            visited[idx] = 1
            q.append((x, y))

        for x in range(w):
            enqueue(x, 0)
            enqueue(x, h - 1)
        for y in range(h):
            enqueue(0, y)
            enqueue(w - 1, y)

        while q:
            x, y = q.popleft()
            if x > 0:
                enqueue(x - 1, y)
            if x < w - 1:
                enqueue(x + 1, y)
            if y > 0:
                enqueue(x, y - 1)
            if y < h - 1:
                enqueue(x, y + 1)

        for y in range(h):
            row_off = y * w
            for x in range(w):
                if not visited[row_off + x]:
                    continue
                r, g, b, a = px[x, y]
                dist_bg = math.sqrt((r - bg_r) ** 2 + (g - bg_g) ** 2 + (b - bg_b) ** 2)
                mn = min(r, g, b)
                mx = max(r, g, b)
                chroma = mx - mn
                if keep_jade and chroma > 10 and g >= r and g >= b:
                    px[x, y] = (95, 248, 170, min(205, round(chroma * 2.9)))
                elif keep_fire and chroma > 14 and r >= g and r >= b:
                    px[x, y] = (255, min(220, round(136 + (g - b) * 1.1)), 52, min(220, round(chroma * 2.8)))
                elif dist_bg <= hard_tol:
                    px[x, y] = (r, g, b, 0)
                else:
                    t = clamp((dist_bg - hard_tol) / max(1, soft_tol - hard_tol), 0.0, 1.0)
                    px[x, y] = (r, g, b, round(a * t * t))

    if rm_int_white:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                mn = min(r, g, b)
                mx = max(r, g, b)
                chroma = mx - mn
                if (mn > 192 and chroma < 40) or ((r + g + b) > 680 and chroma < 50):
                    px[x, y] = (r, g, b, 0)
    elif rm_pure_white:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                mn = min(r, g, b)
                mx = max(r, g, b)
                if mn > 238 and (mx - mn) < 16:
                    px[x, y] = (r, g, b, 0)

    # Anti-halo edge fringe decontamination
    if not already_transparent or rm_int_white:
        passes = 2 if rm_int_white else 1
        for _ in range(passes):
            prev_a = [[px[x, y][3] for x in range(w)] for y in range(h)]
            for y in range(1, h - 1):
                for x in range(1, w - 1):
                    if prev_a[y][x] == 0:
                        continue
                    if (
                        prev_a[y][x - 1] >= 32
                        and prev_a[y][x + 1] >= 32
                        and prev_a[y - 1][x] >= 32
                        and prev_a[y + 1][x] >= 32
                    ):
                        continue
                    r, g, b, a = px[x, y]
                    mn = min(r, g, b)
                    mx = max(r, g, b)
                    chroma = mx - mn
                    if rm_int_white:
                        if mn > 150 and chroma < 46:
                            new_a = max(0, round((210 - mn) * 3.1))
                            px[x, y] = (round(r * 0.62), round(g * 0.68), round(b * 0.58), min(a, new_a))
                    elif mn > 190 and chroma < 36:
                        px[x, y] = (r, g, b, max(0, round((242 - mn) * 4.8)))

    # Strip detached bottom-right sparkle watermark
    wm_checked = bytearray(w * h)
    zone_x, zone_y = int(w * 0.80), int(h * 0.80)
    bound_x, bound_y = int(w * 0.74), int(h * 0.74)
    max_wm = int(w * h * 0.018)
    for sy in range(zone_y, h):
        for sx in range(zone_x, w):
            s_idx = sy * w + sx
            if wm_checked[s_idx] or px[sx, sy][3] <= 14:
                continue
            comp = []
            q = deque([(sx, sy)])
            wm_checked[s_idx] = 1
            c_min_x, c_min_y = sx, sy
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                if cx < c_min_x:
                    c_min_x = cx
                if cy < c_min_y:
                    c_min_y = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        n_idx = ny * w + nx
                        if not wm_checked[n_idx] and px[nx, ny][3] > 14:
                            wm_checked[n_idx] = 1
                            q.append((nx, ny))
            if len(comp) <= max_wm and c_min_x >= bound_x and c_min_y >= bound_y:
                for cx, cy in comp:
                    r, g, b, _ = px[cx, cy]
                    px[cx, cy] = (r, g, b, 0)

    # Compute tight bounding box & bottom foot horizontal anchor
    min_x, min_y, max_x, max_y = w, h, 0, 0
    solid_min_y, solid_max_y = h, 0
    for y in range(h):
        for x in range(w):
            a = px[x, y][3]
            if a > 24:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y
            if a > 200:
                if y < solid_min_y:
                    solid_min_y = y
                if y > solid_max_y:
                    solid_max_y = y

    pad = 2
    min_x = max(0, min_x - pad)
    min_y = max(0, min_y - pad)
    max_x = min(w - 1, max_x + pad)
    max_y = min(h - 1, max_y + pad)

    foot_band_y = int(solid_min_y + (solid_max_y - solid_min_y) * 0.85)
    foot_sum_x, foot_cnt = 0, 0
    for y in range(foot_band_y, solid_max_y + 1):
        for x in range(min_x, max_x + 1):
            if px[x, y][3] > 200:
                foot_sum_x += x
                foot_cnt += 1

    crop_w = max_x - min_x + 1
    crop_h = max_y - min_y + 1
    foot_cx = ((foot_sum_x / foot_cnt) - min_x) / crop_w if foot_cnt > 0 else 0.5
    foot_anchor_x = round(clamp(foot_cx, 0.35, 0.65), 4)
    foot_ratio_y = round(clamp((solid_max_y - min_y) / max(1, crop_h), 0.84, 1.0), 4)

    cropped = img.crop((min_x, min_y, max_x + 1, max_y + 1))
    out_path = OUT_DIR / out_rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cropped.save(out_path, "WEBP", quality=88, method=6)

    return {
        "url": f"/assets/{out_rel}",
        "w": crop_w,
        "h": crop_h,
        "footAnchorX": foot_anchor_x,
        "footRatioY": foot_ratio_y,
        "heightScale": opts.get("heightScale", 1.0),
    }


def bake_vfx_sprite(src_path: Path, out_rel: str, max_dim: int = 640) -> dict:
    img = Image.open(src_path).convert("RGBA")
    scale = min(1.0, max_dim / max(img.width, img.height))
    w = max(1, round(img.width * scale))
    h = max(1, round(img.height * scale))
    if w != img.width or h != img.height:
        img = img.resize((w, h), Image.Resampling.LANCZOS)
    px = img.load()
    min_x, min_y, max_x, max_y = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 12:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
                if y < min_y:
                    min_y = y
                if y > max_y:
                    max_y = y
    if max_x > min_x and max_y > min_y:
        min_x = max(0, min_x - 2)
        min_y = max(0, min_y - 2)
        max_x = min(w - 1, max_x + 2)
        max_y = min(h - 1, max_y + 2)
        img = img.crop((min_x, min_y, max_x + 1, max_y + 1))

    out_path = OUT_DIR / out_rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "WEBP", quality=90, method=6)
    return {"url": f"/assets/{out_rel}", "w": img.width, "h": img.height}


def bake_tile(src_path: Path, out_rel: str, tile_w: int, tile_h: int) -> dict:
    img = Image.open(src_path).convert("RGB")
    img = img.resize((tile_w, tile_h), Image.Resampling.LANCZOS)
    out_path = OUT_DIR / out_rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "WEBP", quality=86, method=6)
    return {"url": f"/assets/{out_rel}", "w": tile_w, "h": tile_h}


def slice_icon_sheet(src_path: Path, keys: list) -> dict:
    img = Image.open(src_path).convert("RGB")
    W, H = img.width, img.height
    count = len(keys)
    px = img.load()

    bg_top = px[int(W * 0.5), int(H * 0.08)]
    bg_bot = px[int(W * 0.5), int(H * 0.92)]
    bg = bg_top if sum(bg_top) <= sum(bg_bot) else bg_bot

    def is_fg(x, y):
        r, g, b = px[x, y]
        return (abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2])) > 34

    band_top, band_bot = int(H * 0.24), int(H * 0.76)
    y0, y1 = -1, -1
    for y in range(band_top, band_bot + 1):
        hits = sum(1 for x in range(0, W, 4) if is_fg(x, y))
        if hits / (W / 4) > 0.14:
            if y0 == -1:
                y0 = y
            y1 = y

    boxes = []
    if y0 != -1 and (y1 - y0) > H * 0.18:
        y_step = max(1, (y1 - y0) // 48)
        samples = (y1 - y0) // y_step + 1
        col_mask = [0] * W
        for x in range(W):
            hits = sum(1 for y in range(y0, y1 + 1, y_step) if is_fg(x, y))
            if hits / samples > 0.18:
                col_mask[x] = 1
        raw_segs = []
        in_seg, sx = False, 0
        for x in range(W):
            if col_mask[x] and not in_seg:
                in_seg, sx = True, x
            elif not col_mask[x] and in_seg:
                in_seg = False
                raw_segs.append([sx, x - 1])
        if in_seg:
            raw_segs.append([sx, W - 1])
        merged = []
        for seg in raw_segs:
            if merged and seg[0] - merged[-1][1] <= 8:
                merged[-1][1] = seg[1]
            else:
                merged.append(seg)
        valid = [s for s in merged if (s[1] - s[0]) >= W * 0.08]
        if len(valid) == count:
            boxes = [(s[0], y0, s[1] - s[0] + 1, y1 - y0 + 1) for s in valid]

    if len(boxes) != count:
        fy0 = int(H * (0.30 if count == 4 else 0.33))
        fy1 = int(H * (0.70 if count == 4 else 0.66))
        fx0 = int(W * (0.03 if count == 4 else 0.025))
        fx1 = int(W * (0.97 if count == 4 else 0.975))
        slot_w = (fx1 - fx0) / count
        boxes = [(fx0 + i * slot_w, fy0, slot_w, fy1 - fy0) for i in range(count)]

    out_icons = {}
    for (bx, by, bw, bh), key in zip(boxes, keys):
        if not key:
            continue
        inset_x, inset_y = bw * 0.10, bh * 0.10
        side = min(max(16, bw - inset_x * 2), max(16, bh - inset_y * 2))
        cx, cy = bx + bw * 0.5, by + bh * 0.5
        crop = img.crop((cx - side * 0.5, cy - side * 0.5, cx + side * 0.5, cy + side * 0.5))
        crop = crop.resize((128, 128), Image.Resampling.LANCZOS)
        out_rel = f"icons/{key}.webp"
        out_path = OUT_DIR / out_rel
        out_path.parent.mkdir(parents=True, exist_ok=True)
        crop.save(out_path, "WEBP", quality=90, method=6)
        out_icons[key] = f"/assets/{out_rel}"
    return out_icons


def bake_standalone_icon(src_path: Path, key: str) -> str:
    img = Image.open(src_path).convert("RGB").resize((128, 128), Image.Resampling.LANCZOS)
    out_rel = f"icons/{key}.webp"
    out_path = OUT_DIR / out_rel
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "WEBP", quality=90, method=6)
    return f"/assets/{out_rel}"


def main():
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    manifest = {"tiles": {}, "sprites": {}, "vfx": {}, "icons": {}}

    # 1. Ground tiles
    tiles = [
        ("grass", "public/assets/tile_grass.png", "tiles/grass.webp", 384, 304),
        ("town", "public/assets/tile_town.png", "tiles/town.webp", 340, 266),
        ("boss", "public/assets/tile_boss.png", "tiles/boss.webp", 420, 336),
        ("volcanic", "src/assets/images/tile_volcanic_canyon_1798108550337.jpg", "tiles/volcanic.webp", 420, 315),
        ("tangkiem", "src/assets/images/tile_tangkiem_courtyard_1798108551443.jpg", "tiles/tangkiem.webp", 420, 315),
    ]
    for key, src, out_rel, tw, th in tiles:
        print(f"Baking tile: {key}")
        manifest["tiles"][key] = bake_tile(ROOT / src, out_rel, tw, th)

    # 2. Sprites (Hero, NPCs, Props, Monsters, Bosses)
    sprites = [
        ("hero.idle", "public/assets/hero_swordsman.jpg", "hero/idle.webp", {"maxDim": 512, "keepJadeGlow": True, "removePureInteriorWhite": True, "heightScale": 1.0}),
        ("hero.runFrontA", "src/assets/images/hero_run_front_a_1798101873246.jpg", "hero/run_front_a.webp", {"maxDim": 512, "keepJadeGlow": True, "removePureInteriorWhite": True, "heightScale": 1.02}),
        ("hero.runFrontB", "src/assets/images/hero_run_front_b_1798101874140.jpg", "hero/run_front_b.webp", {"maxDim": 512, "keepJadeGlow": True, "removePureInteriorWhite": True, "heightScale": 1.01}),
        ("hero.runBackA", "src/assets/images/hero_run_back_a_1798101874882.jpg", "hero/run_back_a.webp", {"maxDim": 512, "keepJadeGlow": True, "removePureInteriorWhite": True, "heightScale": 1.02}),
        ("hero.runBackB", "src/assets/images/hero_run_back_b_1798101873916.jpg", "hero/run_back_b.webp", {"maxDim": 512, "keepJadeGlow": True, "removePureInteriorWhite": True, "heightScale": 1.02}),
        ("hero.castFront", "src/assets/images/hero_cast_front_1798101879514.jpg", "hero/cast_front.webp", {"maxDim": 512, "keepJadeGlow": True, "keepFireGlow": True, "removePureInteriorWhite": True, "heightScale": 1.06}),
        ("hero.castBack", "src/assets/images/hero_cast_back_1798101876302.jpg", "hero/cast_back.webp", {"maxDim": 512, "keepJadeGlow": True, "keepFireGlow": True, "removePureInteriorWhite": True, "heightScale": 1.12}),
        ("npc.blacksmith", "src/assets/images/npc_blacksmith_1798103551221.jpg", "npcs/blacksmith.webp", {"maxDim": 512, "removePureInteriorWhite": True}),
        ("npc.apothecary", "src/assets/images/npc_apothecary_1798103553437.jpg", "npcs/apothecary.webp", {"maxDim": 512, "keepJadeGlow": True, "removePureInteriorWhite": True}),
        ("npc.forgeStation", "src/assets/images/prop_forge_furnace_1798103552241.jpg", "npcs/forge_station.webp", {"maxDim": 512, "removePureInteriorWhite": True}),
        ("npc.apothecaryStall", "src/assets/images/prop_apothecary_stall_1798103554279.jpg", "npcs/apothecary_stall.webp", {"maxDim": 512, "removePureInteriorWhite": True}),
        ("entity.tree", "public/assets/tree.png", "props/tree.webp", {"maxDim": 512, "removeInteriorWhite": True}),
        ("entity.boar", "public/assets/boar.png", "mobs/boar.webp", {"maxDim": 384}),
        ("entity.bandit", "public/assets/bandit.png", "mobs/bandit.webp", {"maxDim": 384, "removePureInteriorWhite": True}),
        ("entity.assassin", "public/assets/assassin.png", "mobs/assassin.webp", {"maxDim": 420, "removePureInteriorWhite": True}),
        ("boss.idle", "public/assets/boss.png", "mobs/boss_idle.webp", {"maxDim": 512, "removePureInteriorWhite": True}),
        ("boss.run", "public/assets/boss_run.png", "mobs/boss_run.webp", {"maxDim": 512, "removePureInteriorWhite": True}),
        ("boss.slam", "public/assets/boss_slam.png", "mobs/boss_slam.webp", {"maxDim": 512, "removePureInteriorWhite": True}),
        ("entity.flameWolf", "src/assets/images/mob_flame_wolf_1798108551712.jpg", "mobs/flame_wolf.webp", {"maxDim": 420, "keepFireGlow": True, "removePureInteriorWhite": True}),
        ("entity.moltenGuard", "src/assets/images/mob_molten_guardian_1798108552648.jpg", "mobs/molten_guard.webp", {"maxDim": 440, "keepFireGlow": True, "removePureInteriorWhite": True}),
        ("entity.flameEmperor", "src/assets/images/boss_flame_emperor_1798108552660.jpg", "mobs/flame_emperor.webp", {"maxDim": 520, "keepFireGlow": True, "removePureInteriorWhite": True}),
    ]
    for key, src, out_rel, opts in sprites:
        print(f"Baking sprite: {key}")
        manifest["sprites"][key] = bake_clean_sprite(ROOT / src, out_rel, opts)

    # 3. Transparent VFX sprite
    print("Baking VFX: spamDragons")
    manifest["vfx"]["spamDragons"] = bake_vfx_sprite(
        ROOT / "public/assets/aistudio/image_a71677cf_6ba85dc6.png", "vfx/spam_dragons.webp", 640
    )

    # 4. Icons
    print("Baking icons...")
    manifest["icons"].update(slice_icon_sheet(ROOT / "public/assets/wuxia_gear_icons.jpg", ["weapon", "armor", "helm", None, None]))
    manifest["icons"].update(slice_icon_sheet(ROOT / "public/assets/wuxia_accessory_icons.jpg", [None, "amulet", "pendant", None, None]))
    manifest["icons"].update(slice_icon_sheet(ROOT / "public/assets/wuxia_potion_icons.jpg", ["pot_hp", "pot_mp", "pot_rejuv", "pot_pill"]))
    manifest["icons"]["pants"] = bake_standalone_icon(ROOT / "src/assets/images/icon_pants_1798117965862.jpg", "pants")
    manifest["icons"]["horse"] = bake_standalone_icon(ROOT / "src/assets/images/icon_horse_1798117943896.jpg", "horse")

    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    total_bytes = sum(p.stat().st_size for p in OUT_DIR.rglob("*") if p.is_file())
    print(f"Done! Total baked assets: {total_bytes / 1024:.1f} KB ({total_bytes / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
