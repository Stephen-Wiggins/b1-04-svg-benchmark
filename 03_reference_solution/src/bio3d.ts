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

export interface PeptideNode3D {
  index: number;
  aa: string;
  code: string;
  color: string;
  sx: number;
  sy: number;
  zCam: number;
  radius: number;
  bondScale: number;
  scalePop: number;
}

export interface PeptideBond3D {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  mx: number;
  my: number;
  ox: number;
  oy: number;
  nx: number;
  ny: number;
  width: number;
  opacity: number;
}

/**
 * Computes a depth-sorted 3D space-filling polypeptide chain emerging smoothly out of the
 * 60S cutaway exit tunnel, complete with peptide-bond C=O / N-H atomic coordinates.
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
  // Synthesis timing aligned cleanly: 0 at 0.0s, 1 at 1.46s, 4 at 4.00s, 6 at 5.00s, 8 by 6.60s
  const spawnTimes = [0.35, 1.85, 2.75, 3.65, 4.35, 4.82, 5.55, 6.1];
  const rawNodes: PeptideNode3D[] = [];

  for (let i = 0; i < Math.min(8, codons.length); i += 1) {
    const spawn = spawnTimes[i] ?? 6.1;
    if (timeSec < spawn) continue;
    const grow = Math.max(0.28, smoothstep(spawn, spawn + 0.35, timeSec));

    const activeAge = Math.max(0, timeSec - spawn);
    const arcStep = Math.min(7.5, activeAge * 1.15) + i * 0.14;
    const tunnelClimb = Math.min(168, i * 19 + smoothstep(spawn, 6.6, timeSec) * 20);
    const twistAngle = i * 0.92 + timeSec * 0.55;
    const radialSpread = 8 + smoothstep(2.0, 6.8, timeSec) * (i * 2.15);

    const p: Vec3 = {
      x: Math.sin(twistAngle) * radialSpread + (arcStep > 2 ? (i - 1.5) * 3.4 : 0),
      y: -tunnelClimb - releaseLiftPx * (1 + i * 0.08),
      z: Math.cos(twistAngle) * radialSpread,
    };
    const fov = 560;
    const perspective = fov / Math.max(200, fov - p.z);
    const sx = anchorX + p.x * perspective;
    const sy = anchorY + p.y * perspective;
    const radius = (9.8 + (i === 0 ? 1.0 : 0)) * perspective * (0.35 + 0.65 * grow);

    rawNodes.push({
      index: i,
      aa: codons[i].aa || "AA",
      code: codons[i].code,
      color: codons[i].color,
      sx,
      sy,
      zCam: p.z,
      radius,
      bondScale: grow,
      scalePop: grow,
    });
  }

  const bonds: PeptideBond3D[] = [];
  for (let i = 0; i < rawNodes.length - 1; i += 1) {
    const a = rawNodes[i];
    const b = rawNodes[i + 1];
    const dx = b.sx - a.sx;
    const dy = b.sy - a.sy;
    const len = Math.max(1, Math.hypot(dx, dy));
    const px = -dy / len;
    const py = dx / len;
    const mx = (a.sx + b.sx) * 0.5;
    const my = (a.sy + b.sy) * 0.5;
    const scale = Math.min(a.bondScale, b.bondScale);
    bonds.push({
      key: `bond-${i}`,
      x1: a.sx,
      y1: a.sy,
      x2: b.sx,
      y2: b.sy,
      mx,
      my,
      ox: mx + px * 5.2,
      oy: my + py * 5.2,
      nx: mx - px * 4.5,
      ny: my - py * 4.5,
      width: 5.2 * scale,
      opacity: 0.9 * scale,
    });
  }

  const nodesSorted = [...rawNodes].sort((a, b) => a.zCam - b.zCam);
  return { nodesSorted, bonds };
}

export interface CryoLobe {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot?: number;
  shade: "light" | "mid" | "deep";
  opacity?: number;
}

/** Organic cryo-EM multi-domain ribosomal protein & 28S rRNA density lobes for the 60S large subunit. */
export const RIBOSOME_60S_LOBES: CryoLobe[] = [
  { cx: 292, cy: 232, rx: 48, ry: 38, rot: -18, shade: "mid", opacity: 0.72 },
  { cx: 256, cy: 248, rx: 32, ry: 28, rot: -26, shade: "light", opacity: 0.68 }, // L1 stalk base
  { cx: 334, cy: 176, rx: 56, ry: 42, rot: -24, shade: "light", opacity: 0.74 },
  { cx: 392, cy: 138, rx: 58, ry: 40, rot: -10, shade: "light", opacity: 0.78 },
  { cx: 472, cy: 118, rx: 52, ry: 34, rot: 4, shade: "light", opacity: 0.76 }, // Central protuberance
  { cx: 556, cy: 136, rx: 58, ry: 42, rot: 14, shade: "mid", opacity: 0.74 },
  { cx: 626, cy: 174, rx: 54, ry: 40, rot: 24, shade: "mid", opacity: 0.7 },
  { cx: 684, cy: 222, rx: 40, ry: 30, rot: 18, shade: "light", opacity: 0.64 }, // P-stalk shoulder
  { cx: 672, cy: 266, rx: 44, ry: 32, rot: -8, shade: "deep", opacity: 0.72 },
  { cx: 274, cy: 282, rx: 38, ry: 26, rot: 10, shade: "deep", opacity: 0.76 },
  { cx: 368, cy: 188, rx: 36, ry: 28, rot: -12, shade: "mid", opacity: 0.65 },
  { cx: 426, cy: 162, rx: 34, ry: 26, rot: 6, shade: "deep", opacity: 0.56 },
  { cx: 538, cy: 170, rx: 38, ry: 28, rot: -8, shade: "light", opacity: 0.58 },
  { cx: 598, cy: 204, rx: 38, ry: 30, rot: 16, shade: "deep", opacity: 0.66 },
  { cx: 318, cy: 224, rx: 28, ry: 24, rot: 20, shade: "light", opacity: 0.55 },
  { cx: 642, cy: 242, rx: 32, ry: 24, rot: -14, shade: "mid", opacity: 0.64 },
];

/** Organic cryo-EM multi-domain lobes for the 40S small subunit (Platform, Head, Body, Decoding Beak). */
export const RIBOSOME_40S_LOBES: CryoLobe[] = [
  { cx: 304, cy: 368, rx: 44, ry: 26, rot: -8, shade: "light", opacity: 0.72 }, // Platform
  { cx: 368, cy: 392, rx: 56, ry: 34, rot: 6, shade: "mid", opacity: 0.76 },
  { cx: 444, cy: 408, rx: 64, ry: 36, rot: 2, shade: "light", opacity: 0.74 }, // Body core
  { cx: 526, cy: 404, rx: 60, ry: 35, rot: -4, shade: "mid", opacity: 0.76 },
  { cx: 598, cy: 388, rx: 52, ry: 30, rot: -10, shade: "deep", opacity: 0.72 },
  { cx: 658, cy: 364, rx: 38, ry: 22, rot: -12, shade: "light", opacity: 0.68 }, // Beak
  { cx: 392, cy: 432, rx: 42, ry: 20, rot: 4, shade: "deep", opacity: 0.66 },
  { cx: 504, cy: 434, rx: 48, ry: 22, rot: -2, shade: "deep", opacity: 0.68 },
  { cx: 342, cy: 362, rx: 28, ry: 18, rot: 10, shade: "light", opacity: 0.56 },
  { cx: 478, cy: 372, rx: 46, ry: 20, rot: 0, shade: "deep", opacity: 0.52 },
];

/** Fine cryo-EM secondary structural protein folds (alpha-helical bundles & rRNA loops) for 60S/40S micro-relief. */
export const RIBOSOME_MICRO_FOLDS: { cx: number; cy: number; rx: number; ry: number; rot: number; sub: 60 | 40 }[] = [
  { cx: 266, cy: 238, rx: 16, ry: 11, rot: -32, sub: 60 },
  { cx: 306, cy: 206, rx: 18, ry: 12, rot: -18, sub: 60 },
  { cx: 356, cy: 158, rx: 20, ry: 13, rot: -22, sub: 60 },
  { cx: 416, cy: 128, rx: 19, ry: 12, rot: -8, sub: 60 },
  { cx: 454, cy: 146, rx: 15, ry: 11, rot: 14, sub: 60 },
  { cx: 534, cy: 126, rx: 20, ry: 12, rot: 12, sub: 60 },
  { cx: 584, cy: 158, rx: 21, ry: 13, rot: 22, sub: 60 },
  { cx: 636, cy: 198, rx: 19, ry: 12, rot: 28, sub: 60 },
  { cx: 696, cy: 234, rx: 16, ry: 11, rot: 16, sub: 60 },
  { cx: 676, cy: 274, rx: 17, ry: 10, rot: -10, sub: 60 },
  { cx: 278, cy: 276, rx: 16, ry: 10, rot: 12, sub: 60 },
  { cx: 304, cy: 368, rx: 18, ry: 10, rot: -10, sub: 40 },
  { cx: 358, cy: 398, rx: 20, ry: 11, rot: 8, sub: 40 },
  { cx: 418, cy: 420, rx: 22, ry: 11, rot: 4, sub: 40 },
  { cx: 486, cy: 396, rx: 21, ry: 11, rot: -2, sub: 40 },
  { cx: 552, cy: 416, rx: 20, ry: 11, rot: -6, sub: 40 },
  { cx: 618, cy: 392, rx: 19, ry: 10, rot: -14, sub: 40 },
  { cx: 668, cy: 366, rx: 15, ry: 9, rot: -12, sub: 40 },
];

/** Hydrophobic L4/L22 protein clusters lining the 60S Polypeptide Exit Tunnel (PET). */
export const EXIT_TUNNEL_BEADS: { x: number; y: number; r: number; tone: string }[] = [
  { x: 464, y: 208, r: 6.2, tone: "#397C6C" },
  { x: 465, y: 193, r: 6.8, tone: "#2E6658" },
  { x: 468, y: 177, r: 7.0, tone: "#458E7D" },
  { x: 473, y: 161, r: 6.4, tone: "#2C6255" },
  { x: 478, y: 145, r: 6.8, tone: "#3F8474" },
  { x: 482, y: 129, r: 7.2, tone: "#4E9887" },
  { x: 486, y: 112, r: 6.6, tone: "#346F61" },
  { x: 500, y: 208, r: 6.4, tone: "#2E6658" },
  { x: 501, y: 192, r: 7.0, tone: "#418777" },
  { x: 503, y: 176, r: 6.6, tone: "#2C6255" },
  { x: 506, y: 160, r: 7.2, tone: "#489180" },
  { x: 510, y: 144, r: 6.8, tone: "#346F61" },
  { x: 514, y: 128, r: 7.0, tone: "#4C9584" },
  { x: 518, y: 112, r: 6.5, tone: "#2C6255" },
];

export interface BaseStyle {
  base: string;
  fill: string;
  rim: string;
  complement: string;
  hBonds: number;
}

const NUCLEOBASE_MAP: Record<string, BaseStyle> = {
  A: { base: "A", fill: "#10B981", rim: "#A7F3D0", complement: "U", hBonds: 2 },
  U: { base: "U", fill: "#F43F5E", rim: "#FECDD3", complement: "A", hBonds: 2 },
  G: { base: "G", fill: "#3B82F6", rim: "#BFDBFE", complement: "C", hBonds: 3 },
  C: { base: "C", fill: "#F59E0B", rim: "#FDE68A", complement: "G", hBonds: 3 },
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

/**
 * Computes exact SVG stage-coordinate hydrogen-bond lines between transformed tRNA
 * anticodon prong tips (with uniform 10px world spacing) and mRNA nucleobase tops.
 * Returns empty when the tRNA shifts beyond pairing tolerance.
 */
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
