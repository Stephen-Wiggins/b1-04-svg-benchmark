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

/** Deterministic PRNG (Mulberry32) so structural granules are 100% reproducible across SSR/SVG exports. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Desaturates bright RGB hex into natural matte structural-biology mineral pigments. */
export function desaturateBioTone(hex: string, amount = 0.45): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#7E7467";
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // Blend toward warm neutral mineral bone/slate
  const neutral = 0.32 * r + 0.52 * g + 0.16 * b;
  const nr = Math.round(r * (1 - amount) + (neutral * 0.96 + 10) * amount);
  const ng = Math.round(g * (1 - amount) + (neutral * 0.92 + 6) * amount);
  const nb = Math.round(b * (1 - amount) + (neutral * 0.84) * amount);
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
 * Computes a depth-sorted 3D space-filling polypeptide mass emerging smoothly out of the
 * 60S cutaway exit tunnel, with mineral-toned residue clusters & side-chain sub-spheres.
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
    const grow = Math.max(0.28, smoothstep(spawn, spawn + 0.35, timeSec));

    const activeAge = Math.max(0, timeSec - spawn);
    const arcStep = Math.min(7.5, activeAge * 1.15) + i * 0.14;
    const tunnelClimb = Math.min(168, i * 18.2 + smoothstep(spawn, 6.6, timeSec) * 19);
    const twistAngle = i * 0.94 + timeSec * 0.55;
    const radialSpread = 7.4 + smoothstep(2.0, 6.8, timeSec) * (i * 2.05);

    const p: Vec3 = {
      x: Math.sin(twistAngle) * radialSpread + (arcStep > 2 ? (i - 1.5) * 3.1 : 0),
      y: -tunnelClimb - releaseLiftPx * (1 + i * 0.08),
      z: Math.cos(twistAngle) * radialSpread,
    };
    const fov = 560;
    const perspective = fov / Math.max(200, fov - p.z);
    const sx = anchorX + p.x * perspective;
    const sy = anchorY + p.y * perspective;
    const radius = (11.2 + (i === 0 ? 0.9 : 0)) * perspective * (0.38 + 0.62 * grow);
    const sideAngle = i * 2.2 + twistAngle * 0.4;

    rawNodes.push({
      index: i,
      aa: codons[i].aa || "AA",
      code: codons[i].code,
      color: codons[i].color,
      mineralColor: desaturateBioTone(codons[i].color, 0.46),
      sx,
      sy,
      zCam: p.z,
      radius,
      bondScale: grow,
      scalePop: grow,
      sideX: Math.cos(sideAngle) * radius * 0.72,
      sideY: Math.sin(sideAngle) * radius * 0.58,
      sideR: radius * 0.54,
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
      ox: mx + px * 5.8,
      oy: my + py * 5.8,
      nx: mx - px * 5.0,
      ny: my - py * 5.0,
      width: 6.4 * scale,
      opacity: 0.92 * scale,
    });
  }

  const nodesSorted = [...rawNodes].sort((a, b) => a.zCam - b.zCam);
  return { nodesSorted, bonds };
}

export interface CryoGranule {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
  tone: "light" | "mid" | "deep";
  opacity: number;
}

/**
 * Generates irregular, organic protruding perimeter clusters and interior granular protein/rRNA
 * sub-domains for both 60S and 40S subunits so the silhouette reads as rough cryo-EM density.
 */
function generateCryoGranules(): { g60: CryoGranule[]; g40: CryoGranule[]; rim60: CryoGranule[]; rim40: CryoGranule[] } {
  const rng = makeRng(805412);
  const g60: CryoGranule[] = [];
  const rim60: CryoGranule[] = [];
  const g40: CryoGranule[] = [];
  const rim40: CryoGranule[] = [];

  // 60S irregular bumpy perimeter (above y=92 so V-03 top margin holds, carving L1 stalk, CP, P-stalk)
  for (let i = 0; i < 42; i += 1) {
    const t = i / 41;
    const ang = Math.PI + t * Math.PI; // PI -> 2*PI upper dome sweep
    let rX = 236;
    let rY = 194;
    // L1 stalk bulge left, Central Protuberance top, P-stalk right
    if (t < 0.16) rX += 16 * Math.sin(t * 20);
    if (t > 0.42 && t < 0.56) rY += 12 * Math.sin(((t - 0.42) / 0.14) * Math.PI);
    if (t > 0.84) rX += 14 * Math.sin((1 - t) * 22);
    const cx = 480 + Math.cos(ang) * rX + (rng() - 0.5) * 14;
    const cy = Math.max(106, 294 + Math.sin(ang) * rY + (rng() - 0.5) * 12);
    const rx = 14 + rng() * 14;
    const ry = 11 + rng() * 11;
    rim60.push({
      cx,
      cy,
      rx,
      ry,
      rot: Math.round((rng() - 0.5) * 70),
      tone: t < 0.58 ? (rng() > 0.4 ? "light" : "mid") : "deep",
      opacity: 0.94,
    });
  }

  // 60S dense interior protein/rRNA granules (outside the carved central E/P/A cavity)
  for (let i = 0; i < 110; i += 1) {
    const ang = Math.PI + rng() * Math.PI;
    const radFrac = 0.42 + rng() * 0.56;
    const cx = 480 + Math.cos(ang) * 224 * radFrac + (rng() - 0.5) * 12;
    const cy = Math.max(108, 292 + Math.sin(ang) * 182 * radFrac + (rng() - 0.5) * 10);
    // Avoid overwriting the central exit tunnel or inner reaction pocket
    const inInnerCavity = cy > 198 && cx > 312 && cx < 648;
    const inTunnel = cy >= 98 && cy <= 212 && cx > 458 && cx < 524;
    if (inInnerCavity || inTunnel) continue;
    g60.push({
      cx,
      cy,
      rx: 8 + rng() * 13,
      ry: 7 + rng() * 10,
      rot: Math.round((rng() - 0.5) * 90),
      tone: cx < 460 && cy < 230 ? (rng() > 0.35 ? "light" : "mid") : rng() > 0.5 ? "mid" : "deep",
      opacity: 0.72 + rng() * 0.24,
    });
  }

  // 40S irregular rocky perimeter (Platform left, Decoding saddle top, Body bottom, Beak right)
  for (let i = 0; i < 34; i += 1) {
    const t = i / 33;
    const ang = t * Math.PI; // 0 -> PI lower bowl sweep
    const rX = 216 + (t < 0.14 || t > 0.86 ? 12 : 0);
    const rY = 104 + Math.sin(t * Math.PI * 3) * 6;
    const cx = 480 + Math.cos(ang) * rX + (rng() - 0.5) * 12;
    const cy = 348 + Math.sin(ang) * rY + (rng() - 0.5) * 10;
    rim40.push({
      cx,
      cy,
      rx: 13 + rng() * 13,
      ry: 9 + rng() * 9,
      rot: Math.round((rng() - 0.5) * 60),
      tone: t > 0.55 ? "light" : t > 0.25 ? "mid" : "deep",
      opacity: 0.94,
    });
  }

  // 40S dense internal 18S rRNA / protein globular sub-domains
  for (let i = 0; i < 82; i += 1) {
    const ang = rng() * Math.PI;
    const radFrac = 0.2 + rng() * 0.78;
    const cx = 480 + Math.cos(ang) * 204 * radFrac + (rng() - 0.5) * 10;
    const cy = 348 + Math.sin(ang) * 96 * radFrac + (rng() - 0.5) * 8;
    g40.push({
      cx,
      cy,
      rx: 8 + rng() * 12,
      ry: 6 + rng() * 9,
      rot: Math.round((rng() - 0.5) * 85),
      tone: cy < 390 && cx < 500 ? (rng() > 0.35 ? "light" : "mid") : rng() > 0.45 ? "mid" : "deep",
      opacity: 0.74 + rng() * 0.22,
    });
  }

  return { g60, g40, rim60, rim40 };
}

export const CRYO_RIBOSOME_GRANULES = generateCryoGranules();

/** Background cytosolic macromolecules & chaperones (Goodsell cellular crowding surrounding 80S). */
export interface CytosolComplex {
  x: number;
  y: number;
  r: number;
  lobe2x: number;
  lobe2y: number;
  lobe2r: number;
  fill: string;
  opacity: number;
  layer: "far" | "mid";
}

function generateCytosolCrowding(): CytosolComplex[] {
  const rng = makeRng(241973);
  const tones = ["#2F4A42", "#524130", "#3D4759", "#4B3B4F", "#474D3C", "#5E4836"];
  const leftSpots: [number, number][] = [
    [68, 92], [142, 128], [52, 174], [122, 212], [186, 168], [84, 268], [164, 254], [48, 342], [118, 392], [188, 434], [76, 464],
  ];
  const rightSpots: [number, number][] = [
    [814, 92], [892, 132], [762, 146], [858, 198], [912, 252], [876, 336], [798, 388], [902, 424], [834, 466], [748, 444],
  ];
  return [...leftSpots, ...rightSpots].map(([x, y], idx) => ({
    x: x + (rng() - 0.5) * 14,
    y: y + (rng() - 0.5) * 12,
    r: 12 + rng() * 14,
    lobe2x: (rng() - 0.5) * 18,
    lobe2y: (rng() - 0.5) * 14,
    lobe2r: 9 + rng() * 11,
    fill: tones[idx % tones.length],
    opacity: idx % 3 === 0 ? 0.28 : 0.36,
    layer: idx % 2 === 0 ? "far" : "mid",
  }));
}

export const CYTOSOL_CROWDING = generateCytosolCrowding();

/** Hydrophobic L4/L22 protein clusters lining the 60S Polypeptide Exit Tunnel (PET). */
export const EXIT_TUNNEL_BEADS: { x: number; y: number; r: number; tone: string }[] = [
  { x: 463, y: 208, r: 6.4, tone: "#2E5D52" },
  { x: 464, y: 193, r: 7.0, tone: "#234940" },
  { x: 467, y: 177, r: 7.2, tone: "#386E61" },
  { x: 472, y: 161, r: 6.6, tone: "#22463D" },
  { x: 477, y: 145, r: 7.0, tone: "#33675A" },
  { x: 481, y: 129, r: 7.4, tone: "#3E786A" },
  { x: 485, y: 112, r: 6.8, tone: "#29554A" },
  { x: 500, y: 208, r: 6.6, tone: "#234940" },
  { x: 501, y: 192, r: 7.2, tone: "#356B5E" },
  { x: 503, y: 176, r: 6.8, tone: "#22463D" },
  { x: 506, y: 160, r: 7.4, tone: "#3B7365" },
  { x: 510, y: 144, r: 7.0, tone: "#29554A" },
  { x: 514, y: 128, r: 7.2, tone: "#3F796B" },
  { x: 518, y: 112, r: 6.6, tone: "#22463D" },
];

export interface BaseStyle {
  base: string;
  fill: string;
  rim: string;
  complement: string;
  hBonds: number;
}

// Biochemical stained nucleobase pigments (natural mineral tones instead of neon candy colors)
const NUCLEOBASE_MAP: Record<string, BaseStyle> = {
  A: { base: "A", fill: "#2B8A68", rim: "#96D6BE", complement: "U", hBonds: 2 },
  U: { base: "U", fill: "#B54D5C", rim: "#E7B4BC", complement: "A", hBonds: 2 },
  G: { base: "G", fill: "#38689E", rim: "#A6C5E8", complement: "C", hBonds: 3 },
  C: { base: "C", fill: "#B38237", rim: "#E5CFA2", complement: "G", hBonds: 3 },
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
