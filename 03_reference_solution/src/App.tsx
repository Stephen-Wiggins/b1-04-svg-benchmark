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
    metric: "组装复合体：70S/80S · 脉冲响应光环",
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
        const nxt = prev + dt;
        return nxt >= DURATION ? 0 : Number(nxt.toFixed(2));
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, reducedMotion]);

  const progress = Math.min(1, Math.max(0, timeSec / DURATION));
  const currentStage = useMemo(() => {
    return (
      tokens.timeline.stages.find((st) => timeSec >= st.startSec && timeSec <= st.endSec) ??
      tokens.timeline.stages[tokens.timeline.stages.length - 1]
    );
  }, [timeSec]);

  const peptideCount = Math.min(8, Math.floor(progress * 8.5));
  const mrnaPct = Math.round(progress * 100);
  const visibleLayersCount = [showBonds, showVectors, showGrid].filter(Boolean).length;

  // Derived SVG procedural transforms
  const ribosomeX = 280 + progress * 240;
  const trnaAngle = -22 + Math.sin(progress * Math.PI * 4) * 18;
  const dashOffset = -(progress * 260);
  const subunitGap = Math.abs(Math.sin(progress * Math.PI * 5)) * 10;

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
    a.download = `biosynth-frame-${timeSec.toFixed(1)}s.svg`;
    a.click();
    URL.revokeObjectURL(url);
    setExportStatus(`已导出帧快照 .svg（时间点 ${timeSec.toFixed(1)}s · 阶段 ${currentStage.id}，字节数 ${svgText.length}）`);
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
          <div className="card" style={{ padding: 18 }}>
            <svg
              ref={svgRef}
              id="main-biosynth-svg"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 900 480"
              style={{ width: "100%", height: "auto", display: "block", borderRadius: 12, background: "#081221" }}
            >
              <defs>
                <linearGradient id="mrnaGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
              </defs>

              <rect width="900" height="480" rx="12" fill="#081221" />

              {/* Toggleable Layer 1: Annotation Grid */}
              {showGrid && (
                <g id="layer-grid" data-svg-layer="grid" stroke="#1E293B" strokeWidth="1" opacity="0.8">
                  {[120, 240, 360].map((y) => (
                    <line key={`hy-${y}`} x1="24" y1={y} x2="876" y2={y} strokeDasharray="4 4" />
                  ))}
                  {[180, 360, 540, 720].map((x) => (
                    <line key={`vx-${x}`} x1={x} y1="24" x2={x} y2="456" strokeDasharray="4 4" />
                  ))}
                  <text x="32" y="38" fill="#64748B" fontFamily="monospace" fontSize="12">
                    BIOSYNTH COORDINATE GRID · t={timeSec.toFixed(1)}s · STAGE={currentStage.id.toUpperCase()}
                  </text>
                </g>
              )}

              {/* Toggleable Layer 2: Hydrogen Bonds */}
              {showBonds && (
                <g id="layer-bonds" data-svg-layer="bonds" stroke="#06B6D4" strokeWidth="2" strokeDasharray="3 4">
                  {Array.from({ length: 12 }, (_, idx) => {
                    const bx = 90 + idx * 64;
                    const by = 290 + Math.sin(idx * 0.7 + progress * 6) * 16;
                    return <line key={idx} x1={bx} y1={by - 18} x2={bx} y2={by + 18} />;
                  })}
                </g>
              )}

              {/* Interactive Hotspot: mRNA Coding Ribbon */}
              <g
                data-hotspot="mrna"
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("mrna")}
              >
                <path
                  d="M60 290 C 200 250, 320 330, 460 290 C 600 250, 720 320, 840 285"
                  fill="none"
                  stroke="url(#mrnaGrad)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray="24 10"
                  strokeDashoffset={dashOffset}
                />
                {selectedHotspot === "mrna" && (
                  <path
                    d="M60 290 C 200 250, 320 330, 460 290 C 600 250, 720 320, 840 285"
                    fill="none"
                    stroke="#93C5FD"
                    strokeWidth="2"
                    className="hotspot-pulse"
                  />
                )}
              </g>

              {/* Growing Peptide Helix Chain (0..8 beads) */}
              <g id="peptide-chain">
                {Array.from({ length: peptideCount }, (_, idx) => {
                  const px = ribosomeX - idx * 24 - 16;
                  const py = 170 - idx * 14 + Math.sin(idx * 0.9) * 8;
                  return (
                    <g key={idx}>
                      {idx > 0 && (
                        <line
                          x1={px + 24}
                          y1={170 - (idx - 1) * 14 + Math.sin((idx - 1) * 0.9) * 8}
                          x2={px}
                          y2={py}
                          stroke="#C4B5FD"
                          strokeWidth="3"
                        />
                      )}
                      <circle data-peptide-node={idx} cx={px} cy={py} r="10" fill="#7C3AED" stroke="#EDE9FE" strokeWidth="2" />
                    </g>
                  );
                })}
              </g>

              {/* Interactive Hotspot: Ribosome Core */}
              <g
                data-hotspot="ribosome"
                transform={`translate(${ribosomeX}, 275)`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("ribosome")}
              >
                <ellipse cx="0" cy={-38 - subunitGap} rx="86" ry="52" fill="#1E293B" stroke="#0D9488" strokeWidth="3" />
                <ellipse cx="0" cy={26 + subunitGap * 0.5} rx="72" ry="34" fill="#0F172A" stroke="#38BDF8" strokeWidth="2.5" />
                <text x="0" y="-34" textAnchor="middle" fill="#5EEAD4" fontFamily="monospace" fontSize="13" fontWeight="700">
                  RIBOSOME CORE
                </text>
                {selectedHotspot === "ribosome" && (
                  <ellipse cx="0" cy="-6" rx="98" ry="82" fill="none" stroke="#5EEAD4" strokeWidth="2.5" className="hotspot-pulse" />
                )}
              </g>

              {/* Interactive Hotspot: tRNA Arm */}
              <g
                data-hotspot="trna"
                transform={`translate(${ribosomeX + 18}, 210) rotate(${trnaAngle})`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("trna")}
              >
                <path d="M0 0 L 22 -58 L 52 -66" fill="none" stroke="#A78BFA" strokeWidth="7" strokeLinecap="round" />
                <circle cx="54" cy="-68" r="12" fill="#7C3AED" stroke="#F5F3FF" strokeWidth="2" />
                <text x="64" y="-82" fill="#DDD6FE" fontFamily="monospace" fontSize="11">tRNA</text>
                {selectedHotspot === "trna" && (
                  <circle cx="54" cy="-68" r="20" fill="none" stroke="#DDD6FE" strokeWidth="2" className="hotspot-pulse" />
                )}
              </g>

              {/* Interactive Hotspot: ATP Energy Channel */}
              <g
                data-hotspot="atp"
                transform={`translate(${ribosomeX + 125}, 150)`}
                style={{ cursor: "pointer" }}
                onClick={() => setSelectedHotspot("atp")}
              >
                <circle cx="0" cy="0" r={18 + Math.sin(progress * Math.PI * 8) * 4} fill="rgba(245,158,11,0.22)" />
                <circle cx="0" cy="0" r="13" fill="#F59E0B" />
                <text x="0" y="4" textAnchor="middle" fill="#081221" fontFamily="monospace" fontSize="10" fontWeight="800">
                  ATP
                </text>
                {selectedHotspot === "atp" && (
                  <circle cx="0" cy="0" r="26" fill="none" stroke="#FCD34D" strokeWidth="2.5" className="hotspot-pulse" />
                )}
              </g>

              {/* Toggleable Layer 3: Energy Vectors */}
              {showVectors && (
                <g id="layer-vectors" data-svg-layer="vectors">
                  <path
                    d={`M ${ribosomeX + 106} 165 L ${ribosomeX + 54} 214`}
                    stroke="#F59E0B"
                    strokeWidth="2.5"
                    strokeDasharray="5 3"
                  />
                  <path
                    d={`M ${ribosomeX - 75} 400 L ${ribosomeX + 75} 400`}
                    stroke="#38BDF8"
                    strokeWidth="3"
                  />
                  <polygon
                    points={`${ribosomeX + 75},394 ${ribosomeX + 89},400 ${ribosomeX + 75},406`}
                    fill="#38BDF8"
                  />
                  <text x={ribosomeX} y="422" textAnchor="middle" fill="#93C5FD" fontFamily="monospace" fontSize="11">
                    TRANSLOCATION VECTOR →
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

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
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
                    {st.labelZh} ({st.bookmarkSec}s)
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Panel: Hotspot Inspector + Layer Switches */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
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
          </div>
        </section>
      </main>
    </div>
  );
}
