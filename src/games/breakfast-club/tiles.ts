/** The level's own pixel art, painted in code into one picture so a whole room draws in very few batches. */
import * as Phaser from "phaser";
import { TILE } from "./level";
import type { Theme } from "./level";

/** How far a wall's top is lifted off the ground. */
export const WALL_H = 12;
const T = TILE;

type Fill = (x: number, y: number, w: number, h: number, colour: string) => void;
type Paint = (p: Fill, g: CanvasRenderingContext2D) => void;
interface Palette {
  floor: readonly [string, string, string];
  line: string;
  hi: string;
  dark: string;
  cap: string;
  capHi: string;
  capLo: string;
  face: string;
  faceLo: string;
  trim: string;
}
// prettier-ignore
const PAL: Readonly<Record<Theme, Palette>> = {
  kitchen: { floor:['#2b2d33','#282a30','#2e3036'], line:'#212329', hi:'#363940', dark:'#22242a',
             cap:'#80603f', capHi:'#a5835a', capLo:'#5b412c', face:'#3a2a26', faceLo:'#281c1b', trim:'#7d3fb0' },
  garden:  { floor:['#1d3f45','#1b3a41','#20444a'], line:'#16323a', hi:'#295159', dark:'#173239',
             cap:'#4c7a45', capHi:'#6b9c50', capLo:'#335a37', face:'#33413c', faceLo:'#222e2c', trim:'#d9a441' }
};
const seed = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
// 3 x 5 dots for 0-9 and "+".
const DIGITS = [
  "111101101101111",
  "010110010010111",
  "111001111100111",
  "111001111001111",
  "101101111001001",
  "111100111001111",
  "111100111101111",
  "111001001001001",
  "111101111101111",
  "111101111001111",
  "000010111010000",
];

function makeCanvas(textures: Phaser.Textures.TextureManager, key: string, w: number, h: number) {
  const tex = textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`Could not create the picture "${key}"`);
  return tex;
}

export function buildTiles(textures: Phaser.Textures.TextureManager): void {
  const S = 512;
  const tex = makeCanvas(textures, "art", S, S);
  const g = tex.getContext();
  let cx = 1;
  let cy = 1;
  let rowH = 0;
  // Paints one picture. "outline" adds a dark 1px edge round the finished shape.
  const add = (name: string, w: number, h: number, draw: Paint, outline = false): void => {
    if (cx + w + 1 > S) {
      cx = 1;
      cy += rowH + 1;
      rowH = 0;
    }
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const q = c.getContext("2d", { willReadFrequently: true });
    if (!q) return;
    draw((x, y, ww, hh, col) => {
      q.fillStyle = col;
      q.fillRect(x, y, ww, hh);
    }, q);
    if (outline) {
      const d = q.getImageData(0, 0, w, h).data;
      const a = (x: number, y: number): boolean =>
        x >= 0 && y >= 0 && x < w && y < h && (d[(y * w + x) * 4 + 3] ?? 0) > 120;
      q.fillStyle = "#15101c";
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++)
          if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1)))
            q.fillRect(x, y, 1, 1);
    }
    g.drawImage(c, cx, cy);
    tex.add(name, 0, cx, cy, w, h);
    cx += w + 1;
    rowH = Math.max(rowH, h);
  };

  /* ---- level tiles ---- */
  // prettier-ignore
  for (const k of ["kitchen", "garden"] as const) {
    const c = PAL[k];
    for (let v = 0; v < 6; v++) add(`${k}.floor${v}`, T, T, p => {
      p(0, 0, T, T, v === 5 ? c.dark : (c.floor[v % 3] ?? c.dark));
      p(0, 0, T, 1, c.line); p(0, 0, 1, T, c.line); p(1, 1, T - 1, 1, v === 5 ? c.floor[1] : c.hi); 
      if (v === 3) { p(4, 5, 3, 1, c.line); p(7, 6, 1, 3, c.line); p(8, 9, 4, 1, c.line); p(11, 10, 1, 2, c.line); }
      if (v === 4) { p(3, 10, 2, 1, c.hi); p(10, 4, 2, 1, c.hi); p(12, 12, 1, 1, c.hi); p(6, 7, 1, 1, c.line); }
    });
    // Wall top: a waffle block (kitchen) or clipped hedge (garden), lit from the top left.
    for (let v = 0; v < 2; v++) add(`${k}.cap${v}`, T, T, p => {
      p(0, 0, T, T, c.cap);
      if (k === 'kitchen') {
        p(0, 0, T, 1, c.capHi); p(0, 0, 1, T, c.capHi); p(0, 15, T, 1, c.capLo); p(15, 0, 1, T, c.capLo);
        for (const x of [2, 9]) for (const y of [2, 9]) { p(x, y, 5, 5, c.capLo); p(x + 1, y + 1, 4, 4, '#6f5136'); p(x, y + 4, 5, 1, c.capHi); p(x + 4, y, 1, 5, c.capHi); }
        if (v) { p(3, 4, 3, 2, '#432c1f'); p(4, 6, 1, 2, '#432c1f'); }
      } else {
        for (let i = 0; i < 26; i++) { const x = Math.floor(seed(i + v * 50) * 15), y = Math.floor(seed(i * 3 + 7 + v * 50) * 15); p(x, y, 2, 1, i % 3 ? c.capHi : c.capLo); p(x, y + 1, 2, 1, c.capLo); }
        p(0, 14, T, 2, c.capLo); if (v) { p(5, 5, 2, 2, '#e4566e'); p(11, 9, 2, 2, '#e4566e'); p(5, 5, 1, 1, '#ff9aa8'); p(11, 9, 1, 1, '#ff9aa8'); }
      }
    });
    add(`${k}.face`, T, WALL_H, p => {
      p(0, 0, T, WALL_H, c.face); p(0, 0, T, 2, '#1a1216'); p(0, 6, T, 1, c.faceLo); p(5, 2, 1, 4, c.faceLo); p(12, 7, 1, 3, c.faceLo);
      p(0, 10, T, 1, c.trim); p(0, 11, T, 1, '#120d14');
    });
  }
  // Gate: fork tines that spring out of a brass plate.
  add("gate.down", T, T, (p) => {
    p(0, 0, T, T, "#6d4a1f");
    p(1, 1, 14, 14, "#a8742c");
    p(1, 1, 14, 1, "#d9a648");
    p(1, 14, 14, 1, "#7b5221");
    for (const x of [3, 7, 11]) p(x, 4, 2, 8, "#3b2814");
  });
  add(
    "gate.up",
    T,
    26,
    (p) => {
      p(0, 18, T, 8, "#7b5221");
      p(1, 18, 14, 2, "#d9a648");
      p(1, 25, 14, 1, "#3b2814");
      p(2, 13, 12, 5, "#b9c3cf");
      p(2, 13, 12, 1, "#eef3f7");
      p(2, 17, 12, 1, "#76818f");
      for (const x of [2, 7, 12]) {
        p(x, 3, 2, 11, "#d3dbe3");
        p(x, 1, 1, 3, "#ffffff");
        p(x + 1, 4, 1, 10, "#8c97a5");
      }
    },
    true,
  );
  add("crate", T, 24, (p) => {
    p(0, 0, T, 15, "#c98f4e");
    p(0, 0, T, 1, "#eec07e");
    p(0, 0, 1, 15, "#eec07e");
    p(2, 2, 12, 11, "#8d5b2e");
    p(3, 3, 10, 9, "#b67c40");
    for (let i = 0; i < 9; i++) p(3 + i, 11 - i, 2, 1, "#e0ad69");
    p(0, 15, T, 9, "#7a4a26");
    p(0, 15, T, 1, "#3d2314");
    p(1, 18, 14, 1, "#5b351b");
    p(1, 21, 14, 1, "#5b351b");
    p(5, 16, 6, 4, "#7d3fb0");
    p(6, 17, 4, 2, "#f3d9ff");
    p(0, 23, T, 1, "#2b180e");
  });
  add(
    "barrel",
    T,
    24,
    (p) => {
      p(2, 1, 12, 22, "#9b4b1f");
      p(1, 4, 14, 16, "#9b4b1f");
      p(3, 1, 10, 4, "#c46a2c");
      p(4, 2, 8, 2, "#5d2a12");
      p(2, 6, 2, 13, "#c46a2c");
      p(12, 6, 2, 14, "#6a3014");
      p(1, 7, 14, 2, "#8d99a6");
      p(1, 17, 14, 2, "#8d99a6");
      p(1, 7, 14, 1, "#c8d1da");
      p(1, 17, 14, 1, "#c8d1da");
      p(6, 10, 4, 5, "#ffb627");
      p(7, 9, 2, 1, "#ffb627");
      p(7, 11, 1, 2, "#fff0b8");
    },
    true,
  );
  // Solid cover: a butter block on a stone counter.
  add("counter", T, 26, (p) => {
    p(0, 2, T, 15, "#737b87");
    p(0, 2, T, 1, "#aab3be");
    p(0, 2, 1, 15, "#aab3be");
    p(2, 4, 12, 11, "#59606b");
    p(3, 5, 10, 8, "#ffd95a");
    p(3, 5, 10, 2, "#fff0a3");
    p(3, 11, 10, 2, "#d9a52f");
    p(8, 7, 1, 4, "#d9a52f");
    p(0, 17, T, 9, "#3f454f");
    p(0, 17, T, 1, "#1d2026");
    p(2, 20, 5, 3, "#333840");
    p(9, 20, 5, 3, "#333840");
    p(0, 25, T, 1, "#1d2026");
  });
  add(
    "bush",
    T,
    22,
    (p) => {
      p(3, 3, 10, 17, "#3f7a3a");
      p(1, 7, 14, 11, "#3f7a3a");
      p(3, 4, 8, 6, "#65a845");
      p(5, 3, 5, 3, "#9ad05b");
      p(2, 9, 4, 3, "#65a845");
      p(9, 10, 4, 3, "#65a845");
      p(2, 16, 12, 3, "#28542f");
      for (const [x, y] of [
        [4, 8],
        [10, 6],
        [7, 12],
        [12, 13],
        [3, 14],
      ] as const) {
        p(x, y, 2, 2, "#3b5bd6");
        p(x, y, 1, 1, "#9db4ff");
      }
    },
    true,
  );
  add(
    "lamp",
    12,
    20,
    (p) => {
      p(2, 13, 8, 7, "#59606b");
      p(2, 13, 8, 1, "#aab3be");
      p(3, 17, 6, 1, "#3f454f");
      p(2, 5, 8, 8, "#e88a1a");
      p(3, 6, 6, 6, "#ffc13d");
      p(4, 7, 3, 4, "#fff0b0");
      p(4, 2, 4, 3, "#8d5b2e");
      p(3, 4, 6, 1, "#c98f4e");
    },
    true,
  );
  add(
    "toaster",
    26,
    22,
    (p) => {
      p(2, 5, 22, 14, "#a9b4c0");
      p(3, 4, 20, 2, "#e8eef4");
      p(3, 7, 2, 10, "#e8eef4");
      p(20, 7, 4, 12, "#76818f");
      p(5, 5, 16, 1, "#2b2f36");
      p(22, 9, 3, 3, "#7d3fb0");
      p(2, 18, 22, 2, "#4b525d");
      p(9, 10, 8, 4, "#7d3fb0");
      p(11, 11, 4, 2, "#f3d9ff");
    },
    true,
  );
  add(
    "slice",
    14,
    12,
    (p) => {
      p(1, 1, 12, 10, "#8a5226");
      p(2, 2, 10, 8, "#f0c883");
      p(3, 3, 5, 3, "#ffe3ad");
    },
    true,
  );
  add(
    "cereal",
    18,
    24,
    (p) => {
      p(2, 2, 14, 20, "#7d3fb0");
      p(2, 2, 14, 2, "#b06ee0");
      p(13, 4, 3, 18, "#562a7d");
      p(4, 6, 8, 3, "#ffd95a");
      p(4, 12, 8, 7, "#f3f6f9");
      for (const [x, y, c] of [
        [5, 13, "#e4566e"],
        [8, 14, "#ffb627"],
        [6, 16, "#4fc3a1"],
        [9, 17, "#5b8bff"],
      ] as const)
        p(x, y, 2, 2, c);
    },
    true,
  );

  /* ---- shots, pickups, effects ---- */
  add("shot.fed", 9, 9, (p) => {
    p(2, 0, 5, 9, "#ff3b52");
    p(0, 2, 9, 5, "#ff3b52");
    p(2, 2, 5, 5, "#ffc2c9");
    p(3, 3, 3, 3, "#ffffff");
  });
  add(
    "coin",
    8,
    9,
    (p) => {
      p(2, 1, 4, 7, "#ffc13d");
      p(1, 2, 6, 5, "#ffc13d");
      p(2, 2, 2, 4, "#fff0b0");
    },
    true,
  );
  add(
    "energy",
    7,
    9,
    (p) => {
      p(3, 1, 1, 7, "#5bd4ff");
      p(2, 2, 3, 5, "#5bd4ff");
      p(1, 3, 5, 3, "#5bd4ff");
      p(2, 3, 1, 2, "#e3f8ff");
    },
    true,
  );
  add(
    "heart",
    9,
    9,
    (p) => {
      p(1, 2, 3, 3, "#ff5468");
      p(5, 2, 3, 3, "#ff5468");
      p(1, 3, 7, 2, "#ff5468");
      p(2, 5, 5, 1, "#ff5468");
      p(3, 6, 3, 1, "#ff5468");
      p(4, 7, 1, 1, "#ff5468");
      p(2, 3, 1, 1, "#ffd0d5");
    },
    true,
  );
  add("px", 4, 4, (p) => p(0, 0, 4, 4, "#ffffff"));
  add("puddle", 24, 12, (p) => {
    p(4, 2, 15, 8, "#5b2a10");
    p(1, 4, 21, 4, "#5b2a10");
    p(6, 3, 8, 2, "#8a4319");
    p(17, 5, 3, 1, "#8a4319");
  });
  add("mark", 14, 14, (p) => {
    for (const [x, y, w, h] of [
      [0, 0, 4, 1],
      [0, 0, 1, 4],
      [10, 0, 4, 1],
      [13, 0, 1, 4],
      [0, 13, 4, 1],
      [0, 10, 1, 4],
      [10, 13, 4, 1],
      [13, 10, 1, 4],
      [6, 6, 2, 2],
    ] as const)
      p(x, y, w, h, "#ff8b3d");
  });
  add("ring", 22, 10, (p, q) => {
    q.strokeStyle = "#c98bff";
    q.lineWidth = 1.4;
    q.beginPath();
    q.ellipse(11, 5, 9.5, 3.8, 0, 0, 7);
    q.stroke();
  });
  add("slash", 26, 26, (p, q) => {
    q.strokeStyle = "#ffffff";
    q.lineWidth = 4;
    q.beginPath();
    q.arc(6, 13, 14, -1, 1);
    q.stroke();
    q.strokeStyle = "#ffb3bd";
    q.lineWidth = 2;
    q.beginPath();
    q.arc(4, 13, 13, -0.9, 0.9);
    q.stroke();
  });
  add(
    "bang",
    5,
    10,
    (p) => {
      p(1, 1, 3, 5, "#ff4d5e");
      p(1, 7, 3, 2, "#ff4d5e");
    },
    true,
  );
  DIGITS.forEach((bits, n) =>
    add(
      n === 10 ? "n+" : `n${n}`,
      5,
      7,
      (p) => {
        [...bits].forEach((b, i) => {
          if (b === "1") p(1 + (i % 3), 1 + Math.floor(i / 3), 1, 1, "#ffffff");
        });
      },
      true,
    ),
  );
  tex.refresh();

  // Soft glow and shadow, smooth unlike the pixel art.
  const soft = (
    key: string,
    w: number,
    h: number,
    stops: readonly (readonly [number, string])[],
  ): void => {
    const t = makeCanvas(textures, key, w, h);
    const c = t.getContext();
    c.scale(w / 2, h / 2);
    const r = c.createRadialGradient(1, 1, 0, 1, 1, 1);
    for (const [at, colour] of stops) r.addColorStop(at, colour);
    c.fillStyle = r;
    c.fillRect(0, 0, 2, 2);
    t.refresh();
    t.setFilter(Phaser.Textures.FilterMode.LINEAR);
  };
  soft("glow", 128, 128, [
    [0, "rgba(255,255,255,.95)"],
    [0.25, "rgba(255,255,255,.45)"],
    [0.6, "rgba(255,255,255,.12)"],
    [1, "rgba(255,255,255,0)"],
  ]);
  soft("shade", 32, 16, [
    [0, "rgba(5,3,10,.6)"],
    [0.7, "rgba(5,3,10,.45)"],
    [1, "rgba(5,3,10,0)"],
  ]);
}
