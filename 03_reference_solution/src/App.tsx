import { useEffect, useMemo, useRef, useState } from "react";
import tokens from "./tokens.json";

type HotspotId = "mrna" | "ribosome" | "trna" | "atp";

const HOTSPOT_INFO: Record<HotspotId, { title: string; titleEn: string; role: string; metric: string; color: string }> = {
  mrna: {
    title: "mRNA 编码骨架链",
    titleEn: "mRNA Coding Ribbon",
    role: "以每阶段步进 5′-3′ 方向滑动通过核糖体位点，通过 stroke-dashoffset 表现密码子读取位移。",
    metric: "密码子跨度：24 nt · 动态推进 0%–100%",
    color: "#2563EB",
  },
  ribosome: {
    title: "核糖体大小亚基核心",
    titleEn: "Ribosome Core Subunits",
    role: "提供 A/P/E 三位点精密催化腔体，按关键帧周期平滑上下夹合完成肽键催化。",
    metric: "组装复合体：80S (60S+40S) · 脉冲响应光环",
    color: "#0D9488",
  },
  trna: {
    title: "tRNA 转运臂",
    titleEn: "tRNA Delivery Arm",
    role: "携带活化的氨基酸分子旋转停靠至 A 位点，并在转肽完成后周期摆动脱离。",
    metric: "摆角区间：-22° 至 +14°",
    color: "#7C3AED",
  },
  atp: {
    title: "GTP/ATP 供能粒子通道",
    titleEn: "ATP/GTP Energy Conduit",
    role: "向核糖体移位（Translocation）与肽键延伸阶段释放高能磷酸键能量脉冲。",
    metric: "耗能系数：2 GTP + 1 ATP / 肽键",
    color: "#F59E0B",
  },
};

type TrackCodon =
  | { code: string; kind: "amino_acid"; aa: string; releaseFactor: null; color: string }
  | { code: "UGA"; kind: "stop_codon"; aa: null; releaseFactor: "eRF1"; color: string };

const CODING_CODONS: Extract<TrackCodon, { kind: "amino_acid" }>[] = [
  { code: "AUG", kind: "amino_acid", aa: "Met", releaseFactor: null, color: "#8B5CF6" },
  { code: "GCU", kind: "amino_acid", aa: "Ala", releaseFactor: null, color: "#6366F1" },
  { code: "UAC", kind: "amino_acid", aa: "Tyr", releaseFactor: null, color: "#EC4899" },
  { code: "CGC", kind: "amino_acid", aa: "Arg", releaseFactor: null, color: "#7C3AED" },
  { code: "AAC", kind: "amino_acid", aa: "Asn", releaseFactor: null, color: "#0EA5E9" },
  { code: "UGG", kind: "amino_acid", aa: "Trp", releaseFactor: null, color: "#14B8A6" },
  { code: "GAA", kind: "amino_acid", aa: "Glu", releaseFactor: null, color: "#A855F7" },
  { code: "CAG", kind: "amino_acid", aa: "Gln", releaseFactor: null, color: "#3B82F6" },
];

const STOP_CODON: Extract<TrackCodon, { kind: "stop_codon" }> = {
  code: "UGA",
  kind: "stop_codon",
  aa: null,
  releaseFactor: "eRF1",
  color: "#F59E0B",
};
const MRNA_TRACK: TrackCodon[] = [...CODING_CODONS, STOP_CODON];

const STAGE_SUMMARIES: Record<string, { zh: string; sites: { e: string; p: string; a: string } }> = {
  Initiation: {
    zh: "40S 亚基识别 5′ 端帽子与 AUG 起始密码子，60S 亚基合拢建立完整翻译腔。",
    sites: { e: "空置", p: "Met-tRNAi", a: "待位" },
  },
  Docking: {
    zh: "氨酰-tRNA 在真核延伸因子 eEF1A·GTP 引导下精确校验反密码子并停靠进入 A 位点。",
    sites: { e: "空置", p: "肽酰基链", a: "氨酰-tRNA" },
  },
  PeptideBond: {
    zh: "肽酰转移酶催化活性中心触发转肽反应，新生多肽链共价连接并延伸。",
    sites: { e: "准备释放", p: "转肽转移", a: "延伸肽链" },
  },
  Translocation: {
    zh: "eEF2 水解 GTP 驱动核糖体沿 mRNA 5′→3′ 精确移位 3 个核苷酸。",
    sites: { e: "脱酰离开", p: "肽酰-tRNA", a: "开放可读" },
  },
  Termination: {
    zh: "真核释放因子 eRF1 识别 UGA 终止密码子，完整多肽链经出口通道释放并解离复合物。",
    sites: { e: "清空", p: "链释放", a: "eRF1" },
  },
};

const DURATION = tokens.timeline.durationSec;

export function App() {
  const [timeSec, setTimeSec] = useState<number>(4.0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>("ribosome");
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

  // Derived SVG procedural transforms
  const ribosomeX = 280 + progress * 240;
  const trnaAngle = -22 + Math.sin(progress * Math.PI * 4) * 18;
  const dashOffset = -(progress * 260);
  const subunitGap = Math.abs(Math.sin(progress * Math.PI * 5)) * 10;
  const catalyticGlow = currentStage.id === "PeptideBond" || currentStage.id === "Docking" ? 1 : 0.45;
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

  return (
    <div data-reduced-motion={reducedMotion ? "true" : "false"} style={{ minHeight: "100vh" }}>
      <header className="header-bar">
        <div className="header-inner">
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>BioSynth Helix · 交互式 SVG 分子装配动画实验室</div>
            <div style={{ fontSize: 12, color: "#94A3B8" }}>
              Procedural SVG Keyframe Timeline, Hotspot Inspection &amp; Pure Vector Snapshot Export
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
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
          {/* SVG Stage + Scrubber */}
          <div className="card" style={{ padding: 18, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
            <svg
              ref={svgRef}
              id="main-biosynth-svg"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 900 480"
              data-time-sec={timeSec.toFixed(2)}
              data-stage={currentStage.id}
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
                  <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="pocketGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#2DD4BF" stopOpacity={0.35 * catalyticGlow} />
                  <stop offset="100%" stopColor="#0D9488" stopOpacity="0" />
                </radialGradient>
              </defs>

              <rect width="900" height="480" rx="12" fill="url(#stageGlow)" />

              {/* Top telemetry bar inside SVG */}
              <g>
                <rect x="608" y="16" width="268" height="30" rx="15" fill="#0F1E36" stroke="#1E3A5F" strokeWidth="1" />
                <circle cx="626" cy="31" r="5" fill={activeCodon.color} />
                <text x="640" y="36" fill="#E2E8F0" fontFamily="monospace" fontSize="12.5" fontWeight="700">
                  {activeCodon.kind === "stop_codon"
                    ? `SIGNAL ${activeCodon.code} → ${activeCodon.releaseFactor} STOP`
                    : `CODON ${activeCodon.code} → ${activeCodon.aa.toUpperCase()}`}
                </text>
              </g>

              {/* Toggleable Layer 1: Annotation Grid */}
              {showGrid && (
                <g id="layer-grid" data-svg-layer="grid" pointerEvents="none" stroke="#1E293B" strokeWidth="1" opacity="0.85">
                  {[120, 240, 360].map((y) => (
                    <line key={`hy-${y}`} x1="24" y1={y} x2="876" y2={y} strokeDasharray="4 4" />
                  ))}
                  {[180, 360, 540, 720].map((x) => (
                    <line key={`vx-${x}`} x1={x} y1="24" x2={x} y2="456" strokeDasharray="4 4" />
                  ))}
                  <text x="32" y="36" fill="#94A3B8" fontFamily="monospace" fontSize="12.5">
                    BIOSYNTH COORDINATE GRID · t={timeSec.toFixed(2)}s · STAGE={currentStage.id.toUpperCase()}
                  </text>
                </g>
              )}

              {/* Toggleable Layer 2: Hydrogen Bonds & Nucleotide Ticks */}
              {showBonds && (
                <g id="layer-bonds" data-svg-layer="bonds" pointerEvents="none">
                  {Array.from({ length: 14 }, (_, idx) => {
                    const bx = 86 + idx * 56;
                    const by = 294 + Math.sin(idx * 0.72 + progress * 6) * 14;
                    return (
                      <g key={idx}>
                        <line x1={bx} y1={by - 18} x2={bx} y2={by + 18} stroke="#06B6D4" strokeWidth="2" strokeDasharray="3 3" opacity="0.7" />
                        <circle cx={bx} cy={by - 18} r="2.5" fill="#67E8F9" />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Interactive Hotspot: mRNA Coding Ribbon */}
              <g
                data-hotspot="mrna"
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("mrna")}
              >
                <rect x="26" y="256" width="848" height="106" fill="transparent" />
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
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray="24 10"
                  strokeDashoffset={dashOffset}
                />
                {/* Polarity badges */}
                <rect x="26" y="281" width="28" height="22" rx="5" fill="#1D4ED8" />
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
                        fill={isActive ? (isStopCodon ? "#78350F" : "#1E3A8A") : "#0F172A"}
                        stroke={isActive ? (isStopCodon ? "#FBBF24" : "#60A5FA") : isStopCodon ? "#B45309" : "#334155"}
                        strokeDasharray={isStopCodon ? "4 2" : undefined}
                        strokeWidth={isActive ? "1.8" : "1"}
                      />
                      <text
                        x={cx}
                        y={cy + 4}
                        textAnchor="middle"
                        fill={isActive ? "#FEF3C7" : isStopCodon ? "#FCD34D" : "#CBD5E1"}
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
                  <path
                    d="M56 296 C 200 256, 320 332, 460 294 C 600 256, 720 326, 844 288"
                    fill="none"
                    stroke="#93C5FD"
                    strokeWidth="2.5"
                    className="hotspot-pulse"
                  />
                )}
              </g>

              {/* Growing Peptide Helix Chain (0..8 amino acid residues) */}
              <g id="peptide-chain">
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

              {/* Interactive Hotspot: Sculpted 60S / 40S Ribosome Core */}
              <g
                data-hotspot="ribosome"
                transform={`translate(${ribosomeX}, 275)`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("ribosome")}
              >
                {/* Exit tunnel & catalytic glow */}
                <circle cx="0" cy="-14" r="78" fill="url(#pocketGlow)" />
                {/* 60S Large Subunit */}
                <path
                  d={`M -88 ${-16 - subunitGap} C -94 ${-86 - subunitGap}, -36 ${-104 - subunitGap}, 0 ${-98 - subunitGap} C 42 ${-104 - subunitGap}, 94 ${-82 - subunitGap}, 88 ${-16 - subunitGap} C 64 ${-6 - subunitGap}, 26 ${-12 - subunitGap}, 0 ${-14 - subunitGap} C -28 ${-12 - subunitGap}, -64 ${-6 - subunitGap}, -88 ${-16 - subunitGap} Z`}
                  fill="url(#subunit60Grad)"
                  stroke="#14B8A6"
                  strokeWidth="2.8"
                />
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
                      strokeOpacity="0.45"
                      strokeWidth="1.2"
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
                <ellipse cx="0" cy={26 + subunitGap * 0.5} rx="78" ry="27" fill="url(#subunit40Grad)" stroke="#38BDF8" strokeWidth="2.4" />
                <text x="0" y={30 + subunitGap * 0.5} textAnchor="middle" fill="#BAE6FD" fontFamily="monospace" fontSize="12" fontWeight="700">
                  40S DECODING CRADLE
                </text>

                {selectedHotspot === "ribosome" && (
                  <ellipse cx="0" cy="-14" rx="102" ry="92" fill="none" stroke="#5EEAD4" strokeWidth="2.5" className="hotspot-pulse" />
                )}
              </g>

              {/* Interactive Hotspot: L-Shaped tRNA Transfer Arm */}
              <g
                data-hotspot="trna"
                transform={`translate(${ribosomeX + 42}, 220) rotate(${trnaAngle})`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("trna")}
              >
                <rect x="-14" y="-92" width="118" height="112" rx="14" fill="transparent" />
                {/* Anticodon tip + double-bar stem */}
                <path d="M -8 10 L 8 10 M 0 8 L 16 -52 L 50 -64" fill="none" stroke="#A78BFA" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M 6 -14 L 18 -46 L 42 -55" fill="none" stroke="#DDD6FE" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
                <circle cx="52" cy="-65" r="14" fill="#7C3AED" stroke="#F5F3FF" strokeWidth="2" />
                <text x="52" y="-61.5" textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize="10" fontWeight="800">
                  AA
                </text>
                <text x="70" y="-76" fill="#DDD6FE" fontFamily="monospace" fontSize="13" fontWeight="700">
                  tRNA
                </text>
                {selectedHotspot === "trna" && (
                  <circle cx="52" cy="-65" r="22" fill="none" stroke="#DDD6FE" strokeWidth="2" className="hotspot-pulse" />
                )}
              </g>

              {/* Interactive Hotspot: ATP / GTP Energy Channel */}
              <g
                data-hotspot="atp"
                transform={`translate(${ribosomeX + 132}, 140)`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("atp")}
              >
                <circle cx="0" cy="0" r={28 + Math.sin(progress * Math.PI * 8) * 4} fill="url(#atpGlow)" />
                <circle cx="0" cy="0" r="18" fill="#F59E0B" stroke="#FEF3C7" strokeWidth="2" />
                <text x="0" y="4.5" textAnchor="middle" fill="#081221" fontFamily="monospace" fontSize="12" fontWeight="800">
                  ATP
                </text>
                {selectedHotspot === "atp" && (
                  <circle cx="0" cy="0" r="28" fill="none" stroke="#FCD34D" strokeWidth="2.5" className="hotspot-pulse" />
                )}
              </g>

              {/* Separate Eukaryotic Release Factor eRF1 Marker during Termination (never counted as a peptide bead) */}
              {isTermination && (
                <g data-termination-marker="erf1" transform={`translate(${ribosomeX + 144}, 226)`}>
                  <polygon
                    points="0,-17 22,0 0,17 -22,0"
                    fill="#78350F"
                    stroke="#FBBF24"
                    strokeWidth="2"
                  />
                  <text x="0" y="3.5" textAnchor="middle" fill="#FEF3C7" fontFamily="monospace" fontSize="9.5" fontWeight="800">
                    eRF1
                  </text>
                  <text x="0" y="30" textAnchor="middle" fill="#FCD34D" fontFamily="monospace" fontSize="9.5" fontWeight="700">
                    STOP SIGNAL
                  </text>
                </g>
              )}

              {/* Toggleable Layer 3: Energy Conduit & Translocation Vectors */}
              {showVectors && (
                <g id="layer-vectors" data-svg-layer="vectors" pointerEvents="none">
                  <path
                    d={`M ${ribosomeX + 118} 152 Q ${ribosomeX + 94} 196 ${ribosomeX + 54} 218`}
                    fill="none"
                    stroke="#F59E0B"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                  {/* Moving energy quantum particle */}
                  <circle
                    cx={ribosomeX + 118 - energyPulseT * 64}
                    cy={152 + energyPulseT * 66}
                    r="4.5"
                    fill="#FDE68A"
                  />
                  <path
                    d={`M ${ribosomeX - 80} 410 L ${ribosomeX + 80} 410`}
                    stroke="#38BDF8"
                    strokeWidth="3"
                  />
                  <polygon
                    points={`${ribosomeX + 80},404 ${ribosomeX + 94},410 ${ribosomeX + 80},416`}
                    fill="#38BDF8"
                  />
                  <text x={ribosomeX} y="434" textAnchor="middle" fill="#93C5FD" fontFamily="monospace" fontSize="12.5" fontWeight="700">
                    TRANSLOCATION VECTOR (5′ → 3′) →
                  </text>
                </g>
              )}
            </svg>

            {/* Timeline Controls */}
            <div style={{ marginTop: 16 }}>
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
                style={{ width: "100%", accentColor: "#2563EB" }}
              />

              <div className="stage-bookmarks">
                {tokens.timeline.stages.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    data-stage-bookmark={st.id}
                    className={`btn ${currentStage.id === st.id ? "active" : ""}`}
                    onClick={() => {
                      setPlaying(false);
                      setTimeSec(st.bookmarkSec);
                    }}
                  >
                    <div>{st.labelZh}</div>
                    <div style={{ fontSize: 10, opacity: 0.85 }}>{st.id} ({st.bookmarkSec}s)</div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Panel: Hotspot Inspector + Layer Switches + Active Codon Readout */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="card" data-testid="hotspot-inspector">
              <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 8 }}>
                生物机制热点检视器（点击 SVG 组件或下方切换）
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                {(["ribosome", "mrna", "trna", "atp"] as const).map((hid) => (
                  <button
                    key={hid}
                    type="button"
                    data-hotspot-btn={hid}
                    className={`btn ${selectedHotspot === hid ? "primary" : ""}`}
                    onClick={() => setSelectedHotspot(hid)}
                  >
                    {hid.toUpperCase()}
                  </button>
                ))}
              </div>
              <div style={{ borderLeft: `4px solid ${info.color}`, paddingLeft: 12 }}>
                <h2 data-testid="inspector-title" style={{ margin: "0 0 4px", fontSize: 18 }}>
                  {info.title}
                </h2>
                <div style={{ fontSize: 12, color: "#64748B", marginBottom: 8 }}>{info.titleEn}</div>
                <p style={{ margin: "0 0 10px", fontSize: 13, color: "#334155" }}>{info.role}</p>
                <div className="tabular-nums" style={{ fontSize: 12, fontWeight: 700, color: info.color }}>
                  {info.metric}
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
