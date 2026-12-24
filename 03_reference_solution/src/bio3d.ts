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

/**
 * Computes a depth-sorted 3D helical polypeptide chain emerging smoothly out of the
 * 60S cutaway exit tunnel, swelling gently during elongation and drifting upward on release.
 */
export function buildPolypeptide3D(params: {
  timeSec: number;
  codons: { code: string; aa: string | null; color: string }[];
  anchorX: number;
  anchorY: number;
  releaseLiftPx: number;
}): {
  nodesSorted: PeptideNode3D[];
  bonds: { key: string; x1: number; y1: number; x2: number; y2: number; width: number; opacity: number }[];
} {
  const { timeSec, codons, anchorX, anchorY, releaseLiftPx } = params;
  // Synthesis timing aligned cleanly: 0 at 0.0s, 1 at 1.46s, 4 at 4.00s, 6 at 5.00s, 8 by 6.60s
  const spawnTimes = [0.35, 1.85, 2.75, 3.65, 4.35, 4.82, 5.55, 6.1];
  const rawNodes: PeptideNode3D[] = [];

  for (let i = 0; i < Math.min(8, codons.length); i += 1) {
    const spawn = spawnTimes[i] ?? 6.1;
    if (timeSec < spawn) continue;
    const grow = Math.max(0.28, smoothstep(spawn, spawn + 0.35, timeSec));

    // Older residues push further up the curved 3D exit tunnel and coil into a sunny 3D alpha helix!
    const activeAge = Math.max(0, timeSec - spawn);
    const arcStep = Math.min(7.5, activeAge * 1.15) + i * 0.14;
    const tunnelClimb = Math.min(168, i * 19 + smoothstep(spawn, 6.6, timeSec) * 20);
    const twistAngle = i * 0.92 + timeSec * 0.55;
    const radialSpread = 8 + smoothstep(2.0, 6.8, timeSec) * (i * 2.2);

    const p: Vec3 = {
      x: Math.sin(twistAngle) * radialSpread + (arcStep > 2 ? (i - 1.5) * 3.5 : 0),
      y: -tunnelClimb - releaseLiftPx * (1 + i * 0.08),
      z: Math.cos(twistAngle) * radialSpread,
    };
    const fov = 560;
    const perspective = fov / Math.max(200, fov - p.z);
    const sx = anchorX + p.x * perspective;
    const sy = anchorY + p.y * perspective;
    const radius = (9.6 + (i === 0 ? 1.0 : 0)) * perspective * (0.35 + 0.65 * grow);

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

  const bonds: { key: string; x1: number; y1: number; x2: number; y2: number; width: number; opacity: number }[] = [];
  for (let i = 0; i < rawNodes.length - 1; i += 1) {
    const a = rawNodes[i];
    const b = rawNodes[i + 1];
    bonds.push({
      key: `bond-${i}`,
      x1: a.sx,
      y1: a.sy,
      x2: b.sx,
      y2: b.sy,
      width: 4.8 * Math.min(a.bondScale, b.bondScale),
      opacity: 0.85 * Math.min(a.bondScale, b.bondScale),
    });
  }

  const nodesSorted = [...rawNodes].sort((a, b) => a.zCam - b.zCam);
  return { nodesSorted, bonds };
}
