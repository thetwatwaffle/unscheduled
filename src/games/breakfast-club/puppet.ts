/**
 * A jointed hero that turns like a solid figure. Head and body each have twenty drawings round the circle,
 * and hips, feet, shoulders and hands are placed in real depth, so the hero rotates instead of flipping.
 * Heading 0 faces you, a quarter turn faces right, half a turn faces away. Tune the feel with MOVE.
 */
import type * as Phaser from "phaser";
import { heroKey } from "./art";
import { RIG } from "./frames";
import { angDiff } from "./rules";
import type { Arm, HeroId, LegArt, Pair, Rig, SlamWeapon, Weapon } from "./types";

export const HERO_SCALE = 0.245;
export const MOVE = {
  /** Full strides per second at top speed. */
  steps: 2.7,
  /** How far each foot swings, in art pixels. */
  stride: 13,
  /** How high each foot comes up. */
  lift: 9,
  /** How much the body rises between steps. */
  bob: 4.5,
  /** How far the hero leans into a run. */
  lean: 0.13,
  /** How quickly each part turns. The head leads and the body follows. */
  headTurn: 19,
  bodyTurn: 12,
};
type Img = Phaser.GameObjects.Image;
type PartName = "far" | "near" | "body" | "head";
const PARTS: readonly PartName[] = ["far", "near", "body", "head"];
const ORIGIN: Pair = [0, 0];

/** What the puppet needs to know about the player each frame. */
export interface PuppetPlayer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  aim: number;
  /** Roll end time and direction. */
  rollT: number;
  rx: number;
  hurtAt: number;
  slam: { w: SlamWeapon; t: number; hit: boolean } | null;
  charge: { w: Weapon; t: number } | null;
  /** 0 in a fight, 1 when relaxed. */
  calm: number;
  deadAt: number;
  wonAt: number;
}

export class Puppet {
  readonly c: Phaser.GameObjects.Container;
  /** Stride position and strength, shared with the weapon's sway. */
  ph = 0;
  amp = 0;
  /** Height off the ground, in level pixels and in art pixels. */
  rise = 0;
  hop = 0;

  private readonly rig: Rig;
  private readonly key: string;
  private readonly parts: Record<PartName, { rim: Img; img: Img }>;
  private readonly limbs: { arm: Img; hand: Img }[];
  private readonly turned = { head: { yaw: 0, pic: 0 }, body: { yaw: 0, pic: 0 } };
  private hips = 0;
  /** 1 = the hero's right arm leads, 0 = the left. */
  private lead = 1;
  private leadsRight = true;
  private started = false;
  private lean = 0;
  private leanV = 0;
  private sq = 0;
  private sqV = 0;
  private wasRolling = false;
  private wasHurt = Number.NaN;
  private slamFelt = 0;
  private tint = 0;
  private hold = 0;
  private body = { rot: 0, sway: 0, by: 0, hip: 0 };

  constructor(
    private readonly scene: Phaser.Scene,
    id: HeroId,
    private readonly reduced: boolean,
    private readonly dust: (x: number, y: number) => void,
  ) {
    this.key = heroKey(id);
    this.rig = RIG[id];
    this.c = scene.add.container(0, 0);
    const image = (): Img => scene.add.image(0, 0, this.key);
    const pair = (): { rim: Img; img: Img } => ({ rim: image(), img: image() });
    this.parts = { far: pair(), near: pair(), body: pair(), head: pair() };
    for (const n of PARTS) this.c.add(this.parts[n].rim);
    for (const n of PARTS) this.c.add(this.parts[n].img);
    const limb = (): { arm: Img; hand: Img } => ({
      arm: scene.add
        .image(0, 0, this.key, "arm")
        .setOrigin(7 / 48, 0.5)
        .setVisible(false),
      hand: scene.add.image(0, 0, this.key, "hand").setVisible(false),
    });
    this.limbs = [limb(), limb()];
  }

  /** Ease a heading towards another, the short way round. A full about-turn always comes past the front. */
  private ease(from: number, to: number, rate: number, s: number): number {
    let off = angDiff(to, from);
    if (Math.abs(off) > 2.9) off = Math.abs(off) * (Math.sin(from) > 0 ? -1 : 1);
    return from + off * (1 - Math.exp(-s * rate));
  }
  /** The drawing nearest a heading. It holds on a little past the halfway line, so it never flickers. */
  private picture(part: { yaw: number; pic: number }): number {
    const count = this.rig.neck.length;
    const at = (part.yaw / (Math.PI * 2)) * count;
    const off = ((((at - part.pic) % count) + count * 1.5) % count) - count / 2;
    if (Math.abs(off) > 0.62) part.pic = ((Math.round(at) % count) + count) % count;
    return part.pic;
  }

  private place(
    name: PartName,
    frame: string,
    joint: Pair,
    x: number,
    y: number,
    rot = 0,
    sx = 1,
    sy = 1,
    shade = 0xffffff,
  ): void {
    const { rim, img } = this.parts[name];
    for (const [s, f] of [
      [rim, `${frame}_`],
      [img, frame],
    ] as const) {
      const q = this.rig.f[f];
      if (!q) {
        s.setVisible(false);
        continue;
      }
      s.setVisible(true).setFrame(f, true, false);
      s.setOrigin((joint[0] - q[4]) / q[2], (joint[1] - q[5]) / q[3]);
      s.setPosition(x - 84, y - 136)
        .setRotation(rot)
        .setScale(sx, sy);
    }
    img.setTint(this.tint || shade);
  }

  pose(p: PuppetPlayer, now: number, s: number): void {
    const speed = Math.hypot(p.vx, p.vy);
    const rolling = now < p.rollT;
    const dead = p.deadAt > 0;
    const won = p.wonAt > 0;
    const { head, body } = this.turned;

    // Turning. The head snaps to the target first, the body follows, and the legs point where the hero runs.
    const want = won ? 0 : Math.PI / 2 - p.aim;
    if (!this.started) {
      this.started = true;
      head.yaw = body.yaw = this.hips = want;
    }
    let back = 1;
    if (!dead) {
      const quick = p.calm < 0.5 ? 1.6 : 1; // turn faster in a fight
      const bodyTurn = this.rig.joined ? (MOVE.bodyTurn + MOVE.headTurn) / 2 : MOVE.bodyTurn;
      body.yaw = this.ease(body.yaw, want, bodyTurn * quick, s);
      head.yaw = this.ease(head.yaw, want, MOVE.headTurn * quick, s);
      head.yaw = body.yaw + Math.max(-1.1, Math.min(1.1, angDiff(head.yaw, body.yaw)));
      let hips = body.yaw;
      if (speed > 20 && !rolling && !won) {
        hips = Math.PI / 2 - Math.atan2(p.vy, p.vx);
        // Backing away: keep facing the enemy and run the legs in reverse.
        if (Math.abs(angDiff(hips, want)) > 1.9) {
          hips += Math.PI;
          back = -1;
        }
        hips = body.yaw + Math.max(-1, Math.min(1, angDiff(hips, body.yaw)));
      }
      this.hips = this.ease(this.hips, hips, 13, s);
    }
    const right = Math.sin(body.yaw);
    const near = Math.cos(body.yaw);
    const f = right < 0 ? -1 : 1;
    this.tint = now - p.hurtAt < 130 && !dead && !this.reduced ? 0xff7070 : 0;

    const run = dead || rolling || won ? 0 : Math.min(1.15, speed / 96);
    this.amp += (run - this.amp) * (1 - Math.exp(-s * 16));
    const A = this.amp;
    const before = this.ph;
    this.ph += s * Math.PI * 2 * MOVE.steps * Math.max(run, A > 0.06 ? 0.35 * A : 0) * back;
    if (run > 0.4 && Math.floor(before / Math.PI) !== Math.floor(this.ph / Math.PI)) {
      this.sqV -= 0.75;
      if (!this.reduced) this.dust(p.x - p.vx * 0.03, p.y + 1);
    }

    // Springs: the body leans into speed and overshoots a touch when it stops.
    const tilt = (p.vx / 96) * MOVE.lean * (rolling ? 0 : 1);
    this.leanV += ((tilt - this.lean) * 230 - this.leanV * 17) * s;
    this.lean += this.leanV * s;
    this.sqV += (-this.sq * 430 - this.sqV * 19) * s;
    this.sq = Math.max(-0.32, Math.min(0.3, this.sq + this.sqV * s));
    if (this.wasRolling && !rolling) this.sqV -= 5;
    if (!Number.isNaN(this.wasHurt) && this.wasHurt !== p.hurtAt) {
      this.sqV -= 5.5;
      this.leanV -= f * 4;
    }
    this.wasRolling = rolling;
    this.wasHurt = p.hurtAt;

    const sin = Math.sin(this.ph);
    const still = 1 - Math.min(1, A * 1.4);
    const breath = Math.sin(now / 430) * still;
    const late = Math.sin(now / 430 - 0.7) * still;
    const bob = -Math.abs(sin) * MOVE.bob * A;
    const headBob = -Math.abs(Math.sin(this.ph - 0.55 * back)) * MOVE.bob * A;
    let rot = 0.045 * A * Math.sin(this.ph * 2) * right + 0.06 * A * sin * Math.abs(near);
    const sway = 1.8 * A * sin * Math.abs(near);
    let hop = 0;

    // Staff slam: rise with the staff, then drive it down.
    if (p.slam && !dead) {
      const q = (now - p.slam.t) / p.slam.w.slam.hitAt;
      if (q < 1) {
        hop =
          q < 0.72
            ? Math.sin(((q / 0.72) * Math.PI) / 2) * 12
            : 12 * (1 - ((q - 0.72) / 0.28) ** 2);
        rot -= 0.12 * Math.sin((Math.min(1, q / 0.72) * Math.PI) / 2) * right;
      } else {
        if (this.slamFelt !== p.slam.t) {
          this.slamFelt = p.slam.t;
          this.sqV -= 6;
        }
        rot += 0.14 * Math.max(0, 1 - (q - 1) * 1.6) * right;
      }
    }
    if (won) hop = Math.abs(Math.sin((now - p.wonAt) / 170)) * 15;
    const tuck = hop > 3 ? Math.min(5, hop * 0.4) : rolling ? 9 : 0;

    const bodyPic = this.picture(body);
    const headPic = this.rig.joined ? bodyPic : this.picture(head);
    const hip = this.rig.hip[bodyPic] ?? 114;
    this.body = { rot, sway, by: hip + bob, hip };
    this.legs(A, tuck, bob, dead);

    // Body, then the head a beat behind it.
    const neck = this.rig.neck[bodyPic] ?? ORIGIN;
    const by = hip + bob;
    const nx = neck[0] - 84;
    const ny = neck[1] - hip;
    const c = Math.cos(rot);
    const d = Math.sin(rot);
    const tall = 1 + breath * 0.02;
    this.place("body", `b${bodyPic}`, [84, hip], 84 + sway, by, rot, 1, tall);
    const nod = Math.max(
      -0.11,
      Math.min(0.11, rot * 0.4 - this.leanV * 0.035 - (dead ? 0 : 0.02 * A * sin)),
    );
    const headX = 84 + sway + nx * c - ny * d;
    const headY = by + nx * d + ny * tall * c + (headBob - bob) * 0.8 - late * 0.7;
    this.place("head", `h${headPic}`, this.rig.neck[headPic] ?? ORIGIN, headX, headY, nod);

    // Whole figure: lean, squash, roll, fall.
    let ang = this.lean;
    let mid = 0;
    let k = 1;
    if (rolling) {
      const q = 1 - (p.rollT - now) / 230;
      const e = q < 0.5 ? 2 * q * q : 1 - 2 * (1 - q) * (1 - q);
      ang = e * Math.PI * 2 * (Math.abs(p.rx) > 40 ? Math.sign(p.rx) : f);
      mid = 1;
      k = 1 - 0.14 * Math.sin(q * Math.PI);
      hop = Math.sin(q * Math.PI) * 13;
    }
    if (dead) {
      const q = Math.min(1, (now - p.deadAt) / 620);
      const b = q < 0.55 ? (q / 0.55) ** 2 : 1 - 0.16 * Math.sin(((q - 0.55) / 0.45) * Math.PI);
      ang = ((-f * Math.PI) / 2) * b;
      mid = b;
      hop =
        (q < 0.55
          ? Math.sin((q / 0.55) * Math.PI) * 26
          : Math.sin(((q - 0.55) / 0.45) * Math.PI) * 7) -
        34 * b;
    }
    this.hop = hop;
    this.rise = (hop - bob) * HERO_SCALE;
    const H = 50 * HERO_SCALE * mid;
    this.c.setPosition(p.x - Math.sin(ang) * H, p.y + 2 - hop * HERO_SCALE - H + Math.cos(ang) * H);
    this.c.setRotation(ang).setDepth(p.y);
    this.c.setScale(HERO_SCALE * (1 - this.sq * 0.7) * k, HERO_SCALE * (1 + this.sq) * k);
  }

  /** Two legs standing either side of the hips, in depth, stepping along the way the hips point. */
  private legs(A: number, tuck: number, bob: number, dead: boolean): void {
    const right = Math.sin(this.hips);
    const near = Math.cos(this.hips);
    const { Sl, Sr } = this.rig.legs;
    const apart = Math.abs(Sr[0] - Sl[0]) / 2;
    const middle = 84 + ((Sl[0] + Sr[0]) / 2 - 84) * Math.max(0, near);
    // side 1 = the hero's right leg, -1 = the left. The one closer to you is drawn last.
    for (const side of [1, -1] as const) {
      const closer = side * right >= 0;
      const art: LegArt =
        Math.abs(right) > 0.72
          ? "El"
          : near > 0
            ? side > 0
              ? "Sl"
              : "Sr"
            : side > 0
              ? "Nr"
              : "Nl";
      const joint = this.rig.legs[art];
      const a = this.ph + (side > 0 ? 0 : Math.PI);
      const up = Math.max(0, Math.sin(a)) * MOVE.lift * A + tuck;
      const reach = -Math.cos(a) * MOVE.stride * A;
      const x = middle - side * apart * near + side * 4 * right + reach * 0.3 * right;
      const y =
        joint[1] -
        up -
        tuck * 0.6 +
        bob * 0.4 * Math.abs(right) +
        side * right * 1.6 +
        reach * near * 0.16;
      const limp = dead ? (closer ? -0.2 : 0.35) : 0;
      const turn =
        (-reach * 0.7 * right) / Math.max(17, 136 - joint[1]) + up * 0.035 * right + limp;
      this.place(
        closer ? "near" : "far",
        art,
        joint,
        x,
        y,
        turn,
        art === "El" && right < 0 ? -1 : 1,
        1 - up * 0.012 * Math.abs(near),
        !closer && Math.abs(right) > 0.5 ? 0xa8a2b4 : 0xffffff,
      );
    }
  }

  /** Where a point drawn on the body is in the level right now. */
  private spot(x: number, y: number): Pair {
    const { rot, sway, by, hip } = this.body;
    const bx = x - 84;
    const byy = y - hip;
    const px = 84 + sway + bx * Math.cos(rot) - byy * Math.sin(rot);
    const py = by + bx * Math.sin(rot) + byy * Math.cos(rot);
    const X = (px - 84) * this.c.scaleX;
    const Y = (py - 136) * this.c.scaleY;
    const a = this.c.rotation;
    return [
      this.c.x + X * Math.cos(a) - Y * Math.sin(a),
      this.c.y + X * Math.sin(a) + Y * Math.cos(a),
    ];
  }

  /** A shoulder at the body's current heading, carried round between the front, side and back drawings. */
  private shoulder(arm: Arm): Pair | null {
    const own = this.rig.arms[arm];
    if (!own) return null;
    const right = Math.sin(this.turned.body.yaw);
    const near = Math.cos(this.turned.body.yaw);
    const facing = near >= 0 ? own.S : own.N;
    const other = this.rig.arms[arm === "r" ? "l" : "r"] ?? own;
    const side: Pair = right >= 0 ? own.E : [168 - other.E[0], other.E[1]];
    const w = right * right;
    return [facing[0] + (side[0] - facing[0]) * w, facing[1] + (side[1] - facing[1]) * w];
  }

  /** Real arms. In a fight both hands hold the weapon; while running, the arm nearer to you swings. */
  arms(p: PuppetPlayer, w: Weapon, gun: Img, now: number, s: number): void {
    const yaw = this.turned.body.yaw;
    const right = Math.sin(yaw);
    const near = Math.cos(yaw);
    const rolling = now < p.rollT;
    const dead = p.deadAt > 0;
    const won = p.wonAt > 0;
    const free = rolling || dead || won;
    const staff = w.kind === "slam";
    const bow = w.id === "cinnamon_bow";
    const fight = p.calm < 0.5;
    const smooth = (t: number): number => {
      const c = Math.max(0, Math.min(1, t));
      return c * c * (3 - 2 * c);
    };
    const mix = (a: Pair, b: Pair, t: number): Pair => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
    ];
    this.hold += ((fight || bow ? 1 : 0) - this.hold) * (1 - Math.exp(-s * (fight ? 26 : 9)));
    const held = smooth(this.hold);
    // The arm nearer to you leads. The swap happens facing you, with both hands together on the weapon.
    if (Math.abs(right) > 0.15) this.leadsRight = right > 0;
    this.lead += ((this.leadsRight ? 1 : 0) - this.lead) * (1 - Math.exp(-s * 16));

    // A point on the weapon, measured from its grip in art pixels.
    const g = gun.scaleX;
    const on = (x: number, y: number): Pair => [
      gun.x + x * g * Math.cos(gun.rotation) - y * gun.scaleY * Math.sin(gun.rotation),
      gun.y + x * g * Math.sin(gun.rotation) + y * gun.scaleY * Math.cos(gun.rotation),
    ];
    // Free hands: swinging opposite the legs, thrown up in a cheer, or loose in a fall.
    const loose = (arm: Arm, at: Pair): Pair => {
      const side = arm === "r" ? 1 : -1;
      const out = -side * near;
      const swing = Math.cos(this.ph + (arm === "r" ? 0 : Math.PI)) * this.amp;
      if (won) return this.spot(at[0] + out * 15 + Math.sin(now / 90 + side) * 3, at[1] - 34);
      if (dead) return this.spot(at[0] + side * 19, at[1] + 12);
      if (rolling) return this.spot(at[0] + 10 * right - out * 8, at[1] + 20);
      const x = at[0] + out * (8 + this.amp * 2) + (5 + swing * 25) * right;
      return this.spot(x, at[1] + 20 - Math.abs(swing) * 8 * Math.abs(right) + swing * 9 * near);
    };

    const grip = on(0, 0);
    const reach = Math.min(0.6 * (w.muzzle.x - w.grip.x), 9 / g);
    const fore = on(reach, (w.muzzle.y - w.grip.y) * 0.8 + 1);
    const pull = p.charge && w.chargeMs ? Math.min(1, (now - p.charge.t) / w.chargeMs) : 0;
    const string = on(-22 - pull * 34, 0);
    const sideOn = smooth(Math.abs(right) * 1.6 - 0.5);
    const away = smooth((-near - 0.45) * 2.4);
    const single = !this.rig.arms.r || !this.rig.arms.l;
    (["r", "l"] as const).forEach((arm, i) => {
      const limb = this.limbs[i];
      if (!limb) return;
      const at = this.shoulder(arm);
      if (!at) {
        limb.arm.setVisible(false);
        limb.hand.setVisible(false);
        return;
      }
      const side = arm === "r" ? 1 : -1;
      const hang = loose(arm, at);
      let hand = hang;
      let onWeapon = false;
      if (!free && !(staff && !gun.visible)) {
        // What this hand does as the leading hand, and as the helping hand.
        const leads = single ? 1 : arm === "r" ? this.lead : 1 - this.lead;
        const first = bow
          ? string
          : staff || single || w.kind === "melee"
            ? grip
            : mix(mix(grip, hang, sideOn), grip, held);
        const second = bow
          ? grip
          : staff || w.kind === "melee"
            ? hang
            : mix(mix(hang, grip, sideOn), fore, held);
        hand = mix(second, first, leads);
        onWeapon =
          bow ||
          held > 0.5 ||
          leads > 0.5 !== sideOn > 0.5 ||
          (leads > 0.5 && (staff || single || w.kind === "melee"));
        // From behind, only the bent elbows show.
        if (away > 0) hand = mix(hand, this.spot(at[0] - side * near * 9, at[1] + 13), away);
      }
      const front = near * 0.6 + side * right > 0.05;
      const armDepth = front ? 0.7 : -0.7;
      const handDepth = away > 0.5 ? -0.55 : onWeapon ? 1.25 : front ? 1.2 : -0.6;
      const shade = !front && away < 0.5 ? 0xd6d1de : 0xffffff;
      this.drawLimb(limb, this.spot(at[0], at[1]), hand, p.y + armDepth, p.y + handDepth, shade);
    });
  }

  private drawLimb(
    limb: { arm: Img; hand: Img },
    from: Pair,
    to: Pair,
    armDepth: number,
    handDepth: number,
    shade: number,
  ): void {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const long = Math.max(0.42, Math.min(1.45, Math.hypot(dx, dy) / (34 * HERO_SCALE)));
    limb.arm
      .setPosition(from[0], from[1])
      .setRotation(Math.atan2(dy, dx))
      .setScale(HERO_SCALE * long, HERO_SCALE)
      .setDepth(armDepth);
    limb.hand.setPosition(to[0], to[1]).setScale(HERO_SCALE).setDepth(handDepth);
    for (const o of [limb.arm, limb.hand])
      o.setVisible(true)
        .setTint(this.tint || shade)
        .setAlpha(this.c.alpha);
  }

  /** A fading copy for the roll trail. */
  ghost(): void {
    const copy = this.scene.add.container(this.c.x, this.c.y);
    copy
      .setRotation(this.c.rotation)
      .setScale(this.c.scaleX, this.c.scaleY)
      .setAlpha(0.38)
      .setDepth(this.c.depth - 1);
    for (const n of ["body", "head"] as const) {
      const a = this.parts[n].img;
      copy.add(
        this.scene.add
          .image(a.x, a.y, this.key, a.frame.name)
          .setOrigin(a.originX, a.originY)
          .setRotation(a.rotation)
          .setTint(0xb98bff),
      );
    }
    this.scene.tweens.add({
      targets: copy,
      alpha: 0,
      duration: 230,
      onComplete: () => copy.destroy(),
    });
  }
}
