import { createHash } from "node:crypto";
import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SOL_DIR = path.join(ROOT, "03_reference_solution");
const require = createRequire(path.join(SOL_DIR, "package.json"));
const { chromium } = require("playwright");

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

function sha256(filePath) {
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await wait(250);
  }
  throw new Error(`Timed out waiting for preview server at ${url}`);
}

async function run() {
  const results = [];
  const record = (id, pass, detail) => {
    results.push({ id, status: pass ? "PASS" : "FAIL", detail });
  };

  const tokParity = sha256(path.join(ROOT, "02_assets/tokens.json")) === sha256(path.join(SOL_DIR, "src/tokens.json"));
  const seqParity = sha256(path.join(ROOT, "02_assets/translation_sequence.json")) === sha256(path.join(SOL_DIR, "src/translation_sequence.json"));
  const svgParity = sha256(path.join(ROOT, "02_assets/diagrams/storyboard.svg")) === sha256(path.join(SOL_DIR, "public/diagrams/storyboard.svg"));
  record("Q-10", tokParity && seqParity && svgParity, `tok=${tokParity}, seq=${seqParity}, svg=${svgParity}`);
  let buildOk = false;
  try {
    execSync("npm run typecheck && npm run build", { cwd: SOL_DIR, stdio: "pipe" });
    buildOk = fs.existsSync(path.join(SOL_DIR, "dist/index.html"));
  } catch (err) {
    console.error("Q-09 build failed:", err?.message || err);
  }
  record("Q-09", buildOk, `tscAndViteBuildExit0=${buildOk}`);

  const previewProc = spawn("npm", ["run", "preview"], {
    cwd: SOL_DIR,
    stdio: "ignore",
    detached: true,
  });

  const baseUrl = "http://127.0.0.1:4175";
  let browser;
  try {
    await waitForServer(baseUrl);
    const launchOpts = fs.existsSync(MAC_CHROME)
      ? { executablePath: MAC_CHROME, headless: true }
      : { headless: true };
    browser = await chromium.launch(launchOpts);

    const consoleErrors = [];
    const pageErrors = [];
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    const ssDir = path.join(ROOT, "docs/screenshots");
    fs.mkdirSync(ssDir, { recursive: true });

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    const deskMetrics = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
      headerBg: getComputedStyle(document.querySelector("header.header-bar")).backgroundColor,
    }));
    record("V-01", deskMetrics.headerBg.includes("8, 18, 33"), `headerBg=${deskMetrics.headerBg}`);
    record("V-10", deskMetrics.scrollW <= deskMetrics.innerW, `scrollW=${deskMetrics.scrollW}/${deskMetrics.innerW}`);

    // Initial 4.0s state (Q-02, V-02, V-03, V-04, V-05, V-08, V-09, V-12)
    const hudTime = await page.getByTestId("hud-time").textContent();
    const hudStage = await page.getByTestId("hud-stage").textContent();
    const hudPeps = await page.getByTestId("hud-peptides").textContent();
    const hudProg = await page.getByTestId("hud-progress").textContent();
    const hudLayers = await page.getByTestId("hud-layers").textContent();
    const hasHotspotPulse = (await page.locator("#main-biosynth-svg .hotspot-pulse").count()) >= 1;
    const peptideCircles4s = await page.locator("[data-peptide-node]").count();

    const contrastStats = await page.evaluate(() => {
      const parseRgb = (str) => (str.match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const s = [r, g, b].map((c) => {
          const v = c / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const ratio = (fg, bg) => {
        const l1 = lum(parseRgb(fg));
        const l2 = lum(parseRgb(bg));
        return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
      };
      const hdr = getComputedStyle(document.querySelector("header.header-bar"));
      const body = getComputedStyle(document.body);
      return { hdrContrast: ratio(hdr.color, hdr.backgroundColor), bodyContrast: ratio(body.color, body.backgroundColor) };
    });
    const inspBorderInit = await page.locator('[data-testid="hotspot-inspector"] > div[style*="border-left"]').evaluate((el) => getComputedStyle(el).borderLeftColor);
    const hasMiniSvg = (await page.getByTestId("inspector-mini-svg").count()) === 1;
    const liveChipsInit = await page.locator('[data-testid="inspector-live-metrics"] > span').count();
    const focusCalloutInit = await page.locator("[data-svg-focus-callout]").textContent();
    const dimCountInit = await page.locator("#main-biosynth-svg [data-hotspot].spotlight-dim").count();
    const focusCountInit = await page.locator("#main-biosynth-svg [data-hotspot].spotlight-focus").count();

    record("V-02", Boolean(hudTime && hudLayers), `${hudTime}/${hudLayers}`);
    const noSvgOverlap = await page.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      if (!svg) return false;
      const texts = Array.from(svg.querySelectorAll("text"));
      const r60 = texts.find((t) => (t.textContent || "").includes("RIBOSOME 60S"))?.getBoundingClientRect();
      const r40 = texts.find((t) => (t.textContent || "").includes("40S DECODING"))?.getBoundingClientRect();
      const trna = texts.find((t) => (t.textContent || "").trim() === "tRNA")?.getBoundingClientRect();
      const atp = texts.find((t) => (t.textContent || "").trim() === "ATP")?.getBoundingClientRect();
      const vec = texts.find((t) => (t.textContent || "").includes("TRANSLOCATION"))?.getBoundingClientRect();
      const focusPill = svg.querySelector("[data-svg-focus-callout]")?.getBoundingClientRect();
      const hits = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return Boolean(r60 && r40 && trna && atp && vec && focusPill && !hits(r60, trna) && !hits(r40, r60) && !hits(trna, atp) && !hits(vec, r40) && !hits(focusPill, r60));
    });
    record("V-03", (await page.locator("#main-biosynth-svg").count()) === 1 && noSvgOverlap, `svgPresent=true, noLabelOverlap=${noSvgOverlap}`);
    record("V-04", peptideCircles4s === 4, `peptideCircles4s=${peptideCircles4s}`);
    record("V-05", hasHotspotPulse && dimCountInit === 3 && focusCountInit === 1 && Boolean(focusCalloutInit?.includes("80S RIBOSOME")), `pulse=${hasHotspotPulse}, dim=${dimCountInit}, callout=${focusCalloutInit}`);
    record("V-08", inspBorderInit.includes("13, 148, 136") && hasMiniSvg && liveChipsInit === 3, `border=${inspBorderInit}, miniSvg=${hasMiniSvg}, chips=${liveChipsInit}`);
    record("V-09", (await page.locator("[data-stage-bookmark]").count()) === 5, "5 stage bookmarks present");
    record("V-12", contrastStats.hdrContrast >= 4.5 && contrastStats.bodyContrast >= 4.5, `hdr=${contrastStats.hdrContrast}:1, body=${contrastStats.bodyContrast}:1`);
    record(
      "Q-02",
      hudStage === "PeptideBond" && hudProg === "50%" && hudPeps === "4 / 8" && hudLayers === "3 / 3",
      `${hudStage}/${hudProg}/${hudPeps}/${hudLayers}`,
    );
    await page.screenshot({ path: path.join(ssDir, "01_svg_stage_4s.png"), fullPage: false });

    // Play / Pause / Reset / Speed with deterministic Playwright clock calibration (F-01, F-02, F-03)
    const clockCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const clockPage = await clockCtx.newPage();
    await clockPage.clock.install({ time: 1000000 });
    await clockPage.clock.pauseAt(1000000);
    await clockPage.goto(baseUrl, { waitUntil: "networkidle" });
    await clockPage.getByTestId("play-pause-btn").click();
    await clockPage.clock.runFor(600);
    const time1x = await clockPage.getByTestId("hud-time").textContent();
    await clockPage.getByTestId("play-pause-btn").click();
    await clockPage.getByTestId("reset-btn").click();
    const timeAfterReset = await clockPage.getByTestId("hud-time").textContent();
    await clockPage.locator('[data-speed-btn="2"]').click();
    const speed2Active = await clockPage.locator('[data-speed-btn="2"]').evaluate((el) => el.classList.contains("active"));
    await clockPage.getByTestId("play-pause-btn").click();
    await clockPage.clock.runFor(600);
    const time2x = await clockPage.getByTestId("hud-time").textContent();
    await clockCtx.close();

    // Verify exact sub-millisecond wrap-around (7.99 + 0.04 -> 0.03), continuous multi-lap, and pause retention
    const wrapCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const wrapPage = await wrapCtx.newPage();
    await wrapPage.clock.install({ time: 1000000 });
    await wrapPage.clock.pauseAt(1000000);
    await wrapPage.goto(baseUrl, { waitUntil: "networkidle" });
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "7.9");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(90);
    const beforeWrapSvgSec = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(40);
    const afterWrapSvgSec = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(170);
    const timeWrapTxt = await wrapPage.getByTestId("hud-time").textContent();
    // Advance 1 full lap (8.0s) + 0.4s -> should land near 0.6s, then +8.3s -> lap 2 near 0.9s
    await wrapPage.clock.runFor(8400);
    const timeLap1Txt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(8300);
    const timeLap2Txt = await wrapPage.getByTestId("hud-time").textContent();
    // Pause and verify time holds completely steady across 500ms
    await wrapPage.getByTestId("play-pause-btn").click();
    const timeAtPause = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(500);
    const timeAfterPauseWait = await wrapPage.getByTestId("hud-time").textContent();
    // 2x cross-boundary wrap + multi-lap verification
    await wrapPage.locator('[data-speed-btn="2"]').click();
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "7.5");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(500);
    const time2xWrapTxt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(4500);
    const time2xMultiLapTxt = await wrapPage.getByTestId("hud-time").textContent();

    const t1 = parseFloat((time1x || "0").split("s")[0]);
    const t2 = parseFloat((time2x || "0").split("s")[0]);
    const tBeforeExact = Number(beforeWrapSvgSec);
    const tAfterExact = Number(afterWrapSvgSec);
    const tWrap = parseFloat((timeWrapTxt || "0").split("s")[0]);
    const tLap1 = parseFloat((timeLap1Txt || "0").split("s")[0]);
    const tLap2 = parseFloat((timeLap2Txt || "0").split("s")[0]);
    const t2xWrap = parseFloat((time2xWrapTxt || "0").split("s")[0]);
    const t2xMulti = parseFloat((time2xMultiLapTxt || "0").split("s")[0]);
    const exactWrapOk = Math.abs(tBeforeExact - 7.99) < 0.001 && Math.abs(tAfterExact - 0.03) < 0.001;
    const wrapOk = exactWrapOk && Math.abs(tWrap - 0.2) <= 0.15;
    const multiLapOk = Math.abs(tLap1 - 0.6) <= 0.25 && Math.abs(tLap2 - 0.9) <= 0.25;
    const speed2LapOk = Math.abs(t2xWrap - 0.5) <= 0.15 && Math.abs(t2xMulti - 1.5) <= 0.35;
    const pauseHoldOk = timeAtPause === timeAfterPauseWait;
    record("F-01", Math.abs(t1 - 4.6) <= 0.15 && wrapOk && multiLapOk && pauseHoldOk, `1x600ms=${time1x}, before=${beforeWrapSvgSec}->after=${afterWrapSvgSec}(exact=${exactWrapOk}), wrap=${timeWrapTxt}(ok=${wrapOk}), laps=${timeLap1Txt}->${timeLap2Txt}(ok=${multiLapOk}), pause=${timeAtPause}->${timeAfterPauseWait}(ok=${pauseHoldOk})`);
    record("F-02", timeAfterReset === "0.0s / 8.0s", `afterReset=${timeAfterReset}`);
    record("F-03", speed2Active && Math.abs(t2 - 1.2) <= 0.15 && speed2LapOk, `speed2Active=${speed2Active}, 2x600ms=${time2x}, 2xWrap=${time2xWrapTxt}, 2xMulti=${time2xMultiLapTxt}`);

    // Stage bookmarks + monotonic ribosome shift + half-open stage boundary tests (F-05, Q-03, Q-04, F-14)
    const boundaryCases = [
      [1.4, "Initiation"],
      [1.5, "Docking"],
      [3.1, "Docking"],
      [3.2, "PeptideBond"],
      [4.9, "PeptideBond"],
      [5.0, "Translocation"],
      [6.5, "Translocation"],
      [6.6, "Termination"],
      [8.0, "Termination"],
    ];
    const boundaryResults = [];
    for (const [sec, expectedStage] of boundaryCases) {
      await page.evaluate((v) => {
        const el = document.getElementById("timeline-scrubber");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, sec);
      const actualStage = await page.getByTestId("hud-stage").textContent();
      boundaryResults.push({ sec, expectedStage, actualStage, ok: actualStage === expectedStage });
    }
    const allBoundariesOk = boundaryResults.every((b) => b.ok);

    await page.locator('[data-stage-bookmark="Initiation"]').click();
    const initStage = await page.getByTestId("hud-stage").textContent();
    const initPep = await page.getByTestId("hud-peptides").textContent();
    const initProg = await page.getByTestId("hud-progress").textContent();
    const ribXInit = await page.locator('[data-hotspot="ribosome"]').getAttribute("transform");

    await page.locator('[data-stage-bookmark="Termination"]').click();
    const termStage = await page.getByTestId("hud-stage").textContent();
    const termPep = await page.getByTestId("hud-peptides").textContent();
    const termProg = await page.getByTestId("hud-progress").textContent();
    const ribXTerm = await page.locator('[data-hotspot="ribosome"]').getAttribute("transform");

    const x1 = Number((ribXInit || "").match(/translate\(([0-9.]+)/)?.[1] || 0);
    const x2 = Number((ribXTerm || "").match(/translate\(([0-9.]+)/)?.[1] || 0);
    record("F-05", initStage === "Initiation" && termStage === "Termination" && allBoundariesOk, `${initStage}->${termStage}, boundaries=${boundaryResults.filter((b) => b.ok).length}/${boundaryResults.length}`);
    record("Q-03", initStage === "Initiation" && initPep === "0 / 8" && initProg === "5%", `${initStage}/${initPep}/${initProg}`);
    record("Q-04", termStage === "Termination" && termPep === "7 / 8" && termProg === "93%", `${termStage}/${termPep}/${termProg}`);
    record("F-14", x2 > x1, `ribosomeX: ${x1} -> ${x2}`);
    await page.screenshot({ path: path.join(ssDir, "02_termination_stage.png"), fullPage: false });

    // Scrubber 8.0s max (F-04, F-13, Q-05)
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "8");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const maxPeps = await page.locator("[data-peptide-node]").count();
    const maxProg = await page.getByTestId("hud-progress").textContent();
    const maxPeptideLabels = await page.locator("#peptide-chain text").allTextContents();
    const hasErf1At8 = (await page.locator('[data-termination-marker="erf1"]').count()) === 1;
    const erf1Text = await page.locator('[data-termination-marker="erf1"]').textContent();
    const topSignalText = await page.locator("#main-biosynth-svg text").first().textContent();
    const allRealAminoAcids = maxPeptideLabels.length === 8 && !maxPeptideLabels.includes("Stop") && maxPeptideLabels[7] === "Gln";
    record("F-04", maxProg === "100%", `maxProg=${maxProg}`);
    record("F-13", maxPeps === 8 && peptideCircles4s === 4, `4s=${peptideCircles4s}, 8s=${maxPeps}`);
    record(
      "Q-05",
      maxPeps === 8 &&
        maxProg === "100%" &&
        allRealAminoAcids &&
        hasErf1At8 &&
        Boolean(erf1Text?.includes("eRF1")) &&
        Boolean(topSignalText?.includes("UGA → eRF1")),
      `peps=${maxPeps}, amino=${maxPeptideLabels.join(",")}, erf1=${hasErf1At8}, pill=${topSignalText}, prog=${maxProg}`,
    );

    // Click SVG hotspots (tRNA + ATP + mRNA + Ribosome) + inspector button + stage-sync jump while playing + Spotlight shift verification (F-06, F-07)
    await page.locator('#main-biosynth-svg [data-hotspot="trna"]').click();
    const inspTrna = await page.getByTestId("inspector-title").textContent();
    const calloutTrna = await page.locator("[data-svg-focus-callout]").textContent();
    const trnaStage = await page.getByTestId("hud-stage").textContent();
    const trnaFocused = await page.locator('#main-biosynth-svg [data-hotspot="trna"]').evaluate((el) => el.classList.contains("spotlight-focus"));
    const ribDimmedOnTrna = await page.locator('#main-biosynth-svg [data-hotspot="ribosome"]').evaluate((el) => el.classList.contains("spotlight-dim"));
    await page.locator('#main-biosynth-svg [data-hotspot="atp"]').click();
    const inspAtp = await page.getByTestId("inspector-title").textContent();
    const calloutAtp = await page.locator("[data-svg-focus-callout]").textContent();
    const atpStage = await page.getByTestId("hud-stage").textContent();
    await page.locator('#main-biosynth-svg [data-hotspot="mrna"]').click({ position: { x: 120, y: 40 } });
    const inspSvgMrna = await page.getByTestId("inspector-title").textContent();
    const mrnaStage = await page.getByTestId("hud-stage").textContent();
    await page.locator('#main-biosynth-svg [data-hotspot="ribosome"]').click();
    const inspSvgRib = await page.getByTestId("inspector-title").textContent();
    const ribStage = await page.getByTestId("hud-stage").textContent();

    // Verify switching hotspot while playing jumps immediately from ~1.3s (Initiation) to ATP's Translocation stage (5.8s)
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.3");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.getByTestId("play-pause-btn").click();
    await page.locator('[data-hotspot-btn="atp"]').click();
    const playSwitchAtpStage = await page.getByTestId("hud-stage").textContent();
    const playSwitchAtpTime = await page.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    await page.getByTestId("play-pause-btn").click();

    await page.locator('[data-hotspot-btn="mrna"]').click();
    const inspMrna = await page.getByTestId("inspector-title").textContent();
    const calloutMrna = await page.locator("[data-svg-focus-callout]").textContent();
    const hotspotStageJumpsOk =
      trnaStage === "Docking" &&
      atpStage === "Translocation" &&
      mrnaStage === "Initiation" &&
      ribStage === "PeptideBond" &&
      playSwitchAtpStage === "Translocation" &&
      Number(playSwitchAtpTime) >= 5.75 &&
      Number(playSwitchAtpTime) <= 6.2;
    record("F-06", Boolean(inspTrna?.includes("tRNA") && trnaFocused && ribDimmedOnTrna && calloutTrna?.includes("tRNA ARM") && inspAtp?.includes("ATP") && calloutAtp?.includes("ATP/GTP") && inspSvgMrna?.includes("mRNA") && inspSvgRib?.includes("核糖体") && hotspotStageJumpsOk), `trna=${inspTrna}@${trnaStage}(dim=${ribDimmedOnTrna}), atp=${inspAtp}@${atpStage}, playJumpAtp=${playSwitchAtpTime}s`);
    record("F-07", Boolean(inspMrna?.includes("mRNA") && calloutMrna?.includes("mRNA STRAND") && hotspotStageJumpsOk), `inspMrna=${inspMrna}, callout=${calloutMrna}, stages=${mrnaStage}/${trnaStage}/${ribStage}/${atpStage}`);

    // Layer toggles (F-08, F-09, F-10, V-07, Q-06)
    await page.locator('[data-layer-toggle="bonds"]').click();
    const bondsOff = (await page.locator('[data-svg-layer="bonds"]').count()) === 0;
    await page.locator('[data-layer-toggle="vectors"]').click();
    const vectorsOff = (await page.locator('[data-svg-layer="vectors"]').count()) === 0;
    await page.locator('[data-layer-toggle="grid"]').click();
    const gridOff = (await page.locator('[data-svg-layer="grid"]').count()) === 0;
    const layersZero = await page.getByTestId("hud-layers").textContent();
    record("F-08", bondsOff, `bondsOff=${bondsOff}`);
    record("F-09", vectorsOff, `vectorsOff=${vectorsOff}`);
    record("F-10", gridOff, `gridOff=${gridOff}`);
    record("V-07", bondsOff && vectorsOff && gridOff, "All 3 SVG <g> layers toggle cleanly");
    record("Q-06", layersZero === "0 / 3", `layers=${layersZero}`);
    // Restore layers
    await page.locator('[data-layer-toggle="bonds"]').click();
    await page.locator('[data-layer-toggle="vectors"]').click();
    await page.locator('[data-layer-toggle="grid"]').click();

    // Real SVG XML DOM parsing & JSON spec verification across 2.20s Docking, 1.46s Initiation pause, and 8.00s layer-toggled Termination (F-11, Q-07, V-06, F-12)
    async function captureAndVerifyExportPair(targetPage, exp) {
      const [svgDl] = await Promise.all([targetPage.waitForEvent("download"), targetPage.getByTestId("export-svg-btn").click()]);
      const svgContent = fs.readFileSync(await svgDl.path(), "utf-8");
      const expTxt = await targetPage.getByTestId("export-svg-status").textContent();
      const [specDl] = await Promise.all([targetPage.waitForEvent("download"), targetPage.getByTestId("export-spec-btn").click()]);
      const specJson = JSON.parse(fs.readFileSync(await specDl.path(), "utf-8"));
      const uiHudTime = await targetPage.getByTestId("hud-time").textContent();
      const uiHudStage = await targetPage.getByTestId("hud-stage").textContent();
      const uiRibTransform = await targetPage.locator('#main-biosynth-svg [data-hotspot="ribosome"]').getAttribute("transform");

      const svgAst = await targetPage.evaluate((raw) => {
        const doc = new DOMParser().parseFromString(raw, "image/svg+xml");
        const err = doc.querySelector("parsererror");
        const svg = doc.documentElement;
        const rib = svg.querySelector('[data-hotspot="ribosome"]');
        const tr = rib?.getAttribute("transform") || "";
        const m = tr.match(/translate\(([^,]+),/);
        return {
          parseError: Boolean(err),
          tagName: svg.tagName,
          viewBox: svg.getAttribute("viewBox"),
          dataTimeSec: svg.getAttribute("data-time-sec"),
          dataStage: svg.getAttribute("data-stage"),
          dataReducedMotion: svg.getAttribute("data-reduced-motion"),
          gridText: svg.querySelector('#layer-grid')?.textContent || "",
          peptideCount: svg.querySelectorAll("[data-peptide-node]").length,
          ribTransform: tr,
          ribX: m ? Number(Number(m[1]).toFixed(2)) : null,
          hasBondsLayer: Boolean(svg.querySelector('[data-svg-layer="bonds"]')),
          hasVectorsLayer: Boolean(svg.querySelector('[data-svg-layer="vectors"]')),
          hasGridLayer: Boolean(svg.querySelector('[data-svg-layer="grid"]')),
          hasErf1Marker: Boolean(svg.querySelector('[data-termination-marker="erf1"]')),
          erf1MarkerText: svg.querySelector('[data-termination-marker="erf1"]')?.textContent || "",
          topPillText: svg.querySelector("text")?.textContent || "",
        };
      }, svgContent);

      const expBytes = Buffer.byteLength(svgContent, "utf-8");
      const hudPrefix = `${Number(exp.timeStr).toFixed(1)}s`;
      const isTerm = exp.stage === "Termination";
      const ok =
        !svgAst.parseError &&
        svgAst.tagName === "svg" &&
        svgAst.viewBox === "0 0 900 480" &&
        expBytes > 5000 &&
        Boolean(expTxt && expTxt.includes(exp.timeStr)) &&
        svgDl.suggestedFilename() === `biosynth-frame-${exp.timeStr}s.svg` &&
        specDl.suggestedFilename() === `biosynth-spec-${exp.timeStr}s.json` &&
        svgAst.dataTimeSec === exp.timeStr &&
        (!exp.layers.grid || svgAst.gridText.includes(`t=${exp.timeStr}s`)) &&
        svgAst.dataStage === exp.stage &&
        svgAst.dataReducedMotion === String(exp.reducedMotion) &&
        svgAst.peptideCount === exp.peptideCount &&
        svgAst.hasErf1Marker === isTerm &&
        (!isTerm
          ? specJson.activeCodon?.kind === "amino_acid" &&
            typeof specJson.activeCodon?.aa === "string" &&
            specJson.activeCodon?.releaseFactor === null
          : svgAst.erf1MarkerText.includes("eRF1") &&
            svgAst.topPillText.includes("UGA → eRF1") &&
            specJson.activeCodon?.kind === "stop_codon" &&
            specJson.activeCodon?.aa === null &&
            specJson.activeCodon?.releaseFactor === "eRF1") &&
        svgAst.ribTransform === uiRibTransform &&
        svgAst.ribX === specJson.ribosomeX &&
        Math.abs(specJson.ribosomeX - exp.ribosomeX) <= 0.2 &&
        svgAst.hasBondsLayer === exp.layers.bonds &&
        svgAst.hasVectorsLayer === exp.layers.vectors &&
        svgAst.hasGridLayer === exp.layers.grid &&
        Math.abs(specJson.timeSec - Number(exp.timeStr)) < 0.001 &&
        specJson.stage === exp.stage &&
        specJson.peptideCount === exp.peptideCount &&
        Array.isArray(specJson.aminoAcids) &&
        specJson.aminoAcids.length === exp.peptideCount &&
        !specJson.aminoAcids.includes("Stop") &&
        specJson.terminationFactorActive === isTerm &&
        specJson.activeCodon?.code === exp.codon &&
        specJson.reducedMotion === exp.reducedMotion &&
        specJson.layers?.bonds === exp.layers.bonds &&
        specJson.layers?.vectors === exp.layers.vectors &&
        specJson.layers?.grid === exp.layers.grid &&
        Boolean(uiHudTime && uiHudTime.startsWith(hudPrefix)) &&
        uiHudStage === exp.stage;

      return { ok, expBytes, svgFile: svgDl.suggestedFilename(), svgAst, specJson };
    }

    // 1) Boundary-paused 1.46s frame (exact via paused clock: SVG t=1.46s must agree with Initiation stage & JSON timeSec=1.46)
    await wrapCtx.close();
    const p146Ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p146Page = await p146Ctx.newPage();
    await p146Page.clock.install({ time: 1000000 });
    await p146Page.clock.pauseAt(1000000);
    await p146Page.goto(baseUrl, { waitUntil: "networkidle" });
    await p146Page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.4");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await p146Page.getByTestId("play-pause-btn").click();
    await p146Page.clock.fastForward(60);
    await p146Page.getByTestId("play-pause-btn").click();
    const paused146Export = await captureAndVerifyExportPair(p146Page, {
      timeStr: "1.46",
      stage: "Initiation",
      peptideCount: 1,
      codon: "GCU",
      ribosomeX: 280 + (1.46 / 8) * 240,
      layers: { bonds: true, vectors: true, grid: true },
      reducedMotion: false,
    });
    await p146Ctx.close();

    // 2) Mid-frame Docking (2.20s, all 3 layers active, reducedMotion=false)
    await page.locator('[data-stage-bookmark="Docking"]').click();
    const midExport = await captureAndVerifyExportPair(page, {
      timeStr: "2.20",
      stage: "Docking",
      peptideCount: 2,
      codon: "UAC",
      ribosomeX: 346,
      layers: { bonds: true, vectors: true, grid: true },
      reducedMotion: false,
    });

    // 3) Return to 8.00s, enable Reduced Motion + screenshot 03, then toggle bonds OFF & verify end-frame export
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "8");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await page.getByTestId("reduced-motion-btn").click();
    const redAttr = await page.locator("[data-reduced-motion]").first().getAttribute("data-reduced-motion");
    const playDisabled = await page.getByTestId("play-pause-btn").isDisabled();
    record("V-06", redAttr === "true", `data-reduced-motion=${redAttr}`);
    record("F-12", redAttr === "true" && playDisabled, `disabled=${playDisabled}`);

    // Toggle bonds layer OFF before end-frame export & verify exported SVG omits bonds layer while keeping vectors+grid
    await page.locator('[data-layer-toggle="bonds"]').click();
    const endToggledExport = await captureAndVerifyExportPair(page, {
      timeStr: "8.00",
      stage: "Termination",
      peptideCount: 8,
      codon: "UGA",
      ribosomeX: 520,
      layers: { bonds: false, vectors: true, grid: true },
      reducedMotion: true,
    });
    // Restore bonds layer ON + lock current 8.00s frame before focusing ATP hotspot for end-frame overlap check
    await page.locator('[data-layer-toggle="bonds"]').click();
    await page.getByTestId("hotspot-stage-sync-btn").click();
    await page.locator('[data-hotspot-btn="atp"]').click();
    const noEndOverlap = await page.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      const pep = svg?.querySelector("#peptide-chain")?.getBoundingClientRect();
      const focus = svg?.querySelector("[data-svg-focus-callout]")?.getBoundingClientRect();
      const hits = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return Boolean(pep && focus && !hits(pep, focus));
    });
    if (!noEndOverlap) {
      throw new Error("End-frame focus callout overlapped peptide chain");
    }
    await page.screenshot({ path: path.join(ssDir, "03_atp_hotspot_reduced_motion.png"), fullPage: false });

    record(
      "F-11",
      paused146Export.ok && midExport.ok && endToggledExport.ok,
      `p146=${paused146Export.svgFile}(ok=${paused146Export.ok}), mid=${midExport.svgFile}(ok=${midExport.ok}), endToggled=${endToggledExport.svgFile}(ok=${endToggledExport.ok})`,
    );
    record(
      "Q-07",
      paused146Export.ok && midExport.ok && endToggledExport.ok,
      `p146Stage=${paused146Export.svgAst.dataStage}@${paused146Export.svgAst.dataTimeSec}, mid=${midExport.specJson.activeCodon?.code}(peps=${midExport.svgAst.peptideCount}), end=${endToggledExport.specJson.activeCodon?.code}(bonds=${endToggledExport.svgAst.hasBondsLayer},reduced=${endToggledExport.svgAst.dataReducedMotion})`,
    );

    // Mobile 390x844 + sticky SVG verification when scrolling to click hotspot inspector
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    mobPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    mobPage.on("pageerror", (err) => pageErrors.push(String(err)));
    await mobPage.goto(baseUrl, { waitUntil: "networkidle" });
    await mobPage.screenshot({ path: path.join(ssDir, "04_mobile_390.png"), fullPage: false });
    await mobPage.locator('[data-hotspot-btn="trna"]').scrollIntoViewIfNeeded();
    await mobPage.locator('[data-hotspot-btn="trna"]').click();
    const mobMetrics = await mobPage.evaluate(() => {
      const svgBox = document.querySelector(".svg-stage-card")?.getBoundingClientRect();
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        stickyTop: svgBox ? Math.round(svgBox.top) : -1,
        selectedAttr: document.getElementById("main-biosynth-svg")?.getAttribute("data-selected-hotspot"),
      };
    });
    await mobPage.screenshot({ path: path.join(ssDir, "05_mobile_sticky_trna.png"), fullPage: false });
    await mobCtx.close();

    record("V-11", mobMetrics.scrollW <= mobMetrics.innerW && mobMetrics.stickyTop >= 0 && mobMetrics.stickyTop <= 30 && mobMetrics.selectedAttr === "trna", `mobScrollW=${mobMetrics.scrollW}/${mobMetrics.innerW}, stickyTop=${mobMetrics.stickyTop}, hotspot=${mobMetrics.selectedAttr}`);
    record(
      "Q-08",
      deskMetrics.scrollW <= deskMetrics.innerW && mobMetrics.scrollW <= mobMetrics.innerW,
      `desk=${deskMetrics.scrollW}, mob=${mobMetrics.scrollW}`,
    );
    record("Q-01", consoleErrors.length === 0 && pageErrors.length === 0, `consoleErr=${consoleErrors.length} (${consoleErrors.join("; ")}), pageErr=${pageErrors.length}`);

    const passed = results.filter((r) => r.status === "PASS").length;
    console.log(
      JSON.stringify(
        {
          benchmark: "S-B1-04 BioSynth Helix SVG Lab",
          total: results.length,
          passed,
          failed: results.length - passed,
          results,
        },
        null,
        2,
      ),
    );
    if (passed !== results.length) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close();
    try {
      process.kill(-previewProc.pid);
    } catch {
      try {
        previewProc.kill();
      } catch {
        // ignore
      }
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
