// A small Canvas-2D look-alike drawn with Skia, so the race, the runners and the effects use
// the same drawing code as the original game. Paths live in the transform that is current when
// they are filled or stroked, which is how every painter in this folder uses them.
import {
  ClipOp,
  FilterMode,
  MipmapMode,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  type SkCanvas,
  type SkColor,
  type SkFont,
  type SkImage,
  type SkPaint,
  type SkPath,
  type SkPathBuilder,
  type SkShader,
  type SkTypeface,
} from "@shopify/react-native-skia";

const TAU = Math.PI * 2;
const DEG = 180 / Math.PI;

const colors = new Map<string, SkColor>();
function color(value: string): SkColor {
  let c = colors.get(value);
  if (!c) {
    if (colors.size > 4000) colors.clear();
    c = Skia.Color(value);
    colors.set(value, c);
  }
  return c;
}

let typeface: SkTypeface | null = null;
const fonts = new Map<number, SkFont>();
/** The one face every drawn word uses. Call once it has loaded. */
export function setCanvasTypeface(face: SkTypeface | null) {
  if (face === typeface) return;
  typeface = face;
  fonts.clear();
}
function fontFor(size: number): SkFont | null {
  if (!typeface) return null;
  const key = Math.max(1, Math.round(size * 2) / 2);
  let f = fonts.get(key);
  if (!f) {
    if (fonts.size > 200) fonts.clear();
    f = Skia.Font(typeface, key);
    fonts.set(key, f);
  }
  return f;
}
const fontSize = (font: string) => {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? Number(m[1]) : 10;
};

export class Gradient {
  private stops: { o: number; c: string }[] = [];
  private shader: SkShader | null = null;
  constructor(private readonly make: (colors: SkColor[], pos: number[]) => SkShader) {}
  addColorStop(offset: number, value: string) {
    this.stops.push({ o: Math.max(0, Math.min(1, offset)), c: value });
    this.shader = null;
  }
  get(): SkShader | null {
    if (this.stops.length === 0) return null;
    if (!this.shader) {
      const sorted = [...this.stops].sort((a, b) => a.o - b.o);
      this.shader = this.make(sorted.map((s) => color(s.c)), sorted.map((s) => s.o));
    }
    return this.shader;
  }
}

export class Pattern {
  private shader: SkShader | null = null;
  private scale = 1;
  constructor(private readonly image: SkImage) {}
  setScale(scale: number) {
    this.scale = scale;
    this.shader = null;
  }
  get(): SkShader {
    if (!this.shader) {
      const m = Skia.Matrix();
      m.scale(this.scale, this.scale);
      this.shader = this.image.makeShaderOptions(TileMode.Repeat, TileMode.Repeat, FilterMode.Linear, MipmapMode.None, m);
    }
    return this.shader;
  }
}

type Style = string | Gradient | Pattern;

/** Shared path maths: an arc of a (possibly turned) ellipse as cubic curves. */
function addArc(b: SkPathBuilder, started: boolean, cx: number, cy: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw: boolean) {
  let sweep = a1 - a0;
  if (!ccw) {
    if (sweep >= TAU) sweep = TAU;
    else {
      sweep %= TAU;
      if (sweep < 0) sweep += TAU;
    }
  } else if (sweep <= -TAU) sweep = -TAU;
  else {
    sweep %= TAU;
    if (sweep > 0) sweep -= TAU;
  }
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  const px = (t: number) => cx + cr * rx * Math.cos(t) - sr * ry * Math.sin(t);
  const py = (t: number) => cy + sr * rx * Math.cos(t) + cr * ry * Math.sin(t);
  const dx = (t: number) => -cr * rx * Math.sin(t) - sr * ry * Math.cos(t);
  const dy = (t: number) => -sr * rx * Math.sin(t) + cr * ry * Math.cos(t);
  if (started) b.lineTo(px(a0), py(a0));
  else b.moveTo(px(a0), py(a0));
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const d = sweep / n;
  const k = (4 / 3) * Math.tan(d / 4);
  let t = a0;
  for (let i = 0; i < n; i++) {
    const t1 = t + d;
    b.cubicTo(px(t) + k * dx(t), py(t) + k * dy(t), px(t1) - k * dx(t1), py(t1) - k * dy(t1), px(t1), py(t1));
    t = t1;
  }
}

class PathRecorder {
  protected b: SkPathBuilder = Skia.PathBuilder.Make();
  protected started = false;
  private built: SkPath | null = null;

  protected touch() {
    if (this.built) {
      this.built.dispose();
      this.built = null;
    }
  }
  /** The path as it stands; reused until the next edit. */
  skPath(): SkPath {
    this.built ??= this.b.build();
    return this.built;
  }
  protected resetPath() {
    this.touch();
    this.b.reset();
    this.started = false;
  }
  moveTo(x: number, y: number) {
    this.touch();
    this.b.moveTo(x, y);
    this.started = true;
  }
  lineTo(x: number, y: number) {
    this.touch();
    if (this.started) this.b.lineTo(x, y);
    else this.b.moveTo(x, y);
    this.started = true;
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    this.touch();
    if (!this.started) this.b.moveTo(cx, cy);
    this.b.quadTo(cx, cy, x, y);
    this.started = true;
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    this.touch();
    if (!this.started) this.b.moveTo(c1x, c1y);
    this.b.cubicTo(c1x, c1y, c2x, c2y, x, y);
    this.started = true;
  }
  closePath() {
    this.touch();
    if (this.started) this.b.close();
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false) {
    this.touch();
    addArc(this.b, this.started, x, y, r, r, 0, a0, a1, ccw);
    this.started = true;
  }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false) {
    this.touch();
    addArc(this.b, this.started, x, y, rx, ry, rot, a0, a1, ccw);
    this.started = true;
  }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.b.lineTo(x + w, y).lineTo(x + w, y + h).lineTo(x, y + h).close();
  }
  roundRect(x: number, y: number, w: number, h: number, radii: number | readonly number[] = 0) {
    const list = typeof radii === "number" ? [radii] : radii;
    const max = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const at = (i: number) => Math.max(0, Math.min(max, list[i] ?? 0));
    let tl = at(0);
    let tr = tl;
    let br = tl;
    let bl = tl;
    if (list.length === 2) {
      tr = at(1);
      bl = tr;
    } else if (list.length === 3) {
      tr = at(1);
      bl = tr;
      br = at(2);
    } else if (list.length >= 4) {
      tr = at(1);
      br = at(2);
      bl = at(3);
    }
    this.moveTo(x + tl, y);
    this.b.lineTo(x + w - tr, y);
    if (tr > 0) addArc(this.b, true, x + w - tr, y + tr, tr, tr, 0, -Math.PI / 2, 0, false);
    this.b.lineTo(x + w, y + h - br);
    if (br > 0) addArc(this.b, true, x + w - br, y + h - br, br, br, 0, 0, Math.PI / 2, false);
    this.b.lineTo(x + bl, y + h);
    if (bl > 0) addArc(this.b, true, x + bl, y + h - bl, bl, bl, 0, Math.PI / 2, Math.PI, false);
    this.b.lineTo(x, y + tl);
    if (tl > 0) addArc(this.b, true, x + tl, y + tl, tl, tl, 0, Math.PI, Math.PI * 1.5, false);
    this.b.close();
  }
}

/** A path kept between frames (the lane outline). */
export class Path2D extends PathRecorder {}

interface State {
  fillStyle: Style;
  strokeStyle: Style;
  lineWidth: number;
  lineCap: "butt" | "round" | "square";
  lineJoin: "miter" | "round" | "bevel";
  globalAlpha: number;
  font: string;
  textAlign: "left" | "right" | "center" | "start" | "end";
  textBaseline: "alphabetic" | "middle" | "top" | "bottom" | "hanging" | "ideographic";
  dash: number[];
  lineDashOffset: number;
}

const freshState = (): State => ({
  fillStyle: "#000",
  strokeStyle: "#000",
  lineWidth: 1,
  lineCap: "butt",
  lineJoin: "miter",
  globalAlpha: 1,
  font: "10px sans-serif",
  textAlign: "left",
  textBaseline: "alphabetic",
  dash: [],
  lineDashOffset: 0,
});

const CAPS = { butt: StrokeCap.Butt, round: StrokeCap.Round, square: StrokeCap.Square } as const;
const JOINS = { miter: StrokeJoin.Miter, round: StrokeJoin.Round, bevel: StrokeJoin.Bevel } as const;

export class Ctx2D extends PathRecorder {
  private c!: SkCanvas;
  private s: State = freshState();
  private stack: State[] = [];
  private fillPaint: SkPaint = Skia.Paint();
  private strokePaint: SkPaint = Skia.Paint();

  constructor() {
    super();
    this.fillPaint.setAntiAlias(true);
    this.fillPaint.setStyle(PaintStyle.Fill);
    this.strokePaint.setAntiAlias(true);
    this.strokePaint.setStyle(PaintStyle.Stroke);
  }

  /** Point this context at the canvas of a new frame. */
  begin(canvas: SkCanvas) {
    this.c = canvas;
    this.s = freshState();
    this.stack.length = 0;
    this.resetPath();
  }

  get fillStyle() { return this.s.fillStyle; }
  set fillStyle(v: Style) { this.s.fillStyle = v; }
  get strokeStyle() { return this.s.strokeStyle; }
  set strokeStyle(v: Style) { this.s.strokeStyle = v; }
  get lineWidth() { return this.s.lineWidth; }
  set lineWidth(v: number) { if (Number.isFinite(v) && v > 0) this.s.lineWidth = v; }
  get lineCap() { return this.s.lineCap; }
  set lineCap(v: State["lineCap"]) { this.s.lineCap = v; }
  get lineJoin() { return this.s.lineJoin; }
  set lineJoin(v: State["lineJoin"]) { this.s.lineJoin = v; }
  get globalAlpha() { return this.s.globalAlpha; }
  set globalAlpha(v: number) { if (Number.isFinite(v)) this.s.globalAlpha = Math.max(0, Math.min(1, v)); }
  get font() { return this.s.font; }
  set font(v: string) { this.s.font = v; }
  get textAlign() { return this.s.textAlign; }
  set textAlign(v: State["textAlign"]) { this.s.textAlign = v; }
  get textBaseline() { return this.s.textBaseline; }
  set textBaseline(v: State["textBaseline"]) { this.s.textBaseline = v; }
  get lineDashOffset() { return this.s.lineDashOffset; }
  set lineDashOffset(v: number) { this.s.lineDashOffset = v; }
  setLineDash(d: readonly number[]) {
    const list = d.filter((n) => Number.isFinite(n) && n >= 0);
    this.s.dash = list.length % 2 === 1 ? [...list, ...list] : [...list];
  }

  save() {
    this.c.save();
    this.stack.push({ ...this.s, dash: this.s.dash });
  }
  restore() {
    const prev = this.stack.pop();
    if (!prev) return;
    this.c.restore();
    this.s = prev;
  }
  translate(x: number, y: number) { this.c.translate(x, y); }
  rotate(rad: number) { this.c.rotate(rad * DEG, 0, 0); }
  scale(x: number, y: number) { this.c.scale(x, y); }

  beginPath() { this.resetPath(); }

  private apply(paint: SkPaint, style: Style) {
    const a = this.s.globalAlpha;
    if (typeof style === "string") {
      const c = color(style);
      paint.setShader(null);
      paint.setColor(c);
      if (a < 1) paint.setAlphaf((c[3] ?? 1) * a);
      return true;
    }
    const shader = style.get();
    if (!shader) return false;
    paint.setColor(color("#000"));
    paint.setShader(shader);
    paint.setAlphaf(a);
    return true;
  }
  private fillReady() { return this.apply(this.fillPaint, this.s.fillStyle); }
  private strokeReady() {
    const p = this.strokePaint;
    if (!this.apply(p, this.s.strokeStyle)) return false;
    p.setStrokeWidth(this.s.lineWidth);
    p.setStrokeCap(CAPS[this.s.lineCap]);
    p.setStrokeJoin(JOINS[this.s.lineJoin]);
    p.setPathEffect(this.s.dash.length >= 2 && this.s.dash.some((n) => n > 0) ? Skia.PathEffect.MakeDash(this.s.dash, this.s.lineDashOffset) : null);
    return true;
  }

  fill(path?: Path2D) {
    if (this.fillReady()) this.c.drawPath((path ?? this).skPath(), this.fillPaint);
  }
  stroke(path?: Path2D) {
    if (this.strokeReady()) this.c.drawPath((path ?? this).skPath(), this.strokePaint);
  }
  clip() {
    this.c.clipPath(this.skPath(), ClipOp.Intersect, true);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    if (this.fillReady()) this.c.drawRect(Skia.XYWHRect(x, y, w, h), this.fillPaint);
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    if (this.strokeReady()) this.c.drawRect(Skia.XYWHRect(x, y, w, h), this.strokePaint);
  }

  private text(text: string, x: number, y: number, paint: SkPaint) {
    const size = fontSize(this.s.font);
    const font = fontFor(size);
    if (!font) return;
    let tx = x;
    const align = this.s.textAlign;
    if (align === "center") tx -= font.getTextWidth(text) / 2;
    else if (align === "right" || align === "end") tx -= font.getTextWidth(text);
    let ty = y;
    const base = this.s.textBaseline;
    if (base === "middle") ty += size * 0.36;
    else if (base === "top" || base === "hanging") ty += size * 0.8;
    else if (base === "bottom" || base === "ideographic") ty -= size * 0.2;
    this.c.drawText(text, tx, ty, paint, font);
  }
  fillText(text: string, x: number, y: number) {
    if (this.fillReady()) this.text(text, x, y, this.fillPaint);
  }
  strokeText(text: string, x: number, y: number) {
    if (this.strokeReady()) this.text(text, x, y, this.strokePaint);
  }

  createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
    return new Gradient((cs, pos) => Skia.Shader.MakeLinearGradient(Skia.Point(x0, y0), Skia.Point(x1, y1), cs, pos, TileMode.Clamp));
  }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
    return new Gradient((cs, pos) =>
      Skia.Shader.MakeTwoPointConicalGradient(Skia.Point(x0, y0), Math.max(0, r0), Skia.Point(x1, y1), Math.max(0.001, r1), cs, pos, TileMode.Clamp),
    );
  }
  createPattern(source: OffscreenCanvas2D, _repeat: string): Pattern | null {
    const image = source.snapshot();
    return image ? new Pattern(image) : null;
  }

  /** drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh) — the one form the sprite sheets use. */
  drawImage(image: SkImage, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number) {
    const p = this.fillPaint;
    p.setShader(null);
    p.setColor(color("#fff"));
    p.setAlphaf(this.s.globalAlpha);
    this.c.drawImageRectOptions(image, Skia.XYWHRect(sx, sy, sw, sh), Skia.XYWHRect(dx, dy, dw, dh), FilterMode.Linear, MipmapMode.None, p);
  }
}

/** A small off-screen drawing used once, to make the repeating table and circuit textures. */
export class OffscreenCanvas2D {
  width = 1;
  height = 1;
  private surface: ReturnType<typeof Skia.Surface.Make> = null;
  private ctx: Ctx2D | null = null;
  getContext(_kind: "2d"): Ctx2D | null {
    if (this.ctx) return this.ctx;
    this.surface = Skia.Surface.Make(this.width, this.height);
    if (!this.surface) return null;
    this.ctx = new Ctx2D();
    this.ctx.begin(this.surface.getCanvas());
    return this.ctx;
  }
  snapshot(): SkImage | null {
    if (!this.surface) return null;
    this.surface.flush();
    return this.surface.makeImageSnapshot();
  }
}
