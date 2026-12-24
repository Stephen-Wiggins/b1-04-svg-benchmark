export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ProjectedFace {
  key: string;
  points: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  fillOpacity?: number;
  depth: number;
  normalsZ: number;
}

/** Smooth cubic Hermite interpolation on [0, 1] for jitter-free mechanical motion. */
export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Piecewise-smooth spline across normalized timestamps without sudden velocity snaps. */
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

export function rotX(v: Vec3, rad: number): Vec3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
}

export function rotY(v: Vec3, rad: number): Vec3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
}

export function rotZ(v: Vec3, rad: number): Vec3 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * clamp01(t));
}

function shadeHex(dark: [number, number, number], mid: [number, number, number], light: [number, number, number], luma: number): string {
  const t = clamp01(luma);
  if (t < 0.5) {
    const u = t * 2;
    return `rgb(${lerpChannel(dark[0], mid[0], u)}, ${lerpChannel(dark[1], mid[1], u)}, ${lerpChannel(dark[2], mid[2], u)})`;
  }
  const u = (t - 0.5) * 2;
  return `rgb(${lerpChannel(mid[0], light[0], u)}, ${lerpChannel(mid[1], light[1], u)}, ${lerpChannel(mid[2], light[2], u)})`;
}

/** Projects a local 3D point (+X right, +Y up, +Z toward viewer) with mild perspective foreshortening. */
export function projectScene3D(p: Vec3, originX: number, originY: number, camPitchRad = 0.24, fovDist = 680): { x: number; y: number; zCam: number } {
  const tilted = rotX(p, -camPitchRad);
  const scale = fovDist / Math.max(180, fovDist - tilted.z);
  return {
    x: originX + tilted.x * scale,
    y: originY - tilted.y * scale,
    zCam: tilted.z,
  };
}

interface RawFacet {
  key: string;
  verts: Vec3[];
  palette: "ivory" | "celadon" | "gold" | "belly";
  strokeWidth?: number;
  fillOpacity?: number;
}

const KEY_LIGHT = normalize({ x: -0.46, y: 0.72, z: 0.52 });
const RIM_LIGHT = normalize({ x: 0.65, y: 0.3, z: -0.45 });

function shadeFacet(palette: RawFacet["palette"], normal: Vec3): { fill: string; stroke: string } {
  // Double-sided washi paper: ensure normal faces viewer hemisphere cleanly
  const n = normal.z < 0 ? { x: -normal.x, y: -normal.y, z: -normal.z } : normal;
  const keyDot = Math.max(0, n.x * KEY_LIGHT.x + n.y * KEY_LIGHT.y + n.z * KEY_LIGHT.z);
  const rimDot = Math.max(0, n.x * RIM_LIGHT.x + n.y * RIM_LIGHT.y + n.z * RIM_LIGHT.z);
  const luma = clamp01(0.18 + keyDot * 0.76 + rimDot * 0.22);

  if (palette === "celadon") {
    return {
      fill: shadeHex([36, 78, 69], [58, 122, 108], [164, 206, 194], luma),
      stroke: "#9FC7BC",
    };
  }
  if (palette === "gold") {
    return {
      fill: shadeHex([136, 86, 30], [202, 148, 68], [250, 228, 168], luma),
      stroke: "#9A5B25",
    };
  }
  if (palette === "belly") {
    return {
      fill: shadeHex([180, 145, 98], [228, 202, 158], [250, 240, 218], luma),
      stroke: "#B38446",
    };
  }
  return {
    fill: shadeHex([198, 174, 134], [244, 232, 208], [255, 253, 248], luma),
    stroke: "#B07C41",
  };
}

/**
 * Generates depth-sorted, dynamically shaded 3D triangles/quads for the articulated
 * origami crane, turning smoothly in 3D space with genuine back-wing occlusion.
 */
export function buildCrane3DMesh(params: {
  originX: number;
  originY: number;
  yawRad: number;
  wingDeg: number;
  outerTipLagDeg: number;
  neckDeg: number;
  pitchBobRad: number;
}): {
  faces: ProjectedFace[];
  chestAnchor: { x: number; y: number; cosFacing: number };
  shoulderLeft: { x: number; y: number };
  shoulderRight: { x: number; y: number };
  headEyeAnchor: { x: number; y: number };
} {
  const { originX, originY, yawRad, wingDeg, outerTipLagDeg, neckDeg, pitchBobRad } = params;
  const innerFlapRad = (wingDeg * Math.PI) / 180;
  const neckRad = (neckDeg * Math.PI) / 180;

  const transformCranePt = (p: Vec3): Vec3 => {
    const pitched = rotZ(p, pitchBobRad);
    return rotY(pitched, yawRad);
  };

  // Sculptural torso cage (symmetric left z>0, right z<0)
  const noseBase: Vec3 = { x: 30, y: 5, z: 0 };
  const saddleTop: Vec3 = { x: 2, y: 18, z: 0 };
  const tailBase: Vec3 = { x: -32, y: 4, z: 0 };
  const chestFront: Vec3 = { x: 24, y: -12, z: 0 };
  const keelBot: Vec3 = { x: -6, y: -17, z: 0 };
  const ridgeL: Vec3 = { x: 4, y: 11, z: 16 };
  const ridgeR: Vec3 = { x: 4, y: 11, z: -16 };
  const flankL: Vec3 = { x: -12, y: -4, z: 12 };
  const flankR: Vec3 = { x: -12, y: -4, z: -12 };

  // Neck + sculpted head + origami beak pivoted at neck base (x:24, y:6, z:0)
  const pivotNeck = (p: Vec3): Vec3 => {
    const r = rotZ(p, -neckRad);
    return { x: r.x + 24, y: r.y + 4, z: r.z };
  };
  const nkBackL = pivotNeck({ x: -5, y: 2, z: 4.5 });
  const nkBackR = pivotNeck({ x: -5, y: 2, z: -4.5 });
  const nkFrontL = pivotNeck({ x: 8, y: 0, z: 4.5 });
  const nkFrontR = pivotNeck({ x: 8, y: 0, z: -4.5 });
  const nkMidB = pivotNeck({ x: 9, y: 44, z: 4 });
  const nkMidBR = pivotNeck({ x: 9, y: 44, z: -4 });
  const nkMidF = pivotNeck({ x: 19, y: 40, z: 3.5 });
  const nkMidFR = pivotNeck({ x: 19, y: 40, z: -3.5 });
  const crownPeak = pivotNeck({ x: 22, y: 60, z: 0 });
  const headBack = pivotNeck({ x: 8, y: 50, z: 0 });
  const beakTip = pivotNeck({ x: 46, y: 52, z: 0 });
  const throat = pivotNeck({ x: 24, y: 45, z: 0 });
  const headCheekL = pivotNeck({ x: 23, y: 52, z: 3.5 });
  const headCheekR = pivotNeck({ x: 23, y: 52, z: -3.5 });

  // Articulated 2-joint origami wing builder (side = +1 near/left +Z, -1 far/right -Z)
  const buildWing = (side: 1 | -1, prefix: string): { facets: RawFacet[]; shoulderWorld: Vec3 } => {
    const rootPivot: Vec3 = { x: 4, y: 10, z: side * 11 };
    const rotateWing = (p: Vec3, flap: number): Vec3 => {
      // Negative side sign lifts wing upward (+Y) cleanly when wingDeg > 0
      const rx = rotX(p, -side * flap);
      return { x: rx.x + rootPivot.x, y: rx.y + rootPivot.y, z: rx.z + rootPivot.z };
    };
    const leadMidLocal: Vec3 = { x: 14, y: 2, z: side * 64 };
    const trailMidLocal: Vec3 = { x: -24, y: -1, z: side * 56 };
    const rootFront: Vec3 = { x: 22, y: -1, z: side * 10 };
    const rootBack: Vec3 = { x: -20, y: 0, z: side * 10 };

    const leadMidW = rotateWing(leadMidLocal, innerFlapRad);
    const trailMidW = rotateWing(trailMidLocal, innerFlapRad);

    // Outer wingtip extends wide outward with gentle phase feathering (world-blended gull camber)
    const tipLeadRel: Vec3 = { x: -2, y: 2, z: side * 56 };
    const tipPointRel: Vec3 = { x: -26, y: 1, z: side * 64 };
    const tipTrailRel: Vec3 = { x: -28, y: -2, z: side * 34 };
    const outerAbsRad = innerFlapRad * 0.55 + (outerTipLagDeg * Math.PI) / 180;
    const rotOuter = (p: Vec3): Vec3 => {
      const rx = rotX(p, -side * outerAbsRad);
      const midCenter = {
        x: (leadMidW.x + trailMidW.x) * 0.5,
        y: (leadMidW.y + trailMidW.y) * 0.5,
        z: (leadMidW.z + trailMidW.z) * 0.5,
      };
      return { x: rx.x + midCenter.x, y: rx.y + midCenter.y, z: rx.z + midCenter.z };
    };
    const tipLeadW = rotOuter(tipLeadRel);
    const tipPointW = rotOuter(tipPointRel);
    const tipTrailW = rotOuter(tipTrailRel);

    return {
      shoulderWorld: transformCranePt({
        x: (rootPivot.x + leadMidW.x) * 0.5,
        y: (rootPivot.y + leadMidW.y) * 0.5 - 3,
        z: (rootPivot.z + leadMidW.z) * 0.5,
      }),
      facets: [
        { key: `${prefix}-in-lead`, verts: [rootFront, side > 0 ? ridgeL : ridgeR, leadMidW], palette: "ivory" },
        { key: `${prefix}-in-mid`, verts: [side > 0 ? ridgeL : ridgeR, leadMidW, trailMidW], palette: "ivory" },
        { key: `${prefix}-in-back`, verts: [side > 0 ? ridgeL : ridgeR, trailMidW, rootBack], palette: "gold" },
        { key: `${prefix}-out-lead`, verts: [leadMidW, tipLeadW, tipPointW], palette: "ivory" },
        { key: `${prefix}-out-trail`, verts: [leadMidW, tipPointW, trailMidW], palette: "ivory" },
        { key: `${prefix}-out-pleat`, verts: [trailMidW, tipPointW, tipTrailW], palette: "gold" },
      ],
    };
  };

  // Sculpted origami tail fan (uplifted prism)
  const tailApex: Vec3 = { x: -74, y: 50, z: 0 };
  const tailMidL: Vec3 = { x: -56, y: 24, z: 8 };
  const tailMidR: Vec3 = { x: -56, y: 24, z: -8 };
  const tailInner: Vec3 = { x: -58, y: 42, z: 0 };

  const leftWing = buildWing(1, "wL");
  const rightWing = buildWing(-1, "wR");

  const rawFacets: RawFacet[] = [
    // Torso dorsal & chest facets
    { key: "t-dors-L", verts: [noseBase, saddleTop, ridgeL], palette: "ivory" },
    { key: "t-dors-R", verts: [noseBase, saddleTop, ridgeR], palette: "ivory" },
    { key: "t-chest-L", verts: [noseBase, ridgeL, chestFront], palette: "ivory" },
    { key: "t-chest-R", verts: [noseBase, ridgeR, chestFront], palette: "ivory" },
    { key: "t-belly-L", verts: [chestFront, ridgeL, keelBot], palette: "belly" },
    { key: "t-belly-R", verts: [chestFront, ridgeR, keelBot], palette: "belly" },
    { key: "t-flank-L", verts: [saddleTop, tailBase, flankL, ridgeL], palette: "ivory" },
    { key: "t-flank-R", verts: [saddleTop, tailBase, flankR, ridgeR], palette: "ivory" },
    { key: "t-keel-L", verts: [ridgeL, flankL, tailBase, keelBot], palette: "belly" },
    { key: "t-keel-R", verts: [ridgeR, flankR, tailBase, keelBot], palette: "belly" },

    // Tail plumage fan
    { key: "tail-L", verts: [tailBase, flankL, tailMidL, tailApex], palette: "ivory" },
    { key: "tail-R", verts: [tailBase, flankR, tailMidR, tailApex], palette: "ivory" },
    { key: "tail-pleat-L", verts: [tailBase, tailInner, tailMidL], palette: "celadon" },
    { key: "tail-pleat-R", verts: [tailBase, tailInner, tailMidR], palette: "celadon" },

    // Sculpted neck prism + head + beak
    { key: "nk-side-L", verts: [nkBackL, nkFrontL, nkMidF, nkMidB], palette: "ivory" },
    { key: "nk-side-R", verts: [nkBackR, nkFrontR, nkMidFR, nkMidBR], palette: "ivory" },
    { key: "nk-front", verts: [nkFrontL, nkFrontR, nkMidFR, nkMidF], palette: "belly" },
    { key: "hd-L", verts: [nkMidB, headBack, crownPeak, throat, nkMidF], palette: "ivory" },
    { key: "hd-R", verts: [nkMidBR, headBack, crownPeak, throat, nkMidFR], palette: "ivory" },
    { key: "beak-L", verts: [crownPeak, headCheekL, beakTip, throat], palette: "gold" },
    { key: "beak-R", verts: [crownPeak, headCheekR, beakTip, throat], palette: "gold" },

    ...leftWing.facets,
    ...rightWing.facets,
  ];

  const faces: ProjectedFace[] = rawFacets.map((f) => {
    const tVerts = f.verts.map(transformCranePt);
    const n = normalize(cross(sub(tVerts[1], tVerts[0]), sub(tVerts[2], tVerts[0])));
    const { fill, stroke } = shadeFacet(f.palette, n);
    const proj = tVerts.map((v) => projectScene3D(v, originX, originY));
    const avgDepth = proj.reduce((acc, p) => acc + p.zCam, 0) / proj.length;
    return {
      key: f.key,
      points: proj.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "),
      fill,
      stroke,
      strokeWidth: f.strokeWidth ?? 1.25,
      fillOpacity: f.fillOpacity,
      depth: avgDepth,
      normalsZ: n.z,
    };
  });

  // Painter's algorithm sort: back-to-front depth
  faces.sort((a, b) => a.depth - b.depth);

  const chestWorld = transformCranePt({ x: 8, y: -4, z: 12.5 });
  const chestProj = projectScene3D(chestWorld, originX, originY);
  const shLProj = projectScene3D(leftWing.shoulderWorld, originX, originY);
  const shRProj = projectScene3D(rightWing.shoulderWorld, originX, originY);
  const eyeProj = projectScene3D(transformCranePt(headCheekL), originX, originY);

  return {
    faces,
    chestAnchor: {
      x: chestProj.x,
      y: chestProj.y,
      cosFacing: Math.cos(yawRad),
    },
    shoulderLeft: { x: shLProj.x, y: shLProj.y },
    shoulderRight: { x: shRProj.x, y: shRProj.y },
    headEyeAnchor: { x: eyeProj.x, y: eyeProj.y },
  };
}
