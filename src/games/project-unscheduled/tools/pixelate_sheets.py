#!/usr/bin/env python3
"""Convert PROJECT: UNSCHEDULED art to chunky 8-bit pixels.

Playable character sheets under characters/ are left untouched.

Every sprite cell (a grid frame, or one atlas rectangle) is processed on its
own so colours never bleed into the next cell:

1. Hard alpha cut, so soft halos disappear.
2. Area (box) downsample. Cells of 64px and up become 4x4 blocks; smaller
   cells use 2x2 blocks. Saturated accents are weighted so they survive.
3. One shared palette per file, about 16–24 colours.
4. A one-pixel black outline on isolated sprites (enemies, boss, weapons,
   projectiles, summons, vendor). Floor, wall and UI atlases are not outlined,
   because a border on every tile would draw a grid.
5. Nearest-neighbour upscale back to the original cell size.

Running this twice thickens outlines. Point it at the original sheets.

Requires Pillow and numpy.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

PRE_ALPHA = 160
ROOT_ART = Path("public/game/project-unscheduled")

# Sprite sheets that are uniform grids and have no atlas JSON.
GRIDS: dict[str, int] = {
    "boss/health_czar.png": 192,
    "enemies/field_agent.png": 128,
    "enemies/shotgun_agent.png": 128,
    "summons/black_cat.png": 128,
    "summons/demon.png": 160,
    "summons/gas_cloud.png": 256,
    "summons/sea_monster.png": 192,
    "summons/smoke_cloud.png": 256,
    "vendor/vendor.png": 128,
}

# These atlases tile or nine-slice, so an outer outline would become a seam.
NO_OUTLINE_PREFIXES = ("tiles/", "tiles_v2/", "tiles_v2_animated/", "ui/", "ui_cartoon/", "ui_v2/")


def repo_root() -> Path:
    for parent in Path(__file__).resolve().parents:
        if (parent / "package.json").exists() and (parent / "src/games/project-unscheduled").exists():
            return parent
    raise SystemExit("Could not find the repository root from this script.")


def hard_alpha(cell: np.ndarray, threshold: int = PRE_ALPHA) -> np.ndarray:
    out = cell.copy()
    solid = out[:, :, 3] >= threshold
    out[:, :, 3] = np.where(solid, 255, 0).astype(np.uint8)
    out[:, :, :3] = np.where(solid[:, :, None], out[:, :, :3], 0)
    return out


def choose_factor(width: int, height: int) -> int:
    small = min(width, height)
    if small >= 64 and width % 4 == 0 and height % 4 == 0:
        return 4
    if small >= 16 and width % 2 == 0 and height % 2 == 0:
        return 2
    return 1


def accent_weight(rgb: np.ndarray) -> np.ndarray:
    red = rgb[:, :, 0].astype(np.int16)
    green = rgb[:, :, 1].astype(np.int16)
    blue = rgb[:, :, 2].astype(np.int16)
    weight = np.ones(red.shape, np.float32)
    gold = (red > 165) & (green > 115) & (blue < 100) & ((red - blue) > 70)
    hot = (red > 150) & (green < 110) & (blue < 110) & ((red - green) > 40)
    white = (red > 185) & (green > 185) & (blue > 185)
    skin = (red > 170) & (green > 100) & (blue < 160) & ((red - blue) > 30)
    weight[gold] += 5
    weight[hot] += 4
    weight[white] += 3
    weight[skin] += 2
    return weight


def downsample(cell: np.ndarray, factor: int) -> np.ndarray:
    if factor <= 1:
        return cell
    height, width = cell.shape[:2]
    low_h, low_w = height // factor, width // factor
    rgb = cell[:, :, :3].astype(np.float32)
    solid = cell[:, :, 3] > 0
    weight = accent_weight(rgb) * solid
    rgb_blocks = rgb.reshape(low_h, factor, low_w, factor, 3)
    weight_blocks = weight.reshape(low_h, factor, low_w, factor)
    coverage = solid.reshape(low_h, factor, low_w, factor).sum(axis=(1, 3))
    weight_sum = weight_blocks.sum(axis=(1, 3))
    accumulated = (rgb_blocks * weight_blocks[:, :, :, :, None]).sum(axis=(1, 3))
    color = np.zeros((low_h, low_w, 3), np.float32)
    present = weight_sum > 0
    color[present] = accumulated[present] / weight_sum[present, None]
    keep = coverage >= max(1, factor)
    out = np.zeros((low_h, low_w, 4), np.uint8)
    out[:, :, :3] = np.clip(np.rint(color), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.where(keep, 255, 0)
    out[:, :, :3] *= keep[:, :, None].astype(np.uint8)
    return out


def _family(color: np.ndarray) -> str:
    red, green, blue = (float(color[0]) / 255, float(color[1]) / 255, float(color[2]) / 255)
    peak = max(red, green, blue)
    floor = min(red, green, blue)
    sat = 0 if peak == 0 else (peak - floor) / peak
    if sat < 0.22:
        if peak < 0.16:
            return "black"
        if peak < 0.42:
            return "charcoal"
        if peak < 0.75:
            return "grey"
        return "white"
    if peak == red:
        hue = ((green - blue) / (peak - floor)) % 6
    elif peak == green:
        hue = (blue - red) / (peak - floor) + 2
    else:
        hue = (red - green) / (peak - floor) + 4
    hue *= 60
    if peak < 0.2:
        return "black"
    if hue < 15 or hue >= 345:
        return "red" if peak > 0.35 else "brown"
    if hue < 48:
        return "skin" if peak > 0.45 else "brown"
    if hue < 75:
        return "gold"
    if hue < 170:
        return "green"
    if hue < 200:
        return "cyan"
    if hue < 255:
        return "navy"
    return "purple"


def _buckets(pixels: np.ndarray) -> list[tuple[str, int, np.ndarray]]:
    if len(pixels) == 0:
        return []
    quant = pixels.astype(np.uint16) >> 3
    keys = quant[:, 0] * 32 * 32 + quant[:, 1] * 32 + quant[:, 2]
    unique, counts = np.unique(keys, return_counts=True)
    grouped: list[tuple[str, int, np.ndarray]] = []
    for key, count in zip(unique, counts, strict=True):
        mean = pixels[keys == key].mean(axis=0)
        grouped.append((_family(mean), int(count), mean.astype(np.float64)))
    return grouped


SLOT = {"black": 2, "charcoal": 2, "grey": 2, "white": 2, "navy": 3, "skin": 3, "brown": 2, "red": 2, "gold": 2, "purple": 3, "cyan": 1, "green": 2}
MIN_FRAC = {"purple": 0.045, "gold": 0.004, "cyan": 0.006, "green": 0.012, "red": 0.008, "white": 0.004, "skin": 0.008}


def _merge_family(items: list[tuple[int, np.ndarray]], limit: int, min_dist: float) -> list[tuple[int, np.ndarray]]:
    kept: list[tuple[int, np.ndarray]] = []
    for count, color in sorted(items, key=lambda item: -item[0]):
        if not kept:
            kept.append((count, color))
            continue
        centres = np.stack([entry[1] for entry in kept])
        distances = np.linalg.norm(centres - color, axis=1)
        nearest = int(distances.argmin())
        if float(distances[nearest]) < min_dist:
            old, centre = kept[nearest]
            merged = old + count
            kept[nearest] = (merged, (centre * old + color * count) / merged)
        else:
            kept.append((count, color))
    kept.sort(key=lambda item: -item[0])
    return kept[:limit]


def _closest_merge(colors: list[tuple[int, int, int]]) -> list[tuple[int, int, int]]:
    if len(colors) < 2:
        return colors
    centres = np.array(colors, np.float32)
    best: tuple[float, int, int] | None = None
    for left in range(len(colors)):
        for right in range(left + 1, len(colors)):
            dist = float(np.linalg.norm(centres[left] - centres[right]))
            if best is None or dist < best[0]:
                best = (dist, left, right)
    assert best is not None
    _, left, right = best
    merged = tuple(int(channel) for channel in np.rint((centres[left] + centres[right]) / 2))
    out = [color for index, color in enumerate(colors) if index not in (left, right)]
    color = (merged[0], merged[1], merged[2])
    if color not in out:
        out.append(color)
    return out


def build_palette(frames: list[np.ndarray], target: int) -> list[tuple[int, int, int]]:
    opaque = [frame[:, :, :3][frame[:, :, 3] == 255] for frame in frames]
    opaque = [pixels for pixels in opaque if len(pixels)]
    if not opaque:
        return [(0, 0, 0)]
    pixels = np.concatenate(opaque, axis=0)
    if len(pixels) > 80_000:
        pixels = pixels[np.random.default_rng(0).choice(len(pixels), 80_000, replace=False)]
    total = max(1, len(pixels))
    grouped = _buckets(pixels)
    by_family: dict[str, list[tuple[int, np.ndarray]]] = {}
    family_count: dict[str, int] = {}
    for name, count, mean in grouped:
        by_family.setdefault(name, []).append((count, mean))
        family_count[name] = family_count.get(name, 0) + count
    colors: list[tuple[int, int, int]] = []
    for mul, dist in ((1, 26), (2, 18), (3, 12)):
        colors = []
        for name, items in by_family.items():
            need = MIN_FRAC.get(name, 0.015)
            if family_count.get(name, 0) < max(40, int(total * need)):
                continue
            limit = SLOT.get(name, 1) * mul
            for _count, mean in _merge_family(items, limit, dist):
                color = tuple(int(channel) for channel in np.clip(np.rint(mean), 0, 255))
                swatch = (color[0], color[1], color[2])
                if swatch not in colors:
                    colors.append(swatch)
        if len(colors) >= min(16, target):
            break
    colors = _pin_gold(pixels, colors, target)
    while len(colors) > target:
        colors = _closest_merge(colors)
    darkest = min(colors, key=lambda color: 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2])
    if 0.2126 * darkest[0] + 0.7152 * darkest[1] + 0.0722 * darkest[2] < 42:
        colors = [(0, 0, 0) if color == darkest else color for color in colors]
    if (0, 0, 0) not in colors:
        colors.append((0, 0, 0))
    deduped: list[tuple[int, int, int]] = []
    for color in colors:
        if color not in deduped:
            deduped.append(color)
    return deduped


def _pin_gold(pixels: np.ndarray, colors: list[tuple[int, int, int]], target: int) -> list[tuple[int, int, int]]:
    red, green, blue = pixels[:, 0].astype(np.int16), pixels[:, 1].astype(np.int16), pixels[:, 2].astype(np.int16)
    gold = pixels[(red > 175) & (green > 120) & (blue < 95) & ((red - blue) > 70) & (green > blue + 40)]
    if len(gold) < 36:
        return colors
    mean = tuple(int(channel) for channel in np.clip(np.rint(gold.mean(axis=0)), 0, 255))
    swatch = (mean[0], mean[1], mean[2])
    if not colors:
        return [swatch]
    centres = np.array(colors, np.float32)
    distances = np.linalg.norm(centres - np.array(swatch, np.float32), axis=1)
    nearest = int(distances.argmin())
    if float(distances[nearest]) < 42:
        colors = list(colors)
        colors[nearest] = swatch
        return colors
    if len(colors) < target:
        return [*colors, swatch]
    return colors


def map_palette(frame: np.ndarray, palette: list[tuple[int, int, int]]) -> np.ndarray:
    centres = np.array(palette, np.float32)
    rgb = frame[:, :, :3].astype(np.float32)
    index = ((rgb[:, :, None, :] - centres[None, None, :, :]) ** 2).sum(axis=3).argmin(axis=2)
    out = np.zeros_like(frame)
    solid = frame[:, :, 3] == 255
    out[:, :, :3] = np.where(solid[:, :, None], centres[index].astype(np.uint8), 0)
    out[:, :, 3] = frame[:, :, 3]
    return out


def add_outline(frame: np.ndarray) -> np.ndarray:
    solid = frame[:, :, 3] == 255
    if not solid.any() or min(solid.shape) < 12:
        return frame
    padded = np.pad(solid, 1, constant_values=False)
    neighbors = np.zeros_like(solid)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dx == 0 and dy == 0:
                continue
            neighbors |= padded[1 + dy : 1 + dy + solid.shape[0], 1 + dx : 1 + dx + solid.shape[1]]
    out = frame.copy()
    out[neighbors & ~solid] = (0, 0, 0, 255)
    return out


def grid_rects(width: int, height: int, frame: int) -> list[tuple[int, int, int, int]]:
    if width % frame or height % frame:
        raise SystemExit(f"sheet {width}x{height} is not a grid of {frame}px cells")
    rects: list[tuple[int, int, int, int]] = []
    for y in range(0, height, frame):
        for x in range(0, width, frame):
            rects.append((x, y, frame, frame))
    return rects


def atlas_rects(json_path: Path, width: int, height: int) -> list[tuple[int, int, int, int]]:
    data = json.loads(json_path.read_text())
    frames = data.get("frames", {})
    raw = frames.values() if isinstance(frames, dict) else frames
    rects: list[tuple[int, int, int, int]] = []
    seen: set[tuple[int, int, int, int]] = set()
    for item in raw:
        frame = item["frame"] if isinstance(item, dict) and "frame" in item else item
        x, y, w, h = int(frame["x"]), int(frame["y"]), int(frame["w"]), int(frame["h"])
        x, y = max(0, x), max(0, y)
        if x >= width or y >= height:
            continue
        w, h = min(w, width - x), min(h, height - y)
        if w < 2 or h < 2:
            continue
        rect = (x, y, w, h)
        if rect not in seen:
            seen.add(rect)
            rects.append(rect)
    if not rects:
        raise SystemExit(f"no frames in {json_path}")
    return rects


def wants_outline(relative: str) -> bool:
    if relative.startswith("tiles_v2/particles/"):
        return True
    return not relative.startswith(NO_OUTLINE_PREFIXES)


def convert(image: np.ndarray, rects: list[tuple[int, int, int, int]], outline: bool, target: int) -> tuple[np.ndarray, list[tuple[int, int, int]]]:
    lows: list[tuple[tuple[int, int, int, int], np.ndarray, int]] = []
    for rect in rects:
        x, y, w, h = rect
        cell = hard_alpha(image[y : y + h, x : x + w])
        factor = choose_factor(w, h)
        lows.append((rect, downsample(cell, factor), factor))
    palette = build_palette([low for _rect, low, _factor in lows], target)
    out = image.copy()
    for (x, y, w, h), low, _factor in lows:
        painted = add_outline(map_palette(low, palette)) if outline else map_palette(low, palette)
        if painted.shape[1] != w or painted.shape[0] != h:
            painted = np.array(Image.fromarray(painted, "RGBA").resize((w, h), Image.Resampling.NEAREST))
        out[y : y + h, x : x + w] = painted
    return out, palette


def color_count(image: np.ndarray) -> int:
    solid = image[:, :, 3] == 255
    if not solid.any():
        return 0
    rgb = image[:, :, :3][solid]
    keys = rgb[:, 0].astype(np.uint32) << 16 | rgb[:, 1].astype(np.uint32) << 8 | rgb[:, 2].astype(np.uint32)
    return int(np.unique(keys).size)


def self_check() -> None:
    frame = 128
    sheet = np.zeros((frame, frame * 2, 4), np.uint8)
    sheet[:, 96:128] = (220, 32, 32, 255)
    sheet[:, frame : frame + 32] = (32, 48, 220, 255)
    sheet[:, 120:124] = (220, 32, 32, 30)
    converted, _palette = convert(sheet, [(0, 0, frame, frame), (frame, 0, frame, frame)], True, 8)
    left, right = converted[:, :frame], converted[:, frame:]
    if (left[:, :, 2] > 160).any():
        raise SystemExit("self-check failed: blue bled into the left frame")
    if (right[:, :, 0] > 160).any():
        raise SystemExit("self-check failed: red bled into the right frame")
    alphas = set(np.unique(converted[:, :, 3]).tolist())
    if not alphas <= {0, 255}:
        raise SystemExit(f"self-check failed: alpha {sorted(alphas)}")


def art_files(root: Path) -> list[Path]:
    files = [path for path in sorted((root / ROOT_ART).rglob("*.png")) if "characters" not in path.parts]
    return files


def main() -> None:
    self_check()
    root = repo_root()
    preview = Path("/tmp/px-preview") if "--preview" in sys.argv else None
    for path in art_files(root):
        relative = path.relative_to(root / ROOT_ART).as_posix()
        source = Image.open(path)
        rgba = np.array(source.convert("RGBA"))
        height, width = rgba.shape[:2]
        json_path = path.with_suffix(".json")
        if relative in GRIDS:
            rects = grid_rects(width, height, GRIDS[relative])
        elif json_path.exists():
            rects = atlas_rects(json_path, width, height)
        else:
            rects = [(0, 0, width, height)]
        outline = wants_outline(relative)
        target = 22 if len(rects) > 30 else 18
        converted, palette = convert(rgba, rects, outline, target)
        if converted.shape[1] != width or converted.shape[0] != height:
            raise SystemExit(f"{relative} changed size")
        alphas = set(np.unique(converted[:, :, 3]).tolist())
        if not alphas <= {0, 255}:
            raise SystemExit(f"{relative} kept partial alpha {sorted(alphas)}")
        count = color_count(converted)
        Image.fromarray(converted, "RGBA").save(path, optimize=True)
        print(f"{relative}  {width}x{height}  cells {len(rects)}  palette {len(palette)}  colours {count}  outline {outline}")
        if preview is not None and relative in ("enemies/field_agent.png", "enemies/shotgun_agent.png", "boss/health_czar.png", "tiles_v2/office/tiles_v2_office_atlas.png", "items/items_atlas.png"):
            write_preview(preview, converted, rects, path.stem)


def write_preview(folder: Path, image: np.ndarray, rects: list[tuple[int, int, int, int]], tag: str) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    picks = rects[:4]
    if len(rects) > 8:
        picks = [rects[0], rects[len(rects) // 5], rects[len(rects) // 2], rects[-2]]
    tiles: list[Image.Image] = []
    for x, y, w, h in picks:
        cell = Image.fromarray(image[y : y + h, x : x + w], "RGBA")
        scale = max(2, min(8, 256 // max(w, 1)))
        shown = cell.resize((w * scale, h * scale), Image.Resampling.NEAREST)
        backdrop = Image.new("RGBA", shown.size, (214, 218, 224, 255))
        backdrop.alpha_composite(shown)
        tiles.append(backdrop.convert("RGB"))
    width = sum(tile.width for tile in tiles) + 8 * len(tiles)
    height = max(tile.height for tile in tiles)
    sheet = Image.new("RGB", (width, height), (255, 255, 255))
    cursor = 0
    for tile in tiles:
        sheet.paste(tile, (cursor, 0))
        cursor += tile.width + 8
    sheet.save(folder / f"{tag}.png")


if __name__ == "__main__":
    main()
