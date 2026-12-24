export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function smoothBlend(keyframes: { t: number; v: number }[], t: number): number {
  if (keyframes.length === 0) return 0;
  if (t <= keyframes[0].t) return keyframes[0].v;
  for (let i = 0; i < keyframes.length - 1; i += 1) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (t <= b.t) {
      const s = smoothstep(a.t, b.t, t);
      return a.v + (b.v - a.v) * s;
    }
  }
  return keyframes[keyframes.length - 1].v;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Strongly desaturates RGB hex into cohesive warm/cool stone-mineral structural biology pigments. */
export function desaturateBioTone(hex: string, amount = 0.72): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#8B8173";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const neutral = 0.34 * r + 0.5 * g + 0.16 * b;
  const nr = Math.round(r * (1 - amount) + (neutral * 0.94 + 14) * amount);
  const ng = Math.round(g * (1 - amount) + (neutral * 0.89 + 10) * amount);
  const nb = Math.round(b * (1 - amount) + (neutral * 0.8 + 4) * amount);
  return `#${((1 << 24) + (nr << 16) + (ng << 8) + nb).toString(16).slice(1)}`;
}

export interface PeptideNode3D {
  index: number;
  aa: string;
  code: string;
  color: string;
  mineralColor: string;
  sx: number;
  sy: number;
  zCam: number;
  radius: number;
  bondScale: number;
  scalePop: number;
  sideX: number;
  sideY: number;
  sideR: number;
}

export interface PeptideBond3D {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  opacity: number;
}

/**
 * Computes a depth-sorted nascent polypeptide that travels tightly through the curved
 * 60S exit tunnel and then collapses asymmetrically into a compact folded protein clump
 * above the tunnel exit (avoiding an evenly spaced vertical stack of colored spheres).
 */
export function buildPolypeptide3D(params: {
  timeSec: number;
  codons: { code: string; aa: string | null; color: string }[];
  anchorX: number;
  anchorY: number;
  releaseLiftPx: number;
}): {
  nodesSorted: PeptideNode3D[];
  bonds: PeptideBond3D[];
} {
  const { timeSec, codons, anchorX, anchorY, releaseLiftPx } = params;
  const spawnTimes = [0.35, 1.85, 2.75, 3.65, 4.35, 4.82, 5.55, 6.1];
  const rawNodes: PeptideNode3D[] = [];

  for (let i = 0; i < Math.min(8, codons.length); i += 1) {
    const spawn = spawnTimes[i] ?? 6.1;
    if (timeSec < spawn) continue;
    const grow = Math.max(0.32, smoothstep(spawn, spawn + 0.35, timeSec));

    // Tunnel progress: 0..1 as residue moves from PTC up through exit mouth (~y=102), then folds laterally into globular clump
    const climbSteps = Math.min(1.38, Math.max(0, (timeSec - spawn) * 0.24) + (rawNodes.length === 0 ? 0 : 0.04));
    const exitFrac = clamp01((i * 0.14 + climbSteps * 0.52) / 1.0);
    const inTunnelPathY = -i * 11.5 - smoothstep(spawn, 6.6, timeSec) * 14;
    // Once past tunnel crown (above -110), residues fold tightly into an asymmetric helical globular knot!
    const foldPhase = Math.max(0, (i - 2.2) * 0.95 + timeSec * 0.35);
    const foldClusterX = i >= 2 ? Math.cos(foldPhase + i * 1.4) * (10 + (i % 3) * 5.5) + 12 * smoothstep(2, 7, i) : Math.sin(i * 0.8) * 3.5;
    const foldClusterY =
      i <= 2
        ? -24 * i - smoothstep(spawn, 6.6, timeSec) * 18
        : -96 - Math.sin(foldPhase * 0.85 + i * 1.1) * 16 - (i - 3) * 6.5 - smoothstep(spawn, 6.6, timeSec) * 10;
    const p: Vec3 = {
      x: foldClusterX * (0.45 + 0.55 * exitFrac) + 4,
      y: Math.min(inTunnelPathY, foldClusterY) - releaseLiftPx * (0.85 + i * 0.06),
      z: Math.sin(foldPhase * 1.2 + i * 1.7) * (8 + i * 1.5),
    };
    // Keep strictly below top caption divider line (y=41)
    const clampedY = Math.max(-162, p.y);
    const fov = 560;
    const perspective = fov / Math.max(220, fov - p.z);
    const sx = anchorX + p.x * perspective;
    const sy = Math.max(54, anchorY + clampedY * perspective);
    const radius = (11.8 + (i % 2 === 0 ? 1.4 : -0.4)) * perspective * (0.42 + 0.58 * grow);
    const sideAngle = i * 2.35 + 0.6;

    rawNodes.push({
      index: i,
      aa: codons[i].aa || "AA",
      code: codons[i].code,
      color: codons[i].color,
      mineralColor: desaturateBioTone(codons[i].color, 0.74),
      sx,
      sy,
      zCam: p.z,
      radius,
      bondScale: grow,
      scalePop: grow,
      sideX: Math.cos(sideAngle) * radius * 0.68,
      sideY: Math.sin(sideAngle) * radius * 0.55,
      sideR: radius * 0.62,
    });
  }

  const bonds: PeptideBond3D[] = [];
  for (let i = 0; i < rawNodes.length - 1; i += 1) {
    const a = rawNodes[i];
    const b = rawNodes[i + 1];
    const scale = Math.min(a.bondScale, b.bondScale);
    bonds.push({
      key: `bond-${i}`,
      x1: a.sx,
      y1: a.sy,
      x2: b.sx,
      y2: b.sy,
      width: 8.5 * scale,
      opacity: 0.92 * scale,
    });
  }

  const nodesSorted = [...rawNodes].sort((a, b) => a.zCam - b.zCam);
  return { nodesSorted, bonds };
}

/** Asymmetric outer silhouette paths for Cryo-EM 60S (L1 stalk left, off-center CP, extended right P-stalk) & 40S (Platform/Body/Beak). */
export const RIBOSOME_60S_SHELL_PATH =
  "M 232 294 C 210 272, 206 232, 224 206 C 242 182, 272 198, 286 176 C 306 134, 344 106, 396 108 C 424 108, 438 92, 472 94 C 508 96, 526 116, 566 122 C 612 128, 646 154, 668 192 C 698 198, 742 208, 746 234 C 748 256, 718 262, 694 268 C 680 272, 686 294, 672 298 C 632 308, 272 308, 232 294 Z";

export const RIBOSOME_40S_SHELL_PATH =
  "M 244 352 C 232 362, 236 388, 258 398 C 284 410, 312 404, 332 422 C 364 452, 444 454, 514 446 C 574 440, 622 414, 656 392 C 688 372, 706 356, 684 342 C 652 326, 608 344, 558 342 C 496 340, 424 344, 356 338 C 304 334, 260 338, 244 352 Z";

export interface CryoGranule {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
  tone: "light" | "mid" | "deep";
  opacity: number;
}

function generateCryoGranules(): { g60: CryoGranule[]; g40: CryoGranule[]; rim60: CryoGranule[]; rim40: CryoGranule[] } {
  const rng = makeRng(805499);
  const g60: CryoGranule[] = [];
  const rim60: CryoGranule[] = [];
  const g40: CryoGranule[] = [];
  const rim40: CryoGranule[] = [];

  // Asymmetric 60S protruding surface nodules (following L1 stalk -> off-center CP -> steep right P-stalk)
  const anchors60: [number, number][] = [
    [224, 248], [218, 224], [238, 198], [274, 190], [302, 162], [332, 134], [368, 114], [406, 108],
    [448, 98], [486, 98], [526, 112], [564, 124], [604, 138], [638, 164], [666, 194], [704, 208],
    [736, 228], [734, 248], [702, 264], [674, 286], [244, 286],
  ];
  for (let i = 0; i < anchors60.length; i += 1) {
    const [ax, ay] = anchors60[i];
    for (let k = 0; k < 2; k += 1) {
      const cx = ax + (rng() - 0.5) * 18;
      const cy = Math.max(96, ay + (rng() - 0.5) * 16);
      rim60.push({
        cx,
        cy,
        rx: 12 + rng() * 14,
        ry: 9 + rng() * 11,
        rot: Math.round((rng() - 0.5) * 85),
        tone: cx < 490 && cy < 215 ? (rng() > 0.3 ? "light" : "mid") : rng() > 0.45 ? "mid" : "deep",
        opacity: 0.95,
      });
    }
  }

  // Dense interior cryo-EM protein/rRNA granules for 60S
  for (let i = 0; i < 130; i += 1) {
    const ang = Math.PI + rng() * Math.PI;
    const radFrac = 0.4 + rng() * 0.58;
    const cx = 468 + Math.cos(ang) * 238 * radFrac + (rng() - 0.5) * 16;
    const cy = Math.max(100, 290 + Math.sin(ang) * 186 * radFrac + (rng() - 0.5) * 14);
    const inInnerCavity = cy > 196 && cx > 304 && cx < 642;
    const inTunnel = cy >= 96 && cy <= 212 && cx > 456 && cx < 524;
    if (inInnerCavity || inTunnel) continue;
    g60.push({
      cx,
      cy,
      rx: 7 + rng() * 13,
      ry: 6 + rng() * 10,
      rot: Math.round((rng() - 0.5) * 90),
      tone: cx < 450 && cy < 220 ? (rng() > 0.28 ? "light" : "mid") : cx > 540 || cy > 250 ? "deep" : rng() > 0.5 ? "mid" : "deep",
      opacity: 0.78 + rng() * 0.2,
    });
  }

  // Asymmetric 40S protruding nodules (wide Platform left -> deep neck -> heavy central Body -> narrow Beak right)
  const anchors40: [number, number][] = [
    [248, 364], [254, 386], [284, 400], [322, 412], [358, 434], [404, 444], [454, 446],
    [506, 440], [556, 432], [602, 414], [642, 392], [678, 368], [688, 350],
  ];
  for (let i = 0; i < anchors40.length; i += 1) {
    const [ax, ay] = anchors40[i];
    for (let k = 0; k < 2; k += 1) {
      const cx = ax + (rng() - 0.5) * 16;
      const cy = ay + (rng() - 0.5) * 14;
      rim40.push({
        cx,
        cy,
        rx: 11 + rng() * 13,
        ry: 8 + rng() * 9,
        rot: Math.round((rng() - 0.5) * 75),
        tone: cy < 385 && cx < 490 ? "light" : cx < 540 ? "mid" : "deep",
        opacity: 0.95,
      });
    }
  }

  for (let i = 0; i < 95; i += 1) {
    const ang = rng() * Math.PI;
    const radFrac = 0.18 + rng() * 0.8;
    const cx = 460 + Math.cos(ang) * 204 * radFrac + (rng() - 0.5) * 14;
    const cy = 348 + Math.sin(ang) * 94 * radFrac + (rng() - 0.5) * 10;
    g40.push({
      cx,
      cy,
      rx: 7 + rng() * 12,
      ry: 5.5 + rng() * 8.5,
      rot: Math.round((rng() - 0.5) * 85),
      tone: cy < 382 && cx < 460 ? (rng() > 0.3 ? "light" : "mid") : cy > 410 || cx > 545 ? "deep" : "mid",
      opacity: 0.78 + rng() * 0.2,
    });
  }

  return { g60, g40, rim60, rim40 };
}

export const CRYO_RIBOSOME_GRANULES = generateCryoGranules();

export interface CytosolComplex {
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  lobe2x: number;
  lobe2y: number;
  lobe2r: number;
  lobe3x: number;
  lobe3y: number;
  lobe3r: number;
  fill: string;
  opacity: number;
  farBlur: boolean;
}

/** Dense Goodsell-style cytosolic macromolecular crowding filling left, right, upper & lower field depth. */
function generateCytosolCrowding(): CytosolComplex[] {
  const rng = makeRng(330199);
  const tones = ["#2B3A35", "#3E3226", "#2E3540", "#39303C", "#383B2E", "#443628", "#27333A"];
  const spots: [number, number, boolean][] = [
    // Left crowding zone
    [34, 86, true], [116, 74, true], [198, 92, true], [62, 138, false], [154, 132, false],
    [28, 198, false], [108, 190, true], [184, 174, false], [48, 256, true], [136, 252, false],
    [32, 314, false], [102, 318, true], [174, 304, true], [56, 378, false], [142, 372, false],
    [36, 434, true], [122, 432, false], [212, 424, true], [88, 492, true], [196, 498, true],
    // Top flanking pockets (keeping center-top caption strip untouched)
    [276, 80, true], [656, 82, true], [744, 78, true],
    // Right crowding zone
    [826, 84, true], [912, 92, true], [782, 134, false], [872, 138, false],
    [934, 188, true], [824, 186, false], [776, 238, true], [874, 242, false],
    [932, 294, true], [818, 296, false], [886, 356, false], [784, 368, true],
    [736, 412, false], [834, 418, false], [924, 412, true], [768, 488, true], [884, 494, true],
    // Lower mid-plane crowding beneath ER edge
    [318, 496, true], [444, 504, true], [588, 498, true],
  ];
  return spots.map(([x, y, farBlur], idx) => ({
    x: x + (rng() - 0.5) * 14,
    y: y + (rng() - 0.5) * 12,
    rx: 18 + rng() * 18,
    ry: 13 + rng() * 14,
    rot: Math.round((rng() - 0.5) * 80),
    lobe2x: (rng() - 0.5) * 24,
    lobe2y: (rng() - 0.5) * 18,
    lobe2r: 11 + rng() * 13,
    lobe3x: (rng() - 0.5) * 22,
    lobe3y: (rng() - 0.5) * 18,
    lobe3r: 9 + rng() * 11,
    fill: tones[idx % tones.length],
    opacity: farBlur ? 0.42 : 0.62,
    farBlur,
  }));
}

export const CYTOSOL_CROWDING = generateCytosolCrowding();

/** Hydrophobic L4/L22 protein clusters lining the 60S Polypeptide Exit Tunnel (PET). */
export const EXIT_TUNNEL_BEADS: { x: number; y: number; r: number; tone: string }[] = [
  { x: 463, y: 208, r: 6.4, tone: "#254C43" },
  { x: 464, y: 193, r: 7.0, tone: "#1C3C34" },
  { x: 467, y: 177, r: 7.2, tone: "#2F5E53" },
  { x: 472, y: 161, r: 6.6, tone: "#1B3A32" },
  { x: 477, y: 145, r: 7.0, tone: "#2B564C" },
  { x: 481, y: 129, r: 7.4, tone: "#34665A" },
  { x: 485, y: 112, r: 6.8, tone: "#22463D" },
  { x: 500, y: 208, r: 6.6, tone: "#1C3C34" },
  { x: 501, y: 192, r: 7.2, tone: "#2D5B50" },
  { x: 503, y: 176, r: 6.8, tone: "#1B3A32" },
  { x: 506, y: 160, r: 7.4, tone: "#326256" },
  { x: 510, y: 144, r: 7.0, tone: "#22463D" },
  { x: 514, y: 128, r: 7.2, tone: "#36685C" },
  { x: 518, y: 112, r: 6.6, tone: "#1B3A32" },
];

export interface BaseStyle {
  base: string;
  fill: string;
  rim: string;
  complement: string;
  hBonds: number;
}

const NUCLEOBASE_MAP: Record<string, BaseStyle> = {
  A: { base: "A", fill: "#2B7D60", rim: "#86C2AD", complement: "U", hBonds: 2 },
  U: { base: "U", fill: "#9E4653", rim: "#D49FA7", complement: "A", hBonds: 2 },
  G: { base: "G", fill: "#365D8C", rim: "#96B3D6", complement: "C", hBonds: 3 },
  C: { base: "C", fill: "#9E7434", rim: "#D4B98C", complement: "G", hBonds: 3 },
};

export function getBaseStyle(letter: string): BaseStyle {
  return NUCLEOBASE_MAP[letter] ?? NUCLEOBASE_MAP.A;
}

export function getAnticodonBases(codonCode: string): [BaseStyle, BaseStyle, BaseStyle] {
  const letters = codonCode.slice(0, 3).split("");
  const b0 = getBaseStyle(getBaseStyle(letters[0] ?? "A").complement);
  const b1 = getBaseStyle(getBaseStyle(letters[1] ?? "U").complement);
  const b2 = getBaseStyle(getBaseStyle(letters[2] ?? "G").complement);
  return [b0, b1, b2];
}

export interface HBondBridge {
  index: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opacity: number;
}

export function computeHBondBridges(params: {
  trnaX: number;
  trnaY: number;
  trnaDeg: number;
  scale: number;
  codonCenterX: number;
  codonIsActive: boolean;
  maxSnapPx?: number;
  opacity?: number;
}): HBondBridge[] {
  const { trnaX, trnaY, trnaDeg, scale, codonCenterX, codonIsActive, maxSnapPx = 10, opacity = 0.88 } = params;
  const dist = Math.abs(trnaX - codonCenterX);
  if (dist > maxSnapPx || opacity <= 0.02) return [];

  const rad = (trnaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const fade = opacity * (1 - smoothstep(maxSnapPx * 0.55, maxSnapPx, dist));
  if (fade <= 0.02) return [];

  const mrnaTipY = codonIsActive ? 305 : 308;
  const localTipY = 41.5 * scale;

  return [0, 1, 2].map((i) => {
    const worldDx = (i - 1) * 10;
    const x1 = trnaX + worldDx * cos - localTipY * sin;
    const y1 = trnaY + worldDx * sin + localTipY * cos;
    const x2 = codonCenterX + worldDx;
    return {
      index: i,
      x1,
      y1,
      x2,
      y2: mrnaTipY,
      opacity: fade,
    };
  });
}
