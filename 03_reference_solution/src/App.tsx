import { useEffect, useMemo, useRef, useState } from "react";
import tokens from "./tokens.json";
import seqData from "./translation_sequence.json";
import { buildPolypeptide3D, smoothBlend, smoothstep } from "./bio3d";

type HotspotId = "ribosome" | "mrna" | "trna" | "atp";

interface CodonItem {
  code: string;
  kind: "amino_acid" | "stop_codon";
  aa: string | null;
  zhName: string;
  massDa: number | null;
  releaseFactor: string | null;
  color: string;
}

const CODING_CODONS = seqData.codingCodons as CodonItem[];
const STOP_CODON = seqData.stopCodon as CodonItem;
const ALL_CODONS = [...CODING_CODONS, STOP_CODON];

const STAGE_DETAILS = seqData.stageDetails as Record<
  string,
  { zh: string; sites: { exit: string; center: string; entry: string } }
>;

const HOTSPOT_INFO = seqData.hotspots as Record<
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

/** Builds a smooth 3D cloverleaf L-fold tRNA silhouette rotated around its anticodon base. */
function buildTrnaCloverPath(): string {
  return [
    "M -14 34",
    "C -18 22, -16 8, -26 -2",
    "C -38 -14, -36 -30, -22 -34",
    "C -10 -37, -6 -24, -4 -18",
    "L 0 -42",
    "C -12 -52, -12 -68, 0 -72",
    "C 12 -68, 12 -52, 0 -42",
    "L 5 -18",
    "C 8 -24, 14 -37, 25 -33",
    "C 38 -28, 38 -12, 26 -1",
    "C 16 9, 17 22, 13 34",
    "Q 0 40, -14 34 Z",
  ].join(" ");
}

function HotspotMiniDiagram({ hotspot, armDeg, aaCount }: { hotspot: HotspotId; armDeg: number; aaCount: number }) {
  if (hotspot === "ribosome") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="5" fill="#1E1813" stroke="#9C8464" strokeWidth="1" />
        <path d="M 10 30 C 10 14, 50 14, 50 30 Z" fill="#2F6B5E" stroke="#6EC5B0" strokeWidth="1.2" />
        <path d="M 13 34 C 13 46, 47 46, 47 34 Z" fill="#473A2C" stroke="#C89B54" strokeWidth="1.2" />
        <line x1="8" y1="32" x2="52" y2="32" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (hotspot === "mrna") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="5" fill="#1E1813" stroke="#9C8464" strokeWidth="1" />
        <path d="M 6 33 Q 20 22, 34 32 T 54 28" fill="none" stroke="#3B82F6" strokeWidth="4" strokeLinecap="round" />
        {[14, 28, 42].map((cx, i) => (
          <rect key={cx} x={cx - 4} y={24 + (i % 2) * 3} width="8" height="11" rx="2" fill={i === 2 ? "#EA580C" : "#93C5FD"} />
        ))}
      </svg>
    );
  }
  if (hotspot === "trna") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="5" fill="#1E1813" stroke="#9C8464" strokeWidth="1" />
        <g transform={`translate(30, 36) scale(0.38) rotate(${armDeg * 0.6})`}>
          <path d={buildTrnaCloverPath()} fill="#7C3AED" stroke="#DDD6FE" strokeWidth="3.2" />
          <circle cx="0" cy="-76" r="14" fill="#FBBF24" />
        </g>
      </svg>
    );
  }
  return (
    <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
      <rect width="60" height="60" rx="5" fill="#1E1813" stroke="#9C8464" strokeWidth="1" />
      <circle cx="24" cy="30" r="11" fill="#B45309" stroke="#FDE68A" strokeWidth="1.5" />
      <circle cx="38" cy="20" r="5" fill="#F59E0B" />
      <text x="19" y="33.5" fill="#FEF3C7" fontFamily="monospace" fontSize="8.5" fontWeight="700">
        {aaCount >= 8 ? "eRF1" : "ATP"}
      </text>
    </svg>
  );
}

export function App() {
  const [timeSec, setTimeSec] = useState<number>(4.0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);
  const [selectedHotspot, setSelectedHotspot] = useState<HotspotId>("ribosome");
  const [hoveredHotspot, setHoveredHotspot] = useState<HotspotId | null>(null);
  const [spotlightMode, setSpotlightMode] = useState<boolean>(false);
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

  // Option C: Auto-pause when user switches browser tab away, auto-resume smoothly upon return.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (playingRef.current) {
          pausedByVisibilityRef.current = true;
          setPlaying(false);
        }
      } else if (pausedByVisibilityRef.current) {
        pausedByVisibilityRef.current = false;
        if (!reducedMotionRef.current) {
          setPlaying(true);
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  // Option A: Switching via in-page stage bookmark, organ hotspot, reset, or scrubber stops playback and pauses at target frame.
  const jumpToTime = (nextSec: number, nextPlaying = false) => {
    pausedByVisibilityRef.current = false;
    const clamped = Math.max(0, Math.min(DURATION, nextSec));
    timeRef.current = clamped;
    setTimeSec(clamped);
    setJumpEpoch((e) => e + 1);
    setPlaying(nextPlaying);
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

  const stageMeta = STAGE_DETAILS[currentStage.id] ?? STAGE_DETAILS.Initiation;

  const peptide3D = useMemo(
    () =>
      buildPolypeptide3D({
        timeSec,
        codons: CODING_CODONS,
        anchorX: 486,
        anchorY: 222,
        releaseLiftPx: smoothstep(6.6, 8.0, timeSec) * 28,
      }),
    [timeSec],
  );

  // Scissor complex eRF1 arrives smoothly before UGA cutoff and shines cleanly at 6.6s..8.0s
  const erf1Presence = smoothstep(6.15, 6.6, timeSec);
  const erf1BladeOpenDeg = 22 * (1 - smoothstep(6.85, 7.35, timeSec)) + 4;
  const releaseLiftPx = smoothstep(6.6, 8.0, timeSec) * 28;
  const aminoAcidsCount = peptide3D.nodesSorted.length;

  // Single source of truth for mRNA reading progress (CAG->UGA midpoint occurs strictly at 6.60s Termination boundary)
  const readingCoord = smoothBlend(
    [
      { t: 0.0, v: 0.0 },
      { t: 1.5, v: 1.0 },
      { t: 3.2, v: 3.0 },
      { t: 4.0, v: 4.0 },
      { t: 5.0, v: 6.0 },
      { t: 6.0, v: 7.0 },
      { t: 6.6, v: 7.5 },
      { t: 7.4, v: 8.0 },
      { t: 8.0, v: 8.05 },
    ],
    timeSec,
  );
  const activeCodonIndex = Math.min(8, Math.max(0, Math.round(readingCoord)));
  const activeCodon = ALL_CODONS[activeCodonIndex];
  const mrnaSlidePx = 170 - readingCoord * 62;

  // C1-smooth continuous biological kinematics across all stage boundaries (1.5 / 3.2 / 5.0 / 6.6)
  const clampGap = smoothBlend(
    [
      { t: 0.0, v: 26 },
      { t: 1.5, v: 4 },
      { t: 3.2, v: 0 },
      { t: 5.0, v: 3 },
      { t: 6.6, v: 6 },
      { t: 8.0, v: 24 },
    ],
    timeSec,
  );

  const trnaSwingDeg =
    smoothBlend(
      [
        { t: 0.0, v: -22 },
        { t: 1.5, v: -8 },
        { t: 2.3, v: 6 },
        { t: 3.2, v: 12 },
        { t: 5.0, v: 3 },
        { t: 6.6, v: -14 },
        { t: 8.0, v: -22 },
      ],
      timeSec,
    ) +
    Math.sin(timeSec * Math.PI * 1.6) * 2.2 * smoothstep(0.6, 1.5, timeSec) * (1 - smoothstep(6.6, 7.6, timeSec));

  const incomingTrnaX = smoothBlend(
    [
      { t: 0.0, v: 690 },
      { t: 1.5, v: 618 },
      { t: 2.4, v: 556 },
      { t: 3.2, v: 546 },
      { t: 5.0, v: 486 },
      { t: 6.6, v: 422 },
      { t: 8.0, v: 356 },
    ],
    timeSec,
  );

  const incomingTrnaY = smoothBlend(
    [
      { t: 0.0, v: 204 },
      { t: 1.5, v: 244 },
      { t: 3.2, v: 278 },
      { t: 5.0, v: 278 },
      { t: 6.6, v: 256 },
      { t: 8.0, v: 222 },
    ],
    timeSec,
  );

  const incomingTrnaOpacity = smoothstep(0.2, 0.9, timeSec) * (1 - smoothstep(6.6, 7.6, timeSec));

  const trnaCloverPath = useMemo(() => buildTrnaCloverPath(), []);

  const selectHotspot = (hid: HotspotId) => {
    setSelectedHotspot(hid);
    const targetSec = HOTSPOT_INFO[hid]?.defaultTimeSec;
    if (typeof targetSec === "number") {
      jumpToTime(targetSec, false);
    }
  };

  const handleTogglePlay = () => {
    pausedByVisibilityRef.current = false;
    setPlaying((p) => !p);
  };

  const handleToggleReducedMotion = () => {
    pausedByVisibilityRef.current = false;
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
    setExportStatus(`已保存矢量图 .svg（${timeSec.toFixed(2)}s · ${currentStage.labelZh} · ${svgText.length} bytes）`);
  };

  const handleExportSpecJson = () => {
    const payload = {
      lab: "BioSynth Helix Atelier",
      organism: seqData.organism,
      timeSec: Number(timeSec.toFixed(2)),
      stage: currentStage.id,
      selectedHotspot,
      aminoAcidsCount,
      progressPct: Math.round(progress * 100),
      activeCodon: {
        code: activeCodon.code,
        kind: activeCodon.kind,
        aa: activeCodon.aa,
        releaseFactor: activeCodon.releaseFactor,
      },
      kinematics: {
        subunitClampGapPx: Number(clampGap.toFixed(2)),
        mrnaSlidePx: Number(mrnaSlidePx.toFixed(2)),
        trnaSwingDeg: Number(trnaSwingDeg.toFixed(2)),
        chainReleaseLiftPx: Number(releaseLiftPx.toFixed(2)),
      },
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
    setExportStatus(`已导出参数清单 .json（${timeSec.toFixed(2)}s · ${activeCodon.code}）`);
  };

  const info = HOTSPOT_INFO[selectedHotspot];
  const focusClass = (id: HotspotId) =>
    !spotlightMode ? "spotlight-focus" : selectedHotspot === id ? "spotlight-focus" : "spotlight-dim";

  const focusCalloutLabel =
    selectedHotspot === "ribosome"
      ? `聚焦：核糖体工厂 · 已串 ${aminoAcidsCount} 颗氨基酸`
      : selectedHotspot === "mrna"
        ? `聚焦：蓝图带 mRNA · 正读取 ${activeCodon.code}`
        : selectedHotspot === "trna"
          ? `聚焦：搬运手 tRNA · 摆角 ${trnaSwingDeg.toFixed(0)}°`
          : currentStage.id === "Termination"
            ? "聚焦：eRF1 分子剪刀 · 识别 UGA 释放成品"
            : "聚焦：ATP 能量微粒 · 推动蓝图带前进";

  const inspectorMetrics: { label: string; value: string }[] =
    selectedHotspot === "ribosome"
      ? [
          { label: "上下腔室状态", value: clampGap > 12 ? "准备咬合 / 释放" : "紧密夹合催化" },
          { label: "已产出氨基酸", value: `${aminoAcidsCount} / 8 颗` },
          { label: "当前阶段", value: currentStage.labelZh },
        ]
      : selectedHotspot === "mrna"
        ? [
            { label: "正读取密码子", value: activeCodon.code },
            { label: "对应意义", value: activeCodon.aa ? `${activeCodon.aa} · ${activeCodon.zhName}` : "UGA · 停工剪断" },
            { label: "总进度", value: `${Math.round(progress * 100)}%` },
          ]
        : selectedHotspot === "trna"
          ? [
              { label: "当前携带载荷", value: activeCodon.aa ? activeCodon.zhName : "已交接卸货" },
              { label: "臂膀姿态角", value: `${trnaSwingDeg.toFixed(1)}°` },
              { label: "配对方式", value: "三字母密码精准对齐" },
            ]
          : [
              { label: "当前角色", value: currentStage.id === "Termination" ? "eRF1 完工剪刀" : "ATP 能量供应" },
              { label: "作用部位", value: currentStage.id === "Termination" ? "终点信号 UGA" : "推进蓝图前进一格" },
              { label: "能量释放状态", value: reducedMotion ? "静态展示中" : "平滑供能中" },
            ];

  return (
    <div data-reduced-motion={reducedMotion ? "true" : "false"} style={{ minHeight: "100vh" }}>
      <header className="header-bar">
        <div className="header-inner">
          <div>
            <h1 className="masthead-title">BioSynth Helix · 细胞核糖体蛋白质合成三维科普剧场</h1>
            <p className="masthead-sub">立体分子横切动画 · 一目了然看懂细胞如何按照 mRNA 蓝图串起蛋白质</p>
          </div>
          <div className="header-actions">
            <button
              type="button"
              data-testid="spotlight-toggle-btn"
              className={`btn ${spotlightMode ? "active" : ""}`}
              onClick={() => setSpotlightMode((v) => !v)}
            >
              {spotlightMode ? "聚光讲解：开启" : "聚光讲解：关闭"}
            </button>
            <button
              type="button"
              data-testid="reduced-motion-btn"
              className={`btn ${reducedMotion ? "active" : ""}`}
              onClick={handleToggleReducedMotion}
            >
              {reducedMotion ? "减弱动画：已开" : "减弱动画"}
            </button>
            <button type="button" data-testid="export-spec-btn" className="btn" onClick={handleExportSpecJson}>
              导出 .json
            </button>
            <button type="button" data-testid="export-svg-btn" className="btn primary" onClick={handleExportSvg}>
              保存矢量图 .svg
            </button>
          </div>
        </div>
      </header>

      <main className="page-wrap">
        <section className="stage-layout">
          <div className="stage-column">
            {/* Volumetric 3D Cellular Cutaway SVG Stage */}
            <div className="svg-stage-card">
              <svg
                ref={svgRef}
                id="main-biosynth-svg"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 960 540"
                data-time-sec={timeSec.toFixed(2)}
                data-stage={currentStage.id}
                data-selected-hotspot={selectedHotspot}
                data-playing={playing ? "true" : "false"}
                data-amino-acids={aminoAcidsCount}
                data-reduced-motion={reducedMotion ? "true" : "false"}
                style={{ width: "100%", height: "auto", display: "block" }}
              >
                <defs>
                  <radialGradient id="cytoplasmBgGrad" cx="50%" cy="42%" r="72%">
                    <stop offset="0%" stopColor="#262019" />
                    <stop offset="62%" stopColor="#191511" />
                    <stop offset="100%" stopColor="#100D0B" />
                  </radialGradient>
                  <radialGradient id="subunit60OuterGrad" cx="38%" cy="32%" r="68%">
                    <stop offset="0%" stopColor="#5AA996" />
                    <stop offset="48%" stopColor="#2F6B5E" />
                    <stop offset="100%" stopColor="#16352E" />
                  </radialGradient>
                  <linearGradient id="subunit60RimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#A7E3D4" stopOpacity="0.72" />
                    <stop offset="100%" stopColor="#1F4A40" stopOpacity="0.9" />
                  </linearGradient>
                  <radialGradient id="cavityPocketGrad" cx="50%" cy="45%" r="65%">
                    <stop offset="0%" stopColor="#1E2C28" />
                    <stop offset="100%" stopColor="#0D1412" />
                  </radialGradient>
                  <radialGradient id="subunit40OuterGrad" cx="42%" cy="30%" r="72%">
                    <stop offset="0%" stopColor="#8E7558" />
                    <stop offset="52%" stopColor="#574432" />
                    <stop offset="100%" stopColor="#2C2117" />
                  </radialGradient>
                  <linearGradient id="mrnaRibbonGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#93C5FD" />
                    <stop offset="45%" stopColor="#2563EB" />
                    <stop offset="100%" stopColor="#1E3A8A" />
                  </linearGradient>
                  <radialGradient id="trnaVioletGrad" cx="36%" cy="28%" r="70%">
                    <stop offset="0%" stopColor="#C4B5FD" />
                    <stop offset="52%" stopColor="#7C3AED" />
                    <stop offset="100%" stopColor="#4C1D95" />
                  </radialGradient>
                  <linearGradient id="goldScissorGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FEF08A" />
                    <stop offset="50%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#92400E" />
                  </linearGradient>
                  <radialGradient id="bloomGlowGrad" cx="50%" cy="45%" r="55%">
                    <stop offset="0%" stopColor="#FDE68A" stopOpacity={currentStage.id === "PeptideBond" || currentStage.id === "Termination" ? "0.24" : "0.1"} />
                    <stop offset="100%" stopColor="#100D0B" stopOpacity="0" />
                  </radialGradient>
                  <filter id="bioDepthShadow" x="-15%" y="-15%" width="135%" height="140%">
                    <feDropShadow dx="2" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.58" />
                  </filter>
                  <clipPath id="mrnaSlotClip">
                    <rect x="64" y="294" width="832" height="84" rx="10" />
                  </clipPath>
                </defs>

                {/* Warm Dark Cytoplasm Theatre Backdrop & Stage Shadow */}
                <rect x="0" y="0" width="960" height="540" fill="url(#cytoplasmBgGrad)" />
                <circle cx="480" cy="248" r="220" fill="url(#bloomGlowGrad)" />
                <ellipse cx="480" cy="462" rx="285" ry="22" fill="#000000" opacity="0.52" />

                {/* Subtle Floating Organic Vesicle Motes */}
                <g pointerEvents="none" opacity="0.34">
                  {[
                    [92, 114, 3.2], [176, 174, 2.2], [840, 128, 3.5], [798, 224, 2.4], [128, 418, 2.6], [826, 408, 2.2],
                  ].map(([vx, vy, vr], idx) => (
                    <circle
                      key={idx}
                      cx={vx + Math.sin(timeSec * 1.1 + idx) * 5}
                      cy={vy + Math.cos(timeSec * 0.9 + idx) * 4}
                      r={vr}
                      fill="#E5C27D"
                    />
                  ))}
                </g>

                {/* Editorial Header Caption */}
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
                    {stageMeta.zh}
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

                {/* HOTSPOT 1: 3D Volumetric 80S Ribosome Cutaway (60S Dome + Cutaway Exit Tunnel + 40S Base) */}
                <g
                  data-hotspot="ribosome"
                  data-subunit-gap={clampGap.toFixed(2)}
                  className={focusClass("ribosome")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("ribosome")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("ribosome")}
                >
                  {/* 60S Large Subunit (upper dome + 3D cutaway reaction pockets + exit tunnel) */}
                  <g transform={`translate(0, ${(-clampGap * 0.65).toFixed(2)})`} filter="url(#bioDepthShadow)">
                    {/* Back shadow lip giving 3D wall thickness */}
                    <path
                      d="M 244 298 C 236 164, 344 102, 480 102 C 616 102, 724 164, 716 298 C 682 310, 278 310, 244 298 Z"
                      fill="#122B25"
                      transform="translate(8, -6)"
                    />
                    {/* Main sculpted 60S shell */}
                    <path
                      d="M 244 298 C 236 164, 344 102, 480 102 C 616 102, 724 164, 716 298 C 682 310, 278 310, 244 298 Z"
                      fill="url(#subunit60OuterGrad)"
                      stroke="url(#subunit60RimGrad)"
                      strokeWidth="2.4"
                    />
                    {/* Soft top crescent highlight on 60S dome */}
                    <path d="M 294 176 C 344 126, 444 114, 520 120" fill="none" stroke="#D1FAE5" strokeOpacity="0.28" strokeWidth="5" strokeLinecap="round" />

                    {/* Carved 3D Inner Reaction Cavity + E / P / A Pocket Alcoves */}
                    <path
                      d="M 304 298 C 304 218, 376 196, 480 196 C 584 196, 656 218, 656 298 Z"
                      fill="url(#cavityPocketGrad)"
                      stroke="#4D9C89"
                      strokeOpacity="0.55"
                      strokeWidth="1.6"
                    />
                    {/* 3 Recessed Pocket Wells with clean top labels */}
                    {[
                      { cx: 396, label: "退出位", tint: "#334155" },
                      { cx: 480, label: "装配中心", tint: "#2F6B5E" },
                      { cx: 564, label: "进位口", tint: "#4C1D95" },
                    ].map((pk) => (
                      <g key={pk.label}>
                        <rect x={pk.cx - 32} y="218" width="64" height="74" rx="16" fill={pk.tint} fillOpacity="0.34" stroke="#94A3B8" strokeOpacity="0.22" strokeWidth="1" />
                        <text x={pk.cx} y="212" textAnchor="middle" fill="#CBE3DD" fontFamily="PingFang SC, sans-serif" fontSize="9.8" fontWeight="600">
                          {pk.label}
                        </text>
                      </g>
                    ))}

                    {/* Carved 3D Peptidyl Exit Tunnel curving smoothly up out of 60S */}
                    <path
                      d="M 464 216 C 464 166, 482 132, 488 101 L 516 101 C 510 138, 498 168, 498 216 Z"
                      fill="#121A18"
                      stroke="#6EC5B0"
                      strokeOpacity="0.45"
                      strokeWidth="1.4"
                    />
                    <text x="312" y="152" fill="#D1FAE5" fontFamily="PingFang SC, serif" fontSize="11.5" fontWeight="600" opacity="0.88">
                      60S 组装大亚基
                    </text>
                  </g>

                  {/* 40S Small Subunit Base */}
                  <g transform={`translate(0, ${(clampGap * 0.55).toFixed(2)})`} filter="url(#bioDepthShadow)">
                    <path
                      d="M 264 348 C 254 416, 356 448, 480 448 C 604 448, 706 416, 696 348 C 646 336, 314 336, 264 348 Z"
                      fill="#231B13"
                      transform="translate(6, 5)"
                    />
                    <path
                      d="M 264 348 C 254 416, 356 448, 480 448 C 604 448, 706 416, 696 348 C 646 336, 314 336, 264 348 Z"
                      fill="url(#subunit40OuterGrad)"
                      stroke="#C89B54"
                      strokeOpacity="0.72"
                      strokeWidth="2"
                    />
                    <text x="480" y="424" textAnchor="middle" fill="#F3E2BA" fontFamily="PingFang SC, serif" fontSize="11.5" fontWeight="600" opacity="0.9">
                      40S 读码小亚基
                    </text>
                  </g>

                  {(selectedHotspot === "ribosome" || hoveredHotspot === "ribosome") && (
                    <path
                      d="M 234 128 L 234 100 L 264 100 M 696 100 L 726 100 L 726 128 M 234 428 L 234 456 L 264 456 M 696 456 L 726 456 L 726 428"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "ribosome" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "ribosome" ? "1.8" : "1.1"}
                      className={selectedHotspot === "ribosome" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 2: 3D Sliding mRNA Blueprint Coding Tape */}
                <g
                  data-hotspot="mrna"
                  className={focusClass("mrna")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("mrna")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("mrna")}
                >
                  <rect x="64" y="294" width="832" height="72" fill="transparent" />
                  <g clipPath="url(#mrnaSlotClip)">
                    {/* Dual-bevel 3D undulating RNA backbone strand */}
                    <path d="M 60 330 C 260 318, 480 342, 700 328 C 790 322, 850 328, 904 330" fill="none" stroke="#0F172A" strokeWidth="14" strokeLinecap="round" opacity="0.6" />
                    <path d="M 60 328 C 260 316, 480 340, 700 326 C 790 320, 850 326, 904 328" fill="none" stroke="url(#mrnaRibbonGrad)" strokeWidth="10" strokeLinecap="round" />

                    {/* Smoothly sliding 3D codon pills (AUG .. CAG + UGA stop signal) synced 1:1 with activeCodonIndex */}
                    <g transform={`translate(${mrnaSlidePx.toFixed(1)}, 0)`}>
                      {ALL_CODONS.map((cd, idx) => {
                        const x = 310 + idx * 62;
                        const isActivePill = idx === activeCodonIndex;
                        const isStop = cd.kind === "stop_codon";
                        return (
                          <g
                            key={cd.code}
                            data-codon-pill={cd.code}
                            data-active-codon={isActivePill ? "true" : "false"}
                            transform={`translate(${x}, 328)`}
                          >
                            <rect
                              x="-24"
                              y="-14"
                              width="48"
                              height="28"
                              rx="7"
                              fill={isStop ? "#7C2D12" : isActivePill ? "#1E40AF" : "#172554"}
                              stroke={isStop ? (isActivePill ? "#FDBA74" : "#F97316") : isActivePill ? "#E0F2FE" : "#3B82F6"}
                              strokeWidth={isActivePill ? "2.4" : "1.2"}
                            />
                            <text x="0" y="3.5" textAnchor="middle" fill="#FAF6EE" fontFamily="monospace" fontSize="11.5" fontWeight="700">
                              {cd.code}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  </g>

                  <text x="86" y="362" fill="#93C5FD" fontFamily="PingFang SC, monospace" fontSize="10.2" fontWeight="600">
                    mRNA 遗传密码带 (5′ → 3′ 推进)
                  </text>

                  {(selectedHotspot === "mrna" || hoveredHotspot === "mrna") && (
                    <path
                      d="M 70 308 L 70 294 L 90 294 M 870 294 L 890 294 L 890 308 M 70 352 L 70 366 L 90 366 M 870 366 L 890 366 L 890 352"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "mrna" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "mrna" ? "1.6" : "1.1"}
                      className={selectedHotspot === "mrna" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 3: 3D Cloverleaf L-fold tRNA Arms + Depth-Sorted Growing Polypeptide Helix */}
                <g
                  data-hotspot="trna"
                  data-trna-swing-deg={trnaSwingDeg.toFixed(2)}
                  data-sub-gap={clampGap.toFixed(2)}
                  className={focusClass("trna")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("trna")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("trna")}
                >
                  <rect x="496" y="80" width="176" height="190" fill="transparent" />

                  {/* Docked P-site tRNA stabilizing root of peptide helix (left-of-center so center 480 clicks Ribosome cleanly) */}
                  {timeSec >= 0.35 && timeSec < 7.2 && (
                    <g transform={`translate(432, 266) rotate(${(trnaSwingDeg * 0.2).toFixed(2)})`} opacity={1 - smoothstep(6.6, 7.2, timeSec)}>
                      <path d={trnaCloverPath} transform="scale(0.84)" fill="url(#trnaVioletGrad)" stroke="#DDD6FE" strokeWidth="1.6" />
                      <line x1="-10" y1="30" x2="-10" y2="39" stroke="#FDE68A" strokeWidth="2.2" strokeLinecap="round" />
                      <line x1="0" y1="30" x2="0" y2="39" stroke="#FDE68A" strokeWidth="2.2" strokeLinecap="round" />
                      <line x1="10" y1="30" x2="10" y2="39" stroke="#FDE68A" strokeWidth="2.2" strokeLinecap="round" />
                    </g>
                  )}

                  {/* Active Swooping / Docking 3D Cloverleaf tRNA */}
                  {incomingTrnaOpacity > 0.02 && (
                    <g
                      transform={`translate(${incomingTrnaX.toFixed(1)}, ${incomingTrnaY.toFixed(1)}) rotate(${trnaSwingDeg.toFixed(2)})`}
                      opacity={incomingTrnaOpacity}
                      filter="url(#bioDepthShadow)"
                    >
                      <path d={trnaCloverPath} transform="scale(0.88)" fill="url(#trnaVioletGrad)" stroke="#EDE9FE" strokeWidth="1.8" />
                      {/* Anticodon triplet prongs */}
                      {[-10, 0, 10].map((px) => (
                        <line key={px} x1={px} y1="30" x2={px} y2="39" stroke="#93C5FD" strokeWidth="2.2" strokeLinecap="round" />
                      ))}
                      {/* Glowing payload amino-acid sphere on top of incoming tRNA */}
                      <circle cx="0" cy="-70" r="10.5" fill={activeCodon.color} stroke="#FAF3E6" strokeWidth="1.6" />
                      <circle cx="-3" cy="-73" r="3" fill="#FFFFFF" opacity="0.7" />
                      <text x="0" y="-66.8" textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize="8" fontWeight="700">
                        {activeCodon.aa || "AA"}
                      </text>
                    </g>
                  )}

                  {/* Depth-Sorted 3D Polypeptide Helix Sprouting Through 60S Exit Tunnel */}
                  <g data-polypeptide-chain="true">
                    {peptide3D.bonds.map((b) => (
                      <line
                        key={b.key}
                        x1={b.x1.toFixed(1)}
                        y1={b.y1.toFixed(1)}
                        x2={b.x2.toFixed(1)}
                        y2={b.y2.toFixed(1)}
                        stroke="#E5C27D"
                        strokeWidth={b.width.toFixed(2)}
                        strokeOpacity={b.opacity.toFixed(2)}
                        strokeLinecap="round"
                      />
                    ))}
                    {peptide3D.nodesSorted.map((node) => (
                      <g key={node.index} data-aa-node={node.index} transform={`translate(${node.sx.toFixed(1)}, ${node.sy.toFixed(1)})`}>
                        <circle cx="2" cy="3" r={node.radius.toFixed(1)} fill="#000000" opacity="0.4" />
                        <circle cx="0" cy="0" r={node.radius.toFixed(1)} fill={node.color} stroke="#FAF6EE" strokeWidth="1.4" />
                        <circle
                          cx={(-node.radius * 0.32).toFixed(1)}
                          cy={(-node.radius * 0.32).toFixed(1)}
                          r={(node.radius * 0.28).toFixed(1)}
                          fill="#FFFFFF"
                          opacity="0.72"
                        />
                        <text y="3.2" textAnchor="middle" fill="#FFFFFF" fontFamily="monospace" fontSize={(node.radius * 0.72).toFixed(1)} fontWeight="700">
                          {node.aa}
                        </text>
                      </g>
                    ))}
                  </g>

                  {(selectedHotspot === "trna" || hoveredHotspot === "trna") && (
                    <path
                      d="M 412 108 L 412 84 L 434 84 M 632 84 L 654 84 L 654 108 M 412 288 L 412 312 L 434 312 M 632 312 L 654 312 L 654 288"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "trna" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "trna" ? "1.6" : "1.1"}
                      className={selectedHotspot === "trna" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 4: ATP Energy Fuel Conduit + Sculptural eRF1 Release Scissor Complex */}
                <g
                  data-hotspot="atp"
                  className={focusClass("atp")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("atp")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("atp")}
                >
                  <rect x="722" y="182" width="128" height="142" fill="transparent" />

                  {/* Soft ATP/GTP Fuel Arc & Glowing Energy Particles Flowing into Catalysis Center */}
                  <path d="M 812 286 Q 748 214, 650 248" fill="none" stroke="#F59E0B" strokeOpacity="0.28" strokeDasharray="5 5" strokeWidth="1.8" />
                  {[0, 1, 2].map((i) => {
                    const phase = ((timeSec * 0.48 + i / 3) % 1);
                    const u = 1 - phase;
                    const qx = u * u * 812 + 2 * u * phase * 748 + phase * phase * 650;
                    const qy = u * u * 286 + 2 * u * phase * 214 + phase * phase * 248;
                    return (
                      <g key={`atp-${i}`} opacity={0.45 + 0.5 * Math.sin(phase * Math.PI)}>
                        <circle cx={qx.toFixed(1)} cy={qy.toFixed(1)} r="8.5" fill="#F59E0B" fillOpacity="0.26" />
                        <circle cx={qx.toFixed(1)} cy={qy.toFixed(1)} r="4.5" fill="#FDE68A" stroke="#D97706" strokeWidth="1" />
                      </g>
                    );
                  })}
                  <g transform="translate(808, 286)">
                    <circle cx="0" cy="0" r="18" fill="#78350F" stroke="#FBBF24" strokeWidth="1.6" />
                    <text x="0" y="3.5" textAnchor="middle" fill="#FEF3C7" fontFamily="monospace" fontSize="10.5" fontWeight="700">
                      ATP
                    </text>
                  </g>

                  {/* eRF1 Release Scissor Factor Docking Directly Over Centered Stop Codon UGA (x=480) */}
                  {erf1Presence > 0.02 && (
                    <g
                      data-erf1-active="true"
                      transform={`translate(${(546 - erf1Presence * 66).toFixed(1)}, ${(204 + erf1Presence * 64).toFixed(1)})`}
                      opacity={erf1Presence}
                      filter="url(#bioDepthShadow)"
                    >
                      <polygon points="0,-24 22,-4 14,18 -14,18 -22,-4" fill="url(#goldScissorGrad)" stroke="#FEF9C3" strokeWidth="1.5" />
                      {/* Articulated molecular scissor blades */}
                      <g transform={`translate(-4, 16) rotate(${erf1BladeOpenDeg.toFixed(1)})`}>
                        <polygon points="0,0 -6,22 4,18" fill="#FEF08A" stroke="#9A3412" strokeWidth="1" />
                      </g>
                      <g transform={`translate(4, 16) rotate(${(-erf1BladeOpenDeg).toFixed(1)})`}>
                        <polygon points="0,0 6,22 -4,18" fill="#FEF08A" stroke="#9A3412" strokeWidth="1" />
                      </g>
                      <text x="0" y="2.5" textAnchor="middle" fill="#291509" fontFamily="monospace" fontSize="10" fontWeight="800">
                        eRF1
                      </text>
                    </g>
                  )}

                  {(selectedHotspot === "atp" || hoveredHotspot === "atp") && (
                    <path
                      d="M 624 202 L 624 182 L 644 182 M 818 182 L 838 182 L 838 202 M 624 316 L 624 336 L 644 336 M 818 336 L 838 336 L 838 316"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "atp" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "atp" ? "1.6" : "1.1"}
                      className={selectedHotspot === "atp" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>
              </svg>
            </div>

            {/* Clean Architectural Ledger Strip */}
            <div className="ledger-bar" aria-label="实时合成进展">
              <div className="ledger-cell">
                <div className="ledger-label">时间进度</div>
                <div data-testid="hud-time" className="ledger-val tabular-nums">
                  {timeSec.toFixed(1)}s / {DURATION.toFixed(1)}s
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">当前步骤 · {currentStage.labelZh}</div>
                <div data-testid="hud-stage" className="ledger-val">
                  {currentStage.id}
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">已组装氨基酸</div>
                <div data-testid="hud-peptides" className="ledger-val tabular-nums">
                  {aminoAcidsCount} / 8
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">合成进度</div>
                <div data-testid="hud-progress" className="ledger-val tabular-nums">
                  {Math.round(progress * 100)}%
                </div>
              </div>
              <div className="ledger-cell">
                <div className="ledger-label">当前密码子</div>
                <div data-testid="hud-codon" className="ledger-val tabular-nums">
                  {activeCodon.code} · {activeCodon.aa || "终止"}
                </div>
              </div>
            </div>

            {/* Playback & 5 Plain-Language Stage Bookmarks */}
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

          {/* Right Column: Pure Plain-Language Biology Monograph Sheet (Zero Engineering Jargon) */}
          <aside className="monograph-sheet" aria-label="细胞机制科普说明">
            <div className="sheet-section" data-testid="hotspot-inspector">
              <div className="section-heading-row">
                <span className="section-kicker">细胞部件科普（点击跳至该幕）</span>
              </div>

              <div className="tab-strip">
                {(["ribosome", "mrna", "trna", "atp"] as const).map((hid) => (
                  <button
                    key={hid}
                    type="button"
                    data-hotspot-btn={hid}
                    className={`tab-btn ${selectedHotspot === hid ? "active" : ""}`}
                    onClick={() => selectHotspot(hid)}
                  >
                    {hid === "ribosome" ? "核糖体" : hid === "mrna" ? "mRNA 带" : hid === "trna" ? "tRNA 搬运" : "能量与剪刀"}
                  </button>
                ))}
              </div>

              <div style={{ borderLeft: `3px solid ${info.color}`, paddingLeft: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                  <HotspotMiniDiagram hotspot={selectedHotspot} armDeg={trnaSwingDeg} aaCount={aminoAcidsCount} />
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
                <span className="section-kicker">这一步正在发生什么</span>
                <span className="tabular-nums" style={{ fontFamily: "var(--mono)", fontSize: 12, fontWeight: 600, color: "var(--brass)" }}>
                  {activeCodon.code} · {activeCodon.aa ? activeCodon.zhName : "eRF1 剪断"}
                </span>
              </div>
              <p style={{ margin: "0 0 12px", fontSize: 12.8, lineHeight: 1.65, color: "var(--ink-body)" }}>{stageMeta.zh}</p>
              <div className="spec-rows">
                <div className="spec-row">
                  <span style={{ color: "var(--ink-muted)" }}>左侧退出槽</span>
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>{stageMeta.sites.exit}</span>
                </div>
                <div className="spec-row">
                  <span style={{ color: "var(--ink-muted)" }}>中间装配中心</span>
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>{stageMeta.sites.center}</span>
                </div>
                <div className="spec-row">
                  <span style={{ color: "var(--ink-muted)" }}>右侧进位入口</span>
                  <span style={{ fontWeight: 600, color: "var(--ink)" }}>{stageMeta.sites.entry}</span>
                </div>
              </div>
              {exportStatus && (
                <div data-testid="export-svg-status" style={{ marginTop: 10, fontSize: 12, color: "var(--brass)", fontWeight: 600 }}>
                  {exportStatus}
                </div>
              )}
            </div>
          </aside>
        </section>
      </main>
    </div>
  );
}

export default App;
