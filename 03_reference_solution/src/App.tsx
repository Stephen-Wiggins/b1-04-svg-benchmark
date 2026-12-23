import { useEffect, useMemo, useRef, useState } from "react";
import tokens from "./tokens.json";
import scoreData from "./music_score.json";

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

/** Builds a precision mechanical brass gear with pierced spoke cutouts (evenodd fill). */
function buildGearPath(outerR: number, rootR: number, hubR: number, teeth: number, spokes: number): string {
  const step = (Math.PI * 2) / teeth;
  const parts: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const a0 = i * step;
    const a1 = a0 + step * 0.22;
    const a2 = a0 + step * 0.34;
    const a3 = a0 + step * 0.66;
    const a4 = a0 + step * 0.78;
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
  if (spokes > 0 && rimInner > hubR + 5) {
    const sStep = (Math.PI * 2) / spokes;
    const pad = 0.2;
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

/** Builds a smooth Archimedean spiral for clockwork mainspring & hairspring rendering. */
function buildSpiralPath(cx: number, cy: number, rStart: number, rEnd: number, turns: number, phaseRad: number): string {
  const steps = Math.max(40, Math.round(turns * 24));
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

function playMusicBoxChime(ctx: AudioContext, freqHz: number) {
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, now);
  master.gain.exponentialRampToValueAtTime(0.11, now + 0.012);
  master.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);
  master.connect(ctx.destination);

  [1, 2.0, 3.01].forEach((mult, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = idx === 0 ? "sine" : "triangle";
    osc.frequency.setValueAtTime(freqHz * mult, now);
    g.gain.setValueAtTime(idx === 0 ? 0.75 : idx === 1 ? 0.2 : 0.08, now);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.68);
  });
}

function HotspotMiniDiagram({ hotspot, gearAngle, wingDeg }: { hotspot: HotspotId; gearAngle: number; wingDeg: number }) {
  if (hotspot === "escapement") {
    return (
      <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="10" fill="#2C1810" />
        <circle cx="30" cy="30" r="20" fill="#451A03" stroke="#EA580C" strokeWidth="2.5" />
        <path d={buildSpiralPath(30, 30, 4, 15, 2.6, gearAngle * 0.03)} fill="none" stroke="#FDBA74" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="30" cy="30" r="3.5" fill="#EF4444" />
      </svg>
    );
  }
  if (hotspot === "gears") {
    return (
      <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="10" fill="#0F172A" />
        <g transform={`translate(22, 34) rotate(${gearAngle})`}>
          <path d={buildGearPath(16, 12.5, 5, 14, 4)} fill="#F59E0B" fillRule="evenodd" stroke="#FEF3C7" strokeWidth="0.8" />
        </g>
        <g transform={`translate(43, 21) rotate(${-gearAngle * 1.75 + 14})`}>
          <path d={buildGearPath(11, 8, 3, 8, 3)} fill="#38BDF8" fillRule="evenodd" stroke="#E0F2FE" strokeWidth="0.8" />
        </g>
      </svg>
    );
  }
  if (hotspot === "musicbox") {
    return (
      <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="10" fill="#1E1B18" />
        <rect x="8" y="10" width="44" height="16" rx="5" fill="#D97706" stroke="#FDE68A" strokeWidth="1.4" />
        {[14, 21, 28, 35, 42, 47].map((x, idx) => (
          <line key={x} x1={x} y1={27} x2={idx === 2 ? x + 2.5 : x} y2={50 - idx * 2} stroke={idx === 2 ? "#FDE047" : "#CBD5E1"} strokeWidth="2.4" strokeLinecap="round" />
        ))}
      </svg>
    );
  }
  return (
    <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
      <rect width="60" height="60" rx="10" fill="#082F2E" />
      <g transform={`translate(30, 36) rotate(${-wingDeg * 0.45})`}>
        <polygon points="-20,-6 -4,-20 2,-2 -12,4" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="1.2" />
      </g>
      <polygon points="12,38 30,28 44,36 28,44" fill="#FDE68A" stroke="#D97706" strokeWidth="1.3" />
      <polygon points="36,31 48,14 53,18 42,35" fill="#FEF3C7" stroke="#F59E0B" strokeWidth="1.2" />
    </svg>
  );
}

export function App() {
  const [timeSec, setTimeSec] = useState<number>(4.0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>("musicbox");
  const [syncHotspotStage, setSyncHotspotStage] = useState<boolean>(true);
  const [spotlightMode, setSpotlightMode] = useState<boolean>(true);
  const [showAcoustic, setShowAcoustic] = useState<boolean>(true);
  const [showTorque, setShowTorque] = useState<boolean>(true);
  const [showRuler, setShowRuler] = useState<boolean>(true);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    try {
      return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    } catch {
      return false;
    }
  });
  const [exportStatus, setExportStatus] = useState<string>("");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastPluckedNoteIdRef = useRef<number>(-1);

  useEffect(() => {
    if (!playing || reducedMotion) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed;
      last = now;
      setTimeSec((prev) => {
        const raw = prev + dt;
        return raw < DURATION ? raw : raw % DURATION;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, reducedMotion]);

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

  // Trigger gentle Web Audio music-box chime when audio toggle is explicitly enabled during playback
  const activePluckedNotes = useMemo(
    () => NOTES.filter((n) => timeSec >= n.beatSec && timeSec - n.beatSec <= 0.45),
    [timeSec],
  );
  const playedNotesCount = useMemo(() => NOTES.filter((n) => timeSec >= n.beatSec).length, [timeSec]);
  const latestNote = useMemo(() => {
    const passed = NOTES.filter((n) => timeSec >= n.beatSec);
    return passed.length > 0 ? passed[passed.length - 1] : NOTES[0];
  }, [timeSec]);

  useEffect(() => {
    if (!audioEnabled || !playing || reducedMotion) return;
    const newest = activePluckedNotes[activePluckedNotes.length - 1];
    if (newest && newest.id !== lastPluckedNoteIdRef.current) {
      lastPluckedNoteIdRef.current = newest.id;
      try {
        if (!audioCtxRef.current) {
          const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtor) audioCtxRef.current = new AudioCtor();
        }
        if (audioCtxRef.current && audioCtxRef.current.state === "suspended") {
          void audioCtxRef.current.resume();
        }
        if (audioCtxRef.current) {
          playMusicBoxChime(audioCtxRef.current, newest.freqHz);
        }
      } catch {
        // Ignore blocked audio contexts safely
      }
    }
  }, [activePluckedNotes, audioEnabled, playing, reducedMotion]);

  // Physics-coupled kinematics across all 4 mechanism groups
  const windUpFactor = Math.min(1, timeSec / 1.4);
  const unwindProgress = timeSec <= 1.4 ? 0 : Math.min(1, (timeSec - 1.4) / 6.6);
  const mainspringTurns = timeSec <= 1.4 ? 1.8 + windUpFactor * 1.9 : 3.7 - unwindProgress * 2.1;
  const windingKeyScaleY = Math.max(0.22, Math.abs(Math.cos(windUpFactor * Math.PI * 2.5)));
  const pawlAngle = timeSec <= 1.4 ? -8 + Math.abs(Math.sin(timeSec * Math.PI * 8)) * 12 : -4;
  const balanceOscillationDeg = timeSec < 1.2 ? 0 : Math.sin(timeSec * Math.PI * 7) * 32;

  // Strictly proportional involute gear ratios: 48T : 16T (-3x) : 32T (+1.5x)
  const gear48Angle = unwindProgress * 240;
  const gear16Angle = -(gear48Angle * (GEAR_SPEC.driverTeeth / GEAR_SPEC.idlerTeeth)) + 11.25;
  const gear32Angle = gear48Angle * (GEAR_SPEC.driverTeeth / GEAR_SPEC.cylinderGearTeeth);

  // Articulated origami crane lift & wing spread synchronized to 5 stages
  const pedestalLift =
    currentStage.id === "WindUp"
      ? windUpFactor * 4
      : currentStage.id === "GearCascade"
        ? 4 + ((timeSec - 1.4) / 1.6) * 20
        : currentStage.id === "CombPluck"
          ? 24 + Math.sin((timeSec - 3.0) * Math.PI * 2) * 3
          : currentStage.id === "HarmonicBloom"
            ? 28 + Math.sin((timeSec - 5.2) * Math.PI * 2) * 2.5
            : Math.max(2, 28 - ((timeSec - 6.8) / 1.2) * 26);

  const craneWingDeg =
    currentStage.id === "WindUp"
      ? -18 + windUpFactor * 6
      : currentStage.id === "GearCascade"
        ? -10 + ((timeSec - 1.4) / 1.6) * 22
        : currentStage.id === "CombPluck"
          ? 12 + Math.sin(timeSec * Math.PI * 2.4) * 14
          : currentStage.id === "HarmonicBloom"
            ? 28 + Math.sin((timeSec - 5.2) * Math.PI * 3) * 8
            : 18 - ((timeSec - 6.8) / 1.2) * 34;

  const craneNeckDeg =
    currentStage.id === "WindUp"
      ? 14
      : currentStage.id === "HarmonicBloom"
        ? -10
        : currentStage.id === "Cadence"
          ? 10
          : -2 + Math.sin(timeSec * Math.PI * 1.8) * 5;

  const selectHotspot = (hid: HotspotId) => {
    setSelectedHotspot(hid);
    if (syncHotspotStage) {
      const targetSec = HOTSPOT_INFO[hid]?.defaultTimeSec;
      if (typeof targetSec === "number") {
        setTimeSec(targetSec);
      }
    }
  };

  const handleToggleReducedMotion = () => {
    setReducedMotion((prev) => {
      const next = !prev;
      if (next) setPlaying(false);
      return next;
    });
  };

  const handleToggleAudio = () => {
    setAudioEnabled((prev) => {
      const next = !prev;
      if (next) {
        try {
          if (!audioCtxRef.current) {
            const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (AudioCtor) audioCtxRef.current = new AudioCtor();
          }
          if (audioCtxRef.current) {
            void audioCtxRef.current.resume();
            playMusicBoxChime(audioCtxRef.current, latestNote.freqHz);
          }
        } catch {
          // ignore
        }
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
      ? `FOCUS: 发条擒纵 · ${mainspringTurns.toFixed(1)}圈 · 摆轮${balanceOscillationDeg.toFixed(0)}°`
      : selectedHotspot === "gears"
        ? `FOCUS: 咬合轮系 · 48T:${gear48Angle.toFixed(0)}° · 16T:${gear16Angle.toFixed(0)}°`
        : selectedHotspot === "musicbox"
          ? `FOCUS: 音筒钢梳 · ♪${latestNote.note} (${Math.round(latestNote.freqHz)}Hz)`
          : `FOCUS: 机械纸鹤 · 抬升+${pedestalLift.toFixed(0)}px · 翼角${craneWingDeg.toFixed(0)}°`;

  const inspectorMetrics: string[] =
    selectedHotspot === "escapement"
      ? [`发条缠绕: ${mainspringTurns.toFixed(2)} 圈`, `摆轮摆角: ${balanceOscillationDeg.toFixed(1)}°`, `棘爪状态: ${currentStage.id === "WindUp" ? "棘齿蓄力中" : "稳压释放"}`]
      : selectedHotspot === "gears"
        ? [`48T 主动角: ${gear48Angle.toFixed(1)}°`, `16T 从动角: ${gear16Angle.toFixed(1)}°`, `齿比传速: 3 : 1 反向`]
        : selectedHotspot === "musicbox"
          ? [`当前音符: ♪ ${latestNote.note} (${latestNote.freqHz}Hz)`, `已奏响音符: ${playedNotesCount} / ${NOTES.length}`, `曲段乐思: ${latestNote.motif}`]
          : [`底座抬升: +${pedestalLift.toFixed(1)} px`, `双翼展角: ${craneWingDeg.toFixed(1)}°`, `乐章阶段: ${currentStage.labelZh}`];

  const gear48Path = useMemo(() => buildGearPath(48, 39, 10, 24, 5), []);
  const gear16Path = useMemo(() => buildGearPath(20, 14.5, 5, 8, 3), []);
  const gear32Path = useMemo(() => buildGearPath(35, 27.5, 7, 16, 4), []);

  return (
    <div data-reduced-motion={reducedMotion ? "true" : "false"} style={{ minHeight: "100vh" }}>
      <header className="header-bar">
        <div className="header-inner">
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Lumina Box · 星曜发条八音盒与机械纸鹤剧场</div>
            <div style={{ fontSize: 12, color: "#94A3B8" }}>
              Celestial Clockwork Music-Box Cutaway, Score-Driven Steel Comb &amp; Articulated Brass Origami Crane
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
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
              {reducedMotion ? "减弱动效：已开启" : "减弱动效模式"}
            </button>
            <button type="button" data-testid="export-spec-btn" className="btn" onClick={handleExportSpecJson}>
              导出规格 .json
            </button>
            <button type="button" data-testid="export-svg-btn" className="btn primary" onClick={handleExportSvg}>
              导出矢量图纸 .svg
            </button>
          </div>
        </div>
      </header>

      <main className="page-wrap">
        {/* 5 Live Telemetry HUD Cards */}
        <section className="hud-grid" aria-label="实时机械运行遥测">
          <div className="card">
            <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>时间刻度 (Timeline)</div>
            <div data-testid="hud-time" className="tabular-nums" style={{ fontSize: 22, fontWeight: 800, color: "#0284C7", marginTop: 2 }}>
              {timeSec.toFixed(1)}s / {DURATION.toFixed(1)}s
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>当前乐章阶段 (Stage)</div>
            <div data-testid="hud-stage" style={{ fontSize: 20, fontWeight: 800, color: "#0D9488", marginTop: 2 }}>
              {currentStage.id}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>音筒奏响音符 (Notes)</div>
            <div data-testid="hud-notes" className="tabular-nums" style={{ fontSize: 22, fontWeight: 800, color: "#D97706", marginTop: 2 }}>
              {playedNotesCount} / {NOTES.length}
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>纸鹤展翼角 (Crane Wing)</div>
            <div data-testid="hud-progress" className="tabular-nums" style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>
              {craneWingDeg.toFixed(0)}°
            </div>
          </div>
          <div className="card">
            <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>透视叠加层 (Layers)</div>
            <div data-testid="hud-layers" className="tabular-nums" style={{ fontSize: 22, fontWeight: 800, color: "#C2410C", marginTop: 2 }}>
              {visibleLayersCount} / 3
            </div>
          </div>
        </section>

        <section className="stage-layout">
          {/* Card 1: Interactive Mechanical Automaton SVG Stage */}
          <div className="card svg-stage-card" style={{ padding: 12 }}>
            <svg
              ref={svgRef}
              id="main-luminabox-svg"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 960 540"
              data-time-sec={timeSec.toFixed(2)}
              data-stage={currentStage.id}
              data-selected-hotspot={selectedHotspot}
              data-reduced-motion={reducedMotion ? "true" : "false"}
              style={{ width: "100%", height: "auto", display: "block", borderRadius: 10 }}
            >
              <defs>
                <radialGradient id="studioNightGrad" cx="50%" cy="34%" r="68%">
                  <stop offset="0%" stopColor="#172A46" />
                  <stop offset="55%" stopColor="#0D192E" />
                  <stop offset="100%" stopColor="#060D1A" />
                </radialGradient>
                <linearGradient id="domeGlassGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.22" />
                  <stop offset="45%" stopColor="#0F172A" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0.14" />
                </linearGradient>
                <linearGradient id="walnutGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#5C3422" />
                  <stop offset="22%" stopColor="#3F2216" />
                  <stop offset="100%" stopColor="#23120B" />
                </linearGradient>
                <linearGradient id="velvetBayGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#102C2E" />
                  <stop offset="100%" stopColor="#0A1D22" />
                </linearGradient>
                <linearGradient id="brassMetalGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FEF3C7" />
                  <stop offset="35%" stopColor="#F59E0B" />
                  <stop offset="80%" stopColor="#B45309" />
                  <stop offset="100%" stopColor="#78350F" />
                </linearGradient>
                <linearGradient id="cylinderDrumGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#78350F" />
                  <stop offset="28%" stopColor="#FCD34D" />
                  <stop offset="52%" stopColor="#FEF9C3" />
                  <stop offset="78%" stopColor="#D97706" />
                  <stop offset="100%" stopColor="#451A03" />
                </linearGradient>
                <linearGradient id="copperGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FDBA74" />
                  <stop offset="50%" stopColor="#EA580C" />
                  <stop offset="100%" stopColor="#9A3412" />
                </linearGradient>
                <linearGradient id="craneIvoryGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="65%" stopColor="#FEF3C7" />
                  <stop offset="100%" stopColor="#FDE68A" />
                </linearGradient>
                <radialGradient id="bloomAuraGrad" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FDE68A" stopOpacity={currentStage.id === "HarmonicBloom" ? "0.42" : "0.18"} />
                  <stop offset="65%" stopColor="#2DD4BF" stopOpacity={currentStage.id === "HarmonicBloom" ? "0.18" : "0.04"} />
                  <stop offset="100%" stopColor="#081221" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Night Sky Studio Canvas */}
              <rect x="0" y="0" width="960" height="540" rx="14" fill="url(#studioNightGrad)" />

              {/* Decorative Starry Backdrop */}
              <g pointerEvents="none" opacity="0.72">
                {[
                  [92, 88, 1.8], [160, 148, 1.2], [208, 72, 1.5], [786, 86, 1.7],
                  [856, 144, 1.3], [818, 224, 1.4], [124, 240, 1.3], [892, 268, 1.6],
                ].map(([sx, sy, sr], idx) => (
                  <circle key={idx} cx={sx} cy={sy} r={sr} fill="#FEF3C7" opacity={0.45 + ((idx % 3) * 0.2)} />
                ))}
              </g>

              {/* Top Clear Chinese Story Banner & Live Hotspot Callout (Non-overlapping y=12..40) */}
              <g pointerEvents="none">
                <rect x="18" y="12" width="594" height="28" rx="14" fill="#0F172A" fillOpacity="0.88" stroke="#334155" strokeWidth="1.2" />
                <text x="32" y="30" fill="#F8FAFC" fontFamily="PingFang SC, Inter, sans-serif" fontSize="11.5" fontWeight="700">
                  {stageMeta.story}
                </text>

                <rect x="622" y="12" width="320" height="28" rx="14" fill="#091524" fillOpacity="0.95" stroke={info.color} strokeWidth="1.5" />
                <circle cx="638" cy="26" r="4.5" fill={info.color} />
                <text
                  data-svg-focus-callout="true"
                  x="650"
                  y="30"
                  fill="#FEF3C7"
                  fontFamily="ui-monospace, monospace"
                  fontSize="10.8"
                  fontWeight="800"
                >
                  {focusCalloutLabel}
                </text>
              </g>

              {/* Cutaway Layer 3 (Optional): Brass Calibration Grids & Gear Pitch Circles */}
              {showRuler && (
                <g id="layer-ruler" data-svg-layer="ruler" pointerEvents="none">
                  <circle cx="362" cy="434" r="43.5" fill="none" stroke="#38BDF8" strokeDasharray="4 3" strokeWidth="1.2" opacity="0.6" />
                  <circle cx="418" cy="417" r="17.2" fill="none" stroke="#38BDF8" strokeDasharray="3 3" strokeWidth="1.2" opacity="0.6" />
                  <circle cx="466" cy="434" r="31.2" fill="none" stroke="#38BDF8" strokeDasharray="4 3" strokeWidth="1.2" opacity="0.6" />
                  <line x1="88" y1="530" x2="872" y2="530" stroke="#94A3B8" strokeWidth="1.4" opacity="0.7" />
                  {NOTES.map((n) => {
                    const bx = 92 + (n.beatSec / DURATION) * 776;
                    const struck = timeSec >= n.beatSec;
                    return (
                      <g key={n.id}>
                        <line x1={bx} y1="524" x2={bx} y2="534" stroke={struck ? "#FBBF24" : "#64748B"} strokeWidth={struck ? "2.4" : "1.4"} />
                      </g>
                    );
                  })}
                  <circle cx={92 + progress * 776} cy="530" r="4.5" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.4" />
                  <text x="878" y="534" fill="#93C5FD" fontFamily="monospace" fontSize="9.5" fontWeight="700">
                    {timeSec.toFixed(2)}s
                  </text>
                </g>
              )}

              {/* Arched Celestial Glass Bell Dome Behind & Around Crane */}
              <g pointerEvents="none">
                <circle cx="480" cy="196" r="136" fill="url(#bloomAuraGrad)" />
                <path
                  d="M 264 328 L 264 190 C 264 74, 696 74, 696 190 L 696 328 Z"
                  fill="url(#domeGlassGrad)"
                  stroke="#7DD3FC"
                  strokeOpacity="0.45"
                  strokeWidth="2.4"
                />
                {/* Glass dome specular highlight arc */}
                <path
                  d="M 284 300 L 284 192 C 284 114, 360 92, 422 88"
                  fill="none"
                  stroke="#E0F2FE"
                  strokeOpacity="0.45"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                {/* Top brass finial crown knob */}
                <rect x="466" y="70" width="28" height="10" rx="4" fill="url(#brassMetalGrad)" />
                <circle cx="480" cy="62" r="9" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.6" />
              </g>

              {/* Walnut & Brass Music-Box Cabinet Body */}
              <g id="cabinet-shell">
                <rect x="72" y="328" width="816" height="192" rx="14" fill="url(#walnutGrad)" stroke="#B45309" strokeWidth="2.6" />
                {/* Subtle woodgrain horizontal waves */}
                <path d="M 96 336 Q 280 332 480 336 T 864 336" fill="none" stroke="#78350F" strokeWidth="1.5" opacity="0.55" />
                <path d="M 96 510 Q 320 506 540 510 T 864 510" fill="none" stroke="#451A03" strokeWidth="2" opacity="0.6" />
                {/* Recessed Inner Emerald Velvet Soundboard Bay */}
                <rect x="90" y="346" width="780" height="152" rx="10" fill="url(#velvetBayGrad)" stroke="#D97706" strokeWidth="1.8" />
                {/* Compartment brass dividers */}
                <line x1="296" y1="346" x2="296" y2="498" stroke="#92400E" strokeWidth="2.2" />
                <line x1="538" y1="346" x2="538" y2="498" stroke="#92400E" strokeWidth="2.2" />
                {/* Turntable Platform Rim on Cabinet Roof */}
                <rect x="330" y="316" width="300" height="14" rx="7" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.2" />
                <rect x="366" y="312" width="228" height="6" rx="3" fill="#0F3B3E" stroke="#2DD4BF" strokeWidth="1" />
                {/* Engraved Brass Nameplate */}
                <rect x="404" y="502" width="152" height="15" rx="4" fill="url(#brassMetalGrad)" />
                <text x="480" y="512.5" textAnchor="middle" fill="#23120B" fontFamily="monospace" fontSize="9.2" fontWeight="800">
                  LUMINA BOX · CALIBRE No.08
                </text>
              </g>

              {/* HOTSPOT 1: Mainspring Barrel, Winding Key & Swiss Escapement (Bay 1: x=92..294) */}
              <g
                data-hotspot="escapement"
                className={focusClass("escapement")}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("escapement")}
              >
                <rect x="24" y="348" width="270" height="148" fill="transparent" />
                <text x="104" y="360" fill="#FDBA74" fontFamily="PingFang SC, sans-serif" fontSize="11.5" fontWeight="700">
                  1. 发条盒与擒纵机构
                </text>

                {/* Side Brass Winding Key protruding left of cabinet */}
                <g transform="translate(72, 424)">
                  <rect x="-26" y="-4" width="28" height="8" rx="2" fill="url(#brassMetalGrad)" />
                  <g transform={`translate(-32, 0) scale(1, ${windingKeyScaleY})`}>
                    <ellipse cx="-8" cy="-9" rx="11" ry="8" fill="none" stroke="#FBBF24" strokeWidth="4.2" />
                    <ellipse cx="-8" cy="9" rx="11" ry="8" fill="none" stroke="#FBBF24" strokeWidth="4.2" />
                  </g>
                </g>

                {/* Ratchet Barrel Housing + Coiled Archimedean Copper Mainspring */}
                <g transform={`translate(164, 426) rotate(${-unwindProgress * 120})`}>
                  <path d={buildGearPath(46, 40, 36, 20, 0)} fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1" />
                </g>
                <circle cx="164" cy="426" r="38" fill="#180D08" stroke="#EA580C" strokeWidth="2.4" />
                <path
                  d={buildSpiralPath(164, 426, 7, 34, mainspringTurns, -windUpFactor * 5)}
                  fill="none"
                  stroke="url(#copperGrad)"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
                <circle cx="164" cy="426" r="7.5" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.2" />

                {/* Pivoted Steel Click Pawl latching ratchet wheel */}
                <g transform={`translate(198, 384) rotate(${pawlAngle})`}>
                  <path d="M 0 0 L -22 14 L -16 20 L 6 5 Z" fill="#CBD5E1" stroke="#0F172A" strokeWidth="1" />
                  <circle cx="0" cy="0" r="3.5" fill="#F59E0B" />
                </g>

                {/* Swiss Lever Escapement & Oscillating Balance Wheel */}
                <g transform={`translate(248, 422) rotate(${balanceOscillationDeg})`}>
                  <circle cx="0" cy="0" r="28" fill="none" stroke="url(#brassMetalGrad)" strokeWidth="4.5" />
                  <line x1="-26" y1="0" x2="26" y2="0" stroke="#FDE68A" strokeWidth="2.6" />
                  <line x1="0" y1="-26" x2="0" y2="26" stroke="#FDE68A" strokeWidth="2.6" />
                  {/* Fine copper concentric hairspring inside balance */}
                  <path d={buildSpiralPath(0, 0, 3, 14, 2.5, 0)} fill="none" stroke="#FB923C" strokeWidth="1.4" />
                  <circle cx="0" cy="0" r="4" fill="#EF4444" stroke="#FECACA" strokeWidth="1" />
                </g>

                {selectedHotspot === "escapement" && (
                  <>
                    <circle cx="164" cy="426" r="52" fill="none" stroke="#FB923C" strokeWidth="2.8" className="hotspot-pulse" />
                    <path d="M 96 368 L 96 354 L 112 354 M 272 354 L 288 354 L 288 368 M 96 476 L 96 490 L 112 490 M 272 490 L 288 490 L 288 476" fill="none" stroke="#EA580C" strokeWidth="2.4" />
                  </>
                )}
              </g>

              {/* HOTSPOT 2: Coupled Brass Meshing Gear Train 48T : 16T : 32T (Bay 2: x=300..534) */}
              <g
                data-hotspot="gears"
                className={focusClass("gears")}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("gears")}
              >
                <rect x="300" y="348" width="234" height="148" fill="transparent" />
                <text x="312" y="360" fill="#7DD3FC" fontFamily="PingFang SC, sans-serif" fontSize="11.5" fontWeight="700">
                  2. 48T:16T:32T 咬合轮系
                </text>

                {/* Lifting Push-Rod Connecting 32T Crank to Central Turntable Pedestal */}
                <line
                  x1={466 + Math.cos((gear32Angle * Math.PI) / 180) * 14}
                  y1={434 + Math.sin((gear32Angle * Math.PI) / 180) * 14}
                  x2="480"
                  y2={318 - pedestalLift}
                  stroke="#CBD5E1"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                />

                {/* 48T Driver Gear */}
                <g data-gear="48T" transform={`translate(362, 434) rotate(${gear48Angle})`}>
                  <path d={gear48Path} fill="url(#brassMetalGrad)" fillRule="evenodd" stroke="#FEF3C7" strokeWidth="0.9" />
                  <circle cx="0" cy="0" r="7" fill="#E2E8F0" />
                  <circle cx="0" cy="0" r="3.5" fill="#DC2626" />
                </g>

                {/* 16T Idler Pinion (rotates counter-clockwise at -3x angle) */}
                <g data-gear="16T" transform={`translate(418, 417) rotate(${gear16Angle})`}>
                  <path d={gear16Path} fill="#38BDF8" fillRule="evenodd" stroke="#E0F2FE" strokeWidth="0.9" />
                  <circle cx="0" cy="0" r="4.5" fill="#0F172A" />
                  <circle cx="0" cy="0" r="2.2" fill="#EF4444" />
                </g>

                {/* 32T Cylinder Drive Gear (rotates clockwise at +1.5x angle) */}
                <g data-gear="32T" transform={`translate(466, 434) rotate(${gear32Angle})`}>
                  <path d={gear32Path} fill="url(#brassMetalGrad)" fillRule="evenodd" stroke="#FEF3C7" strokeWidth="0.9" />
                  <circle cx="14" cy="0" r="3.2" fill="#E2E8F0" />
                  <circle cx="0" cy="0" r="5.5" fill="#E2E8F0" />
                  <circle cx="0" cy="0" r="2.8" fill="#DC2626" />
                </g>

                {selectedHotspot === "gears" && (
                  <>
                    <rect x="308" y="370" width="216" height="122" rx="10" fill="none" stroke="#38BDF8" strokeWidth="2.8" className="hotspot-pulse" />
                    <path d="M 304 380 L 304 366 L 320 366 M 514 366 L 530 366 L 530 380 M 304 478 L 304 492 L 320 492 M 514 492 L 530 492 L 530 478" fill="none" stroke="#0284C7" strokeWidth="2.4" />
                  </>
                )}
              </g>

              {/* HOTSPOT 3: Pinned Brass Music Cylinder & 12 Cantilevered Steel Comb Tines (Bay 3: x=542..864) */}
              <g
                data-hotspot="musicbox"
                className={focusClass("musicbox")}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("musicbox")}
              >
                <rect x="542" y="348" width="322" height="148" fill="transparent" />
                <text x="554" y="360" fill="#FDE68A" fontFamily="PingFang SC, sans-serif" fontSize="11.5" fontWeight="700">
                  3. 乐谱滚筒与 12 音钢梳
                </text>

                {/* Horizontal Steel Axle & Pinned Brass Music Cylinder */}
                <rect x="550" y="394" width="174" height="8" rx="3" fill="#CBD5E1" />
                <rect x="562" y="376" width="150" height="44" rx="8" fill="url(#cylinderDrumGrad)" stroke="#FDE68A" strokeWidth="1.4" />

                {/* Rotating Brass Melody Pins Mapped to the 16 Score Events */}
                {NOTES.map((note) => {
                  const pinX = 574 + note.tineIndex * 11.4;
                  const relAngle = (note.beatSec - timeSec) * ((Math.PI * 2) / DURATION) * 1.45;
                  const visCos = Math.cos(relAngle);
                  if (visCos < 0.05) return null;
                  const pinY = 398 + Math.sin(relAngle) * 19;
                  const isPlucking = Math.abs(timeSec - note.beatSec) <= 0.12;
                  return (
                    <circle
                      key={note.id}
                      data-cylinder-pin={note.id}
                      cx={pinX}
                      cy={pinY}
                      r={isPlucking ? 3.5 : 2.3}
                      fill={isPlucking ? "#FFFFFF" : "#FEF08A"}
                      opacity={0.35 + visCos * 0.65}
                      stroke="#78350F"
                      strokeWidth="0.7"
                    />
                  );
                })}

                {/* Brushed Steel Comb Bedplate at bottom */}
                <rect x="560" y="474" width="154" height="16" rx="4" fill="#475569" stroke="#CBD5E1" strokeWidth="1.2" />
                <circle cx="570" cy="482" r="2.5" fill="#F59E0B" />
                <circle cx="704" cy="482" r="2.5" fill="#F59E0B" />

                {/* 12 Graduated Cantilever Steel Comb Tines with Physics Deflection */}
                {COMB_TINES.map((tine) => {
                  const baseX = 574 + tine.index * 11.4;
                  const baseY = 474;
                  // Authentic diagonal comb length: low bass left shorter/longer? Left long (y=414), right bright treble (y=424)
                  const tipY = 414 + tine.index * 0.85;
                  const activeNote = activePluckedNotes.find((n) => n.tineIndex === tine.index);
                  let tipDx = 0;
                  if (activeNote) {
                    const dt = timeSec - activeNote.beatSec;
                    tipDx = dt <= 0.05 ? 4.8 : Math.exp(-dt * 15) * Math.cos(dt * 52) * 4.5;
                  }
                  const ctrlY = (baseY + tipY) / 2;
                  return (
                    <g key={tine.index}>
                      <path
                        data-comb-tine={tine.index}
                        data-active-tine={activeNote ? "true" : "false"}
                        d={`M ${baseX} ${baseY} Q ${baseX + tipDx * 0.35} ${ctrlY} ${(baseX + tipDx).toFixed(2)} ${tipY}`}
                        fill="none"
                        stroke={activeNote ? "#FDE047" : "#CBD5E1"}
                        strokeWidth={activeNote ? "3.6" : "2.8"}
                        strokeLinecap="round"
                      />
                      {activeNote && (
                        <circle cx={baseX + tipDx} cy={tipY} r="4.2" fill="#FEF08A" />
                      )}
                    </g>
                  );
                })}

                {/* Side Note Pitch Readout Badge inside Bay 3 */}
                <g transform="translate(734, 378)">
                  <rect x="0" y="0" width="120" height="106" rx="8" fill="#091524" stroke="#D97706" strokeWidth="1.4" />
                  <text x="12" y="22" fill="#94A3B8" fontFamily="PingFang SC, sans-serif" fontSize="10.5" fontWeight="700">
                    实时发声简谱
                  </text>
                  <text x="12" y="52" fill="#FDE047" fontFamily="monospace" fontSize="22" fontWeight="800">
                    ♪ {latestNote.note}
                  </text>
                  <text x="12" y="72" fill="#BAE6FD" fontFamily="monospace" fontSize="11" fontWeight="700">
                    {latestNote.freqHz.toFixed(0)} Hz
                  </text>
                  <text x="12" y="92" fill="#5EEAD4" fontFamily="PingFang SC, sans-serif" fontSize="10.5" fontWeight="700">
                    {latestNote.motif} ({playedNotesCount}/{NOTES.length})
                  </text>
                </g>

                {selectedHotspot === "musicbox" && (
                  <>
                    <rect x="548" y="370" width="178" height="124" rx="10" fill="none" stroke="#FBBF24" strokeWidth="2.8" className="hotspot-pulse" />
                    <path d="M 544 368 L 544 354 L 560 354 M 844 354 L 860 354 L 860 368 M 544 476 L 544 490 L 560 490 M 844 490 L 860 490 L 860 476" fill="none" stroke="#F59E0B" strokeWidth="2.4" />
                  </>
                )}
              </g>

              {/* HOTSPOT 4: Articulated Golden-Porcelain Origami Crane under Glass Dome */}
              <g
                data-hotspot="crane"
                data-crane-wing-deg={craneWingDeg.toFixed(2)}
                className={focusClass("crane")}
                transform={`translate(480, ${258 - pedestalLift})`}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("crane")}
              >
                <rect x="-135" y="-128" width="270" height="190" fill="transparent" />

                {/* Fluted Brass Telescopic Pedestal Column */}
                <rect x="-12" y="18" width="24" height={44 + pedestalLift} rx="4" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1" />
                <ellipse cx="0" cy="18" rx="34" ry="8" fill="url(#brassMetalGrad)" stroke="#FEF3C7" strokeWidth="1.2" />

                {/* Far Wing (darker warm ivory behind body for 3D depth) */}
                <g transform={`translate(-6, -12) rotate(${-craneWingDeg * 0.92})`}>
                  <polygon points="0,0 -74,-48 -42,-78 14,-20" fill="#FDE68A" stroke="#D97706" strokeWidth="1.6" />
                  <polygon points="-74,-48 -110,-64 -68,-88 -42,-78" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.4" />
                </g>

                {/* Sculpted Tail Plume Fan */}
                <g transform={`translate(-28, 0) rotate(${craneWingDeg * 0.25})`}>
                  <polygon points="0,0 -44,-22 -52,-46 -18,-18" fill="url(#craneIvoryGrad)" stroke="#F59E0B" strokeWidth="1.6" />
                  <polygon points="0,0 -52,-46 -32,-56 -8,-14" fill="#14B8A6" fillOpacity="0.32" stroke="#5EEAD4" strokeWidth="1.3" />
                </g>

                {/* Crane Geometric Faceted Torso + Exposed Brass Pinion Jewel on Chest */}
                <polygon points="-36,6 0,-18 38,2 8,22 -24,18" fill="url(#craneIvoryGrad)" stroke="#D97706" strokeWidth="1.8" />
                <polygon points="-24,18 8,22 38,2 10,8" fill="#F59E0B" fillOpacity="0.28" />
                <circle cx="4" cy="4" r="6" fill="#0F3B3E" stroke="#F59E0B" strokeWidth="1.5" />
                <circle cx="4" cy="4" r="2.5" fill="#2DD4BF" />

                {/* Articulated Neck, Crown Crest & Beak */}
                <g transform={`translate(28, -2) rotate(${craneNeckDeg})`}>
                  <polygon points="-6,6 10,-48 22,-42 8,10" fill="url(#craneIvoryGrad)" stroke="#D97706" strokeWidth="1.6" />
                  {/* Crane Head & Golden Beak */}
                  <polygon points="10,-48 26,-62 46,-54 22,-42" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="1.6" />
                  <polygon points="26,-62 56,-56 24,-48" fill="#F59E0B" />
                  <circle cx="24" cy="-54" r="2.6" fill="#EF4444" />
                  <circle cx="2" cy="4" r="3" fill="#B45309" stroke="#FEF3C7" strokeWidth="1" />
                </g>

                {/* Near Wing Primary & Articulated Outer Wingtip */}
                <g transform={`translate(4, -6) rotate(${-craneWingDeg})`}>
                  <polygon points="0,0 -52,-54 -8,-84 22,-18" fill="url(#craneIvoryGrad)" stroke="#D97706" strokeWidth="1.8" />
                  <polygon points="-8,-84 -42,-104 -92,-76 -52,-54" fill="#FFFFFF" stroke="#F59E0B" strokeWidth="1.6" />
                  <line x1="0" y1="0" x2="-52" y2="-54" stroke="#B45309" strokeWidth="1.4" />
                  <circle cx="0" cy="0" r="3.4" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="1" />
                </g>

                {selectedHotspot === "crane" && (
                  <>
                    <circle cx="0" cy="-26" r="96" fill="none" stroke="#2DD4BF" strokeWidth="2.8" className="hotspot-pulse" />
                    <path d="M -112 -96 L -112 -112 L -94 -112 M 94 -112 L 112 -112 L 112 -96 M -112 24 L -112 40 L -94 40 M 94 40 L 112 40 L 112 24" fill="none" stroke="#14B8A6" strokeWidth="2.5" />
                  </>
                )}
              </g>

              {/* Cutaway Layer 1 (Optional): Acoustic Resonance Ripples & Rising Note Arcs */}
              {showAcoustic && (
                <g id="layer-acoustic" data-svg-layer="acoustic" pointerEvents="none">
                  {activePluckedNotes.map((n) => {
                    const dt = timeSec - n.beatSec;
                    const px = 574 + n.tineIndex * 11.4;
                    const py = 414 + n.tineIndex * 0.85;
                    const waveR = 10 + dt * 62;
                    const fade = Math.max(0.15, 1 - dt * 2.1);
                    return (
                      <g key={`wave-${n.id}`} opacity={fade}>
                        <circle cx={px} cy={py} r={waveR} fill="none" stroke="#FDE047" strokeWidth="2.2" />
                        <circle cx={px} cy={py} r={waveR * 0.55} fill="none" stroke="#5EEAD4" strokeWidth="1.5" />
                        <path
                          d={`M ${px} ${py - 8} Q ${px - 60} ${py - 120} 480 ${232 - pedestalLift}`}
                          fill="none"
                          stroke="#FDE68A"
                          strokeDasharray="4 4"
                          strokeWidth="1.8"
                          opacity="0.7"
                        />
                        <text x={px - 10} y={294 - dt * 42} fill="#FEF08A" fontFamily="monospace" fontSize="13" fontWeight="800">
                          ♪ {n.note}
                        </text>
                      </g>
                    );
                  })}
                  {/* Ambient harmonic halo during HarmonicBloom */}
                  {currentStage.id === "HarmonicBloom" && (
                    <circle
                      cx="480"
                      cy={226 - pedestalLift}
                      r={104 + Math.sin(timeSec * 8) * 6}
                      fill="none"
                      stroke="#5EEAD4"
                      strokeDasharray="8 5"
                      strokeWidth="2"
                      opacity="0.65"
                    />
                  )}
                </g>
              )}

              {/* Cutaway Layer 2 (Optional): Torque Force-Flow Vectors & Gear Rotation Arcs */}
              {showTorque && (
                <g id="layer-torque" data-svg-layer="torque" pointerEvents="none">
                  {/* CW Arc on 48T Gear */}
                  <path d="M 326 404 A 46 46 0 0 1 394 400" fill="none" stroke="#38BDF8" strokeWidth="2.8" />
                  <polygon points="392,395 400,402 390,405" fill="#38BDF8" />
                  {/* CCW Arc on 16T Pinion */}
                  <path d="M 440 420 A 20 20 0 0 0 406 406" fill="none" stroke="#F472B6" strokeWidth="2.5" />
                  <polygon points="408,401 402,409 412,411" fill="#F472B6" />
                  {/* Vertical Piston Force Arrow pushing Crane Turret */}
                  <line x1="504" y1="312" x2="504" y2={266 - pedestalLift} stroke="#2DD4BF" strokeWidth="2.6" strokeDasharray="5 3" />
                  <polygon points={`499,${270 - pedestalLift} 504,${258 - pedestalLift} 509,${270 - pedestalLift}`} fill="#2DD4BF" />
                  <text x="518" y="302" fill="#5EEAD4" fontFamily="monospace" fontSize="10" fontWeight="800">
                    TORQUE LIFT
                  </text>
                </g>
              )}
            </svg>
          </div>

          {/* Card 2: Timeline Playback Controls & 5 Stage Bookmarks */}
          <div className="card controls-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  data-testid="play-pause-btn"
                  className="btn primary"
                  disabled={reducedMotion}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? "暂停播放" : "播放动画"}
                </button>
                <button
                  type="button"
                  data-testid="reset-btn"
                  className="btn"
                  onClick={() => {
                    setPlaying(false);
                    setTimeSec(0);
                  }}
                >
                  重置 0.0s
                </button>
              </div>

              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>倍速：</span>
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
              aria-label="时间轴滑块"
              type="range"
              min={0}
              max={DURATION}
              step={0.1}
              value={timeSec}
              onChange={(e) => {
                setPlaying(false);
                setTimeSec(Number(e.target.value));
              }}
              style={{ width: "100%", accentColor: "#2563EB", marginBottom: 10 }}
            />

            <div className="stage-bookmarks">
              {tokens.timeline.stages.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  data-stage-bookmark={st.id}
                  className={`btn ${currentStage.id === st.id ? "active" : ""}`}
                  onClick={() => setTimeSec(st.bookmarkSec)}
                >
                  <div>{st.labelZh}</div>
                  <div style={{ fontSize: 10, opacity: 0.85 }}>{st.id} ({st.bookmarkSec}s)</div>
                </button>
              ))}
            </div>
          </div>

          {/* Right Rail: Tinted Mechanical Inspector + 3 Cutaway Layer Toggles + Stage Readout */}
          <div className="right-rail">
            <div
              className="card"
              data-testid="hotspot-inspector"
              style={{
                background: info.bgTint,
                borderColor: info.color,
                borderWidth: "1.5px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#475569" }}>
                  机关构造检视器（{syncHotspotStage ? "切换联动阶段时间" : "已锁定当前帧"}）
                </div>
                <button
                  type="button"
                  data-testid="hotspot-stage-sync-btn"
                  className={`btn ${syncHotspotStage ? "active" : ""}`}
                  style={{ fontSize: 11, padding: "3px 8px" }}
                  onClick={() => setSyncHotspotStage((v) => !v)}
                >
                  {syncHotspotStage ? "切热点跳阶段：开启" : "切热点跳阶段：锁定当前帧"}
                </button>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
                {(["escapement", "gears", "musicbox", "crane"] as const).map((hid) => (
                  <button
                    key={hid}
                    type="button"
                    data-hotspot-btn={hid}
                    className={`btn ${selectedHotspot === hid ? "primary" : ""}`}
                    style={
                      selectedHotspot === hid
                        ? { background: HOTSPOT_INFO[hid].color, borderColor: HOTSPOT_INFO[hid].color, color: "#ffffff" }
                        : undefined
                    }
                    onClick={() => selectHotspot(hid)}
                  >
                    {hid === "escapement" ? "发条擒纵" : hid === "gears" ? "咬合齿轮" : hid === "musicbox" ? "音筒钢梳" : "机械纸鹤"}
                  </button>
                ))}
              </div>
              <div style={{ borderLeft: `4px solid ${info.color}`, paddingLeft: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                  <HotspotMiniDiagram hotspot={selectedHotspot} gearAngle={gear48Angle} wingDeg={craneWingDeg} />
                  <div>
                    <h2 data-testid="inspector-title" style={{ margin: "0 0 2px", fontSize: 17 }}>
                      {info.title}
                    </h2>
                    <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>{info.titleEn}</div>
                  </div>
                </div>
                <p style={{ margin: "0 0 10px", fontSize: 13, lineHeight: 1.55, color: "#334155" }}>{info.role}</p>
                <div data-testid="inspector-live-metrics" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {inspectorMetrics.map((m) => (
                    <span
                      key={m}
                      className="tabular-nums"
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: "#0F172A",
                        background: "#FFFFFF",
                        border: `1px solid ${info.color}`,
                        borderRadius: 999,
                        padding: "3px 9px",
                      }}
                    >
                      {m}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 8 }}>
                SVG 剖面透视图层开关（Cutaway Overlays）
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button
                  type="button"
                  data-layer-toggle="acoustic"
                  className={`btn ${showAcoustic ? "active" : ""}`}
                  style={{ textAlign: "left" }}
                  onClick={() => setShowAcoustic((v) => !v)}
                >
                  {showAcoustic ? "✓ 声学共鸣与音符波纹 (Acoustic Waves)" : "○ 声学共鸣与音符波纹 (Acoustic Waves)"}
                </button>
                <button
                  type="button"
                  data-layer-toggle="torque"
                  className={`btn ${showTorque ? "active" : ""}`}
                  style={{ textAlign: "left" }}
                  onClick={() => setShowTorque((v) => !v)}
                >
                  {showTorque ? "✓ 齿轮扭矩与力流矢 (Torque Vectors)" : "○ 齿轮扭矩与力流矢 (Torque Vectors)"}
                </button>
                <button
                  type="button"
                  data-layer-toggle="ruler"
                  className={`btn ${showRuler ? "active" : ""}`}
                  style={{ textAlign: "left" }}
                  onClick={() => setShowRuler((v) => !v)}
                >
                  {showRuler ? "✓ 节拍音轨与工艺标尺 (Score Ruler)" : "○ 节拍音轨与工艺标尺 (Score Ruler)"}
                </button>
              </div>
            </div>

            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>当前阶段与机关耦合解读</span>
                <span className="mech-pill active tabular-nums">
                  ♪ {latestNote.note} · {Math.round(latestNote.freqHz)} Hz
                </span>
              </div>
              <div style={{ fontSize: 12.5, lineHeight: 1.5, color: "#334155", marginBottom: 8 }}>{stageMeta.story}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="mech-pill">发条盒：{stageMeta.mech.barrel}</span>
                <span className="mech-pill">齿轮组：{stageMeta.mech.gear}</span>
                <span className="mech-pill">机械鹤：{stageMeta.mech.crane}</span>
              </div>
              {exportStatus && (
                <div data-testid="export-svg-status" style={{ marginTop: 10, fontSize: 12, color: "#0D9488", fontWeight: 700 }}>
                  {exportStatus}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
