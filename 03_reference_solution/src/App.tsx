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

/** Renders a solid, folded 3D ribonucleoprotein L-shaped tRNA (no neon stroke) with helical base rungs & phosphate beads. */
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
  const mutedAa = aaColor ? desaturateBioTone(aaColor, 0.46) : undefined;
  return (
    <g transform={`scale(${scale})`}>
      {/* Solid molded 3D nucleic-acid density volume (deep plum-slate + crevice shadow, zero neon edge) */}
      <path
        d="M -12 33 C -16 17, -16 4, -29 -6 C -39 -16, -36 -33, -21 -36 C -9 -38, -6 -22, -5 -13 L -5 -55 C -5 -63, 5 -63, 5 -55 L 6 -13 C 10 -22, 16 -36, 27 -31 C 38 -25, 36 -9, 24 1 C 14 10, 14 21, 11 33 Q 0 38, -12 33 Z"
        fill="url(#trnaSolidBodyGrad)"
        stroke="#18121E"
        strokeWidth="1.4"
      />
      {/* Internal recessed helical groove showing stacked warm ivory-bone base-pair rungs */}
      <path
        d="M -3.5 -53 L -3.5 -10 C -8 -22, -16 -27, -23 -25 C -29 -22, -28 -12, -18 -5 C -9 1, -7 15, -7 29 L 7 29 C 7 15, 9 1, 18 -5 C 27 -12, 27 -22, 21 -25 C 14 -27, 8 -20, 3.5 -10 L 3.5 -53 Z"
        fill="#1F1727"
        fillOpacity="0.68"
      />
      {[-50, -43, -36, -29, -22, -15].map((ry) => (
        <line key={`acc-${ry}`} x1="-4" y1={ry} x2="4" y2={ry} stroke="#C6BCAB" strokeOpacity="0.72" strokeWidth="2.0" strokeLinecap="round" />
      ))}
      {[4, 11, 18, 25].map((ry) => (
        <line key={`anti-${ry}`} x1="-7.5" y1={ry} x2="7.5" y2={ry} stroke="#BDB1A0" strokeOpacity="0.74" strokeWidth="2.1" strokeLinecap="round" />
      ))}
      {[-22, -16, -10].map((rx) => (
        <line key={`dl-${rx}`} x1={rx} y1="-25" x2={rx} y2="-13" stroke="#A6998C" strokeOpacity="0.58" strokeWidth="1.8" strokeLinecap="round" />
      ))}
      {[10, 16, 22].map((rx) => (
        <line key={`tl-${rx}`} x1={rx} y1="-24" x2={rx} y2="-12" stroke="#A6998C" strokeOpacity="0.58" strokeWidth="1.8" strokeLinecap="round" />
      ))}
      {/* Sculpted phosphate-sugar ribose backbone nodules tracing the 3D fold */}
      {[
        [-4.5, -52], [-4.5, -40], [-5.2, -26], [-12, -29], [-24, -27], [-30, -16], [-21, -4], [-12, 9], [-10, 22],
        [4.5, -52], [4.5, -40], [5.2, -26], [13, -27], [24, -24], [29, -13], [20, -2], [11, 11], [9, 23],
      ].map(([nx, ny], ni) => (
        <g key={`rb-${ni}`} transform={`translate(${nx}, ${ny})`}>
          <circle r="3.2" fill="#6F5E7B" stroke="#1A1322" strokeWidth="0.7" />
          <circle cx="-0.9" cy="-0.9" r="1.1" fill="#BDB0C7" opacity="0.55" />
        </g>
      ))}
      {/* 3′-CCA Acceptor Tail & Ester-linked Desaturated Amino Acid Cluster */}
      {aaCode && mutedAa && (
        <g transform="translate(0, -68)">
          <line x1="0" y1="11" x2="0" y2="2" stroke="#C5A978" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="-7.2" cy="2.2" r="3.6" fill="#A64E46" stroke="#1C1411" strokeWidth="0.8" />
          <circle cx="7.2" cy="2.2" r="3.6" fill="#46698C" stroke="#1C1411" strokeWidth="0.8" />
          <circle cx="0" cy="-2" r="11.4" fill={mutedAa} stroke="#1B1612" strokeWidth="1.2" />
          <circle cx="0" cy="-2" r="11.4" fill="url(#sphereSpecularHighlight)" />
          <text x="0" y="1.4" textAnchor="middle" fill="#F5EFE6" fontFamily="monospace" fontSize="7.8" fontWeight="700">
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
              stroke="#17120E"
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
                    <stop offset="0%" stopColor="#262019" />
                    <stop offset="56%" stopColor="#181410" />
                    <stop offset="100%" stopColor="#100D0A" />
                  </radialGradient>
                  <linearGradient id="keyLightBeamGrad" x1="18%" y1="6%" x2="72%" y2="85%">
                    <stop offset="0%" stopColor="#EED9AD" stopOpacity="0.13" />
                    <stop offset="55%" stopColor="#86ACA1" stopOpacity="0.05" />
                    <stop offset="100%" stopColor="#100D0A" stopOpacity="0" />
                  </linearGradient>
                  <radialGradient id="subunit60OuterGrad" cx="36%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#4F8577" />
                    <stop offset="44%" stopColor="#2C574D" />
                    <stop offset="82%" stopColor="#163029" />
                    <stop offset="100%" stopColor="#0A1814" />
                  </radialGradient>
                  <radialGradient id="subunit60LobeLight" cx="32%" cy="28%" r="72%">
                    <stop offset="0%" stopColor="#6EA395" stopOpacity="0.96" />
                    <stop offset="52%" stopColor="#326156" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#112722" stopOpacity="0.98" />
                  </radialGradient>
                  <radialGradient id="subunit60LobeMid" cx="34%" cy="30%" r="72%">
                    <stop offset="0%" stopColor="#4F8174" stopOpacity="0.94" />
                    <stop offset="56%" stopColor="#234940" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#0C1C18" stopOpacity="0.99" />
                  </radialGradient>
                  <radialGradient id="subunit60LobeDeep" cx="36%" cy="32%" r="72%">
                    <stop offset="0%" stopColor="#356055" stopOpacity="0.92" />
                    <stop offset="60%" stopColor="#17342D" stopOpacity="0.96" />
                    <stop offset="100%" stopColor="#07120F" stopOpacity="0.99" />
                  </radialGradient>
                  <linearGradient id="subunit60RimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#8DBEB1" stopOpacity="0.58" />
                    <stop offset="50%" stopColor="#3B6D60" stopOpacity="0.55" />
                    <stop offset="100%" stopColor="#0D201B" stopOpacity="0.95" />
                  </linearGradient>
                  <radialGradient id="cavityPocketGrad" cx="50%" cy="42%" r="64%">
                    <stop offset="0%" stopColor="#14201C" />
                    <stop offset="68%" stopColor="#0B1210" />
                    <stop offset="100%" stopColor="#050807" />
                  </radialGradient>
                  <radialGradient id="ptcCatalysisGlow" cx="50%" cy="50%" r="55%">
                    <stop offset="0%" stopColor="#E6B966" stopOpacity={currentStage.id === "PeptideBond" || currentStage.id === "Termination" ? "0.28" : "0.1"} />
                    <stop offset="65%" stopColor="#B88438" stopOpacity="0.06" />
                    <stop offset="100%" stopColor="#0B1210" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="subunit40OuterGrad" cx="38%" cy="26%" r="75%">
                    <stop offset="0%" stopColor="#A67D54" />
                    <stop offset="48%" stopColor="#6D4B2B" />
                    <stop offset="85%" stopColor="#362212" />
                    <stop offset="100%" stopColor="#190F07" />
                  </radialGradient>
                  <radialGradient id="subunit40LobeLight" cx="32%" cy="26%" r="72%">
                    <stop offset="0%" stopColor="#C1976C" stopOpacity="0.95" />
                    <stop offset="54%" stopColor="#7E5634" stopOpacity="0.94" />
                    <stop offset="100%" stopColor="#301E10" stopOpacity="0.98" />
                  </radialGradient>
                  <radialGradient id="subunit40LobeMid" cx="35%" cy="30%" r="72%">
                    <stop offset="0%" stopColor="#9B7149" stopOpacity="0.94" />
                    <stop offset="58%" stopColor="#5E3D21" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#23140A" stopOpacity="0.99" />
                  </radialGradient>
                  <radialGradient id="subunit40LobeDeep" cx="38%" cy="34%" r="72%">
                    <stop offset="0%" stopColor="#785332" stopOpacity="0.92" />
                    <stop offset="62%" stopColor="#402815" stopOpacity="0.96" />
                    <stop offset="100%" stopColor="#140B05" stopOpacity="0.99" />
                  </radialGradient>
                  <linearGradient id="mrnaRibbonGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#8AAAD1" />
                    <stop offset="40%" stopColor="#2E568A" />
                    <stop offset="82%" stopColor="#193357" />
                    <stop offset="100%" stopColor="#0C1726" />
                  </linearGradient>
                  <radialGradient id="trnaSolidBodyGrad" cx="34%" cy="26%" r="76%">
                    <stop offset="0%" stopColor="#847292" />
                    <stop offset="46%" stopColor="#544462" />
                    <stop offset="86%" stopColor="#2B2136" />
                    <stop offset="100%" stopColor="#16101C" />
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
                    <feGaussianBlur stdDeviation="3.2" />
                  </filter>
                  <filter id="softLightBlur" x="-25%" y="-25%" width="150%" height="150%">
                    <feGaussianBlur stdDeviation="24" />
                  </filter>
                  <filter id="cryoGranularFilter" x="-4%" y="-4%" width="108%" height="108%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.52" numOctaves="3" seed="17" result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.8" xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                  <filter id="bioDepthShadow" x="-15%" y="-15%" width="135%" height="140%">
                    <feDropShadow dx="2" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.66" />
                  </filter>
                  <clipPath id="ribosome60Clip">
                    <path d="M 244 298 C 228 280, 222 246, 238 220 C 254 196, 272 192, 290 174 C 322 132, 376 112, 434 106 C 452 96, 488 94, 514 104 C 578 112, 636 142, 672 184 C 694 198, 728 206, 726 232 C 724 252, 706 270, 714 298 C 676 310, 282 310, 244 298 Z" />
                  </clipPath>
                  <clipPath id="ribosome40Clip">
                    <path d="M 262 346 C 248 354, 248 378, 264 394 C 294 426, 368 450, 480 450 C 594 450, 668 424, 696 392 C 712 374, 704 352, 680 344 C 646 334, 594 342, 540 340 C 480 338, 420 342, 364 338 C 318 334, 280 338, 262 346 Z" />
                  </clipPath>
                  <clipPath id="mrnaSlotClip">
                    <rect x="64" y="286" width="832" height="92" rx="10" />
                  </clipPath>
                </defs>

                {/* Cellular Cytosol Environment + Goodsell Macromolecular Crowding + Deep ER Membrane */}
                <rect x="0" y="0" width="960" height="540" fill="url(#cytoplasmBgGrad)" />
                <ellipse cx="360" cy="215" rx="260" ry="185" transform="rotate(-24 360 215)" fill="url(#keyLightBeamGrad)" filter="url(#softLightBlur)" pointerEvents="none" />
                <circle cx="480" cy="248" r="228" fill="url(#bloomGlowGrad)" pointerEvents="none" />

                {/* Layered ER Bilayer Foundation & Filament Strands grounding the 80S complex inside the cell */}
                <g opacity="0.34" pointerEvents="none">
                  <path d="M -20 478 Q 240 444, 480 468 T 980 458" fill="none" stroke="#6E5740" strokeWidth="22" strokeOpacity="0.45" />
                  <path d="M -20 468 Q 240 434, 480 458 T 980 448" fill="none" stroke="#A68764" strokeWidth="3.2" strokeDasharray="3 8" strokeOpacity="0.55" />
                  <path d="M -20 488 Q 240 454, 480 478 T 980 468" fill="none" stroke="#8C6E4E" strokeWidth="3.2" strokeDasharray="3 8" strokeOpacity="0.48" />
                  {/* Faint cytosolic cytoskeletal filaments */}
                  <path d="M -10 156 Q 140 194, 260 152 M 700 164 Q 830 132, 970 182" fill="none" stroke="#5E4D3B" strokeWidth="2.4" strokeOpacity="0.42" />
                </g>

                {/* Out-of-Focus Cytosolic Crowding Proteins & Chaperones filling empty left/right margins naturally */}
                <g filter="url(#bgBokehBlur)" pointerEvents="none">
                  {CYTOSOL_CROWDING.map((cm, ci) => (
                    <g key={`cyto-${ci}`} opacity={cm.opacity}>
                      <circle cx={cm.x} cy={cm.y} r={cm.r} fill={cm.fill} stroke="#0B0907" strokeWidth="1" />
                      <circle cx={cm.x + cm.lobe2x} cy={cm.y + cm.lobe2y} r={cm.lobe2r} fill={cm.fill} stroke="#0B0907" strokeWidth="0.9" />
                      <circle cx={cm.x - cm.r * 0.25} cy={cm.y - cm.r * 0.25} r={cm.r * 0.35} fill="#C4B094" opacity="0.16" />
                    </g>
                  ))}
                </g>

                {/* Subtle Crisp Floor Grounding Shadow & Floating Cytoplasm Cofactors */}
                <ellipse cx="480" cy="466" rx="305" ry="24" fill="#000000" opacity="0.6" />
                <g pointerEvents="none" opacity="0.38">
                  {[
                    [84, 108, 3.8], [174, 152, 2.6], [862, 118, 4.0], [794, 194, 2.8], [116, 424, 3.1], [844, 418, 3.0], [224, 456, 2.4], [744, 452, 2.5],
                  ].map(([vx, vy, vr], idx) => (
                    <g key={idx} transform={`translate(${(vx + Math.sin(timeSec * 1.0 + idx) * 4.2).toFixed(1)}, ${(vy + Math.cos(timeSec * 0.85 + idx) * 3.5).toFixed(1)})`}>
                      <circle r={vr} fill="#C8A66E" fillOpacity="0.45" />
                      <circle cx={-vr * 0.25} cy={-vr * 0.25} r={vr * 0.38} fill="#EFE2C6" fillOpacity="0.6" />
                    </g>
                  ))}
                </g>

                {/* Calm Dark Caption Header Band (preserving >= 10:1 V-12 contrast) */}
                <g pointerEvents="none">
                  <rect x="0" y="0" width="960" height="41" fill="#100D0A" fillOpacity="0.88" />
                  <text
                    data-svg-story-caption="true"
                    x="26"
                    y="27"
                    fill="#FAF3E6"
                    fontFamily="PingFang SC, Noto Serif SC, serif"
                    fontSize="12.8"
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
                    fontSize="11.4"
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
                  {/* 60S Large Subunit (Irregular Rocky Cryo-EM Silhouette + 150 Packed Granular Domains) */}
                  <g transform={`translate(0, ${(-clampGap * 0.65).toFixed(2)})`} filter="url(#bioDepthShadow)">
                    {/* Rugged outer perimeter protein clusters breaking up the dome contour */}
                    <g filter="url(#cryoGranularFilter)">
                      <path
                        d="M 244 298 C 228 280, 222 246, 238 220 C 254 196, 272 192, 290 174 C 322 132, 376 112, 434 106 C 452 96, 488 94, 514 104 C 578 112, 636 142, 672 184 C 694 198, 728 206, 726 232 C 724 252, 706 270, 714 298 C 676 310, 282 310, 244 298 Z"
                        fill="#091612"
                        transform="translate(8, -5)"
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
                          stroke="#06120F"
                          strokeWidth="1.2"
                          opacity={gr.opacity}
                        />
                      ))}
                      {/* Packed interior 28S rRNA / protein granular relief */}
                      <g clipPath="url(#ribosome60Clip)">
                        <rect x="210" y="88" width="530" height="232" fill="url(#subunit60OuterGrad)" opacity="0.92" />
                        {CRYO_RIBOSOME_GRANULES.g60.map((gr, gi) => (
                          <ellipse
                            key={`g60-${gi}`}
                            cx={gr.cx.toFixed(1)}
                            cy={gr.cy.toFixed(1)}
                            rx={gr.rx.toFixed(1)}
                            ry={gr.ry.toFixed(1)}
                            transform={`rotate(${gr.rot} ${gr.cx.toFixed(1)} ${gr.cy.toFixed(1)})`}
                            fill={gr.tone === "light" ? "url(#subunit60LobeLight)" : gr.tone === "mid" ? "url(#subunit60LobeMid)" : "url(#subunit60LobeDeep)"}
                            stroke="#05100D"
                            strokeOpacity="0.62"
                            strokeWidth="0.9"
                            opacity={gr.opacity.toFixed(2)}
                          />
                        ))}
                        <path
                          d="M 278 242 Q 332 214, 372 152 M 396 122 Q 442 158, 436 206 M 536 116 Q 574 162, 616 178 M 628 228 Q 664 234, 702 224"
                          fill="none"
                          stroke="#050F0C"
                          strokeOpacity="0.58"
                          strokeWidth="3.4"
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
                      { cx: 612, y: 222, tx: 572, ty: 236, label: "A · 进位口" },
                    ].map((pk) => (
                      <g key={pk.label}>
                        <line x1={pk.cx} y1={pk.y + 4} x2={pk.tx} y2={pk.ty} stroke="#99F6E4" strokeOpacity="0.52" strokeWidth="0.95" strokeDasharray="2 2" />
                        <circle cx={pk.tx} cy={pk.ty} r="2" fill="#99F6E4" fillOpacity="0.7" />
                        <rect x={pk.cx - 33} y={pk.y - 12} width="66" height="16" rx="8" fill="#0B1815" fillOpacity="0.92" stroke="#4D9C89" strokeOpacity="0.68" strokeWidth="0.95" />
                        <text x={pk.cx} y={pk.y - 0.8} textAnchor="middle" fill="#E2F7F0" fontFamily="PingFang SC, sans-serif" fontSize="9.2" fontWeight="600">
                          {pk.label}
                        </text>
                      </g>
                    ))}

                    <text x="314" y="142" fill="#E2F7F0" fontFamily="PingFang SC, serif" fontSize="11.6" fontWeight="600" opacity="0.92">
                      60S 组装大亚基
                    </text>
                  </g>

                  {/* 40S Small Subunit Base (Granular Knobby 18S rRNA + Protein Domains) */}
                  <g transform={`translate(0, ${(clampGap * 0.55).toFixed(2)})`} filter="url(#bioDepthShadow)">
                    <g filter="url(#cryoGranularFilter)">
                      <path
                        d="M 262 346 C 248 354, 248 378, 264 394 C 294 426, 368 450, 480 450 C 594 450, 668 424, 696 392 C 712 374, 704 352, 680 344 C 646 334, 594 342, 540 340 C 480 338, 420 342, 364 338 C 318 334, 280 338, 262 346 Z"
                        fill="#140C06"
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
                          stroke="#140B05"
                          strokeWidth="1.2"
                          opacity={gr.opacity}
                        />
                      ))}
                      <g clipPath="url(#ribosome40Clip)">
                        <rect x="240" y="330" width="480" height="128" fill="url(#subunit40OuterGrad)" opacity="0.92" />
                        {CRYO_RIBOSOME_GRANULES.g40.map((gr, gi) => (
                          <ellipse
                            key={`g40-${gi}`}
                            cx={gr.cx.toFixed(1)}
                            cy={gr.cy.toFixed(1)}
                            rx={gr.rx.toFixed(1)}
                            ry={gr.ry.toFixed(1)}
                            transform={`rotate(${gr.rot} ${gr.cx.toFixed(1)} ${gr.cy.toFixed(1)})`}
                            fill={gr.tone === "light" ? "url(#subunit40LobeLight)" : gr.tone === "mid" ? "url(#subunit40LobeMid)" : "url(#subunit40LobeDeep)"}
                            stroke="#140A04"
                            strokeOpacity="0.65"
                            strokeWidth="0.9"
                            opacity={gr.opacity.toFixed(2)}
                          />
                        ))}
                        <path
                          d="M 294 366 Q 344 392, 412 396 M 474 374 Q 538 398, 608 378"
                          fill="none"
                          stroke="#160B04"
                          strokeOpacity="0.6"
                          strokeWidth="3.2"
                          strokeLinecap="round"
                        />
                        <path d="M 358 340 Q 480 358, 602 340" fill="none" stroke="#110803" strokeOpacity="0.62" strokeWidth="6" strokeLinecap="round" />
                      </g>
                    </g>
                    <text x="480" y="428" textAnchor="middle" fill="#F2DEC0" fontFamily="PingFang SC, serif" fontSize="11.6" fontWeight="600" opacity="0.94">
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

                  <text x="86" y="366" fill="#BFDBFE" fontFamily="PingFang SC, monospace" fontSize="10.2" fontWeight="600">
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
                            scale: 0.86,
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
                          <RealisticTrnaMolecule codonCode={pCodon.code} scale={0.86} />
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
                            scale: 0.9,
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
                            scale={0.9}
                            aaCode={activeCodon.aa || "AA"}
                            aaColor={activeCodon.color}
                          />
                        </g>
                      </>
                    );
                  })()}

                  {/* Depth-Sorted Volumetric Mineral Space-Filling Polypeptide Chain (no candy jellybeans) */}
                  <g data-polypeptide-chain="true">
                    {peptide3D.bonds.map((b) => (
                      <g key={b.key} opacity={b.opacity.toFixed(2)}>
                        <line
                          x1={b.x1.toFixed(1)}
                          y1={b.y1.toFixed(1)}
                          x2={b.x2.toFixed(1)}
                          y2={b.y2.toFixed(1)}
                          stroke="#B89B6C"
                          strokeWidth={b.width.toFixed(2)}
                          strokeLinecap="round"
                        />
                        {/* Peptide bond C=O oxygen & N-H nitrogen atomic satellites */}
                        <circle cx={b.ox.toFixed(1)} cy={b.oy.toFixed(1)} r="2.9" fill="#A64B42" stroke="#1C1410" strokeWidth="0.7" />
                        <circle cx={b.nx.toFixed(1)} cy={b.ny.toFixed(1)} r="2.6" fill="#466D96" stroke="#14181F" strokeWidth="0.7" />
                      </g>
                    ))}
                    {peptide3D.nodesSorted.map((node) => (
                      <g key={node.index} data-aa-node={node.index} transform={`translate(${node.sx.toFixed(1)}, ${node.sy.toFixed(1)})`}>
                        <circle cx="2.4" cy="3.4" r={node.radius.toFixed(1)} fill="#000000" opacity="0.5" />
                        {/* Side-chain sub-sphere giving irregular molecular protein mass */}
                        <circle cx={node.sideX.toFixed(1)} cy={node.sideY.toFixed(1)} r={node.sideR.toFixed(1)} fill={node.mineralColor} stroke="#16120D" strokeWidth="1" />
                        <circle cx={node.sideX.toFixed(1)} cy={node.sideY.toFixed(1)} r={node.sideR.toFixed(1)} fill="url(#sphereSpecularHighlight)" />
                        {/* Primary alpha-carbon residue mass with matte mineral directional lighting */}
                        <circle cx="0" cy="0" r={node.radius.toFixed(1)} fill={node.mineralColor} stroke="#18130E" strokeWidth="1.2" />
                        <circle cx="0" cy="0" r={node.radius.toFixed(1)} fill="url(#sphereSpecularHighlight)" />
                        <text y="3.0" textAnchor="middle" fill="#F2ECE1" fontFamily="monospace" fontSize={(node.radius * 0.65).toFixed(1)} fontWeight="700">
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

                {/* HOTSPOT 4: Docked ATP/GTP Cofactor at P-Stalk Entry + 3-Domain eRF1 Release Complex */}
                <g
                  data-hotspot="atp"
                  className={focusClass("atp")}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredHotspot("atp")}
                  onMouseLeave={() => setHoveredHotspot(null)}
                  onClick={() => selectHotspot("atp")}
                >
                  <rect x="658" y="186" width="136" height="122" fill="transparent" />

                  {/* Fuel Conduit docked tight into the 60S P-stalk / A-site GTPase pocket */}
                  <path d="M 736 254 Q 690 218, 636 244" fill="none" stroke="#C48B3B" strokeOpacity="0.42" strokeDasharray="3.5 3.5" strokeWidth="1.8" />
                  {[0, 1, 2].map((i) => {
                    const phase = ((timeSec * 0.48 + i / 3) % 1);
                    const u = 1 - phase;
                    const qx = u * u * 736 + 2 * u * phase * 690 + phase * phase * 636;
                    const qy = u * u * 254 + 2 * u * phase * 218 + phase * phase * 244;
                    return (
                      <g key={`atp-${i}`} opacity={0.48 + 0.45 * Math.sin(phase * Math.PI)}>
                        <circle cx={qx.toFixed(1)} cy={qy.toFixed(1)} r="8.5" fill="#B87E34" fillOpacity="0.22" />
                        <circle cx={qx.toFixed(1)} cy={qy.toFixed(1)} r="4.4" fill="#E3C07B" stroke="#6B4214" strokeWidth="0.9" />
                      </g>
                    );
                  })}
                  {/* Adenine–Ribose–Triphosphate Docked Complex beside 60S P-Stalk */}
                  <g transform="translate(744, 258)" filter="url(#bioDepthShadow)">
                    {/* Subtle chaperone protein pocket holding ATP beside P-stalk */}
                    <ellipse cx="-2" cy="4" rx="28" ry="20" fill="#2A2016" fillOpacity="0.72" stroke="#5E462C" strokeWidth="1.1" />
                    <circle cx="-11" cy="7" r="9.5" fill="#633D19" stroke="#C48B3B" strokeWidth="1.2" />
                    <polygon points="0,-5 9,1 6,10 -5,10 -8,1" fill="#7D4E22" stroke="#D4A152" strokeWidth="1.1" />
                    {[
                      [10, -7, 4.4, "#B87E34"],
                      [17, -13, 4.6, "#D4A152"],
                      [24, -19, 5.2, "#EBD6A7"],
                    ].map(([px, py, pr, pf], pi) => (
                      <g key={`p-${pi}`}>
                        <line x1={pi === 0 ? 4 : Number(px) - 7} y1={pi === 0 ? -2 : Number(py) + 6} x2={px} y2={py} stroke="#D4B57B" strokeWidth="1.5" />
                        <circle cx={px} cy={py} r={pr} fill={String(pf)} stroke="#3B230B" strokeWidth="0.9" />
                      </g>
                    ))}
                    <text x="0" y="21" textAnchor="middle" fill="#EAE0CE" fontFamily="monospace" fontSize="9.4" fontWeight="700">
                      ATP
                    </text>
                  </g>

                  {/* 3-Domain Sculpted eRF1 Release Complex (N codon-sensor over UGA + M GGQ catalytic finger + C hinge) */}
                  {erf1Presence > 0.02 && (
                    <g
                      data-erf1-active="true"
                      transform={`translate(${(546 - erf1Presence * 66).toFixed(1)}, ${(204 + erf1Presence * 64).toFixed(1)})`}
                      opacity={erf1Presence}
                      filter="url(#bioDepthShadow)"
                    >
                      {/* M-domain GGQ hairpin reaching upward into PTC peptidyl bond */}
                      <path
                        d={`M -4 -14 C -8 -36, ${(erf1BladeOpenDeg * 0.25).toFixed(1)} -48, 2 -52 C 10 -46, 10 -30, 8 -12`}
                        fill="url(#erf1ProteinGrad)"
                        stroke="#2E1B08"
                        strokeWidth="1.2"
                      />
                      {/* C-domain structural body */}
                      <ellipse cx="12" cy="-2" rx="18" ry="13" transform="rotate(-18 12 -2)" fill="url(#erf1ProteinGrad)" stroke="#3B220B" strokeWidth="1.1" />
                      {/* N-domain NIKS/TAS codon-reading finger gripping UGA */}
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
                      d="M 624 202 L 624 182 L 644 182 M 776 182 L 796 182 L 796 202 M 624 294 L 624 314 L 644 314 M 776 314 L 796 314 L 796 294"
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
