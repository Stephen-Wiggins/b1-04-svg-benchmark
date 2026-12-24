import { useEffect, useMemo, useRef, useState } from "react";
import tokens from "./tokens.json";
import scoreData from "./music_score.json";
import { buildCrane3DMesh, smoothBlend, smoothstep } from "./mech3d";

type HotspotId = "escapement" | "gears" | "musicbox" | "crane";

interface NoteEvent {
  id: number;
  beatSec: number;
  tineIndex: number;
  note: string;
  freqHz: number;
  motif: string;
}

const COMB_TINES = scoreData.combTines as { index: number; note: string; freqHz: number }[];
const NOTES = scoreData.notes as NoteEvent[];
const GEAR_SPEC = scoreData.gearTrain;
const STAGE_DETAILS = scoreData.stageDetails as Record<
  string,
  { story: string; mech: { barrel: string; gear: string; crane: string } }
>;
const HOTSPOT_INFO = scoreData.hotspots as Record<
  HotspotId,
  {
    title: string;
    titleEn: string;
    role: string;
    color: string;
    bgTint: string;
    defaultStageId: string;
    defaultTimeSec: number;
  }
>;

const DURATION = tokens.timeline.durationSec;

/** Builds a precision machined gear with involute-tapered teeth and pierced spoke cutouts. */
function buildGearPath(outerR: number, rootR: number, hubR: number, teeth: number, spokes: number): string {
  const step = (Math.PI * 2) / teeth;
  const parts: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    const a1 = a0 + step * 0.2;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.8;
    const pts = [
      [rootR * Math.cos(a0), rootR * Math.sin(a0)],
      [rootR * Math.cos(a1), rootR * Math.sin(a1)],
      [outerR * Math.cos(a2), outerR * Math.sin(a2)],
      [outerR * Math.cos(a3), outerR * Math.sin(a3)],
      [rootR * Math.cos(a4), rootR * Math.sin(a4)],
    ];
    pts.forEach(([x, y], idx) => {
      parts.push(`${i === 0 && idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
    });
  }
  parts.push("Z");

  const rimInner = rootR * 0.74;
  if (spokes > 0 && rimInner > hubR + 4.5) {
    const sStep = (Math.PI * 2) / spokes;
    const pad = 0.22;
    for (let s = 0; s < spokes; s += 1) {
      const sa = s * sStep + pad;
      const sb = (s + 1) * sStep - pad;
      const x1 = (rimInner * Math.cos(sa)).toFixed(1);
      const y1 = (rimInner * Math.sin(sa)).toFixed(1);
      const x2 = (rimInner * Math.cos(sb)).toFixed(1);
      const y2 = (rimInner * Math.sin(sb)).toFixed(1);
      const x3 = (hubR * Math.cos(sb)).toFixed(1);
      const y3 = (hubR * Math.sin(sb)).toFixed(1);
      const x4 = (hubR * Math.cos(sa)).toFixed(1);
      const y4 = (hubR * Math.sin(sa)).toFixed(1);
      parts.push(`M ${x1} ${y1} A ${rimInner.toFixed(1)} ${rimInner.toFixed(1)} 0 0 1 ${x2} ${y2} L ${x3} ${y3} A ${hubR.toFixed(1)} ${hubR.toFixed(1)} 0 0 0 ${x4} ${y4} Z`);
    }
  }
  return parts.join(" ");
}

/** Builds a hooked 15-tooth Swiss club-foot escapement wheel. */
function buildEscapeWheelPath(outerR: number, rootR: number, teeth: number): string {
  const step = (Math.PI * 2) / teeth;
  const parts: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    const aTip = a0 + step * 0.42;
    const aBack = a0 + step * 0.26;
    const x0 = (rootR * Math.cos(a0)).toFixed(1);
    const y0 = (rootR * Math.sin(a0)).toFixed(1);
    const x1 = (outerR * Math.cos(aTip)).toFixed(1);
    const y1 = (outerR * Math.sin(aTip)).toFixed(1);
    const x2 = ((rootR + 2.5) * Math.cos(aBack + step * 0.35)).toFixed(1);
    const y2 = ((rootR + 2.5) * Math.sin(aBack + step * 0.35)).toFixed(1);
    parts.push(`${i === 0 ? "M" : "L"} ${x0} ${y0} L ${x1} ${y1} L ${x2} ${y2}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

/** Builds a smooth Archimedean spiral for clockwork mainspring & hairspring rendering. */
function buildSpiralPath(cx: number, cy: number, rStart: number, rEnd: number, turns: number, phaseRad: number): string {
  const steps = Math.max(48, Math.round(turns * 28));
  const cmds: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    const theta = phaseRad + u * turns * Math.PI * 2;
    const r = rStart + (rEnd - rStart) * u;
    const x = (cx + r * Math.cos(theta)).toFixed(1);
    const y = (cy + r * Math.sin(theta)).toFixed(1);
    cmds.push(`${i === 0 ? "M" : "L"} ${x} ${y}`);
  }
  return cmds.join(" ");
}

function ChamferScrew({ x, y, r = 3.1, slotDeg = 35 }: { x: number; y: number; r?: number; slotDeg?: number }) {
  const rad = (slotDeg * Math.PI) / 180;
  const dx = Math.cos(rad) * (r * 0.72);
  const dy = Math.sin(rad) * (r * 0.72);
  return (
    <g>
      <circle cx={x + 0.7} cy={y + 1.0} r={r + 0.7} fill="#090D16" opacity="0.6" />
      <circle cx={x} cy={y} r={r} fill="url(#bluedSteelGrad)" stroke="#93C5FD" strokeWidth="0.6" />
      <line x1={x - dx} y1={y - dy} x2={x + dx} y2={y + dy} stroke="#081221" strokeWidth="1.1" strokeLinecap="round" />
    </g>
  );
}

function RubyChaton({ x, y, r = 4.6 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={x + 0.8} cy={y + 1.1} r={r + 2.0} fill="#0A0604" opacity="0.45" />
      <circle cx={x} cy={y} r={r + 1.8} fill="url(#brassMetalGrad)" stroke="#78350F" strokeWidth="0.6" />
      <circle cx={x} cy={y} r={r} fill="url(#rubyGemGrad)" stroke="#FECDD3" strokeWidth="0.5" />
      <circle cx={x - r * 0.34} cy={y - r * 0.34} r={Math.max(1, r * 0.28)} fill="#FFFFFF" opacity="0.88" />
    </g>
  );
}

/** True 3/4 oblique-extruded 3D gear preserving exact data-gear=".." rotate(angle) on the top beveled plate. */
function Gear3D({
  cx,
  cy,
  angle,
  path,
  topFill,
  depthFill,
  hubR,
  rubyR,
  tag,
  showScrew = false,
}: {
  cx: number;
  cy: number;
  angle: number;
  path: string;
  topFill: string;
  depthFill: string;
  hubR: number;
  rubyR: number;
  tag: string;
  showScrew?: boolean;
}) {
  return (
    <g transform={`translate(${cx}, ${cy}) scale(1, 0.86) skewX(-6)`}>
      {/* Contact shadow cast behind onto movement backplate */}
      <g transform={`translate(7.5, 9) rotate(${angle})`} opacity="0.48">
        <path d={path} fill="#070403" fillRule="evenodd" />
      </g>
      {/* Multi-slice 3D extruded brass/steel wall thickness */}
      {[5.2, 3.8, 2.5, 1.2].map((off, idx) => (
        <g key={off} transform={`translate(${off}, ${off * 1.15}) rotate(${angle})`}>
          <path d={path} fill={depthFill} fillRule="evenodd" opacity={0.96 - idx * 0.06} />
        </g>
      ))}
      {/* Raised front machined bevel face (keeps exact rotate(${angle}) for kinematic verification) */}
      <g data-gear={tag} transform={`rotate(${angle})`} filter="url(#partShadow)">
        <path d={path} fill={topFill} fillRule="evenodd" stroke="#FEF3C7" strokeOpacity="0.72" strokeWidth="0.75" />
        <circle cx="0" cy="0" r={hubR + 1.4} fill={depthFill} opacity="0.55" />
        <circle cx="-0.6" cy="-0.8" r={hubR} fill="url(#steelBevelGrad)" stroke="#CBD5E1" strokeWidth="0.6" />
        {showScrew && <circle cx={hubR * 1.9} cy="0" r="2.7" fill="#3B82F6" stroke="#DBEAFE" strokeWidth="0.5" />}
      </g>
      <RubyChaton x={-0.6} y={-0.8} r={rubyR} />
    </g>
  );
}

interface ActiveAudioVoice {
  master: GainNode;
  oscs: OscillatorNode[];
  stopped: boolean;
  timerId: number | null;
}

function playMusicBoxChime(
  ctx: AudioContext,
  freqHz: number,
  registry: Set<ActiveAudioVoice>,
) {
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, now);
  master.gain.exponentialRampToValueAtTime(0.11, now + 0.012);
  master.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);
  master.connect(ctx.destination);

  const oscs: OscillatorNode[] = [];
  [
    { mult: 1, type: "sine" as OscillatorType, gain: 0.74, decaySec: 0.65 },
    { mult: 2.0, type: "triangle" as OscillatorType, gain: 0.22, decaySec: 0.42 },
    { mult: 3.01, type: "triangle" as OscillatorType, gain: 0.1, decaySec: 0.28 },
    { mult: 4.02, type: "triangle" as OscillatorType, gain: 0.08, decaySec: 0.09 },
  ].forEach(({ mult, type, gain, decaySec }) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqHz * mult, now);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + decaySec);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    oscs.push(osc);
  });

  const voice: ActiveAudioVoice = { master, oscs, stopped: false, timerId: null };
  registry.add(voice);
  voice.timerId = window.setTimeout(() => {
    if (!voice.stopped) {
      voice.stopped = true;
      try {
        master.disconnect();
      } catch {
        // ignore disconnected
      }
      const stopNow = ctx.currentTime;
      oscs.forEach((osc) => {
        try {
          osc.stop(stopNow);
        } catch {
          // ignore stopped
        }
      });
    }
    registry.delete(voice);
  }, 700);
}

function HotspotMiniDiagram({ hotspot, gearAngle, wingDeg }: { hotspot: HotspotId; gearAngle: number; wingDeg: number }) {
  if (hotspot === "escapement") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="4" fill="#231914" stroke="#B89867" strokeWidth="1" />
        <g transform="translate(30, 30) scale(1, 0.86) skewX(-6)">
          <circle cx="2" cy="2" r="19" fill="#0B0705" />
          <circle cx="0" cy="0" r="19" fill="#17110D" stroke="#A8441F" strokeWidth="2" />
          <path d={buildSpiralPath(0, 0, 4, 15, 2.8, gearAngle * 0.03)} fill="none" stroke="#DFB982" strokeWidth="2" strokeLinecap="round" />
          <circle cx="0" cy="0" r="3.4" fill="#BE123C" stroke="#F3E2BA" strokeWidth="0.9" />
        </g>
      </svg>
    );
  }
  if (hotspot === "gears") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="4" fill="#231914" stroke="#B89867" strokeWidth="1" />
        <g transform={`translate(22, 34) scale(1, 0.85) skewX(-6) rotate(${gearAngle})`}>
          <path d={buildGearPath(16, 12.5, 5, 14, 4)} fill="#C89B54" fillRule="evenodd" stroke="#F3E2BA" strokeWidth="0.7" />
        </g>
        <g transform={`translate(43, 21) scale(1, 0.85) skewX(-6) rotate(${-gearAngle * 1.75 + 14})`}>
          <path d={buildGearPath(11, 8, 3, 8, 3)} fill="#B8C0CC" fillRule="evenodd" stroke="#E2E8F0" strokeWidth="0.7" />
        </g>
      </svg>
    );
  }
  if (hotspot === "musicbox") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="4" fill="#231914" stroke="#B89867" strokeWidth="1" />
        <rect x="8" y="10" width="44" height="16" rx="4" fill="#B47B2C" stroke="#F3E2BA" strokeWidth="1.2" />
        {[14, 21, 28, 35, 42, 47].map((x, idx) => (
          <line key={x} x1={x} y1={27} x2={idx === 2 ? x + 2.5 : x} y2={50 - idx * 2} stroke={idx === 2 ? "#F3E2BA" : "#CBD5E1"} strokeWidth="2.2" strokeLinecap="round" />
        ))}
      </svg>
    );
  }
  return (
    <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
      <rect width="60" height="60" rx="4" fill="#231914" stroke="#B89867" strokeWidth="1" />
      <g transform={`translate(30, 36) rotate(${-wingDeg * 0.45})`}>
        <polygon points="-20,-6 -4,-20 2,-2 -12,4" fill="#FAF6EE" stroke="#C89B54" strokeWidth="1.2" />
      </g>
      <polygon points="12,38 30,28 44,36 28,44" fill="#EFE0BE" stroke="#9A5B25" strokeWidth="1.2" />
      <polygon points="36,31 48,14 53,18 42,35" fill="#FAF6EE" stroke="#C89B54" strokeWidth="1.1" />
    </svg>
  );
}

export function App() {
  const [timeSec, setTimeSec] = useState<number>(4.0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>("musicbox");
  const [hoveredHotspot, setHoveredHotspot] = useState<HotspotId | null>(null);
  const [syncHotspotStage, setSyncHotspotStage] = useState<boolean>(true);
  const [spotlightMode, setSpotlightMode] = useState<boolean>(false);
  const [showAcoustic, setShowAcoustic] = useState<boolean>(false);
  const [showTorque, setShowTorque] = useState<boolean>(false);
  const [showRuler, setShowRuler] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [jumpEpoch, setJumpEpoch] = useState<number>(0);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    try {
      return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    } catch {
      return false;
    }
  });
  const [exportStatus, setExportStatus] = useState<string>("");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const timeRef = useRef<number>(4.0);
  const playingRef = useRef<boolean>(false);
  playingRef.current = playing;
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const pausedByVisibilityRef = useRef<boolean>(false);
  const audioEnabledRef = useRef<boolean>(true);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeAudioVoicesRef = useRef<Set<ActiveAudioVoice>>(new Set());

  const stopActiveAudioVoices = () => {
    const ctx = audioCtxRef.current;
    const now = ctx ? ctx.currentTime : 0;
    activeAudioVoicesRef.current.forEach((voice) => {
      if (voice.timerId !== null) {
        window.clearTimeout(voice.timerId);
        voice.timerId = null;
      }
      if (!voice.stopped) {
        voice.stopped = true;
        try {
          if (ctx) {
            voice.master.gain.cancelScheduledValues(now);
            voice.master.gain.setValueAtTime(0.0001, now);
          }
          voice.master.disconnect();
        } catch {
          // ignore already disconnected nodes
        }
        voice.oscs.forEach((osc) => {
          try {
            osc.stop(now);
          } catch {
            // ignore already stopped oscillators
          }
        });
      }
    });
    activeAudioVoicesRef.current.clear();
  };

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);

  useEffect(() => {
    return () => {
      stopActiveAudioVoices();
    };
  }, []);

  const ensureAudioContext = (): AudioContext | null => {
    try {
      if (!audioCtxRef.current) {
        const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) audioCtxRef.current = new AudioCtor();
      }
      if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
        void audioCtxRef.current.resume();
      }
      return audioCtxRef.current;
    } catch {
      return null;
    }
  };

  // Option C: Automatically pause & mute audio when switching away from the tab; resume cleanly upon return.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (playingRef.current) {
          pausedByVisibilityRef.current = true;
          stopActiveAudioVoices();
          setPlaying(false);
        }
      } else if (pausedByVisibilityRef.current) {
        pausedByVisibilityRef.current = false;
        if (!reducedMotionRef.current) {
          if (audioEnabledRef.current) {
            ensureAudioContext();
          }
          setPlaying(true);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  // Option A: Switching via in-page stage bookmark, hotspot, reset, or scrubber stops old playback & pauses at target frame.
  const jumpToTime = (nextSec: number, nextPlaying = false) => {
    pausedByVisibilityRef.current = false;
    stopActiveAudioVoices();
    const clamped = Math.max(0, Math.min(DURATION, nextSec));
    timeRef.current = clamped;
    setTimeSec(clamped);
    setJumpEpoch((e) => e + 1);
    setPlaying(nextPlaying);
    if (audioEnabledRef.current && nextPlaying) {
      ensureAudioContext();
    }
  };

  useEffect(() => {
    if (!playing || reducedMotion) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.max(0, ((now - last) / 1000) * speed);
      last = now;
      const prev = timeRef.current;
      const raw = prev + dt;
      const next = raw < DURATION ? raw : raw % DURATION;
      timeRef.current = next;
      setTimeSec(next);
      if (audioEnabledRef.current && dt > 0) {
        const crossed = NOTES.filter((n) =>
          raw < DURATION
            ? n.beatSec > prev && n.beatSec <= next
            : n.beatSec > prev || n.beatSec <= next,
        );
        if (crossed.length > 0) {
          const ctx = ensureAudioContext();
          if (ctx) {
            crossed.forEach((n) => playMusicBoxChime(ctx, n.freqHz, activeAudioVoicesRef.current));
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, reducedMotion, jumpEpoch]);

  const progress = Math.min(1, Math.max(0, timeSec / DURATION));
  const currentStage = useMemo(() => {
    const stages = tokens.timeline.stages;
    return (
      stages.find((st, idx) =>
        idx < stages.length - 1
          ? timeSec >= st.startSec && timeSec < st.endSec
          : timeSec >= st.startSec && timeSec <= st.endSec,
      ) ?? stages[stages.length - 1]
    );
  }, [timeSec]);

  const stageMeta = STAGE_DETAILS[currentStage.id] ?? STAGE_DETAILS.WindUp;
  const visibleLayersCount = [showAcoustic, showTorque, showRuler].filter(Boolean).length;

  const activePluckedNotes = useMemo(
    () => NOTES.filter((n) => timeSec >= n.beatSec && timeSec - n.beatSec <= 0.45),
    [timeSec],
  );
  const playedNotesCount = useMemo(() => NOTES.filter((n) => timeSec >= n.beatSec).length, [timeSec]);
  const latestNote = useMemo(() => {
    const passed = NOTES.filter((n) => timeSec >= n.beatSec);
    return passed.length > 0 ? passed[passed.length - 1] : NOTES[0];
  }, [timeSec]);
  const upcomingNote = useMemo(() => NOTES.find((n) => n.beatSec > timeSec) ?? null, [timeSec]);

  // C1-smooth physics-coupled horological kinematics (zero stage boundary jumps)
  const windUpFactor = smoothstep(0.0, 1.4, timeSec);
  const unwindProgress = timeSec <= 1.4 ? 0 : Math.min(1, (timeSec - 1.4) / 6.6);
  const mainspringTurns = timeSec <= 1.4 ? 1.9 + windUpFactor * 2.0 : 3.9 - unwindProgress * 2.1;

  // True 3D axial winding key rotation (rotates smoothly around shaft X axis during windup)
  const windingKeyRad = windUpFactor * Math.PI * 3.0;
  const windingKeyScaleY = Math.cos(windingKeyRad);
  const windingKeyShade = Math.abs(Math.sin(windingKeyRad));

  const pawlAngle = -6 + smoothstep(0.0, 0.25, timeSec) * (1 - smoothstep(1.25, 1.55, timeSec)) * (4 + Math.abs(Math.sin(timeSec * Math.PI * 7.5)) * 10);
  const balanceEnv = smoothstep(0.9, 1.45, timeSec) * (1 - 0.8 * smoothstep(7.55, 8.0, timeSec));
  const balanceOscillationDeg = Math.sin(timeSec * Math.PI * 7) * 34 * balanceEnv;
  const palletForkDeg = -5 + (Math.sin(timeSec * Math.PI * 7) * 11 + 5) * balanceEnv;
  const escapeWheelDeg = unwindProgress * 420;

  // Strictly proportional involute gear ratios: 48T : 16T (-3x) : 32T (+1.5x)
  const gear48Angle = unwindProgress * 240;
  const gear16Angle = -(gear48Angle * (GEAR_SPEC.driverTeeth / GEAR_SPEC.idlerTeeth)) + 11.25;
  const gear32Angle = gear48Angle * (GEAR_SPEC.driverTeeth / GEAR_SPEC.cylinderGearTeeth);

  const hoverEnv = smoothstep(2.6, 3.25, timeSec) * (1 - smoothstep(6.55, 7.1, timeSec));
  const pedestalLift =
    smoothBlend(
      [
        { t: 0.0, v: 0 },
        { t: 1.4, v: 4 },
        { t: 3.0, v: 24 },
        { t: 5.2, v: 28 },
        { t: 6.8, v: 26 },
        { t: 8.0, v: 2 },
      ],
      timeSec,
    ) +
    Math.sin((timeSec - 2.6) * Math.PI * 1.8) * 2.4 * hoverEnv;

  const wingBeatEnv = smoothstep(2.2, 3.2, timeSec) * (1 - smoothstep(6.45, 7.15, timeSec));
  const craneWingDeg =
    smoothBlend(
      [
        { t: 0.0, v: -14 },
        { t: 1.4, v: -8 },
        { t: 2.3, v: 5 },
        { t: 3.0, v: 13 },
        { t: 5.2, v: 22 },
        { t: 6.0, v: 27 },
        { t: 6.8, v: 16 },
        { t: 8.0, v: -14 },
      ],
      timeSec,
    ) +
    (Math.sin(timeSec * Math.PI * 2.2) * 8 + Math.cos(timeSec * Math.PI * 4.4) * 2) * wingBeatEnv;

  const outerTipLagDeg = -6 - Math.cos(timeSec * Math.PI * 2.2) * 10 * wingBeatEnv;

  const craneNeckDeg =
    smoothBlend(
      [
        { t: 0.0, v: 13 },
        { t: 1.4, v: 9 },
        { t: 3.0, v: -2 },
        { t: 5.2, v: -10 },
        { t: 6.0, v: -12 },
        { t: 6.8, v: -5 },
        { t: 8.0, v: 11 },
      ],
      timeSec,
    ) +
    Math.sin(timeSec * Math.PI * 1.8) * 3.2 * smoothstep(1.8, 2.7, timeSec) * (1 - smoothstep(6.5, 7.3, timeSec));

  // Stay in scenic 3/4 silhouette sweep so near wing, dorsal spine, neck & tail never stack front-on
  const craneYawRad = smoothBlend(
    [
      { t: 0.0, v: -0.46 },
      { t: 1.4, v: -0.38 },
      { t: 3.0, v: -0.22 },
      { t: 5.2, v: 0.14 },
      { t: 6.0, v: 0.24 },
      { t: 6.8, v: -0.08 },
      { t: 8.0, v: -0.42 },
    ],
    timeSec,
  );
  const pitchBobRad = Math.sin(timeSec * Math.PI * 2.2) * 0.045 * wingBeatEnv;

  const crane3D = useMemo(
    () =>
      buildCrane3DMesh({
        originX: 480,
        originY: 244 - pedestalLift,
        yawRad: craneYawRad,
        wingDeg: craneWingDeg,
        outerTipLagDeg,
        neckDeg: craneNeckDeg,
        pitchBobRad,
      }),
    [pedestalLift, craneYawRad, craneWingDeg, outerTipLagDeg, craneNeckDeg, pitchBobRad],
  );

  const selectHotspot = (hid: HotspotId) => {
    setSelectedHotspot(hid);
    if (syncHotspotStage) {
      const targetSec = HOTSPOT_INFO[hid]?.defaultTimeSec;
      if (typeof targetSec === "number") {
        jumpToTime(targetSec, false);
      }
    }
  };

  const handleTogglePlay = () => {
    pausedByVisibilityRef.current = false;
    const next = !playing;
    if (next && audioEnabledRef.current) {
      ensureAudioContext();
    } else if (!next) {
      stopActiveAudioVoices();
    }
    setPlaying(next);
  };

  const handleToggleReducedMotion = () => {
    pausedByVisibilityRef.current = false;
    setReducedMotion((prev) => {
      const next = !prev;
      if (next) {
        stopActiveAudioVoices();
        setPlaying(false);
      }
      return next;
    });
  };

  const handleToggleAudio = () => {
    setAudioEnabled((prev) => {
      const next = !prev;
      if (next) {
        ensureAudioContext();
      } else {
        stopActiveAudioVoices();
      }
      return next;
    });
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgText = serializer.serializeToString(svgRef.current);
    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `luminabox-frame-${timeSec.toFixed(2)}s.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`已导出纯矢量图纸 .svg（${timeSec.toFixed(2)}s · ${currentStage.id} · ${svgText.length} bytes）`);
  };

  const handleExportSpecJson = () => {
    const payload = {
      lab: "Lumina Box Atelier",
      compositionTitle: scoreData.compositionTitle,
      timeSec: Number(timeSec.toFixed(2)),
      stage: currentStage.id,
      selectedHotspot,
      syncHotspotStage,
      spotlightMode,
      playedNotesCount,
      activeNote: latestNote,
      gearAnglesDeg: {
        gear48T: Number(gear48Angle.toFixed(2)),
        gear16T: Number(gear16Angle.toFixed(2)),
        gear32T: Number(gear32Angle.toFixed(2)),
      },
      craneKinematics: {
        pedestalLiftPx: Number(pedestalLift.toFixed(2)),
        wingSpreadDeg: Number(craneWingDeg.toFixed(2)),
        yawDeg: Number(((craneYawRad * 180) / Math.PI).toFixed(2)),
        neckPitchDeg: Number(craneNeckDeg.toFixed(2)),
      },
      layers: { acoustic: showAcoustic, torque: showTorque, ruler: showRuler },
      reducedMotion,
    };
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `luminabox-spec-${timeSec.toFixed(2)}s.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`已导出关键帧规格 .json（${timeSec.toFixed(2)}s · ${currentStage.id} · ${latestNote.note}）`);
  };

  const info = HOTSPOT_INFO[selectedHotspot];
  const focusClass = (id: HotspotId) =>
    !spotlightMode ? "spotlight-focus" : selectedHotspot === id ? "spotlight-focus" : "spotlight-dim";

  const focusCalloutLabel =
    selectedHotspot === "escapement"
      ? `焦距：发条擒纵 · ${mainspringTurns.toFixed(1)} 圈 · 摆角 ${balanceOscillationDeg.toFixed(0)}°`
      : selectedHotspot === "gears"
        ? `焦距：咬合轮系 · 48T:${gear48Angle.toFixed(0)}° · 16T:${gear16Angle.toFixed(0)}°`
        : selectedHotspot === "musicbox"
          ? `焦距：音筒钢梳 · ♪${latestNote.note} (${Math.round(latestNote.freqHz)}Hz)`
          : `焦距：机械纸鹤 · 抬升 +${pedestalLift.toFixed(0)}px · 翼角 ${craneWingDeg.toFixed(0)}°`;

  const inspectorMetrics: { label: string; value: string }[] =
    selectedHotspot === "escapement"
      ? [
          { label: "发条缠绕", value: `${mainspringTurns.toFixed(2)} 圈` },
          { label: "摆轮摆角", value: `${balanceOscillationDeg.toFixed(1)}°` },
          { label: "棘爪状态", value: currentStage.id === "WindUp" ? "棘齿蓄力中" : "稳压释放" },
        ]
      : selectedHotspot === "gears"
        ? [
            { label: "48T 主动轮", value: `${gear48Angle.toFixed(1)}°` },
            { label: "16T 过桥轮", value: `${gear16Angle.toFixed(1)}°` },
            { label: "传动齿比", value: "3 : 1 反向" },
          ]
        : selectedHotspot === "musicbox"
          ? [
              { label: "当前音符", value: `♪ ${latestNote.note} (${latestNote.freqHz}Hz)` },
              { label: "已奏音符", value: `${playedNotesCount} / ${NOTES.length}` },
              { label: "当前乐思", value: latestNote.motif },
            ]
          : [
              { label: "底座抬升", value: `+${pedestalLift.toFixed(1)} px` },
              { label: "双翼展角", value: `${craneWingDeg.toFixed(1)}°` },
              { label: "3D 转台角", value: `${((craneYawRad * 180) / Math.PI).toFixed(1)}°` },
            ];

  const gear48Path = useMemo(() => buildGearPath(48, 39, 10, 24, 5), []);
  const gear16Path = useMemo(() => buildGearPath(20, 14.5, 5, 8, 3), []);
  const gear32Path = useMemo(() => buildGearPath(35, 27.5, 7, 16, 4), []);
  const escapeWheelPath = useMemo(() => buildEscapeWheelPath(20, 13.5, 15), []);
  const microCraneGearPath = useMemo(() => buildGearPath(9.5, 7.2, 2.8, 12, 4), []);

  // Precompute 3/4 bevel turntable tick coordinates rotating with craneYawRad
  const turntableTicks = useMemo(() => {
    const ticks: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + craneYawRad;
      const c = Math.cos(a);
      const s = Math.sin(a);
      ticks.push({
        x1: 480 + c * 124,
        y1: 311 + s * 14,
        x2: 480 + c * 136,
        y2: 311 + s * 15.6,
      });
    }
    return ticks;
  }, [craneYawRad]);

  return (
    <div data-reduced-motion={reducedMotion ? "true" : "false"} style={{ minHeight: "100vh" }}>
      <header className="header-bar">
        <div className="header-inner">
          <div>
            <h1 className="masthead-title">Lumina Box · 星曜发条八音盒与机械纸鹤剧场</h1>
            <p className="masthead-sub">3/4 轴测立体机芯剖面、乐谱驱动钢梳与三维折纸机械偶展陈</p>
          </div>
          <div className="header-actions">
            <button
              type="button"
              data-testid="audio-toggle-btn"
              className={`btn ${audioEnabled ? "active" : ""}`}
              onClick={handleToggleAudio}
            >
              {audioEnabled ? "铃音合成：开启 ♪" : "铃音合成：静音"}
            </button>
            <button
              type="button"
              data-testid="spotlight-toggle-btn"
              className={`btn ${spotlightMode ? "active" : ""}`}
              onClick={() => setSpotlightMode((v) => !v)}
            >
              {spotlightMode ? "机关聚光：开启" : "机关聚光：关闭"}
            </button>
            <button
              type="button"
              data-testid="reduced-motion-btn"
              className={`btn ${reducedMotion ? "active" : ""}`}
              onClick={handleToggleReducedMotion}
            >
              {reducedMotion ? "减弱动效：已开" : "减弱动效"}
            </button>
            <button type="button" data-testid="export-spec-btn" className="btn" onClick={handleExportSpecJson}>
              导出 .json
            </button>
            <button type="button" data-testid="export-svg-btn" className="btn primary" onClick={handleExportSvg}>
              导出图纸 .svg
            </button>
          </div>
        </div>
      </header>

      <main className="page-wrap">
        <section className="stage-layout">
          <div className="stage-column">
            {/* True 3/4 Isometric-Perspective Museum Vitrine SVG Stage */}
            <div className="svg-stage-card">
              <svg
                ref={svgRef}
                id="main-luminabox-svg"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 960 540"
                data-time-sec={timeSec.toFixed(2)}
                data-stage={currentStage.id}
                data-selected-hotspot={selectedHotspot}
                data-playing={playing ? "true" : "false"}
                data-reduced-motion={reducedMotion ? "true" : "false"}
                style={{ width: "100%", height: "auto", display: "block" }}
              >
                <defs>
                  <radialGradient id="studioNightGrad" cx="50%" cy="34%" r="72%">
                    <stop offset="0%" stopColor="#281F19" />
                    <stop offset="62%" stopColor="#1B1410" />
                    <stop offset="100%" stopColor="#120D0B" />
                  </radialGradient>
                  <linearGradient id="domeGlassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#F5EFE2" stopOpacity="0.16" />
                    <stop offset="45%" stopColor="#1A1410" stopOpacity="0.02" />
                    <stop offset="100%" stopColor="#E6D8BF" stopOpacity="0.12" />
                  </linearGradient>
                  <linearGradient id="walnutDeckGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#855136" />
                    <stop offset="50%" stopColor="#5D3522" />
                    <stop offset="100%" stopColor="#3B1E12" />
                  </linearGradient>
                  <linearGradient id="walnutSideGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#3A2014" />
                    <stop offset="55%" stopColor="#25130B" />
                    <stop offset="100%" stopColor="#150A05" />
                  </linearGradient>
                  <linearGradient id="walnutFrontGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#522C1B" />
                    <stop offset="30%" stopColor="#371C10" />
                    <stop offset="100%" stopColor="#1E0F09" />
                  </linearGradient>
                  <linearGradient id="cavityBayGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#100B08" />
                    <stop offset="38%" stopColor="#1B130E" />
                    <stop offset="100%" stopColor="#0E0907" />
                  </linearGradient>
                  <linearGradient id="brassMetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FEF9C3" />
                    <stop offset="28%" stopColor="#FBBF24" />
                    <stop offset="72%" stopColor="#B45309" />
                    <stop offset="100%" stopColor="#78350F" />
                  </linearGradient>
                  <linearGradient id="brassBarrelWallGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#92400E" />
                    <stop offset="35%" stopColor="#D97706" />
                    <stop offset="70%" stopColor="#78350F" />
                    <stop offset="100%" stopColor="#451A03" />
                  </linearGradient>
                  <linearGradient id="steelBevelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#F8FAFC" />
                    <stop offset="45%" stopColor="#94A3B8" />
                    <stop offset="100%" stopColor="#475569" />
                  </linearGradient>
                  <linearGradient id="bluedSteelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#60A5FA" />
                    <stop offset="50%" stopColor="#1D4ED8" />
                    <stop offset="100%" stopColor="#1E3A8A" />
                  </linearGradient>
                  <radialGradient id="rubyGemGrad" cx="35%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#FDA4AF" />
                    <stop offset="45%" stopColor="#E11D48" />
                    <stop offset="100%" stopColor="#881337" />
                  </radialGradient>
                  <linearGradient id="cylinderDrumGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#78350F" />
                    <stop offset="22%" stopColor="#FCD34D" />
                    <stop offset="44%" stopColor="#FEFCE8" />
                    <stop offset="74%" stopColor="#D97706" />
                    <stop offset="100%" stopColor="#451A03" />
                  </linearGradient>
                  <linearGradient id="copperGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFEDD5" />
                    <stop offset="45%" stopColor="#EA580C" />
                    <stop offset="100%" stopColor="#7C2D12" />
                  </linearGradient>
                  <radialGradient id="bloomAuraGrad" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#F5DEAA" stopOpacity={currentStage.id === "HarmonicBloom" ? "0.42" : "0.15"} />
                    <stop offset="62%" stopColor="#C89B54" stopOpacity={currentStage.id === "HarmonicBloom" ? "0.16" : "0.04"} />
                    <stop offset="100%" stopColor="#1A1410" stopOpacity="0" />
                  </radialGradient>

                  <pattern id="genevaStripes" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
                    <rect width="7" height="14" fill="#231E1B" />
                    <rect x="7" width="7" height="14" fill="#2D2621" />
                  </pattern>
                  <pattern id="perlageGrain" width="12" height="12" patternUnits="userSpaceOnUse">
                    <circle cx="6" cy="6" r="5" fill="none" stroke="#3D2E20" strokeWidth="0.65" opacity="0.48" />
                  </pattern>
                  <filter id="partShadow" x="-18%" y="-18%" width="140%" height="145%">
                    <feDropShadow dx="1.8" dy="3.2" stdDeviation="2.4" floodColor="#000000" floodOpacity="0.6" />
                  </filter>
                </defs>

                {/* Museum Velvet Backdrop & 3/4 Oblique Cast Floor Shadow */}
                <rect x="0" y="0" width="960" height="540" fill="url(#studioNightGrad)" />
                <polygon points="82,520 848,522 924,474 140,476" fill="#000000" opacity="0.56" />

                {/* Subtle Warm Ambient Starlight Points */}
                <g pointerEvents="none" opacity="0.42">
                  {[
                    [96, 94, 1.4], [182, 74, 1.1], [790, 84, 1.4], [860, 148, 1.1], [128, 224, 1.1],
                  ].map(([sx, sy, sr], idx) => (
                    <circle key={idx} cx={sx} cy={sy} r={sr} fill="#F3E2BA" />
                  ))}
                </g>

                {/* Editorial Gallery Header Caption */}
                <g pointerEvents="none">
                  <text
                    data-svg-story-caption="true"
                    x="26"
                    y="29"
                    fill="#FAF3E6"
                    fontFamily="PingFang SC, Noto Serif SC, serif"
                    fontSize="12.8"
                    fontWeight="600"
                  >
                    {stageMeta.story}
                  </text>
                  <line x1="26" y1="39" x2="934" y2="39" stroke="#80694F" strokeOpacity="0.48" strokeWidth="0.8" />
                  <text
                    data-svg-focus-callout="true"
                    x="934"
                    y="29"
                    textAnchor="end"
                    fill="#E8C888"
                    fontFamily="ui-monospace, PingFang SC, monospace"
                    fontSize="11.4"
                    fontWeight="600"
                  >
                    {focusCalloutLabel}
                  </text>
                </g>

                {/* Cutaway Layer 3 (Optional): 3/4 Drafting Pitch Ellipses & Beat Scale */}
                {showRuler && (
                  <g id="layer-ruler" data-svg-layer="ruler" pointerEvents="none">
                    <g transform="translate(344, 436) scale(1, 0.86) skewX(-6)">
                      <circle cx="0" cy="0" r="43.5" fill="none" stroke="#E5C27D" strokeDasharray="4 3" strokeWidth="1.1" opacity="0.7" />
                    </g>
                    <g transform="translate(401, 418) scale(1, 0.86) skewX(-6)">
                      <circle cx="0" cy="0" r="17.2" fill="none" stroke="#E5C27D" strokeDasharray="3 3" strokeWidth="1.1" opacity="0.7" />
                    </g>
                    <g transform="translate(448, 436) scale(1, 0.86) skewX(-6)">
                      <circle cx="0" cy="0" r="31.2" fill="none" stroke="#E5C27D" strokeDasharray="4 3" strokeWidth="1.1" opacity="0.7" />
                    </g>
                    <line x1="74" y1="531" x2="854" y2="531" stroke="#A6957C" strokeWidth="1.2" opacity="0.72" />
                    {NOTES.map((n) => {
                      const bx = 80 + (n.beatSec / DURATION) * 768;
                      const struck = timeSec >= n.beatSec;
                      return (
                        <line key={n.id} x1={bx} y1="525" x2={bx} y2="535" stroke={struck ? "#E5C27D" : "#6E5D49"} strokeWidth={struck ? "2.2" : "1.2"} />
                      );
                    })}
                    <circle cx={80 + progress * 768} cy="531" r="4" fill="#E5C27D" stroke="#FAF6EE" strokeWidth="1.2" />
                    <text x="862" y="535" fill="#E5C27D" fontFamily="monospace" fontSize="9.5" fontWeight="700">
                      {timeSec.toFixed(2)}s
                    </text>
                  </g>
                )}

                {/* Back Half of Arched Crystal Glass Bell Cloche */}
                <g pointerEvents="none">
                  <circle cx="480" cy="196" r="142" fill="url(#bloomAuraGrad)" />
                  <ellipse cx="480" cy="314" rx="208" ry="22" fill="#120E0B" fillOpacity="0.58" stroke="#B89867" strokeWidth="1.4" />
                  <path
                    d="M 272 314 L 272 184 C 272 68, 688 68, 688 184 L 688 314 A 208 22 0 0 1 272 314 Z"
                    fill="url(#domeGlassGrad)"
                    stroke="#E8DCC6"
                    strokeOpacity="0.28"
                    strokeWidth="1.5"
                  />
                  <path d="M 336 324 C 336 164, 398 84, 480 82" fill="none" stroke="#F5EFE2" strokeOpacity="0.14" strokeWidth="1" />
                  <path d="M 624 324 C 624 164, 562 84, 480 82" fill="none" stroke="#F5EFE2" strokeOpacity="0.14" strokeWidth="1" />
                </g>

                {/* True 3/4 Extruded Walnut Music-Box Cabinet (Front Face + Top Deck + Right Side Wall + Recessed Inner Chamber) */}
                <g id="cabinet-shell" data-3d-cabinet="true">
                  {/* Rear perspective right brass bun foot */}
                  <polygon points="872,468 892,468 888,476 876,476" fill="url(#brassBarrelWallGrad)" stroke="#451A03" strokeWidth="0.8" />
                  {/* Front 4 Turned Brass Claw/Bun Feet */}
                  {[92, 232, 696, 822].map((fx) => (
                    <g key={fx}>
                      <polygon points={`${fx - 13},514 ${fx + 13},514 ${fx + 9},524 ${fx - 9},524`} fill="url(#brassMetalGrad)" stroke="#78350F" strokeWidth="0.9" />
                      <polygon points={`${fx + 13},514 ${fx + 20},508 ${fx + 16},518 ${fx + 9},524`} fill="#78350F" />
                    </g>
                  ))}

                  {/* 3/4 Perspective Walnut Top Deck Surface (Depth Vector +60, -48) */}
                  <polygon points="56,344 116,296 904,296 844,344" fill="url(#walnutDeckGrad)" stroke="#B45309" strokeWidth="2.1" />
                  {/* Inlaid Brass & Satinwood Purfling Trim on Top Deck */}
                  <polygon points="78,338 126,302 884,302 836,338" fill="none" stroke="#F59E0B" strokeOpacity="0.58" strokeWidth="1.4" />
                  {/* 3/4 Perspective Right Side Walnut Wall Panel */}
                  <polygon points="844,344 904,296 904,466 844,514" fill="url(#walnutSideGrad)" stroke="#92400E" strokeWidth="1.9" />
                  <polygon points="854,352 894,319 894,458 854,491" fill="none" stroke="#B45309" strokeOpacity="0.45" strokeWidth="1.2" />

                  {/* 3D Elliptical Brass & Velvet Turntable Platform Seated into Walnut Top Deck */}
                  <ellipse cx="480" cy="316" rx="146" ry="20" fill="#140B07" opacity="0.6" />
                  <path d="M 338,313 L 338,320 A 142 18 0 0 0 622,320 L 622,313 Z" fill="url(#brassBarrelWallGrad)" stroke="#78350F" strokeWidth="0.9" />
                  <ellipse cx="480" cy="312" rx="142" ry="18" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.2" />
                  <ellipse cx="480" cy="311" rx="122" ry="14" fill="#1F2E28" stroke="#B89867" strokeWidth="0.9" />
                  {turntableTicks.map((tk, idx) => (
                    <line key={idx} x1={tk.x1} y1={tk.y1} x2={tk.x2} y2={tk.y2} stroke="#FEF3C7" strokeOpacity="0.62" strokeWidth="1.2" />
                  ))}
                  {/* Machined Push-Rod Slot in Turntable Deck */}
                  <ellipse cx="480" cy="311" rx="16" ry="4.2" fill="#0B0705" stroke="#9A5B25" strokeWidth="0.8" />

                  {/* Front Cutaway Mahogany Cabinet Faceplate */}
                  <rect x="56" y="344" width="788" height="170" rx="6" fill="url(#walnutFrontGrad)" stroke="#D97706" strokeWidth="2.2" />
                  {/* 3D Wrap-Around Brass Corner Brackets + Screws */}
                  <path d="M 56 370 L 56 344 L 84 344 M 816 344 L 844 344 L 844 370 M 56 488 L 56 514 L 84 514 M 816 514 L 844 514 L 844 488" fill="none" stroke="#FBBF24" strokeWidth="3.0" />
                  <path d="M 844 344 L 866 326 M 844 514 L 866 496" stroke="#D97706" strokeWidth="2.6" />
                  <ChamferScrew x={66} y={354} r={2.3} />
                  <ChamferScrew x={834} y={354} r={2.3} />
                  <ChamferScrew x={66} y={504} r={2.3} />
                  <ChamferScrew x={834} y={504} r={2.3} />

                  {/* Deep Recessed 3D Cutaway Inner Chamber (Outer Opening: x=76..824, y=356..498; Inner Back Wall: inset +20, -14) */}
                  <rect x="76" y="356" width="748" height="142" rx="6" fill="url(#cavityBayGrad)" stroke="#92400E" strokeWidth="1.9" />
                  {/* 3D Visible Inner Left Box Wall Cross-Section */}
                  <polygon points="76,356 96,370 96,484 76,498" fill="#2A150C" stroke="#5C3422" strokeWidth="0.9" />
                  {/* 3D Visible Inner Mahogany Top Ceiling Underside */}
                  <polygon points="76,356 824,356 814,370 96,370" fill="#120906" stroke="#451A03" strokeWidth="0.8" />
                  {/* 3D Visible Perspective Mahogany Chamber Floor */}
                  <polygon points="76,498 96,484 814,484 824,498" fill="#2C180E" stroke="#78350F" strokeWidth="0.9" />
                  {/* Inner Rear Wall Perlage Pattern */}
                  <rect x="96" y="370" width="718" height="114" fill="url(#perlageGrain)" />

                  {/* Stepped Côtes de Genève Dark Bronze Movement Mainplates + Brass Standoff Pillars */}
                  <path d="M 102 376 L 272 376 C 280 376, 282 480, 270 480 L 102 480 Z" fill="url(#genevaStripes)" stroke="#755D43" strokeWidth="1.1" opacity="0.92" />
                  <path d="M 294 382 C 328 373, 472 373, 502 386 L 502 480 L 294 480 Z" fill="url(#genevaStripes)" stroke="#755D43" strokeWidth="1.1" opacity="0.92" />
                  <ChamferScrew x={110} y={384} r={2.5} />
                  <ChamferScrew x={264} y={472} r={2.5} />
                  <ChamferScrew x={302} y={390} r={2.5} />
                  <ChamferScrew x={494} y={472} r={2.5} />

                  {/* Cast Floor Contact Shadows Inside Chamber */}
                  <ellipse cx="144" cy="489" rx="46" ry="5.5" fill="#000000" opacity="0.62" />
                  <ellipse cx="348" cy="489" rx="52" ry="5.5" fill="#000000" opacity="0.58" />
                  <ellipse cx="452" cy="489" rx="34" ry="5" fill="#000000" opacity="0.54" />
                  <ellipse cx="606" cy="489" rx="84" ry="6" fill="#000000" opacity="0.58" />

                  {/* Brass Engraved Front Escutcheon Plaque */}
                  <rect x="362" y="500" width="176" height="15" rx="4" fill="url(#brassMetalGrad)" stroke="#78350F" strokeWidth="0.8" />
                  <text x="450" y="510.5" textAnchor="middle" fill="#23120B" fontFamily="monospace" fontSize="9.2" fontWeight="800">
                    LUMINA BOX · CALIBRE No.08
                  </text>
                </g>

                {/* HOTSPOT 1: 3D Mainspring Barrel, Axial Winding Key & Swiss Escapement */}
                <g
                  data-hotspot="escapement"
                  className={focusClass("escapement")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("escapement")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("escapement")}
                >
                  <rect x="18" y="354" width="266" height="146" fill="transparent" />
                  <rect x="104" y="357" width="166" height="16" rx="2" fill="#17100C" stroke="#7A5B36" strokeOpacity="0.7" strokeWidth="0.8" />
                  <text x="187" y="368.5" textAnchor="middle" fill="#E6D3AF" fontFamily="PingFang SC, serif" fontSize="9.8" fontWeight="600">
                    1. 发条盒与瑞士擒纵机构
                  </text>

                  {/* 3D Side Brass Winding Key Shaft & Escutcheon Boss Rotating Around X-Axis */}
                  <g transform="translate(56, 430)">
                    <ellipse cx="0" cy="0" rx="4" ry="11" fill="url(#brassMetalGrad)" stroke="#78350F" strokeWidth="0.8" />
                    <rect x="-22" y="-4" width="22" height="8" rx="2" fill="url(#brassMetalGrad)" stroke="#78350F" strokeWidth="0.6" />
                    <g transform={`translate(-27, 0) scale(1, ${Math.abs(windingKeyScaleY) < 0.14 ? 0.14 : windingKeyScaleY})`}>
                      <ellipse cx="-8" cy="-10" rx="11" ry="8.5" fill="none" stroke={windingKeyShade > 0.5 ? "#D97706" : "#FBBF24"} strokeWidth="4.2" />
                      <ellipse cx="-8" cy="10" rx="11" ry="8.5" fill="none" stroke={windingKeyShade > 0.5 ? "#D97706" : "#FBBF24"} strokeWidth="4.2" />
                      <ellipse cx="-8" cy="-10" rx="11" ry="8.5" fill="none" stroke="#FEF9C3" strokeOpacity="0.5" strokeWidth="1" />
                    </g>
                  </g>

                  {/* 3D Oblique Stepped Mainspring Barrel Drum + Coiled Copper Spring */}
                  <g transform="translate(142, 434) scale(1, 0.86) skewX(-6)">
                    {/* Barrel Cylindrical Drum Extrusion Wall in Depth */}
                    {[6.5, 4.5, 2.5].map((off) => (
                      <g key={off} transform={`translate(${off}, ${off * 1.15}) rotate(${-unwindProgress * 120})`}>
                        <path d={buildGearPath(44, 38, 34, 22, 0)} fill="url(#brassBarrelWallGrad)" />
                      </g>
                    ))}
                    <g transform={`rotate(${-unwindProgress * 120})`} filter="url(#partShadow)">
                      <path d={buildGearPath(44, 38, 34, 22, 0)} fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="0.9" />
                    </g>
                    <circle cx="0" cy="0" r="36" fill="#120905" stroke="#EA580C" strokeWidth="2.4" />
                    <path
                      d={buildSpiralPath(0, 0, 6.5, 32, mainspringTurns, -windUpFactor * 5)}
                      fill="none"
                      stroke="url(#copperGrad)"
                      strokeWidth="3.6"
                      strokeLinecap="round"
                    />
                    <RubyChaton x={0} y={0} r={4.5} />
                  </g>

                  {/* Pivoted Steel Click Pawl latching ratchet wheel */}
                  <g transform={`translate(174, 394) rotate(${pawlAngle})`}>
                    <path d="M 0 0 L -22 14 L -16 20 L 6 5 Z" fill="url(#steelBevelGrad)" stroke="#0F172A" strokeWidth="0.9" />
                    <ChamferScrew x={0} y={0} r={2.8} />
                  </g>

                  {/* 3D Extruded 15-Tooth Club-Foot Escape Wheel & Pallet Fork */}
                  <g transform="translate(212, 404) scale(1, 0.86) skewX(-6)">
                    <g transform={`translate(3.5, 4) rotate(${escapeWheelDeg})`}>
                      <path d={escapeWheelPath} fill="#78350F" />
                    </g>
                    <g transform={`rotate(${escapeWheelDeg})`} filter="url(#partShadow)">
                      <path d={escapeWheelPath} fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="0.7" />
                    </g>
                    <RubyChaton x={0} y={0} r={3.1} />
                  </g>
                  <g transform={`translate(230, 420) rotate(${palletForkDeg})`}>
                    <path d="M -14 -8 L 0 0 L -14 8 L -11 4 L -3 0 L -11 -4 Z" fill="url(#steelBevelGrad)" />
                    <rect x="-15" y="-9.5" width="4" height="3" fill="#E11D48" />
                    <rect x="-15" y="6.5" width="4" height="3" fill="#E11D48" />
                  </g>

                  {/* 3D Oblique Glucydur Balance Wheel & Hairspring */}
                  <g transform="translate(242, 444) scale(1, 0.86) skewX(-6)">
                    <circle cx="3" cy="3.5" r="24" fill="none" stroke="#78350F" strokeWidth="4.2" opacity="0.82" />
                    <g transform={`rotate(${balanceOscillationDeg})`} filter="url(#partShadow)">
                      <circle cx="0" cy="0" r="24" fill="none" stroke="url(#brassMetalGrad)" strokeWidth="4.2" />
                      <line x1="-22" y1="0" x2="22" y2="0" stroke="#FDE68A" strokeWidth="2.4" />
                      <line x1="0" y1="-22" x2="0" y2="22" stroke="#FDE68A" strokeWidth="2.4" />
                      {[0, 60, 120, 180, 240, 300].map((deg) => (
                        <circle key={deg} cx={Math.cos((deg * Math.PI) / 180) * 25.5} cy={Math.sin((deg * Math.PI) / 180) * 25.5} r="1.8" fill="#FEF3C7" />
                      ))}
                      <path d={buildSpiralPath(0, 0, 3, 12, 2.5, 0)} fill="none" stroke="#FB923C" strokeWidth="1.3" />
                    </g>
                    <RubyChaton x={0} y={0} r={3.5} />
                  </g>

                  {(selectedHotspot === "escapement" || hoveredHotspot === "escapement") && (
                    <path
                      d="M 88 382 L 88 370 L 102 370 M 266 370 L 280 370 L 280 382 M 88 476 L 88 490 L 102 490 M 266 490 L 280 490 L 280 476"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "escapement" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "escapement" ? "1.6" : "1.1"}
                      className={selectedHotspot === "escapement" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 2: True 3/4 Extruded Coupled Meshing Gear Train 48T : 16T : 32T */}
                <g
                  data-hotspot="gears"
                  className={focusClass("gears")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("gears")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("gears")}
                >
                  <rect x="286" y="354" width="222" height="146" fill="transparent" />
                  <rect x="298" y="357" width="188" height="16" rx="2" fill="#17100C" stroke="#7A5B36" strokeOpacity="0.7" strokeWidth="0.8" />
                  <text x="392" y="368.5" textAnchor="middle" fill="#E6D3AF" fontFamily="PingFang SC, serif" fontSize="9.8" fontWeight="600">
                    2. 48T:16T:32T 立体咬合轮系
                  </text>

                  {/* Machined Vertical Steel Actuation Rod Driving Up Into Internal Ceiling Slot (Inside Cutaway Chamber Only) */}
                  <rect x="462" y="370" width="16" height="8" rx="2" fill="url(#brassBarrelWallGrad)" stroke="#FEF3C7" strokeWidth="0.6" />
                  <line
                    x1={448 + Math.cos((gear32Angle * Math.PI) / 180) * 14}
                    y1={436 + Math.sin((gear32Angle * Math.PI) / 180) * 12}
                    x2="470"
                    y2="374"
                    stroke="#0A0604"
                    strokeOpacity="0.58"
                    strokeWidth="6.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1={448 + Math.cos((gear32Angle * Math.PI) / 180) * 14}
                    y1={436 + Math.sin((gear32Angle * Math.PI) / 180) * 12}
                    x2="470"
                    y2="374"
                    stroke="url(#steelBevelGrad)"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                  />

                  <Gear3D cx={344} cy={436} angle={gear48Angle} path={gear48Path} topFill="url(#brassMetalGrad)" depthFill="#78350F" hubR={7.5} rubyR={4.0} tag="48T" />
                  <Gear3D cx={401} cy={418} angle={gear16Angle} path={gear16Path} topFill="url(#steelBevelGrad)" depthFill="#334155" hubR={4.8} rubyR={2.6} tag="16T" />
                  <Gear3D cx={448} cy={436} angle={gear32Angle} path={gear32Path} topFill="url(#brassMetalGrad)" depthFill="#78350F" hubR={6.2} rubyR={3.2} tag="32T" showScrew />

                  {(selectedHotspot === "gears" || hoveredHotspot === "gears") && (
                    <path
                      d="M 290 382 L 290 370 L 304 370 M 492 370 L 506 370 L 506 382 M 290 476 L 290 490 L 304 490 M 492 490 L 506 490 L 506 476"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "gears" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "gears" ? "1.6" : "1.1"}
                      className={selectedHotspot === "gears" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 3: 3D Brass Music Cylinder with Radial 3D Pins, Occlusion & Cantilever Steel Comb */}
                <g
                  data-hotspot="musicbox"
                  className={focusClass("musicbox")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("musicbox")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("musicbox")}
                >
                  <rect x="514" y="354" width="308" height="146" fill="transparent" />
                  <rect x="524" y="357" width="166" height="16" rx="2" fill="#17100C" stroke="#7A5B36" strokeOpacity="0.7" strokeWidth="0.8" />
                  <text x="607" y="368.5" textAnchor="middle" fill="#E6D3AF" fontFamily="PingFang SC, serif" fontSize="9.8" fontWeight="600">
                    3. 乐谱滚筒与 12 音悬臂钢梳
                  </text>

                  {/* 3D Brass Music Cylinder + Pillow Stanchions + 3/4 End Caps */}
                  <polygon points="524,394 532,389 532,420 524,424" fill="#334155" />
                  <polygon points="682,388 690,384 690,414 682,418" fill="#475569" />
                  <rect x="520" y="395" width="174" height="8" rx="3" fill="url(#steelBevelGrad)" />
                  {/* Back-left shadowed end cap + cylinder barrel + glossy front-right cap */}
                  <ellipse cx="534" cy="399" rx="7.5" ry="22" fill="#78350F" stroke="#F59E0B" strokeWidth="1.2" />
                  <rect x="534" y="377" width="144" height="44" fill="url(#cylinderDrumGrad)" stroke="#FDE68A" strokeWidth="1.1" />
                  <ellipse cx="678" cy="399" rx="7.5" ry="22" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.2" />
                  <ellipse cx="678" cy="399" rx="4" ry="11" fill="#78350F" opacity="0.6" />
                  <RubyChaton x={524} y={399} r={2.8} />
                  <RubyChaton x={688} y={399} r={2.8} />

                  {/* Rotating 3D Brass Pins Protruding Radially Along Cylinder Surface Normals */}
                  {NOTES.map((note) => {
                    const pinX = 543 + note.tineIndex * 11.4;
                    const relAngle = (note.beatSec - timeSec) * ((Math.PI * 2) / DURATION) * 1.45;
                    const visCos = Math.cos(relAngle);
                    if (visCos < 0.05) return null;
                    const sinA = Math.sin(relAngle);
                    const baseY = 399 + sinA * 19.5;
                    const normalY = sinA * 3.8;
                    const normalX = visCos * 1.4;
                    const isPlucking = Math.abs(timeSec - note.beatSec) <= 0.12;
                    return (
                      <g key={note.id} opacity={0.38 + visCos * 0.62}>
                        <line
                          x1={pinX}
                          y1={baseY}
                          x2={pinX + normalX}
                          y2={baseY + normalY}
                          stroke="#78350F"
                          strokeWidth="1.9"
                          strokeLinecap="round"
                        />
                        <circle
                          data-cylinder-pin={note.id}
                          cx={pinX + normalX}
                          cy={baseY + normalY}
                          r={isPlucking ? 3.5 : 2.3}
                          fill={isPlucking ? "#FFFFFF" : "#FEF08A"}
                          stroke="#78350F"
                          strokeWidth="0.7"
                        />
                      </g>
                    );
                  })}

                  {/* 3D Beveled Steel Comb Bedplate with Side Thickness Skirt & 4 Blued Screws */}
                  <polygon points="532,487 684,487 689,482 537,482" fill="#1E293B" />
                  <rect x="530" y="472" width="152" height="17" rx="3" fill="url(#steelBevelGrad)" stroke="#CBD5E1" strokeWidth="1" filter="url(#partShadow)" />
                  <rect x="534" y="468" width="144" height="4.5" rx="2" fill="url(#brassMetalGrad)" />
                  <ChamferScrew x={538} y={480.5} r={2.5} />
                  <ChamferScrew x={582} y={480.5} r={2.5} slotDeg={80} />
                  <ChamferScrew x={628} y={480.5} r={2.5} slotDeg={120} />
                  <ChamferScrew x={672} y={480.5} r={2.5} slotDeg={15} />

                  {/* 12 Graduated Cantilever Steel Comb Tines with Shadow & Smooth Ringdown */}
                  {COMB_TINES.map((tine) => {
                    const baseX = 543 + tine.index * 11.4;
                    const baseY = 472;
                    const tipY = 415 + tine.index * 0.85;
                    const activeNote = activePluckedNotes.find((n) => n.tineIndex === tine.index);
                    let tipDx = 0;
                    if (activeNote) {
                      const dt = timeSec - activeNote.beatSec;
                      tipDx =
                        dt <= 0.052
                          ? 4.8 * smoothstep(0, 0.015, dt)
                          : Math.exp(-(dt - 0.052) * 14) * Math.cos((dt - 0.052) * 52) * 4.5;
                    }
                    const ctrlY = (baseY + tipY) / 2;
                    const tineD = `M ${baseX} ${baseY} Q ${baseX + tipDx * 0.35} ${ctrlY} ${(baseX + tipDx).toFixed(2)} ${tipY}`;
                    return (
                      <g key={tine.index}>
                        <path
                          d={`M ${baseX + 1.4} ${baseY + 1} Q ${baseX + 1.4 + tipDx * 0.35} ${ctrlY} ${(baseX + 1.4 + tipDx).toFixed(2)} ${tipY}`}
                          fill="none"
                          stroke="#0F172A"
                          strokeWidth="3.9"
                          strokeLinecap="round"
                        />
                        <path
                          data-comb-tine={tine.index}
                          data-active-tine={activeNote ? "true" : "false"}
                          d={tineD}
                          fill="none"
                          stroke={activeNote ? "#F3E2BA" : "#E2E8F0"}
                          strokeWidth={activeNote ? "3.2" : "2.4"}
                          strokeLinecap="round"
                        />
                        {activeNote && (
                          <polygon
                            points={`${baseX + tipDx},${tipY - 6.2} ${baseX + tipDx + 1.8},${tipY - 1.8} ${baseX + tipDx + 6.2},${tipY} ${baseX + tipDx + 1.8},${tipY + 1.8} ${baseX + tipDx},${tipY + 6.2} ${baseX + tipDx - 1.8},${tipY + 1.8} ${baseX + tipDx - 6.2},${tipY} ${baseX + tipDx - 1.8},${tipY - 1.8}`}
                            fill="#FAF3E6"
                          />
                        )}
                      </g>
                    );
                  })}

                  {/* Beveled Side Score Roll Plaque Seated Inside Bay 3 */}
                  <g data-testid="score-roll-plaque" transform="translate(696, 372)">
                    <polygon points="120,2 125,-3 125,113 120,118" fill="#451A03" />
                    <rect x="0" y="0" width="120" height="116" rx="4" fill="#17100C" stroke="#8E6C3E" strokeWidth="1.2" />
                    <text x="10" y="20" fill="#B5A48B" fontFamily="PingFang SC, serif" fontSize="9.8" fontWeight="600">
                      曲目音窗 · {playedNotesCount}/{NOTES.length}
                    </text>
                    <text x="10" y="48" fill="#FAF3E6" fontFamily="monospace" fontSize={playedNotesCount === 0 ? "17" : "21"} fontWeight="700">
                      {playedNotesCount === 0 ? "♪ 待奏" : `♪ ${latestNote.note}`}
                    </text>
                    <text x="10" y="67" fill="#D4BE98" fontFamily="monospace" fontSize="10" fontWeight="600">
                      {playedNotesCount === 0 ? "发条上弦蓄力中" : `${latestNote.freqHz.toFixed(0)} Hz · ${latestNote.motif}`}
                    </text>
                    <line x1="10" y1="79" x2="110" y2="79" stroke="#5A4632" strokeWidth="0.8" />
                    <text x="10" y="100" fill="#C89B54" fontFamily="PingFang SC, monospace" fontSize="9.8" fontWeight="600">
                      {playedNotesCount === 0
                        ? `首拍：♪ ${NOTES[0].note} (${NOTES[0].beatSec.toFixed(2)}s)`
                        : upcomingNote
                          ? `下一拍：♪ ${upcomingNote.note} (${upcomingNote.beatSec.toFixed(2)}s)`
                          : `曲终 · 下轮 ♪ ${NOTES[0].note}`}
                    </text>
                  </g>

                  {(selectedHotspot === "musicbox" || hoveredHotspot === "musicbox") && (
                    <path
                      d="M 518 382 L 518 370 L 532 370 M 804 370 L 818 370 L 818 382 M 518 476 L 518 490 L 532 490 M 804 490 L 818 490 L 818 476"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "musicbox" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "musicbox" ? "1.6" : "1.1"}
                      className={selectedHotspot === "musicbox" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 4: True 3D Sculpted Rotating & Dynamically Lit Origami Crane + Telescopic Brass Pedestal */}
                <g
                  data-hotspot="crane"
                  data-crane-wing-deg={craneWingDeg.toFixed(2)}
                  data-crane-neck-deg={craneNeckDeg.toFixed(2)}
                  data-crane-yaw-rad={craneYawRad.toFixed(3)}
                  className={focusClass("crane")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("crane")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("crane")}
                  filter="url(#partShadow)"
                >
                  <rect x="342" y="114" width="276" height="206" fill="transparent" />

                  {/* Elliptical Cast Shadow onto Velvet 3/4 Turntable */}
                  <ellipse cx="480" cy="311" rx="46" ry="7.5" fill="#000000" opacity="0.48" />

                  {/* Fluted 3D Telescopic Brass Pedestal Column + Turned Collars */}
                  <rect x="469" y={258 - pedestalLift} width="22" height={53 + pedestalLift} rx="4" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="0.9" />
                  <ellipse cx="480" cy={262 - pedestalLift} rx="13" ry="3.6" fill="url(#brassBarrelWallGrad)" stroke="#FEF3C7" strokeWidth="0.7" />
                  <line x1="476" y1={262 - pedestalLift} x2="476" y2="310" stroke="#78350F" strokeWidth="1.2" opacity="0.6" />
                  <line x1="484" y1={262 - pedestalLift} x2="484" y2="310" stroke="#FEF9C3" strokeWidth="1.2" opacity="0.55" />
                  <ellipse cx="480" cy={262 - pedestalLift} rx="32" ry="7.8" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.1" />

                  {/* Articulated 3D Steel Push-Rods Reaching to Left & Right Crane Wing Shoulders */}
                  <line
                    x1="472"
                    y1={266 - pedestalLift}
                    x2={crane3D.shoulderLeft.x}
                    y2={crane3D.shoulderLeft.y}
                    stroke="#CBD5E1"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />
                  <line
                    x1="488"
                    y1={266 - pedestalLift}
                    x2={crane3D.shoulderRight.x}
                    y2={crane3D.shoulderRight.y}
                    stroke="#94A3B8"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                  />

                  {/* Depth-Sorted & Light-Shaded 3D Origami Facets */}
                  {crane3D.faces.map((f) => (
                    <polygon
                      key={f.key}
                      data-crane-face={f.key}
                      points={f.points}
                      fill={f.fill}
                      fillOpacity={f.fillOpacity ?? 1}
                      stroke={f.stroke}
                      strokeWidth={f.strokeWidth}
                      strokeLinejoin="round"
                    />
                  ))}

                  {/* 3D Foreshortened Chest Escapement Medallion (visible on near breast flank) */}
                  {crane3D.chestAnchor.cosFacing > 0.25 && (
                    <g transform={`translate(${crane3D.chestAnchor.x.toFixed(1)}, ${crane3D.chestAnchor.y.toFixed(1)}) scale(${Math.max(0.35, crane3D.chestAnchor.cosFacing).toFixed(2)}, 1)`}>
                      <circle cx="0" cy="0" r="10.2" fill="#1F2E28" stroke="#C89B54" strokeWidth="1.2" />
                      <g transform={`rotate(${gear32Angle * 1.4})`}>
                        <path d={microCraneGearPath} fill="url(#brassMetalGrad)" fillRule="evenodd" />
                      </g>
                      <RubyChaton x={0} y={0} r={2.1} />
                    </g>
                  )}

                  {/* Crane Ruby Eye Accent */}
                  <circle cx={crane3D.headEyeAnchor.x} cy={crane3D.headEyeAnchor.y} r="2.2" fill="#BE123C" stroke="#FAF6EE" strokeWidth="0.4" />

                  {(selectedHotspot === "crane" || hoveredHotspot === "crane") && (
                    <path
                      d="M 366 148 L 366 132 L 384 132 M 576 132 L 594 132 L 594 148 M 366 274 L 366 290 L 384 290 M 576 290 L 594 290 L 594 274"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "crane" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "crane" ? "1.6" : "1.1"}
                      className={selectedHotspot === "crane" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* Front Crystal Bell Cloche Specular Rim, Brass Finial & Rising Resonance Dust Motes */}
                <g pointerEvents="none">
                  <path
                    d="M 294 294 L 294 186 C 294 114, 364 92, 424 87"
                    fill="none"
                    stroke="#FAF5EB"
                    strokeOpacity="0.34"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                  <ellipse cx="480" cy="76" rx="16" ry="5.5" fill="url(#brassMetalGrad)" />
                  <circle cx="480" cy="63" r="9.5" fill="url(#brassMetalGrad)" stroke="#F3E2BA" strokeWidth="1.2" />
                  <circle cx="477" cy="60" r="2.5" fill="#FFFFFF" opacity="0.68" />
                  {[
                    [358, 240, 1.4], [394, 162, 1.1], [438, 128, 1.3],
                    [524, 134, 1.2], [566, 178, 1.5], [604, 246, 1.2],
                  ].map(([mx, my, mr], idx) => (
                    <circle
                      key={`mote-${idx}`}
                      cx={mx + Math.sin(timeSec * 1.6 + idx) * 4}
                      cy={my - progress * (10 + idx * 3)}
                      r={mr}
                      fill="#F3E2BA"
                      opacity={currentStage.id === "HarmonicBloom" ? 0.54 : 0.2}
                    />
                  ))}
                </g>

                {/* Cutaway Layer 1 (Optional): Acoustic Resonance Ripples */}
                {showAcoustic && (
                  <g id="layer-acoustic" data-svg-layer="acoustic" pointerEvents="none">
                    {activePluckedNotes.map((n) => {
                      const dt = timeSec - n.beatSec;
                      const px = 543 + n.tineIndex * 11.4;
                      const py = 415 + n.tineIndex * 0.85;
                      const waveR = 10 + dt * 56;
                      const fade = Math.max(0.18, 1 - dt * 2.1);
                      return (
                        <g key={`wave-${n.id}`} opacity={fade}>
                          <circle cx={px} cy={py} r={waveR} fill="none" stroke="#E5C27D" strokeWidth="1.8" />
                          <circle cx={px} cy={py} r={waveR * 0.55} fill="none" stroke="#D4BE98" strokeWidth="1.2" />
                          <path
                            d={`M ${px} ${py - 8} Q ${px - 45} ${py - 120} 480 ${230 - pedestalLift}`}
                            fill="none"
                            stroke="#E5C27D"
                            strokeDasharray="4 4"
                            strokeWidth="1.4"
                            opacity="0.65"
                          />
                          <text x={px - 10} y={294 - dt * 42} fill="#F3E2BA" fontFamily="monospace" fontSize="12" fontWeight="700">
                            ♪ {n.note}
                          </text>
                        </g>
                      );
                    })}
                    {currentStage.id === "HarmonicBloom" && (
                      <circle
                        cx="480"
                        cy={224 - pedestalLift}
                        r={104 + Math.sin(timeSec * 8) * 5}
                        fill="none"
                        stroke="#E5C27D"
                        strokeDasharray="6 5"
                        strokeWidth="1.5"
                        opacity="0.55"
                      />
                    )}
                  </g>
                )}

                {/* Cutaway Layer 2 (Optional): Torque Force-Flow Vectors */}
                {showTorque && (
                  <g id="layer-torque" data-svg-layer="torque" pointerEvents="none">
                    <path d="M 308 406 A 46 40 0 0 1 376 402" fill="none" stroke="#E5C27D" strokeWidth="2.2" />
                    <polygon points="374,397 382,404 372,407" fill="#E5C27D" />
                    <path d="M 418 422 A 20 17 0 0 0 385 408" fill="none" stroke="#D97757" strokeWidth="2" />
                    <polygon points="387,403 381,411 391,413" fill="#D97757" />
                    <line x1="504" y1="312" x2="504" y2={266 - pedestalLift} stroke="#DFC086" strokeWidth="2" strokeDasharray="5 3" />
                    <polygon points={`499,${270 - pedestalLift} 504,${258 - pedestalLift} 509,${270 - pedestalLift}`} fill="#DFC086" />
                    <text x="518" y="302" fill="#E5C27D" fontFamily="monospace" fontSize="9.5" fontWeight="700">
                      TORQUE LIFT
                    </text>
                  </g>
                )}
              </svg>
            </div>

            {/* Single Clean Architectural Ledger Strip */}
            <div className="ledger-bar" aria-label="实时运行指标">
              <div className="ledger-cell">
                <div className="ledger-label">时间进度</div>
                <div data-testid="hud-time" className="ledger-val tabular-nums">
                  {timeSec.toFixed(1)}s / {DURATION.toFixed(1)}s
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">当前乐章 · {currentStage.labelZh}</div>
                <div data-testid="hud-stage" className="ledger-val">
                  {currentStage.id}
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">已奏音符</div>
                <div data-testid="hud-notes" className="ledger-val tabular-nums">
                  {playedNotesCount} / {NOTES.length}
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">纸鹤翼角</div>
                <div data-testid="hud-progress" className="ledger-val tabular-nums">
                  {craneWingDeg.toFixed(0)}°
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">透视图层</div>
                <div data-testid="hud-layers" className="ledger-val tabular-nums">
                  {visibleLayersCount} / 3
                </div>
              </div>
            </div>

            {/* Clean Timeline Playback Bar & 5 Stage Tabs */}
            <div className="controls-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    data-testid="play-pause-btn"
                    className="btn primary"
                    disabled={reducedMotion}
                    onClick={handleTogglePlay}
                  >
                    {playing ? "暂停播放" : "播放动画"}
                  </button>
                  <button
                    type="button"
                    data-testid="reset-btn"
                    className="btn"
                    onClick={() => jumpToTime(0, false)}
                  >
                    重置 0.0s
                  </button>
                </div>

                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>倍速</span>
                  {[0.5, 1, 2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      data-speed-btn={sp}
                      className={`btn ${speed === sp ? "active" : ""}`}
                      onClick={() => setSpeed(sp)}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>

              <input
                id="timeline-scrubber"
                className="atelier-scrubber"
                aria-label="时间轴滑块"
                type="range"
                min={0}
                max={DURATION}
                step={0.1}
                value={timeSec}
                onChange={(e) => jumpToTime(Number(e.target.value), false)}
                style={{
                  background: `linear-gradient(90deg, #9a5b25 ${(progress * 100).toFixed(1)}%, #d8cfc0 ${(progress * 100).toFixed(1)}%)`,
                }}
              />

              <div className="stage-bookmarks">
                {tokens.timeline.stages.map((st, idx) => (
                  <button
                    key={st.id}
                    type="button"
                    data-stage-bookmark={st.id}
                    className={`bookmark-btn ${currentStage.id === st.id ? "active" : ""}`}
                    onClick={() => jumpToTime(st.bookmarkSec, false)}
                  >
                    <div>0{idx + 1} · {st.labelZh}</div>
                    <div className="tabular-nums" style={{ fontSize: 10, opacity: 0.72 }}>{st.bookmarkSec.toFixed(1)}s</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Unified Editorial Monograph Sheet */}
          <aside className="monograph-sheet" aria-label="机械构造图鉴与说明">
            <div className="sheet-section" data-testid="hotspot-inspector">
              <div className="section-heading-row">
                <span className="section-kicker">机芯构造解说</span>
                <button
                  type="button"
                  data-testid="hotspot-stage-sync-btn"
                  className={`btn ${syncHotspotStage ? "active" : ""}`}
                  style={{ fontSize: 11, padding: "3px 8px" }}
                  onClick={() => setSyncHotspotStage((v) => !v)}
                >
                  {syncHotspotStage ? "切热点跳阶段：开" : "锁定当前帧"}
                </button>
              </div>

              <div className="tab-strip">
                {(["escapement", "gears", "musicbox", "crane"] as const).map((hid) => (
                  <button
                    key={hid}
                    type="button"
                    data-hotspot-btn={hid}
                    className={`tab-btn ${selectedHotspot === hid ? "active" : ""}`}
                    onClick={() => selectHotspot(hid)}
                  >
                    {hid === "escapement" ? "发条擒纵" : hid === "gears" ? "咬合齿轮" : hid === "musicbox" ? "音筒钢梳" : "机械纸鹤"}
                  </button>
                ))}
              </div>

              <div style={{ borderLeft: `3px solid ${info.color}`, paddingLeft: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                  <HotspotMiniDiagram hotspot={selectedHotspot} gearAngle={gear48Angle} wingDeg={craneWingDeg} />
                  <div>
                    <h2 data-testid="inspector-title" style={{ margin: "0 0 2px", fontFamily: "var(--serif)", fontSize: 16.5, color: "var(--ink)" }}>
                      {info.title}
                    </h2>
                    <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{info.titleEn}</div>
                  </div>
                </div>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.65, color: "var(--ink-body)" }}>{info.role}</p>

                <div data-testid="inspector-live-metrics" className="spec-rows">
                  {inspectorMetrics.map((m) => (
                    <div key={m.label} className="spec-row">
                      <span style={{ color: "var(--ink-muted)" }}>{m.label}</span>
                      <span className="tabular-nums" style={{ fontFamily: "var(--mono)", fontWeight: 600, color: "var(--ink)" }}>
                        {m.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="sheet-section">
              <div className="section-heading-row">
                <span className="section-kicker">当前联动简述</span>
                <span className="tabular-nums" style={{ fontFamily: "var(--mono)", fontSize: 12, fontWeight: 600, color: "var(--brass)" }}>
                  {playedNotesCount === 0 ? "♪ 待奏" : `♪ ${latestNote.note} · ${Math.round(latestNote.freqHz)} Hz`}
                </span>
              </div>
              <p style={{ margin: "0 0 10px", fontSize: 12.5, lineHeight: 1.6, color: "var(--ink-body)" }}>{stageMeta.story}</p>
              <div style={{ fontSize: 12, color: "var(--ink-muted)", lineHeight: 1.7 }}>
                <div>发条盒：{stageMeta.mech.barrel}</div>
                <div>齿轮组：{stageMeta.mech.gear}</div>
                <div>机械鹤：{stageMeta.mech.crane}</div>
              </div>
              {exportStatus && (
                <div data-testid="export-svg-status" style={{ marginTop: 10, fontSize: 12, color: "var(--brass)", fontWeight: 600 }}>
                  {exportStatus}
                </div>
              )}
            </div>

            <div className="sheet-section">
              <div className="section-heading-row" style={{ marginBottom: 8 }}>
                <span className="section-kicker">工程辅助图层（默认隐藏）</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <button
                  type="button"
                  data-layer-toggle="acoustic"
                  className={`btn layer-toggle-row ${showAcoustic ? "active" : ""}`}
                  onClick={() => setShowAcoustic((v) => !v)}
                >
                  <span>声学共鸣波纹</span>
                  <span style={{ fontSize: 11, color: showAcoustic ? "var(--brass)" : "var(--ink-muted)" }}>{showAcoustic ? "已开启" : "关闭"}</span>
                </button>
                <button
                  type="button"
                  data-layer-toggle="torque"
                  className={`btn layer-toggle-row ${showTorque ? "active" : ""}`}
                  onClick={() => setShowTorque((v) => !v)}
                >
                  <span>齿轮扭矩方向矢</span>
                  <span style={{ fontSize: 11, color: showTorque ? "var(--brass)" : "var(--ink-muted)" }}>{showTorque ? "已开启" : "关闭"}</span>
                </button>
                <button
                  type="button"
                  data-layer-toggle="ruler"
                  className={`btn layer-toggle-row ${showRuler ? "active" : ""}`}
                  onClick={() => setShowRuler((v) => !v)}
                >
                  <span>分度圆与音轨标尺</span>
                  <span style={{ fontSize: 11, color: showRuler ? "var(--brass)" : "var(--ink-muted)" }}>{showRuler ? "已开启" : "关闭"}</span>
                </button>
              </div>
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}

export default App;
