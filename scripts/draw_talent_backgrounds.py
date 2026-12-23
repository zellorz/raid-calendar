"""Draw the backgrounds of the talent trees, one per tree, out of layers of noise.

They are ours, so there is nothing to ask permission for. Run it only to change them:

    uv run --with numpy python scripts/draw_talent_backgrounds.py
"""

import zlib
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

FOLDER = Path(__file__).parent.parent / "frontend/public/talents"
WIDTH, HEIGHT = 480, 600

# Class, tree -> style, main color and color of the light
TREES = {
    ("druid", "Balance"): ("stars", "#4a5fc4", "#cfd8ff"),
    ("druid", "Feral Combat"): ("claws", "#a85a1e", "#ffc27a"),
    ("druid", "Restoration"): ("rays", "#2f8a45", "#c8f7a6"),
    ("hunter", "Beast Mastery"): ("claws", "#8a5a2a", "#f0c98a"),
    ("hunter", "Marksmanship"): ("rays", "#4f7a3a", "#e2efb0"),
    ("hunter", "Survival"): ("smoke", "#3c7a52", "#b9d98a"),
    ("mage", "Arcane"): ("swirl", "#7a4fd0", "#e3b8ff"),
    ("mage", "Fire"): ("flames", "#c2410f", "#ffcf6b"),
    ("mage", "Frost"): ("ice", "#2f7fc0", "#d8f4ff"),
    ("paladin", "Holy"): ("rays", "#b08a2c", "#fff0b8"),
    ("paladin", "Protection"): ("steel", "#4f78a8", "#dfe9f7"),
    ("paladin", "Retribution"): ("flames", "#a8761c", "#fff0a8"),
    ("priest", "Discipline"): ("rays", "#7f86a8", "#ffffff"),
    ("priest", "Holy"): ("stars", "#b39a4a", "#fff6cf"),
    ("priest", "Shadow"): ("smoke", "#5a3596", "#b893ff"),
    ("rogue", "Assassination"): ("smoke", "#4c7a24", "#c9f06a"),
    ("rogue", "Combat"): ("steel", "#96602a", "#ffd9a0"),
    ("rogue", "Subtlety"): ("smoke", "#3a4468", "#9fb0e0"),
    ("shaman", "Elemental"): ("storm", "#2f58b8", "#cfe4ff"),
    ("shaman", "Enhancement"): ("flames", "#8f3a2a", "#ffb070"),
    ("shaman", "Restoration"): ("swirl", "#1f7f92", "#b4f5ee"),
    ("warlock", "Affliction"): ("smoke", "#4a7a3a", "#a8f08a"),
    ("warlock", "Demonology"): ("swirl", "#6a3a9a", "#c6ff8a"),
    ("warlock", "Destruction"): ("flames", "#8a2412", "#ffa04a"),
    ("warrior", "Arms"): ("steel", "#8a6a4a", "#ffe6c0"),
    ("warrior", "Fury"): ("claws", "#9a2420", "#ff9a7a"),
    ("warrior", "Protection"): ("steel", "#5a6a80", "#e0e8f4"),
}

y, x = np.mgrid[0:HEIGHT, 0:WIDTH].astype(float)
x, y = x / WIDTH, y / WIDTH  # square units
BOTTOM = HEIGHT / WIDTH


def noise(random, x, y, octaves=5):
    """Smooth noise from 0 to 1, with detail at several sizes."""
    total, weight = np.zeros_like(x), 0.0
    for octave in range(octaves):
        grid = random.random((64, 64))
        u, v = x * 2**octave + 20, y * 2**octave + 20
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, b = u - i, v - j
        a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
        top = grid[j % 64, i % 64] * (1 - a) + grid[j % 64, (i + 1) % 64] * a
        low = grid[(j + 1) % 64, i % 64] * (1 - a) + grid[(j + 1) % 64, (i + 1) % 64] * a
        total += (top * (1 - b) + low * b) * 0.5**octave
        weight += 0.5**octave
    return total / weight


def spread(values):
    low, high = np.percentile(values, [2, 98])
    return np.clip((values - low) / (high - low), 0, 1)


def flames(random):
    bend = noise(random, x * 3, y * 2) - 0.5
    fire = spread(noise(random, x * 5 + bend * 2.5, y * 1.6 + bend * 1.5))
    height = np.clip(y / BOTTOM, 0, 1)
    return fire**1.6 * height**1.4 * 1.5, fire**5 * height**2.2


def ice(random):
    points = random.random((46, 2)) * [1.2, BOTTOM + 0.2] - 0.1
    bend = (noise(random, x * 6, y * 6) - 0.5) * 0.05
    away = np.sort(
        np.stack([np.hypot(x + bend - px, (y + bend - py) * 0.75) for px, py in points]), axis=0
    )
    edge = np.exp(-(away[1] - away[0]) * 70)
    face = spread(away[0])
    light = 1.15 - 0.75 * y / BOTTOM
    return (0.55 * face + 0.35 * spread(noise(random, x * 4, y * 4))) * light, edge * light * 0.55


def swirl(random):
    dx, dy = x - 0.5, y - 0.5
    away = np.hypot(dx, dy)
    turn = np.arctan2(dy, dx) + 2.2 * np.exp(-away * 3)
    bend = noise(random, x * 3, y * 3) - 0.5
    arms = spread(noise(random, away * 6 + bend * 2 + 5, np.cos(turn * 2) * 1.2 + bend + 5))
    glow = np.exp(-away * 3)
    return arms**1.3 * (0.35 + glow) * 1.2, arms**6 * (0.2 + glow) + glow**4 * 0.5


def smoke(random):
    bend = noise(random, x * 2, y * 2) - 0.5
    cloud = spread(noise(random, x * 2.6 + bend * 3, y * 3.2 + bend * 3))
    low = 0.35 + 0.65 * y / BOTTOM
    return cloud**1.5 * low * 1.15, cloud**6 * low * 0.55


def rays(random):
    turn = np.arctan2(x - 0.62, y + 0.35)
    beams = spread(noise(random, turn * 11 + 9, np.full_like(x, 3.3), 4))
    down = np.clip(1.1 - y / BOTTOM, 0, 1)
    dust = spread(noise(random, x * 3, y * 3))
    return beams * down * 0.75 + dust * 0.35, beams**3 * down**1.6 * 0.75


def stars(random):
    cloud = spread(noise(random, x * 3 + noise(random, x * 3, y * 3), y * 3))
    light = np.zeros_like(x)
    for px, py, size in random.random((130, 3)) * [1, BOTTOM, 1]:
        light += (0.25 + size) * np.exp(
            -(((x - px) ** 2 + (y - py) ** 2) / (0.0022 * size**3 + 4e-6))
        )
    moon = np.exp(-np.hypot(x - 0.72, y - 0.2) * 5)
    return cloud**1.8 * 0.8 + moon * 0.7, np.clip(light, 0, 1) * 0.8 + moon**3 * 0.6


def steel(random):
    along, across = x * 0.75 + y * 0.66, x * 0.66 - y * 0.75
    scratch = spread(noise(random, along * 1.2 + 4, across * 38 + 40, 3))
    shine = np.exp(-((across - 0.05) ** 2) * 9) + 0.6 * np.exp(-((across + 0.6) ** 2) * 14)
    worn = spread(noise(random, x * 4, y * 4))
    return (0.25 + 0.45 * scratch) * (0.35 + shine) + worn * 0.2, scratch**5 * shine * 0.55


def claws(random):
    worn = spread(noise(random, x * 3.5 + noise(random, x * 4, y * 4), y * 3.5))
    marks = np.zeros_like(x)
    for n in range(4):
        center = 0.2 + n * 0.19 + 0.16 * (0.62 - y) + 0.05 * np.sin(y * 2.4 + n * 0.4)
        length = np.clip(1 - np.abs(y - 0.6 - 0.04 * n) / 0.55, 0, 1)
        rough = 0.6 + noise(random, x * 14, y * 14)
        marks += np.exp(-np.abs(x - center) / (0.016 * length * rough + 1e-3)) * length**0.6
    return worn**1.4 * 0.75, np.clip(marks, 0, 1) * 0.6


def storm(random):
    bend = noise(random, x * 2, y * 2) - 0.5
    cloud = spread(noise(random, x * 2.5 + bend * 3, y * 4 + bend * 2))
    light = np.zeros_like(x)
    for start, lean in [(0.3, 0.22), (0.74, -0.16)]:
        wobble = (noise(random, y * 7 + start * 40, np.full_like(x, 2.0), 5) - 0.5) * 0.42
        away = np.abs(x - start - lean * y - wobble)
        light += np.exp(-away * 240) + 0.45 * np.exp(-away * 22)
    return cloud**1.5 * (1.1 - 0.5 * y / BOTTOM) + light * 0.25, np.clip(light, 0, 1) * 0.75


STYLES = {f.__name__: f for f in [flames, ice, swirl, smoke, rays, stars, steel, claws, storm]}


def rgb(color):
    return np.array([int(color[i : i + 2], 16) for i in (1, 3, 5)]) / 255


def draw(name, style, color, light):
    random = np.random.default_rng(zlib.crc32(name.encode()))
    body, bright = (np.clip(layer, 0, 1)[..., None] for layer in STYLES[style](random))
    picture = (
        rgb("#101114") * (1 - body * 0.6) + rgb(color) * body * 0.85 + rgb(light) * bright * 0.6
    )
    # Darker towards the edges, so that the icons and the text stay on top
    away = np.hypot((x - 0.5) * 1.5, (y - BOTTOM / 2) * 1.2)[..., None]
    picture *= np.clip(1.12 - 0.62 * away**1.7, 0.25, 1)
    image = Image.fromarray((np.clip(picture, 0, 1) * 255).astype("uint8"))
    image = image.filter(ImageFilter.GaussianBlur(0.6))
    image.save(FOLDER / f"{name}.webp", quality=72, method=6)


if __name__ == "__main__":
    FOLDER.mkdir(parents=True, exist_ok=True)
    for (wow_class, tree), look in TREES.items():
        draw(f"{wow_class}-{tree.split()[0].lower()}", *look)
