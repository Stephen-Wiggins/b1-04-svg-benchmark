import { useEffect, useMemo, useRef, useState } from "react";
import tokens from "./tokens.json";
import seqData from "./translation_sequence.json";

type HotspotId = "mrna" | "ribosome" | "trna" | "atp";

type TrackCodon =
  | { code: string; kind: "amino_acid"; aa: string; fullName: string; massDa: number; releaseFactor: null; color: string }
  | { code: "UGA"; kind: "stop_codon"; aa: null; fullName: string; massDa: null; releaseFactor: "eRF1"; color: string };

const CODING_CODONS = seqData.codingCodons as Extract<TrackCodon, { kind: "amino_acid" }>[];
const STOP_CODON = seqData.stopCodon as Extract<TrackCodon, { kind: "stop_codon" }>;
const MRNA_TRACK: TrackCodon[] = [...CODING_CODONS, STOP_CODON];
const STAGE_SUMMARIES = seqData.stageDetails as Record<string, { zh: string; sites: { e: string; p: string; a: string } }>;
const HOTSPOT_INFO = seqData.hotspots as Record<
  HotspotId,
  { title: string; titleEn: string; role: string; metric: string; color: string; bgTint: string; defaultStageId: string; defaultTimeSec: number }
>;

const DURATION = tokens.timeline.durationSec;

function HotspotMiniDiagram({ hotspot, angleDeg, progressPct }: { hotspot: HotspotId; angleDeg: number; progressPct: number }) {
  if (hotspot === "ribosome") {
    return (
      <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="10" fill="#0F172A" />
        <path d="M 10 31 C 10 13, 50 13, 50 31 Z" fill="#1E3A4C" stroke="#2DD4BF" strokeWidth="2.5" />
        <rect x="18" y="21" width="6" height="7" rx="1.5" fill="#5EEAD4" opacity="0.8" />
        <rect x="27" y="21" width="6" height="7" rx="1.5" fill="#5EEAD4" />
        <rect x="36" y="21" width="6" height="7" rx="1.5" fill="#5EEAD4" opacity="0.8" />
        <ellipse cx="30" cy="40" rx="18" ry="8" fill="#162844" stroke="#38BDF8" strokeWidth="2.2" />
      </svg>
    );
  }
  if (hotspot === "mrna") {
    return (
      <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="10" fill="#0F172A" />
        <path d="M 6 32 Q 18 18 30 32 T 54 32" fill="none" stroke="#38BDF8" strokeWidth="4.5" strokeLinecap="round" />
        <rect x="11" y="38" width="12" height="9" rx="2.5" fill="#1E3A8A" stroke="#60A5FA" strokeWidth="1.2" />
        <rect x="26" y="38" width="12" height="9" rx="2.5" fill="#2563EB" stroke="#93C5FD" strokeWidth="1.5" />
        <text x="30" y="16" textAnchor="middle" fill="#BAE6FD" fontFamily="monospace" fontSize="9" fontWeight="800">
          {progressPct}%
        </text>
      </svg>
    );
  }
  if (hotspot === "trna") {
    return (
      <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="10" fill="#0F172A" />
        <g transform={`translate(24, 44) rotate(${angleDeg * 0.6})`}>
          <path d="M -5 0 L 5 0 M 0 0 L 6 -22 L 18 -28" fill="none" stroke="#A78BFA" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="19" cy="-29" r="6" fill="#7C3AED" stroke="#F5F3FF" strokeWidth="1.5" />
        </g>
        <path d="M 10 46 A 20 20 0 0 1 28 24" fill="none" stroke="#DDD6FE" strokeDasharray="2 2" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg data-testid="inspector-mini-svg" width="54" height="54" viewBox="0 0 60 60" aria-hidden="true">
      <rect width="60" height="60" rx="10" fill="#0F172A" />
      <circle cx="30" cy="30" r="21" fill="none" stroke="#FCD34D" strokeDasharray="4 3" strokeWidth="1.6" />
      <circle cx="30" cy="30" r="12" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2" />
      <text x="30" y="33.5" textAnchor="middle" fill="#081221" fontFamily="monospace" fontSize="9.5" fontWeight="800">
        ATP
      </text>
    </svg>
  );
}

export function App() {
  const [timeSec, setTimeSec] = useState<number>(4.0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>("ribosome");
  const [syncHotspotStage, setSyncHotspotStage] = useState<boolean>(true);
  const [spotlightMode, setSpotlightMode] = useState<boolean>(true);
  const [showBonds, setShowBonds] = useState<boolean>(true);
  const [showVectors, setShowVectors] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    try {
      return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    } catch {
      return false;
    }
  });
  const [exportStatus, setExportStatus] = useState<string>("");
  const svgRef = useRef<SVGSVGElement | null>(null);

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

  const peptideCount = Math.min(8, Math.floor(progress * 8.5));
  const mrnaPct = Math.round(progress * 100);
  const visibleLayersCount = [showBonds, showVectors, showGrid].filter(Boolean).length;
  const activeCodonIdx =
    currentStage.id === "Termination"
      ? MRNA_TRACK.length - 1
      : Math.min(CODING_CODONS.length - 1, Math.floor((timeSec / 6.6) * CODING_CODONS.length));
  const activeCodon = MRNA_TRACK[activeCodonIdx];
  const isTermination = currentStage.id === "Termination";
  const stageMeta = STAGE_SUMMARIES[currentStage.id] ?? STAGE_SUMMARIES.Initiation;

  // Derived SVG procedural transforms + stage-distinct conformations
  const ribosomeX = 280 + progress * 240;
  const trnaAngle = -22 + Math.sin(progress * Math.PI * 4) * 18;
  const dashOffset = -(progress * 260);
  const baseGap = Math.abs(Math.sin(progress * Math.PI * 5)) * 8;
  const subunitGap =
    currentStage.id === "Initiation"
      ? 14
      : currentStage.id === "Termination"
        ? 11
        : baseGap;
  const catalyticGlow = currentStage.id === "PeptideBond" ? 1.35 : currentStage.id === "Docking" ? 0.95 : 0.45;
  const energyPulseT = (progress * 4) % 1;

  const peptidePoints = useMemo(() => {
    return Array.from({ length: peptideCount }, (_, idx) => {
      const px = ribosomeX - 48 - idx * 27;
      const py = 148 - idx * 12 + Math.sin(idx * 1.15 + progress * 4) * 6;
      return { idx, px, py, codon: CODING_CODONS[idx % CODING_CODONS.length] };
    });
  }, [peptideCount, ribosomeX, progress]);

  const peptidePath = useMemo(() => {
    if (peptidePoints.length < 2) return "";
    return peptidePoints.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.px.toFixed(1)} ${pt.py.toFixed(1)}`).join(" ");
  }, [peptidePoints]);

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

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgText = serializer.serializeToString(svgRef.current);
    const blob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `biosynth-frame-${timeSec.toFixed(2)}s.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`已导出帧快照 .svg（时间点 ${timeSec.toFixed(2)}s · 阶段 ${currentStage.id}，字节数 ${svgText.length}）`);
  };

  const handleExportSpecJson = () => {
    const payload = {
      lab: "BioSynth Helix Lab",
      timeSec: Number(timeSec.toFixed(2)),
      stage: currentStage.id,
      activeCodon,
      selectedHotspot,
      spotlightMode,
      peptideCount,
      aminoAcids: peptidePoints.map((pt) => pt.codon.aa),
      terminationFactorActive: isTermination,
      ribosomeX: Number(ribosomeX.toFixed(2)),
      layers: { bonds: showBonds, vectors: showVectors, grid: showGrid },
      reducedMotion,
    };
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `biosynth-spec-${timeSec.toFixed(2)}s.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`已导出关键帧规格 .json（${timeSec.toFixed(2)}s · ${currentStage.id} · ${activeCodon.code}）`);
  };

  const info = HOTSPOT_INFO[selectedHotspot];
  const focusClass = (id: HotspotId) =>
    !spotlightMode ? "spotlight-focus" : selectedHotspot === id ? "spotlight-focus" : "spotlight-dim";

  const focusCalloutLabel =
    selectedHotspot === "ribosome"
      ? `FOCUS: 80S RIBOSOME · X=${Math.round(ribosomeX)} · GAP=${subunitGap.toFixed(0)}px`
      : selectedHotspot === "mrna"
        ? `FOCUS: mRNA STRAND · ${mrnaPct}% · ${activeCodon.code}`
        : selectedHotspot === "trna"
          ? `FOCUS: tRNA ARM · θ=${trnaAngle.toFixed(1)}° · A-SITE`
          : "FOCUS: ATP/GTP CONDUIT · ΔG=-30.5 kJ/mol";

  const inspectorMetrics: string[] =
    selectedHotspot === "ribosome"
      ? [`中心坐标 X: ${ribosomeX.toFixed(0)} px`, `亚基间隙: ${subunitGap.toFixed(1)} px`, `阶段腔室: ${currentStage.id}`]
      : selectedHotspot === "mrna"
        ? [`推进进度: ${mrnaPct}%`, `活跃密码子: ${activeCodon.code}`, `序列跨度: 27 nt`]
        : selectedHotspot === "trna"
          ? [`旋转摆角: ${trnaAngle.toFixed(1)}°`, `停靠位点: ${stageMeta.sites.a}`, `氨基酸总数: ${peptideCount}/8`]
          : [`脉冲相位: ${energyPulseT.toFixed(2)}`, `供能速率: 2 GTP+ATP`, `方向: ATP→A位点`];

  return (
    <div data-reduced-motion={reducedMotion ? "true" : "false"} style={{ minHeight: "100vh" }}>
      <header className="header-bar">
        <div className="header-inner">
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>BioSynth Helix · 交互式 SVG 分子装配动画实验室</div>
            <div style={{ fontSize: 12, color: "#94A3B8" }}>
              Procedural SVG Keyframe Timeline, Hotspot Spotlight &amp; Pure Vector Snapshot Export
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              data-testid="spotlight-toggle-btn"
              className={`btn ${spotlightMode ? "active" : ""}`}
              onClick={() => setSpotlightMode((v) => !v)}
            >
              {spotlightMode ? "热点聚光：开启" : "热点聚光：关闭"}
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
              导出当前帧 .svg
            </button>
          </div>
        </div>
      </header>

      <main className="page-wrap">
        {/* HUD Telemetry Strip */}
        <section className="hud-grid">
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: "#475569" }}>当前时间 (Timeline)</div>
            <div className="tabular-nums" data-testid="hud-time" style={{ fontSize: 22, fontWeight: 800, color: "#2563EB" }}>
              {timeSec.toFixed(1)}s / 8.0s
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: "#475569" }}>当前关键帧阶段 (Stage)</div>
            <div data-testid="hud-stage" style={{ fontSize: 18, fontWeight: 800, color: "#0D9488" }}>
              {currentStage.id}
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: "#475569" }}>已合成肽链节点 (Peptides)</div>
            <div className="tabular-nums" data-testid="hud-peptides" style={{ fontSize: 22, fontWeight: 800, color: "#7C3AED" }}>
              {peptideCount} / 8
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: "#475569" }}>mRNA 推进度 (Progress)</div>
            <div className="tabular-nums" data-testid="hud-progress" style={{ fontSize: 22, fontWeight: 800, color: "#0F172A" }}>
              {mrnaPct}%
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 11, color: "#475569" }}>可见 SVG 图层数 (Layers)</div>
            <div className="tabular-nums" data-testid="hud-layers" style={{ fontSize: 22, fontWeight: 800, color: "#F59E0B" }}>
              {visibleLayersCount} / 3
            </div>
          </div>
        </section>

        <section className="stage-layout">
          {/* Card 1: Sticky-on-Mobile SVG Stage */}
          <div className="card svg-stage-card">
            <svg
              ref={svgRef}
              id="main-biosynth-svg"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 900 480"
              data-time-sec={timeSec.toFixed(2)}
              data-stage={currentStage.id}
              data-selected-hotspot={selectedHotspot}
              data-spotlight={spotlightMode ? "true" : "false"}
              data-reduced-motion={reducedMotion ? "true" : "false"}
              style={{ width: "100%", height: "auto", display: "block", borderRadius: 12, background: "#081221" }}
            >
              <defs>
                <radialGradient id="stageGlow" cx="52%" cy="52%" r="58%">
                  <stop offset="0%" stopColor="#132B47" stopOpacity="0.92" />
                  <stop offset="65%" stopColor="#0A172B" stopOpacity="0.96" />
                  <stop offset="100%" stopColor="#060E1B" stopOpacity="1" />
                </radialGradient>
                <linearGradient id="mrnaGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="50%" stopColor="#06B6D4" />
                  <stop offset="100%" stopColor="#38BDF8" />
                </linearGradient>
                <linearGradient id="subunit60Grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1E3A4C" />
                  <stop offset="100%" stopColor="#0F2433" />
                </linearGradient>
                <linearGradient id="subunit40Grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#162844" />
                  <stop offset="100%" stopColor="#0B1526" />
                </linearGradient>
                <radialGradient id="atpGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.7" />
                  <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="pocketGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#2DD4BF" stopOpacity={Math.min(0.65, 0.35 * catalyticGlow)} />
                  <stop offset="100%" stopColor="#0D9488" stopOpacity="0" />
                </radialGradient>
              </defs>

              <rect width="900" height="480" rx="12" fill="url(#stageGlow)" />

              {/* Top-right Codon Telemetry Capsule */}
              <g>
                <rect x="608" y="16" width="268" height="30" rx="15" fill="#0F1E36" stroke="#1E3A5F" strokeWidth="1" />
                <circle cx="626" cy="31" r="5" fill={activeCodon.color} />
                <text x="640" y="36" fill="#E2E8F0" fontFamily="monospace" fontSize="12.5" fontWeight="700">
                  {activeCodon.kind === "stop_codon"
                    ? `SIGNAL ${activeCodon.code} → ${activeCodon.releaseFactor} STOP`
                    : `CODON ${activeCodon.code} → ${activeCodon.aa.toUpperCase()}`}
                </text>
              </g>

              {/* Top-right Active Focus Callout Chip (below codon capsule, zero peptide collision) */}
              <g data-svg-focus-callout={selectedHotspot}>
                <rect x="576" y="52" width="300" height="26" rx="13" fill="#0F1E36" stroke={info.color} strokeWidth="1.6" />
                <circle cx="592" cy="65" r="4.5" fill={info.color} />
                <text x="603" y="69" fill="#F8FAFC" fontFamily="monospace" fontSize="11" fontWeight="700">
                  {focusCalloutLabel}
                </text>
              </g>

              {/* Toggleable Layer 1: High-Contrast Coordinate Calibration Grid */}
              {showGrid && (
                <g id="layer-grid" data-svg-layer="grid" pointerEvents="none">
                  <rect x="18" y="12" width="864" height="456" rx="8" fill="none" stroke="#334155" strokeWidth="1.2" strokeDasharray="6 4" />
                  {[120, 240, 360].map((y) => (
                    <g key={`hy-${y}`}>
                      <line x1="20" y1={y} x2="880" y2={y} stroke="#334155" strokeWidth="1.15" strokeDasharray="5 5" />
                      <text x="24" y={y - 5} fill="#64748B" fontFamily="monospace" fontSize="10.5" fontWeight="700">
                        Y={y}
                      </text>
                    </g>
                  ))}
                  {[180, 360, 540, 720].map((x) => (
                    <g key={`vx-${x}`}>
                      <line x1={x} y1="20" x2={x} y2="462" stroke="#334155" strokeWidth="1.15" strokeDasharray="5 5" />
                      <text x={x + 4} y="460" fill="#64748B" fontFamily="monospace" fontSize="10.5" fontWeight="700">
                        X={x}
                      </text>
                    </g>
                  ))}
                  {/* Live Ribosome X-Axis Tracker Line */}
                  <line x1={ribosomeX} y1="48" x2={ribosomeX} y2="452" stroke="#14B8A6" strokeWidth="1" strokeDasharray="2 4" opacity="0.55" />
                  <text x="28" y="36" fill="#CBD5E1" fontFamily="monospace" fontSize="12.5" fontWeight="700">
                    BIOSYNTH COORDINATE GRID · t={timeSec.toFixed(2)}s · STAGE={currentStage.id.toUpperCase()}
                  </text>
                </g>
              )}

              {/* Toggleable Layer 2: High-Contrast Hydrogen Bond Rung Network */}
              {showBonds && (
                <g id="layer-bonds" data-svg-layer="bonds" pointerEvents="none">
                  {Array.from({ length: 16 }, (_, idx) => {
                    const bx = 78 + idx * 50;
                    const by = 294 + Math.sin(idx * 0.72 + progress * 6) * 14;
                    return (
                      <g key={idx}>
                        <line x1={bx} y1={by - 24} x2={bx} y2={by + 24} stroke="#22D3EE" strokeWidth="2.6" strokeDasharray="4 3" opacity="0.92" />
                        <circle cx={bx} cy={by - 24} r="3.4" fill="#67E8F9" />
                        <circle cx={bx} cy={by + 24} r="2.6" fill="#06B6D4" />
                      </g>
                    );
                  })}
                  {/* Triple Watson-Crick Hydrogen Bond Bridges inside Decoding Pocket */}
                  {[-10, 0, 10].map((dx) => (
                    <line
                      key={`wb-${dx}`}
                      x1={ribosomeX + 40 + dx}
                      y1="234"
                      x2={ribosomeX + 40 + dx}
                      y2="294"
                      stroke="#67E8F9"
                      strokeWidth="2.4"
                      strokeDasharray="3 2"
                    />
                  ))}
                </g>
              )}

              {/* Interactive Hotspot: mRNA Coding Ribbon */}
              <g
                data-hotspot="mrna"
                className={focusClass("mrna")}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("mrna")}
              >
                <rect x="26" y="256" width="848" height="108" fill="transparent" />
                {selectedHotspot === "mrna" && (
                  <path
                    d="M56 296 C 200 256, 320 332, 460 294 C 600 256, 720 326, 844 288"
                    fill="none"
                    stroke="#38BDF8"
                    strokeWidth="24"
                    strokeLinecap="round"
                    opacity="0.28"
                  />
                )}
                <path
                  d="M56 296 C 200 256, 320 332, 460 294 C 600 256, 720 326, 844 288"
                  fill="none"
                  stroke="#0F2942"
                  strokeWidth="18"
                  strokeLinecap="round"
                />
                <path
                  d="M56 296 C 200 256, 320 332, 460 294 C 600 256, 720 326, 844 288"
                  fill="none"
                  stroke="url(#mrnaGrad)"
                  strokeWidth="9.5"
                  strokeLinecap="round"
                  strokeDasharray="24 10"
                  strokeDashoffset={dashOffset}
                />
                {/* Polarity badges */}
                <rect x="26" y="281" width="28" height="22" rx="5" fill="#1D4ED8" stroke={currentStage.id === "Initiation" ? "#67E8F9" : "none"} strokeWidth="2" />
                <text x="40" y="296" textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize="12" fontWeight="700">5′</text>
                <rect x="846" y="273" width="28" height="22" rx="5" fill="#0284C7" />
                <text x="860" y="288" textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize="12" fontWeight="700">3′</text>

                {/* Codon markers along the ribbon (8 coding triplets + distinct UGA terminator) */}
                {MRNA_TRACK.map((cd, idx) => {
                  const cx = 104 + idx * 84;
                  const cy = 294 + Math.sin(idx * 0.9) * 14 + 54;
                  const isActive = idx === activeCodonIdx;
                  const isStopCodon = idx === MRNA_TRACK.length - 1;
                  return (
                    <g key={cd.code}>
                      <rect
                        x={cx - 23}
                        y={cy - 11}
                        width="46"
                        height="22"
                        rx="6"
                        fill={isActive ? (isStopCodon ? "#78350F" : "#1D4ED8") : "#0F172A"}
                        stroke={isActive ? (isStopCodon ? "#FBBF24" : "#67E8F9") : isStopCodon ? "#B45309" : "#334155"}
                        strokeDasharray={isStopCodon ? "4 2" : undefined}
                        strokeWidth={isActive ? "2" : "1"}
                      />
                      <text
                        x={cx}
                        y={cy + 4}
                        textAnchor="middle"
                        fill={isActive ? "#FFFFFF" : isStopCodon ? "#FCD34D" : "#CBD5E1"}
                        fontFamily="monospace"
                        fontSize="11.5"
                        fontWeight="700"
                      >
                        {cd.code}
                      </text>
                    </g>
                  );
                })}

                {selectedHotspot === "mrna" && (
                  <>
                    <path
                      d="M56 296 C 200 256, 320 332, 460 294 C 600 256, 720 326, 844 288"
                      fill="none"
                      stroke="#93C5FD"
                      strokeWidth="3"
                      className="hotspot-pulse"
                    />
                    <path d="M 22 272 L 22 256 L 44 256 M 856 256 L 878 256 L 878 272 M 22 352 L 22 368 L 44 368 M 856 368 L 878 368 L 878 352" fill="none" stroke="#60A5FA" strokeWidth="2.5" />
                  </>
                )}
              </g>

              {/* Growing Peptide Helix Chain (0..8 genuine amino acid residues Met..Gln) */}
              <g id="peptide-chain" className={selectedHotspot === "ribosome" || selectedHotspot === "trna" ? "spotlight-focus" : "spotlight-dim"}>
                {peptidePath && (
                  <path
                    d={peptidePath}
                    fill="none"
                    stroke="#C4B5FD"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {peptidePoints.map(({ idx, px, py, codon }) => (
                  <g key={idx}>
                    <circle data-peptide-node={idx} cx={px} cy={py} r="13" fill={codon.color} stroke="#F5F3FF" strokeWidth="2" />
                    <text x={px} y={py + 3.5} textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize="9.8" fontWeight="800">
                      {codon.aa}
                    </text>
                  </g>
                ))}
              </g>

              {/* Stage Morphology: Translocation 5'->3' Propulsion Wake */}
              {currentStage.id === "Translocation" && (
                <g pointerEvents="none" opacity="0.85">
                  {[0, 1, 2].map((i) => (
                    <path
                      key={`wake-${i}`}
                      d={`M ${ribosomeX - 115 - i * 18} 258 L ${ribosomeX - 103 - i * 18} 274 L ${ribosomeX - 115 - i * 18} 290`}
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.9 - i * 0.25}
                    />
                  ))}
                </g>
              )}

              {/* Interactive Hotspot: Sculpted Eukaryotic 80S (60S / 40S) Ribosome Core */}
              <g
                data-hotspot="ribosome"
                className={focusClass("ribosome")}
                transform={`translate(${ribosomeX}, 275)`}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("ribosome")}
              >
                <circle cx="0" cy="-14" r="82" fill="url(#pocketGlow)" />
                {/* 60S Large Subunit */}
                <path
                  d={`M -88 ${-16 - subunitGap} C -94 ${-86 - subunitGap}, -36 ${-104 - subunitGap}, 0 ${-98 - subunitGap} C 42 ${-104 - subunitGap}, 94 ${-82 - subunitGap}, 88 ${-16 - subunitGap} C 64 ${-6 - subunitGap}, 26 ${-12 - subunitGap}, 0 ${-14 - subunitGap} C -28 ${-12 - subunitGap}, -64 ${-6 - subunitGap}, -88 ${-16 - subunitGap} Z`}
                  fill="url(#subunit60Grad)"
                  stroke="#14B8A6"
                  strokeWidth={selectedHotspot === "ribosome" ? "3.4" : "2.6"}
                />
                {/* Stage Morphology: Catalytic PeptideBond Spark Arc between P and A */}
                {currentStage.id === "PeptideBond" && (
                  <g pointerEvents="none">
                    <path d={`M 0 ${-50 - subunitGap} Q 20 ${-70 - subunitGap} 40 ${-50 - subunitGap}`} fill="none" stroke="#FBBF24" strokeWidth="3.2" strokeLinecap="round" />
                    <circle cx="20" cy={-60 - subunitGap} r="5.5" fill="#FDE68A" />
                  </g>
                )}
                {/* A / P / E site recessed pockets */}
                {[-40, 0, 40].map((sx, idx) => (
                  <g key={sx}>
                    <rect
                      x={sx - 14}
                      y={-46 - subunitGap}
                      width="28"
                      height="24"
                      rx="6"
                      fill="#091524"
                      stroke="#2DD4BF"
                      strokeOpacity="0.6"
                      strokeWidth="1.3"
                    />
                    <text x={sx} y={-30 - subunitGap} textAnchor="middle" fill="#99F6E4" fontFamily="monospace" fontSize="11.5" fontWeight="700">
                      {["E", "P", "A"][idx]}
                    </text>
                  </g>
                ))}
                <text x="-22" y={-76 - subunitGap} textAnchor="middle" fill="#5EEAD4" fontFamily="monospace" fontSize="13.5" fontWeight="800">
                  RIBOSOME 60S
                </text>

                {/* 40S Small Subunit */}
                <ellipse cx="0" cy={26 + subunitGap * 0.5} rx="78" ry="27" fill="url(#subunit40Grad)" stroke="#38BDF8" strokeWidth={selectedHotspot === "ribosome" ? "3" : "2.2"} />
                <text x="0" y={30 + subunitGap * 0.5} textAnchor="middle" fill="#BAE6FD" fontFamily="monospace" fontSize="12" fontWeight="700">
                  40S DECODING CRADLE
                </text>

                {selectedHotspot === "ribosome" && (
                  <>
                    <ellipse cx="0" cy="-14" rx="104" ry="94" fill="none" stroke="#5EEAD4" strokeWidth="2.8" className="hotspot-pulse" />
                    <path d="M -108 -96 L -108 -112 L -90 -112 M 90 -112 L 108 -112 L 108 -96 M -108 50 L -108 66 L -90 66 M 90 66 L 108 66 L 108 50" fill="none" stroke="#2DD4BF" strokeWidth="2.5" />
                  </>
                )}
              </g>

              {/* Interactive Hotspot: L-Shaped tRNA Transfer Arm */}
              <g
                data-hotspot="trna"
                className={focusClass("trna")}
                transform={`translate(${ribosomeX + 42}, 220) rotate(${trnaAngle})`}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("trna")}
              >
                <rect x="-14" y="-92" width="118" height="112" rx="14" fill="transparent" />
                {selectedHotspot === "trna" && (
                  <>
                    <path d="M -14 -80 L -14 -96 L 4 -96 M 86 -96 L 104 -96 L 104 -80 M -14 8 L -14 24 L 4 24 M 86 24 L 104 24 L 104 8" fill="none" stroke="#C4B5FD" strokeWidth="2.4" />
                    <path d="M 18 0 A 56 56 0 0 0 64 -48" fill="none" stroke="#DDD6FE" strokeDasharray="3 3" strokeWidth="2" />
                  </>
                )}
                {currentStage.id === "Docking" && (
                  <polygon points="-10,16 14,16 5,-20 -5,-20" fill="#8B5CF6" opacity="0.28" />
                )}
                {/* Anticodon tip + double-bar stem */}
                <path d="M -8 10 L 8 10 M 0 8 L 16 -52 L 50 -64" fill="none" stroke="#A78BFA" strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M 6 -14 L 18 -46 L 42 -55" fill="none" stroke="#DDD6FE" strokeWidth="2.2" strokeLinecap="round" opacity="0.8" />
                <circle cx="52" cy="-65" r="14" fill="#7C3AED" stroke="#F5F3FF" strokeWidth="2.2" />
                <text x="52" y="-61.5" textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize="10" fontWeight="800">
                  AA
                </text>
                <text x="70" y="-76" fill="#DDD6FE" fontFamily="monospace" fontSize="13" fontWeight="700">
                  tRNA
                </text>
                {selectedHotspot === "trna" && (
                  <circle cx="52" cy="-65" r="24" fill="none" stroke="#DDD6FE" strokeWidth="2.6" className="hotspot-pulse" />
                )}
              </g>

              {/* Interactive Hotspot: ATP / GTP Energy Channel */}
              <g
                data-hotspot="atp"
                className={focusClass("atp")}
                transform={`translate(${ribosomeX + 132}, 140)`}
                style={{ cursor: "pointer" }}
                onClick={() => selectHotspot("atp")}
              >
                <circle cx="0" cy="0" r={30 + Math.sin(progress * Math.PI * 8) * 4} fill="url(#atpGlow)" />
                <circle cx="0" cy="0" r="18" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2.2" />
                <text x="0" y="4.5" textAnchor="middle" fill="#081221" fontFamily="monospace" fontSize="12" fontWeight="800">
                  ATP
                </text>
                {selectedHotspot === "atp" && (
                  <>
                    <circle cx="0" cy="0" r="30" fill="none" stroke="#FCD34D" strokeWidth="2.8" className="hotspot-pulse" />
                    <circle cx="0" cy="0" r="40" fill="none" stroke="#F59E0B" strokeDasharray="5 4" strokeWidth="1.8" opacity="0.85" />
                    <path d="M -38 -26 L -38 -38 L -26 -38 M 26 -38 L 38 -38 L 38 -26 M -38 26 L -38 38 L -26 38 M 26 38 L 38 38 L 38 26" fill="none" stroke="#FBBF24" strokeWidth="2.2" />
                  </>
                )}
              </g>

              {/* Separate Eukaryotic Release Factor eRF1 Marker during Termination */}
              {isTermination && (
                <g data-termination-marker="erf1" transform={`translate(${ribosomeX + 144}, 226)`}>
                  <polygon
                    points="0,-17 22,0 0,17 -22,0"
                    fill="#78350F"
                    stroke="#FBBF24"
                    strokeWidth="2.2"
                  />
                  <text x="0" y="3.5" textAnchor="middle" fill="#FEF3C7" fontFamily="monospace" fontSize="9.5" fontWeight="800">
                    eRF1
                  </text>
                  <text x="0" y="30" textAnchor="middle" fill="#FCD34D" fontFamily="monospace" fontSize="9.5" fontWeight="700">
                    STOP SIGNAL
                  </text>
                </g>
              )}

              {/* Toggleable Layer 3: High-Contrast Energy Conduit & Translocation Vectors */}
              {showVectors && (
                <g id="layer-vectors" data-svg-layer="vectors" pointerEvents="none">
                  <path
                    d={`M ${ribosomeX + 118} 152 Q ${ribosomeX + 94} 196 ${ribosomeX + 54} 218`}
                    fill="none"
                    stroke="#FBBF24"
                    strokeWidth="3.2"
                    strokeDasharray="7 4"
                  />
                  {[0, 0.35, 0.7].map((offset) => {
                    const t = (energyPulseT + offset) % 1;
                    return (
                      <circle
                        key={offset}
                        cx={ribosomeX + 118 - t * 64}
                        cy={152 + t * 66}
                        r="4.8"
                        fill="#FEF08A"
                      />
                    );
                  })}
                  <path
                    d={`M ${ribosomeX - 88} 410 L ${ribosomeX + 86} 410`}
                    stroke="#38BDF8"
                    strokeWidth="3.6"
                  />
                  <polygon
                    points={`${ribosomeX + 86},402 ${ribosomeX + 102},410 ${ribosomeX + 86},418`}
                    fill="#38BDF8"
                  />
                  <text x={ribosomeX} y="434" textAnchor="middle" fill="#93C5FD" fontFamily="monospace" fontSize="12.5" fontWeight="700">
                    TRANSLOCATION VECTOR (5′ → 3′) →
                  </text>
                </g>
              )}
            </svg>
          </div>

          {/* Card 2: Timeline Controls */}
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
                  onClick={() => {
                    setTimeSec(st.bookmarkSec);
                  }}
                >
                  <div>{st.labelZh}</div>
                  <div style={{ fontSize: 10, opacity: 0.85 }}>{st.id} ({st.bookmarkSec}s)</div>
                </button>
              ))}
            </div>
          </div>

          {/* Right Rail: Tinted Inspector + Layer Toggles + Active Codon Readout */}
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
                  生物机制热点检视器（{syncHotspotStage ? "切换联动舞台阶段时间" : "已锁定当前帧"}）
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
                {(["ribosome", "mrna", "trna", "atp"] as const).map((hid) => (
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
                    {hid.toUpperCase()}
                  </button>
                ))}
              </div>
              <div style={{ borderLeft: `4px solid ${info.color}`, paddingLeft: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                  <HotspotMiniDiagram hotspot={selectedHotspot} angleDeg={trnaAngle} progressPct={mrnaPct} />
                  <div>
                    <h2 data-testid="inspector-title" style={{ margin: "0 0 2px", fontSize: 17 }}>
                      {info.title}
                    </h2>
                    <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>{info.titleEn}</div>
                  </div>
                </div>
                <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "#334155" }}>{info.role}</p>
                <div className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: info.color, marginBottom: 8 }}>
                  {info.metric}
                </div>
                <div data-testid="inspector-live-metrics" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {inspectorMetrics.map((m) => (
                    <span
                      key={m}
                      className="codon-pill tabular-nums"
                      style={{ background: "#FFFFFF", borderColor: info.color, color: "#0F172A" }}
                    >
                      {m}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="card">
              <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>SVG 矢量图层开关</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <button
                  type="button"
                  data-layer-toggle="bonds"
                  className={`btn ${showBonds ? "active" : ""}`}
                  style={{ textAlign: "left" }}
                  onClick={() => setShowBonds((v) => !v)}
                >
                  {showBonds ? "✓" : "○"} 氢键网络图层 (Hydrogen Bonds)
                </button>
                <button
                  type="button"
                  data-layer-toggle="vectors"
                  className={`btn ${showVectors ? "active" : ""}`}
                  style={{ textAlign: "left" }}
                  onClick={() => setShowVectors((v) => !v)}
                >
                  {showVectors ? "✓" : "○"} 能量与移位矢量箭头 (Energy Vectors)
                </button>
                <button
                  type="button"
                  data-layer-toggle="grid"
                  className={`btn ${showGrid ? "active" : ""}`}
                  style={{ textAlign: "left" }}
                  onClick={() => setShowGrid((v) => !v)}
                >
                  {showGrid ? "✓" : "○"} 几何标尺网格 (Annotation Grid)
                </button>
              </div>

              {exportStatus && (
                <div role="status" data-testid="export-svg-status" style={{ marginTop: 12, fontSize: 12, fontWeight: 700, color: "#0D9488" }}>
                  {exportStatus}
                </div>
              )}
            </div>

            <div className="card" data-testid="stage-readout-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <h3 style={{ margin: 0, fontSize: 15 }}>当前阶段与三联体解码</h3>
                <span className="codon-pill active tabular-nums">
                  {activeCodon.code} · {activeCodon.aa ?? activeCodon.releaseFactor}
                </span>
              </div>
              <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "#334155" }}>{stageMeta.zh}</p>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className="codon-pill">E 位点: {stageMeta.sites.e}</span>
                <span className="codon-pill">P 位点: {stageMeta.sites.p}</span>
                <span className="codon-pill">A 位点: {stageMeta.sites.a}</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

export default App;
