import { useEffect, useMemo, useRef, useState } from "react";
import tokens from "./tokens.json";
import seqData from "./translation_sequence.json";
import {
  buildPolypeptide3D,
  computeHBondBridges,
  CRYO_RIBOSOME_GRANULES,
  CYTOSOL_CROWDING,
  desaturateBioTone,
  EXIT_TUNNEL_BEADS,
  getAnticodonBases,
  getBaseStyle,
  RIBOSOME_40S_SHELL_PATH,
  RIBOSOME_60S_SHELL_PATH,
  smoothBlend,
  smoothstep,
} from "./bio3d";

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

/** Renders a dark, compact bent-L helical RNA tRNA (PDB-inspired elbow, no symmetric cartoon fingers). */
function RealisticTrnaMolecule({
  codonCode,
  scale = 1,
  aaCode,
  aaColor,
}: {
  codonCode: string;
  scale?: number;
  aaCode?: string | null;
  aaColor?: string;
}) {
  const antiBases = getAnticodonBases(codonCode);
  const localPitch = 10 / scale;
  const mutedAa = aaColor ? desaturateBioTone(aaColor, 0.35) : undefined;
  return (
    <g transform={`scale(${scale})`}>
      {/* Dark asymmetric bent-L nucleic-acid helical body (compact elbow, no palm/finger wings) */}
      <path
        d="M -14 32 C -15 14, -16 -2, -19 -16 C -21 -27, -14 -36, -8 -47 L -5 -60 C -4 -65, 8 -65, 8 -58 L 11 -24 C 15 -15, 14 -4, 13 11 C 13 21, 13 28, 13 32 Q 0 37, -14 32 Z"
        fill="url(#trnaSolidBodyGrad)"
        stroke="#120E17"
        strokeWidth="1.4"
      />
      {/* Internal recessed helical groove showing stacked muted parchment base-pair plates */}
      <path
        d="M -2 -56 L -6 -22 C -12 -15, -12 -4, -9 28 L 8.5 28 C 9 2, 10 -15, 7 -24 L 5.5 -56 Z"
        fill="#15101A"
        fillOpacity="0.72"
      />
      {[-50, -43, -36, -29, -22].map((ry, idx) => (
        <line key={`acc-${ry}`} x1={-2 + idx * 0.3} y1={ry} x2={4.5} y2={ry - 1.2} stroke="#E3D3B8" strokeOpacity="0.85" strokeWidth="2.8" strokeLinecap="round" />
      ))}
      {[-12, -5, 2, 9, 16, 24].map((ry) => (
        <line key={`anti-${ry}`} x1="-9" y1={ry} x2="9" y2={ry} stroke="#DCC9A8" strokeOpacity="0.85" strokeWidth="2.9" strokeLinecap="round" />
      ))}
      {/* Sculpted phosphate-sugar ribose backbone bumps along the bent L-helix */}
      {[
        [-3, -53], [-5, -42], [-9, -30], [-12, -18], [-11, -5], [-10, 8], [-9, 21],
        [5, -52], [6, -39], [8, -26], [9, -13], [8, 1], [8, 15], [8, 25],
      ].map(([nx, ny], ni) => (
        <g key={`rb-${ni}`} transform={`translate(${nx}, ${ny})`}>
          <circle r="3.4" fill="#7A5F70" stroke="#120E16" strokeWidth="0.7" />
          <circle cx="-0.9" cy="-0.9" r="1.2" fill="#D8BFC9" opacity="0.55" />
        </g>
      ))}
      {/* 3′-CCA Acceptor Tail & Ester-linked Desaturated Amino Acid Mass */}
      {aaCode && mutedAa && (
        <g transform="translate(2, -67)">
          <line x1="0" y1="10" x2="0" y2="2" stroke="#9E8963" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="0" cy="-3" r="13" fill={mutedAa} stroke="#17130E" strokeWidth="1.2" />
          <circle cx="0" cy="-3" r="13" fill="url(#sphereSpecularHighlight)" />
          <text x="0" y="1.2" textAnchor="middle" fill="#EAE2D6" fontFamily="monospace" fontSize="7.4" fontWeight="700">
            {aaCode}
          </text>
        </g>
      )}
      {/* 3 Distinct Anticodon Nucleobase Prongs aligned to exact 10px stage codon pitch */}
      {antiBases.map((bs, bi) => {
        const bx = (bi - 1) * localPitch;
        return (
          <g key={`anticodon-${bi}`} transform={`translate(${bx.toFixed(2)}, 32)`}>
            <rect
              data-anticodon-prong={bi}
              x="-2.5"
              y="0"
              width="5"
              height="9.5"
              rx="1.8"
              fill={bs.fill}
              stroke="#14100C"
              strokeWidth="0.85"
            />
          </g>
        );
      })}
    </g>
  );
}

function HotspotMiniDiagram({ hotspot, armDeg, aaCount }: { hotspot: HotspotId; armDeg: number; aaCount: number }) {
  if (hotspot === "ribosome") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="5" fill="#18120E" stroke="#9C8464" strokeWidth="1" />
        <path d="M 10 30 C 10 15, 22 11, 30 11 C 38 11, 50 15, 50 30 Z" fill="#2F6B5E" stroke="#6EC5B0" strokeWidth="1.1" />
        <circle cx="24" cy="21" r="6" fill="#4D9C89" opacity="0.65" />
        <circle cx="36" cy="20" r="6.5" fill="#4D9C89" opacity="0.55" />
        <path d="M 13 34 C 13 46, 47 46, 47 34 Z" fill="#6E4928" stroke="#C89B54" strokeWidth="1.1" />
        <line x1="8" y1="32" x2="52" y2="32" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (hotspot === "mrna") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="5" fill="#18120E" stroke="#9C8464" strokeWidth="1" />
        <path d="M 6 35 Q 20 26, 34 34 T 54 30" fill="none" stroke="#3B82F6" strokeWidth="3.6" strokeLinecap="round" />
        {[14, 24, 34, 44].map((cx, i) => (
          <g key={cx}>
            <rect x={cx - 2} y={19 + (i % 2) * 2} width="4" height="11" rx="1.5" fill={["#10B981", "#F43F5E", "#60A5FA", "#F59E0B"][i]} />
            <circle cx={cx} cy={33} r="2.2" fill="#FBBF24" />
          </g>
        ))}
      </svg>
    );
  }
  if (hotspot === "trna") {
    return (
      <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
        <rect width="60" height="60" rx="5" fill="#18120E" stroke="#9C8464" strokeWidth="1" />
        <g transform={`translate(30, 38) scale(0.36) rotate(${armDeg * 0.6})`}>
          <path d="M -9 31 C -12 16, -13 2, -24 -7 C -33 -15, -31 -29, -19 -32 L -4 -57 M 4 -57 L 4 -11 C 7 -20, 14 -33, 23 -29 C 33 -24, 32 -11, 22 -2 C 11 7, 10 18, 9 31" fill="none" stroke="#A78BFA" strokeWidth="6" strokeLinecap="round" />
          <circle cx="0" cy="-70" r="13" fill="#FBBF24" />
        </g>
      </svg>
    );
  }
  return (
    <svg data-testid="inspector-mini-svg" width="52" height="52" viewBox="0 0 60 60" aria-hidden="true">
      <rect width="60" height="60" rx="5" fill="#18120E" stroke="#9C8464" strokeWidth="1" />
      <circle cx="20" cy="30" r="9" fill="#B45309" stroke="#FDE68A" strokeWidth="1.3" />
      <circle cx="34" cy="24" r="4.5" fill="#F59E0B" />
      <circle cx="43" cy="20" r="4.5" fill="#FDE68A" />
      <text x="15" y="47" fill="#FEF3C7" fontFamily="monospace" fontSize="8.5" fontWeight="700">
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
      { t: 3.2, v: 266 },
      { t: 5.0, v: 266 },
      { t: 6.6, v: 256 },
      { t: 8.0, v: 222 },
    ],
    timeSec,
  );

  const incomingTrnaOpacity = smoothstep(0.2, 0.9, timeSec) * (1 - smoothstep(6.6, 7.6, timeSec));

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
                  <radialGradient id="cytoplasmBgGrad" cx="46%" cy="38%" r="78%">
                    <stop offset="0%" stopColor="#3B2F22" />
                    <stop offset="56%" stopColor="#251C14" />
                    <stop offset="100%" stopColor="#17110C" />
                  </radialGradient>
                  <linearGradient id="keyLightBeamGrad" x1="18%" y1="6%" x2="72%" y2="85%">
                    <stop offset="0%" stopColor="#EED9AD" stopOpacity="0.13" />
                    <stop offset="55%" stopColor="#86ACA1" stopOpacity="0.05" />
                    <stop offset="100%" stopColor="#100D0A" stopOpacity="0" />
                  </linearGradient>
                  <radialGradient id="subunit60OuterGrad" cx="36%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#7FA99A" />
                    <stop offset="44%" stopColor="#49796A" />
                    <stop offset="82%" stopColor="#27473D" />
                    <stop offset="100%" stopColor="#0A1814" />
                  </radialGradient>
                  <radialGradient id="subunit60LobeLight" cx="32%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#9DC4B5" stopOpacity="0.96" />
                    <stop offset="52%" stopColor="#5B8B7C" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#112722" stopOpacity="0.98" />
                  </radialGradient>
                  <radialGradient id="subunit60LobeMid" cx="34%" cy="30%" r="72%">
                    <stop offset="0%" stopColor="#7FA99A" stopOpacity="0.94" />
                    <stop offset="56%" stopColor="#3E6B5E" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#0C1C18" stopOpacity="0.99" />
                  </radialGradient>
                  <radialGradient id="subunit60LobeDeep" cx="36%" cy="32%" r="72%">
                    <stop offset="0%" stopColor="#5B8577" stopOpacity="0.92" />
                    <stop offset="60%" stopColor="#2B4F44" stopOpacity="0.96" />
                    <stop offset="100%" stopColor="#07120F" stopOpacity="0.99" />
                  </radialGradient>
                  <linearGradient id="subunit60RimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#8DBEB1" stopOpacity="0.58" />
                    <stop offset="50%" stopColor="#3B6D60" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="#0D201B" stopOpacity="0.95" />
                  </linearGradient>
                  <radialGradient id="cavityPocketGrad" cx="50%" cy="42%" r="64%">
                    <stop offset="0%" stopColor="#2A3A33" />
                    <stop offset="68%" stopColor="#1B2822" />
                    <stop offset="100%" stopColor="#101915" />
                  </radialGradient>
                  <radialGradient id="ptcCatalysisGlow" cx="50%" cy="50%" r="55%">
                    <stop offset="0%" stopColor="#E6B966" stopOpacity={currentStage.id === "PeptideBond" || currentStage.id === "Termination" ? "0.28" : "0.1"} />
                    <stop offset="65%" stopColor="#B88438" stopOpacity="0.06" />
                    <stop offset="100%" stopColor="#0B1210" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="subunit40OuterGrad" cx="38%" cy="26%" r="75%">
                    <stop offset="0%" stopColor="#C49A6E" />
                    <stop offset="48%" stopColor="#8F653C" />
                    <stop offset="85%" stopColor="#54371D" />
                    <stop offset="100%" stopColor="#190F07" />
                  </radialGradient>
                  <radialGradient id="subunit40LobeLight" cx="32%" cy="26%" r="72%">
                    <stop offset="0%" stopColor="#DCB98C" stopOpacity="0.95" />
                    <stop offset="54%" stopColor="#A17448" stopOpacity="0.94" />
                    <stop offset="100%" stopColor="#301E10" stopOpacity="0.98" />
                  </radialGradient>
                  <radialGradient id="subunit40LobeMid" cx="35%" cy="30%" r="72%">
                    <stop offset="0%" stopColor="#BC8F5F" stopOpacity="0.94" />
                    <stop offset="58%" stopColor="#7D5530" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#23140A" stopOpacity="0.99" />
                  </radialGradient>
                  <radialGradient id="subunit40LobeDeep" cx="38%" cy="34%" r="72%">
                    <stop offset="0%" stopColor="#9C7448" stopOpacity="0.92" />
                    <stop offset="62%" stopColor="#5C3D20" stopOpacity="0.96" />
                    <stop offset="100%" stopColor="#140B05" stopOpacity="0.99" />
                  </radialGradient>
                  <linearGradient id="mrnaRibbonGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#8AAAD1" />
                    <stop offset="40%" stopColor="#2E568A" />
                    <stop offset="82%" stopColor="#193357" />
                    <stop offset="100%" stopColor="#0C1726" />
                  </linearGradient>
                  <radialGradient id="trnaSolidBodyGrad" cx="32%" cy="24%" r="76%">
                    <stop offset="0%" stopColor="#9A7E8C" />
                    <stop offset="48%" stopColor="#6B5264" />
                    <stop offset="86%" stopColor="#42303E" />
                    <stop offset="100%" stopColor="#241820" />
                  </radialGradient>
                  <radialGradient id="erf1ProteinGrad" cx="35%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#EBD6A7" />
                    <stop offset="45%" stopColor="#B87E34" />
                    <stop offset="85%" stopColor="#734717" />
                    <stop offset="100%" stopColor="#2F1906" />
                  </radialGradient>
                  <radialGradient id="sphereSpecularHighlight" cx="32%" cy="28%" r="68%">
                    <stop offset="0%" stopColor="#FAF4EA" stopOpacity="0.46" />
                    <stop offset="32%" stopColor="#FAF4EA" stopOpacity="0.1" />
                    <stop offset="72%" stopColor="#000000" stopOpacity="0.14" />
                    <stop offset="100%" stopColor="#000000" stopOpacity="0.62" />
                  </radialGradient>
                  <radialGradient id="bloomGlowGrad" cx="50%" cy="45%" r="55%">
                    <stop offset="0%" stopColor="#E6C88C" stopOpacity={currentStage.id === "PeptideBond" || currentStage.id === "Termination" ? "0.18" : "0.08"} />
                    <stop offset="100%" stopColor="#100D0A" stopOpacity="0" />
                  </radialGradient>
                  <filter id="bgBokehBlur" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="1.4" />
                  </filter>
                  <filter id="softLightBlur" x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="24" />
                  </filter>
                  <filter id="cryoGranularFilter" x="-5%" y="-5%" width="110%" height="110%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.48" numOctaves="3" seed="17" result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.5" xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                  <filter id="bioDepthShadow" x="-15%" y="-15%" width="135%" height="140%">
                    <feDropShadow dx="2" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.68" />
                  </filter>
                  <clipPath id="ribosome60Clip">
                    <path d={RIBOSOME_60S_SHELL_PATH} />
                  </clipPath>
                  <clipPath id="ribosome40Clip">
                    <path d={RIBOSOME_40S_SHELL_PATH} />
                  </clipPath>
                  <clipPath id="mrnaSlotClip">
                    <rect x="64" y="286" width="832" height="92" rx="10" />
                  </clipPath>
                </defs>

                {/* Goodsell-Style Crowded Cellular Cytoplasm Microenvironment & ER Foundation */}
                <rect x="0" y="0" width="960" height="540" fill="url(#cytoplasmBgGrad)" />
                <ellipse cx="360" cy="215" rx="260" ry="185" transform="rotate(-24 360 215)" fill="url(#keyLightBeamGrad)" filter="url(#softLightBlur)" pointerEvents="none" />
                <circle cx="480" cy="248" r="228" fill="url(#bloomGlowGrad)" pointerEvents="none" />

                {/* Far-plane crowded cytosolic macromolecules & cytoskeletal filaments (eliminates empty black void) */}
                <g pointerEvents="none">
                  <path d="M -10 144 Q 140 198, 286 154 M 646 158 Q 810 120, 974 178 M -10 388 Q 160 342, 310 398 M 640 396 Q 820 434, 974 374" fill="none" stroke="#42372C" strokeWidth="3.2" strokeOpacity="0.52" />
                  <g filter="url(#bgBokehBlur)">
                    {CYTOSOL_CROWDING.filter((c) => c.farBlur).map((cm, ci) => (
                      <g key={`cyto-far-${ci}`} opacity={cm.opacity}>
                        <ellipse cx={cm.x} cy={cm.y} rx={cm.rx} ry={cm.ry} transform={`rotate(${cm.rot} ${cm.x} ${cm.y})`} fill={cm.fill} stroke="#110E0B" strokeWidth="1.2" />
                        <circle cx={cm.x + cm.lobe2x} cy={cm.y + cm.lobe2y} r={cm.lobe2r} fill={cm.fill} stroke="#110E0B" strokeWidth="1" />
                        <circle cx={cm.x + cm.lobe3x} cy={cm.y + cm.lobe3y} r={cm.lobe3r} fill={cm.fill} stroke="#110E0B" strokeWidth="0.9" />
                      </g>
                    ))}
                  </g>
                  {/* Mid-plane sharp-edged Goodsell macromolecular cross-sections packing left & right field */}
                  {CYTOSOL_CROWDING.filter((c) => !c.farBlur).map((cm, ci) => (
                    <g key={`cyto-mid-${ci}`} opacity={cm.opacity}>
                      <ellipse cx={cm.x} cy={cm.y} rx={cm.rx} ry={cm.ry} transform={`rotate(${cm.rot} ${cm.x} ${cm.y})`} fill={cm.fill} stroke="#100D0A" strokeWidth="1.3" />
                      <circle cx={cm.x + cm.lobe2x} cy={cm.y + cm.lobe2y} r={cm.lobe2r} fill={cm.fill} stroke="#100D0A" strokeWidth="1.1" />
                      <circle cx={cm.x - cm.rx * 0.25} cy={cm.y - cm.ry * 0.25} r={cm.ry * 0.36} fill="#9C8D78" opacity="0.14" />
                    </g>
                  ))}
                </g>

                {/* ER Lipid Bilayer Foundation + Sec61 Translocon Edge beneath the 80S Complex */}
                <g opacity="0.48" pointerEvents="none">
                  <path d="M -20 478 Q 240 444, 480 468 T 980 458" fill="none" stroke="#5E4A36" strokeWidth="24" strokeOpacity="0.6" />
                  <path d="M -20 467 Q 240 433, 480 457 T 980 447" fill="none" stroke="#9C7F5D" strokeWidth="3.4" strokeDasharray="3 7" strokeOpacity="0.62" />
                  <path d="M -20 489 Q 240 455, 480 479 T 980 469" fill="none" stroke="#856A4C" strokeWidth="3.4" strokeDasharray="3 7" strokeOpacity="0.54" />
                </g>

                <ellipse cx="476" cy="466" rx="305" ry="22" fill="#000000" opacity="0.62" />

                {/* Calm Dark Caption Header Band (preserving >= 10:1 V-12 contrast) */}
                <g pointerEvents="none">
                  <rect x="0" y="0" width="960" height="41" fill="#100D0A" fillOpacity="0.88" />
                  <text
                    data-svg-story-caption="true"
                    x="26"
                    y="27"
                    fill="#FAF3E6"
                    fontFamily="PingFang SC, Noto Serif SC, serif"
                    fontSize="14.6"
                    fontWeight="600"
                  >
                    {stageMeta.zh}
                  </text>
                  <line x1="26" y1="40" x2="934" y2="40" stroke="#80694F" strokeOpacity="0.52" strokeWidth="0.8" />
                  <text
                    data-svg-focus-callout="true"
                    x="934"
                    y="27"
                    textAnchor="end"
                    fill="#E8C888"
                    fontFamily="ui-monospace, PingFang SC, monospace"
                    fontSize="12.4"
                    fontWeight="600"
                  >
                    {focusCalloutLabel}
                  </text>
                </g>

                {/* HOTSPOT 1: Cryo-EM Volumetric 80S Ribosome Cutaway (Organic Multi-Domain 60S + 40S) */}
                <g
                  data-hotspot="ribosome"
                  data-subunit-gap={clampGap.toFixed(2)}
                  className={focusClass("ribosome")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("ribosome")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("ribosome")}
                >
                  {/* 60S Large Subunit (Asymmetric Cryo-EM Silhouette: L1 Stalk + Off-center CP + P-Stalk GTPase Pocket) */}
                  <g transform={`translate(0, ${(-clampGap * 0.65).toFixed(2)})`} filter="url(#bioDepthShadow)">
                    <g filter="url(#cryoGranularFilter)">
                      <path
                        d={RIBOSOME_60S_SHELL_PATH}
                        fill="#081310"
                        transform="translate(9, -5)"
                      />
                      {CRYO_RIBOSOME_GRANULES.rim60.map((gr, gi) => (
                        <ellipse
                          key={`r60-${gi}`}
                          cx={gr.cx.toFixed(1)}
                          cy={gr.cy.toFixed(1)}
                          rx={gr.rx.toFixed(1)}
                          ry={gr.ry.toFixed(1)}
                          transform={`rotate(${gr.rot} ${gr.cx.toFixed(1)} ${gr.cy.toFixed(1)})`}
                          fill={gr.tone === "light" ? "url(#subunit60LobeLight)" : gr.tone === "mid" ? "url(#subunit60LobeMid)" : "url(#subunit60LobeDeep)"}
                          stroke="#050F0C"
                          strokeOpacity="0.35"
                          strokeWidth="1"
                          opacity={gr.opacity}
                        />
                      ))}
                      {/* Packed interior 28S rRNA / protein granular relief with sharp value separation */}
                      <g clipPath="url(#ribosome60Clip)">
                        <rect x="200" y="88" width="560" height="232" fill="url(#subunit60OuterGrad)" opacity="0.95" />
                        {CRYO_RIBOSOME_GRANULES.g60.map((gr, gi) => (
                          <ellipse
                            key={`g60-${gi}`}
                            cx={gr.cx.toFixed(1)}
                            cy={gr.cy.toFixed(1)}
                            rx={gr.rx.toFixed(1)}
                            ry={gr.ry.toFixed(1)}
                            transform={`rotate(${gr.rot} ${gr.cx.toFixed(1)} ${gr.cy.toFixed(1)})`}
                            fill={gr.tone === "light" ? "url(#subunit60LobeLight)" : gr.tone === "mid" ? "url(#subunit60LobeMid)" : "url(#subunit60LobeDeep)"}
                            stroke="#040D0A"
                            strokeOpacity="0.12"
                            strokeWidth="0.95"
                            opacity={gr.opacity.toFixed(2)}
                          />
                        ))}
                        <ellipse cx="392" cy="148" rx="210" ry="86" transform="rotate(-16 392 148)" fill="#F2F7F0" opacity="0.16" />
                        <rect x="200" y="238" width="560" height="82" fill="#06120E" opacity="0.34" />
                        <path
                          d="M 274 236 Q 328 206, 368 144 M 396 122 Q 442 158, 436 206 M 536 116 Q 574 162, 616 178 M 628 228 Q 664 234, 702 224"
                          fill="none"
                          stroke="#040C0A"
                          strokeOpacity="0.65"
                          strokeWidth="3.6"
                          strokeLinecap="round"
                        />
                      </g>
                    </g>

                    {/* Carved 3D Inner Inter-Subunit Cavity (Organic Sculpted Alcoves, not stiff boxes) */}
                    <path
                      d="M 298 298 C 296 254, 326 218, 366 208 C 402 198, 444 188, 480 188 C 516 188, 558 198, 594 208 C 634 218, 664 254, 662 298 Z"
                      fill="url(#cavityPocketGrad)"
                      stroke="#4D9C89"
                      strokeOpacity="0.58"
                      strokeWidth="1.6"
                    />
                    <path d={RIBOSOME_60S_SHELL_PATH} fill="none" stroke="#B9D8CC" strokeOpacity="0.5" strokeWidth="2" />
                    <ellipse cx="400" cy="150" rx="170" ry="58" transform="rotate(-14 400 150)" fill="#EAF4EE" opacity="0.1" pointerEvents="none" />
                    {/* Organic E / P / A Pocket Ridges & Soft PTC Catalytic Glow */}
                    <ellipse cx="480" cy="236" rx="74" ry="42" fill="url(#ptcCatalysisGlow)" />
                    <path
                      d="M 358 295 C 354 242, 374 222, 396 222 C 418 222, 434 244, 434 295 M 442 295 C 440 230, 458 210, 480 210 C 502 210, 520 230, 518 295 M 526 295 C 526 244, 542 222, 564 222 C 586 222, 606 242, 602 295"
                      fill="#132621"
                      fillOpacity="0.48"
                      stroke="#6EC5B0"
                      strokeOpacity="0.28"
                      strokeWidth="1.2"
                    />

                    {/* Curved 3D Polypeptide Exit Tunnel (PET) lined with L4/L22 hydrophobic pocket beads */}
                    <path
                      d="M 463 214 C 463 166, 480 132, 488 97 L 520 99 C 512 138, 499 168, 499 214 Z"
                      fill="#070E0C"
                      stroke="#5EEAD4"
                      strokeOpacity="0.42"
                      strokeWidth="1.3"
                    />
                    {EXIT_TUNNEL_BEADS.map((bd, bi) => (
                      <g key={`tb-${bi}`} transform={`translate(${bd.x}, ${bd.y})`}>
                        <circle r={bd.r} fill={bd.tone} stroke="#071411" strokeWidth="0.9" />
                        <circle cx={-bd.r * 0.28} cy={-bd.r * 0.28} r={bd.r * 0.34} fill="#CCFBF1" opacity="0.52" />
                      </g>
                    ))}

                    {/* Clean Unoccluded Pocket Labels positioned in open rim zones clear of polypeptide & tRNA */}
                    {[
                      { cx: 342, y: 222, tx: 386, ty: 236, label: "E · 退出位" },
                      { cx: 422, y: 170, tx: 472, ty: 214, label: "P · 装配中心" },
                      { cx: 634, y: 214, tx: 572, ty: 236, label: "A · 进位口" },
                    ].map((pk) => (
                      <g key={pk.label}>
                        <line x1={pk.cx} y1={pk.y + 4} x2={pk.tx} y2={pk.ty} stroke="#99F6E4" strokeOpacity="0.52" strokeWidth="0.95" strokeDasharray="2 2" />
                        <circle cx={pk.tx} cy={pk.ty} r="2" fill="#99F6E4" fillOpacity="0.7" />
                        <rect x={pk.cx - 39} y={pk.y - 13} width="78" height="18" rx="8" fill="#0B1815" fillOpacity="0.92" stroke="#4D9C89" strokeOpacity="0.68" strokeWidth="0.95" />
                        <text x={pk.cx} y={pk.y - 0.8} textAnchor="middle" fill="#E2F7F0" fontFamily="PingFang SC, sans-serif" fontSize="10.6" fontWeight="600">
                          {pk.label}
                        </text>
                      </g>
                    ))}

                    <text x="314" y="142" fill="#E2F7F0" fontFamily="PingFang SC, serif" fontSize="13.2" fontWeight="600" opacity="0.92">
                      60S 组装大亚基
                    </text>
                  </g>

                  {/* 40S Small Subunit Base (Asymmetric Platform + Body + Tapered Decoding Beak) */}
                  <g transform={`translate(0, ${(clampGap * 0.55).toFixed(2)})`} filter="url(#bioDepthShadow)">
                    <g filter="url(#cryoGranularFilter)">
                      <path
                        d={RIBOSOME_40S_SHELL_PATH}
                        fill="#120B05"
                        transform="translate(6, 5)"
                      />
                      {CRYO_RIBOSOME_GRANULES.rim40.map((gr, gi) => (
                        <ellipse
                          key={`r40-${gi}`}
                          cx={gr.cx.toFixed(1)}
                          cy={gr.cy.toFixed(1)}
                          rx={gr.rx.toFixed(1)}
                          ry={gr.ry.toFixed(1)}
                          transform={`rotate(${gr.rot} ${gr.cx.toFixed(1)} ${gr.cy.toFixed(1)})`}
                          fill={gr.tone === "light" ? "url(#subunit40LobeLight)" : gr.tone === "mid" ? "url(#subunit40LobeMid)" : "url(#subunit40LobeDeep)"}
                          stroke="#120A04"
                          strokeOpacity="0.35"
                          strokeWidth="1"
                          opacity={gr.opacity}
                        />
                      ))}
                      <g clipPath="url(#ribosome40Clip)">
                        <rect x="224" y="328" width="492" height="132" fill="url(#subunit40OuterGrad)" opacity="0.94" />
                        {CRYO_RIBOSOME_GRANULES.g40.map((gr, gi) => (
                          <ellipse
                            key={`g40-${gi}`}
                            cx={gr.cx.toFixed(1)}
                            cy={gr.cy.toFixed(1)}
                            rx={gr.rx.toFixed(1)}
                            ry={gr.ry.toFixed(1)}
                            transform={`rotate(${gr.rot} ${gr.cx.toFixed(1)} ${gr.cy.toFixed(1)})`}
                            fill={gr.tone === "light" ? "url(#subunit40LobeLight)" : gr.tone === "mid" ? "url(#subunit40LobeMid)" : "url(#subunit40LobeDeep)"}
                            stroke="#120904"
                            strokeOpacity="0.12"
                            strokeWidth="0.95"
                            opacity={gr.opacity.toFixed(2)}
                          />
                        ))}
                        <ellipse cx="420" cy="368" rx="190" ry="42" transform="rotate(-6 420 368)" fill="#FFF3DC" opacity="0.15" />
                        <rect x="224" y="408" width="492" height="56" fill="#160B04" opacity="0.3" />
                        <path
                          d="M 284 366 Q 338 394, 412 396 M 474 374 Q 538 398, 608 378"
                          fill="none"
                          stroke="#120903"
                          strokeOpacity="0.66"
                          strokeWidth="3.4"
                          strokeLinecap="round"
                        />
                        <path d="M 358 340 Q 480 358, 602 340" fill="none" stroke="#0F0702" strokeOpacity="0.64" strokeWidth="6" strokeLinecap="round" />
                      </g>
                    </g>
                    <path d={RIBOSOME_40S_SHELL_PATH} fill="none" stroke="#E8CDA4" strokeOpacity="0.45" strokeWidth="2" />
                    <text x="462" y="428" textAnchor="middle" fill="#F2DEC0" fontFamily="PingFang SC, serif" fontSize="13.2" fontWeight="600" opacity="0.94">
                      40S 读码小亚基
                    </text>
                  </g>

                  {(selectedHotspot === "ribosome" || hoveredHotspot === "ribosome") && (
                    <path
                      d="M 226 128 L 226 94 L 258 94 M 702 94 L 734 94 L 734 128 M 226 426 L 226 458 L 258 458 M 702 458 L 734 458 L 734 426"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "ribosome" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "ribosome" ? "1.8" : "1.1"}
                      className={selectedHotspot === "ribosome" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 2: 3D Sliding mRNA Sugar-Phosphate Polymer + Nucleobase Prongs */}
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
                    {/* Decoding caliper highlight centered strictly at x=480 */}
                    <rect x="451" y="292" width="58" height="74" rx="10" fill="#1E3A8A" fillOpacity="0.2" stroke="#93C5FD" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 3" />

                    {/* Dual-bevel 3D undulating Sugar-Phosphate RNA backbone */}
                    <path d="M 60 331 C 260 319, 480 343, 700 329 C 790 323, 850 329, 904 331" fill="none" stroke="#090D16" strokeWidth="13" strokeLinecap="round" opacity="0.72" />
                    <path d="M 60 328 C 260 316, 480 340, 700 326 C 790 320, 850 326, 904 328" fill="none" stroke="url(#mrnaRibbonGrad)" strokeWidth="8.5" strokeLinecap="round" />

                    {/* Smoothly sliding 3D codon nucleobase triplets + golden PO4- phosphate beads */}
                    <g transform={`translate(${mrnaSlidePx.toFixed(1)}, 0)`}>
                      {ALL_CODONS.map((cd, idx) => {
                        const x = 310 + idx * 62;
                        const isActivePill = idx === activeCodonIndex;
                        const isStop = cd.kind === "stop_codon";
                        const letters = cd.code.slice(0, 3).split("");
                        return (
                          <g
                            key={cd.code}
                            data-codon-pill={cd.code}
                            data-active-codon={isActivePill ? "true" : "false"}
                            transform={`translate(${x}, 328)`}
                          >
                            {/* 3 Individual Color-Coded Nucleobase Prongs projecting upward into decoding groove */}
                            {letters.map((ltr, li) => {
                              const st = getBaseStyle(ltr);
                              const bx = (li - 1) * 10;
                              return (
                                <g key={`${cd.code}-b-${li}`}>
                                  <rect
                                    data-mrna-base={li}
                                    x={bx - 3}
                                    y={isActivePill ? -23 : -20}
                                    width="6"
                                    height={isActivePill ? 17 : 14}
                                    rx="2.6"
                                    fill={st.fill}
                                    stroke={st.rim}
                                    strokeWidth={isActivePill ? "1.1" : "0.7"}
                                    opacity={isActivePill ? 1 : 0.85}
                                  />
                                  {/* Matte mineral PO4- sugar-phosphate junction bead on strand */}
                                  <circle cx={bx} cy="-2" r="2.7" fill="#C49245" stroke="#362208" strokeWidth="0.75" />
                                </g>
                              );
                            })}
                            {/* Crisp symmetric dark-glass codon triplet pill centered cleanly at x=0 */}
                            <rect
                              x="-24"
                              y="2"
                              width="48"
                              height="21"
                              rx="6"
                              fill={isStop ? "#632813" : isActivePill ? "#1E3B6E" : "#111927"}
                              fillOpacity="0.95"
                              stroke={isStop ? (isActivePill ? "#D99259" : "#A65624") : isActivePill ? "#A9C9F2" : "#304C78"}
                              strokeWidth={isActivePill ? "1.8" : "1.0"}
                            />
                            <text x="0" y="16" textAnchor="middle" fill="#FAF6EE" fontFamily="monospace" fontSize="11" fontWeight="700">
                              {cd.code}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  </g>

                  <rect x="64" y="350" width="186" height="22" rx="6" fill="#0E0B09" fillOpacity="0.86" stroke="#304C78" strokeOpacity="0.45" strokeWidth="0.8" />
                  <text x="73" y="365.5" fill="#BFDBFE" fontFamily="PingFang SC, monospace" fontSize="11" fontWeight="600">
                    mRNA 遗传密码带 (5′ → 3′ 推进)
                  </text>

                  {(selectedHotspot === "mrna" || hoveredHotspot === "mrna") && (
                    <path
                      d="M 70 308 L 70 294 L 90 294 M 870 294 L 890 294 L 890 308 M 70 356 L 70 370 L 90 370 M 870 370 L 890 370 L 890 356"
                      fill="none"
                      stroke="#E5C27D"
                      strokeOpacity={selectedHotspot === "mrna" ? 1 : 0.45}
                      strokeWidth={selectedHotspot === "mrna" ? "1.6" : "1.1"}
                      className={selectedHotspot === "mrna" ? "hotspot-pulse" : undefined}
                    />
                  )}
                </g>

                {/* HOTSPOT 3: 3D Folded L-Helix tRNA Arms + Van der Waals Space-Filling Polypeptide Chain */}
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

                  {/* Docked P-site Folded L-Helix tRNA holding nascent peptide root & exact stage-space H-bond bridges */}
                  {(() => {
                    if (timeSec < 0.35 || timeSec >= 7.2) return null;
                    const pIndex = Math.max(0, activeCodonIndex - 1);
                    const pCodon = CODING_CODONS[pIndex] ?? CODING_CODONS[0];
                    const pCodonX = 310 + pIndex * 62 + mrnaSlidePx;
                    const pTrnaX = 418 - smoothstep(6.6, 7.2, timeSec) * 26;
                    const pTrnaY = 268;
                    const pTrnaDeg = trnaSwingDeg * 0.15;
                    const pOpacity = 1 - smoothstep(6.6, 7.2, timeSec);
                    const pBridges =
                      timeSec < 6.55
                        ? computeHBondBridges({
                            trnaX: pTrnaX,
                            trnaY: pTrnaY,
                            trnaDeg: pTrnaDeg,
                            scale: 1.04,
                            codonCenterX: pCodonX,
                            codonIsActive: pIndex === activeCodonIndex,
                            maxSnapPx: 10,
                            opacity: pOpacity * 0.9,
                          })
                        : [];
                    return (
                      <>
                        {pBridges.map((hb) => (
                          <line
                            key={`phb-${hb.index}`}
                            data-hbond-site="p"
                            data-hbond-pair={hb.index}
                            x1={hb.x1.toFixed(2)}
                            y1={hb.y1.toFixed(2)}
                            x2={hb.x2.toFixed(2)}
                            y2={hb.y2.toFixed(2)}
                            stroke="#FDE68A"
                            strokeOpacity={hb.opacity.toFixed(2)}
                            strokeWidth="1.35"
                            strokeDasharray="1.8 2"
                          />
                        ))}
                        <g data-trna-site="p" transform={`translate(${pTrnaX.toFixed(2)}, ${pTrnaY}) rotate(${pTrnaDeg.toFixed(2)})`} opacity={pOpacity}>
                          <RealisticTrnaMolecule codonCode={pCodon.code} scale={1.04} />
                        </g>
                      </>
                    );
                  })()}

                  {/* Incoming / A-site Docking Folded L-Helix tRNA with base-pair rungs & exact stage-space H-bond bridges */}
                  {incomingTrnaOpacity > 0.02 && (() => {
                    const aCodonX = 310 + activeCodonIndex * 62 + mrnaSlidePx;
                    const aBridges =
                      timeSec < 6.55 && (currentStage.id === "PeptideBond" || currentStage.id === "Translocation" || currentStage.id === "Docking")
                        ? computeHBondBridges({
                            trnaX: incomingTrnaX,
                            trnaY: incomingTrnaY,
                            trnaDeg: trnaSwingDeg,
                            scale: 1.08,
                            codonCenterX: aCodonX,
                            codonIsActive: true,
                            maxSnapPx: 12,
                            opacity: incomingTrnaOpacity * 0.9,
                          })
                        : [];
                    return (
                      <>
                        {aBridges.map((hb) => (
                          <line
                            key={`ahb-${hb.index}`}
                            data-hbond-site="a"
                            data-hbond-pair={hb.index}
                            x1={hb.x1.toFixed(2)}
                            y1={hb.y1.toFixed(2)}
                            x2={hb.x2.toFixed(2)}
                            y2={hb.y2.toFixed(2)}
                            stroke="#93C5FD"
                            strokeOpacity={hb.opacity.toFixed(2)}
                            strokeWidth="1.35"
                            strokeDasharray="1.8 2"
                          />
                        ))}
                        <g
                          data-trna-site="a"
                          transform={`translate(${incomingTrnaX.toFixed(1)}, ${incomingTrnaY.toFixed(1)}) rotate(${trnaSwingDeg.toFixed(2)})`}
                          opacity={incomingTrnaOpacity}
                          filter="url(#bioDepthShadow)"
                        >
                          <RealisticTrnaMolecule
                            codonCode={activeCodon.code}
                            scale={1.08}
                            aaCode={activeCodon.aa || "AA"}
                            aaColor={activeCodon.color}
                          />
                        </g>
                      </>
                    );
                  })()}

                  {/* Depth-Sorted Tertiary Folded Polypeptide Clump (coiled protein mass, not spaced beads) */}
                  <g data-polypeptide-chain="true">
                    {peptide3D.bonds.map((b) => (
                      <line
                        key={b.key}
                        x1={b.x1.toFixed(1)}
                        y1={b.y1.toFixed(1)}
                        x2={b.x2.toFixed(1)}
                        y2={b.y2.toFixed(1)}
                        stroke="#7D7262"
                        strokeWidth={b.width.toFixed(2)}
                        strokeOpacity={b.opacity.toFixed(2)}
                        strokeLinecap="round"
                      />
                    ))}
                    {peptide3D.nodesSorted.map((node) => (
                      <g key={node.index} data-aa-node={node.index} transform={`translate(${node.sx.toFixed(1)}, ${node.sy.toFixed(1)})`}>
                        <circle cx="2.0" cy="2.8" r={node.radius.toFixed(1)} fill="#000000" opacity="0.48" />
                        <circle cx={node.sideX.toFixed(1)} cy={node.sideY.toFixed(1)} r={node.sideR.toFixed(1)} fill={node.mineralColor} stroke="#15120D" strokeWidth="1" />
                        <circle cx={node.sideX.toFixed(1)} cy={node.sideY.toFixed(1)} r={node.sideR.toFixed(1)} fill="url(#sphereSpecularHighlight)" />
                        <circle cx="0" cy="0" r={node.radius.toFixed(1)} fill={node.mineralColor} stroke="#16120D" strokeWidth="1.2" />
                        <circle cx="0" cy="0" r={node.radius.toFixed(1)} fill="url(#sphereSpecularHighlight)" />
                        <text y="2.6" textAnchor="middle" fill="#EAE2D4" fillOpacity="0.78" fontFamily="monospace" fontSize={(node.radius * 0.56).toFixed(1)} fontWeight="700">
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

                {/* HOTSPOT 4: Docked ATP Energy Pocket inside 60S Factor-Binding Cleft + 3-Domain eRF1 Release Complex */}
                <g
                  data-hotspot="atp"
                  className={focusClass("atp")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("atp")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("atp")}
                >
                  <rect x="606" y="206" width="110" height="96" fill="transparent" />

                  {/* Fuel Conduit embedded directly inside the 60S P-stalk pocket into A-site catalysis */}
                  <path d="M 656 264 Q 634 242, 608 250" fill="none" stroke="#B68238" strokeOpacity="0.48" strokeDasharray="3 3" strokeWidth="1.7" />
                  {[0, 1, 2].map((i) => {
                    const phase = ((timeSec * 0.48 + i / 3) % 1);
                    const u = 1 - phase;
                    const qx = u * u * 656 + 2 * u * phase * 634 + phase * phase * 608;
                    const qy = u * u * 264 + 2 * u * phase * 242 + phase * phase * 250;
                    return (
                      <g key={`atp-${i}`} opacity={0.5 + 0.45 * Math.sin(phase * Math.PI)}>
                        <circle cx={qx.toFixed(1)} cy={qy.toFixed(1)} r="7.5" fill="#B87E34" fillOpacity="0.24" />
                        <circle cx={qx.toFixed(1)} cy={qy.toFixed(1)} r="3.8" fill="#DEC085" stroke="#5E3910" strokeWidth="0.9" />
                      </g>
                    );
                  })}
                  {/* Adenine–Ribose–Triphosphate Docked PHYSICALLY Inside 60S Right Pocket (no standalone outside label) */}
                  <g transform="translate(652, 264) scale(1.4)">
                    <ellipse cx="-2" cy="1" rx="22" ry="15" fill="#172420" fillOpacity="0.88" stroke="#36574C" strokeWidth="1" />
                    <circle cx="-9" cy="3" r="6.8" fill="#593718" stroke="#A67432" strokeWidth="1.1" />
                    <polygon points="0,-4 7,0 5,8 -4,8 -6,0" fill="#6E461F" stroke="#BF8B40" strokeWidth="1" />
                    {[
                      [7, -5, 3.6, "#A67432"],
                      [12, -9, 3.8, "#C29148"],
                      [17, -13, 4.2, "#DFC28B"],
                    ].map(([px, py, pr, pf], pi) => (
                      <g key={`p-${pi}`}>
                        <line x1={pi === 0 ? 3 : Number(px) - 5} y1={pi === 0 ? -1 : Number(py) + 4} x2={px} y2={py} stroke="#C2A36B" strokeWidth="1.3" />
                        <circle cx={px} cy={py} r={pr} fill={String(pf)} stroke="#331E09" strokeWidth="0.8" />
                      </g>
                    ))}
                  </g>

                  <text x="652" y="298" textAnchor="middle" fill="#F0D9A8" fontFamily="monospace" fontSize="11" fontWeight="700">ATP</text>
                  {/* 3-Domain Sculpted eRF1 Release Complex (N codon-sensor over UGA + M GGQ catalytic finger + C hinge) */}
                  {erf1Presence > 0.02 && (
                    <g
                      data-erf1-active="true"
                      transform={`translate(${(546 - erf1Presence * 66).toFixed(1)}, ${(204 + erf1Presence * 64).toFixed(1)}) scale(1.3)`}
                      opacity={erf1Presence}
                      filter="url(#bioDepthShadow)"
                    >
                      <path
                        d={`M -4 -14 C -8 -36, ${(erf1BladeOpenDeg * 0.25).toFixed(1)} -48, 2 -52 C 10 -46, 10 -30, 8 -12`}
                        fill="url(#erf1ProteinGrad)"
                        stroke="#2E1B08"
                        strokeWidth="1.2"
                      />
                      <ellipse cx="12" cy="-2" rx="18" ry="13" transform="rotate(-18 12 -2)" fill="url(#erf1ProteinGrad)" stroke="#3B220B" strokeWidth="1.1" />
                      <path
                        d={`M -16 4 C -18 22, -6 30, 2 30 C 12 30, 20 20, 14 4 Z`}
                        fill="url(#erf1ProteinGrad)"
                        stroke="#2E1B08"
                        strokeWidth="1.2"
                      />
                      <ellipse cx="-3" cy="11" rx="8" ry="5" fill="#FFFFFF" opacity="0.16" />
                      <circle cx="1" cy="-50" r="4.2" fill="#EBD6A7" opacity={0.4 + 0.45 * Math.sin(erf1Presence * Math.PI)} />
                      <rect x="-15" y="1.5" width="32" height="13" rx="6" fill="#EDE1C7" fillOpacity="0.92" stroke="#5E3811" strokeWidth="0.8" />
                      <text x="1" y="11" textAnchor="middle" fill="#231305" fontFamily="monospace" fontSize="9.2" fontWeight="800">
                        eRF1
                      </text>
                    </g>
                  )}

                  {(selectedHotspot === "atp" || hoveredHotspot === "atp") && (
                    <path
                      d="M 604 222 L 604 202 L 624 202 M 698 202 L 718 202 L 718 222 M 604 284 L 604 304 L 624 304 M 698 304 L 718 304 L 718 284"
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
