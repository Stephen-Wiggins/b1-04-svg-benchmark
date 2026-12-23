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
  const svgParity = sha256(path.join(ROOT, "02_assets/diagrams/storyboard.svg")) === sha256(path.join(SOL_DIR, "public/diagrams/storyboard.svg"));
  record("Q-10", tokParity && svgParity, `tok=${tokParity}, svg=${svgParity}`);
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

    record("V-02", Boolean(hudTime && hudLayers), `${hudTime}/${hudLayers}`);
    const noSvgOverlap = await page.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      if (!svg) return false;
      const texts = Array.from(svg.querySelectorAll("text"));
      const r60 = texts.find((t) => (t.textContent || "").includes("RIBOSOME 60S"))?.getBoundingClientRect();
      const r40 = texts.find((t) => (t.textContent || "").includes("40S DECODING"))?.getBoundingClientRect();
      const trna = texts.find((t) => (t.textContent || "").trim() === "tRNA")?.getBoundingClientRect();
      const hits = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return Boolean(r60 && r40 && trna && !hits(r60, trna) && !hits(r40, r60));
    });
    record("V-03", (await page.locator("#main-biosynth-svg").count()) === 1 && noSvgOverlap, `svgPresent=true, noLabelOverlap=${noSvgOverlap}`);
    record("V-04", peptideCircles4s === 4, `peptideCircles4s=${peptideCircles4s}`);
    record("V-05", hasHotspotPulse, `pulse=${hasHotspotPulse}`);
    record("V-08", inspBorderInit.includes("13, 148, 136"), `inspectorBorder=${inspBorderInit}`);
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
    await clockPage.clock.install();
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

    const t1 = parseFloat((time1x || "0").split("s")[0]);
    const t2 = parseFloat((time2x || "0").split("s")[0]);
    record("F-01", Math.abs(t1 - 4.6) <= 0.15, `clock1x600ms=${time1x}`);
    record("F-02", timeAfterReset === "0.0s / 8.0s", `afterReset=${timeAfterReset}`);
    record("F-03", speed2Active && Math.abs(t2 - 1.2) <= 0.15, `speed2Active=${speed2Active}, clock2x600ms=${time2x}`);

    // Stage bookmarks + monotonic ribosome shift (F-05, Q-03, Q-04, F-14)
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
    record("F-05", initStage === "Initiation" && termStage === "Termination", `${initStage}->${termStage}`);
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
    record("F-04", maxProg === "100%", `maxProg=${maxProg}`);
    record("F-13", maxPeps === 8 && peptideCircles4s === 4, `4s=${peptideCircles4s}, 8s=${maxPeps}`);
    record("Q-05", maxPeps === 8 && maxProg === "100%", `peps=${maxPeps}, prog=${maxProg}`);

    // Click SVG hotspot + inspector button (F-06, F-07)
    await page.locator('#main-biosynth-svg [data-hotspot="atp"]').click();
    const inspAtp = await page.getByTestId("inspector-title").textContent();
    await page.locator('[data-hotspot-btn="mrna"]').click();
    const inspMrna = await page.getByTestId("inspector-title").textContent();
    record("F-06", Boolean(inspAtp && inspAtp.includes("ATP")), `inspAtp=${inspAtp}`);
    record("F-07", Boolean(inspMrna && inspMrna.includes("mRNA")), `inspMrna=${inspMrna}`);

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

    // Real SVG & JSON spec download capture + payload inspection (F-11, Q-07)
    const [svgDl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-svg-btn").click(),
    ]);
    const svgContent = fs.readFileSync(await svgDl.path(), "utf-8");
    const expTxt = await page.getByTestId("export-svg-status").textContent();
    const expBytes = Buffer.byteLength(svgContent, "utf-8");
    const svgValid = svgContent.includes("<svg") && svgContent.includes("STAGE=TERMINATION") && expBytes > 5000;

    const [specDl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-spec-btn").click(),
    ]);
    const specJson = JSON.parse(fs.readFileSync(await specDl.path(), "utf-8"));
    const specValid = specJson.stage === "Termination" && specJson.peptideCount === 8 && specJson.activeCodon?.code === "UGA" && specJson.ribosomeX === 520;
    record("F-11", svgValid && specValid && Boolean(expTxt && expTxt.includes(".svg")), `svg=${svgDl.suggestedFilename()} (${expBytes}B), jsonStage=${specJson.stage}`);
    record("Q-07", svgValid && specValid, `expBytes=${expBytes}, hasStage=${svgContent.includes("STAGE=TERMINATION")}, specCodon=${specJson.activeCodon?.code}`);

    // Reduced Motion mode (V-06, F-12)
    await page.getByTestId("reduced-motion-btn").click();
    const redAttr = await page.locator("[data-reduced-motion]").first().getAttribute("data-reduced-motion");
    const playDisabled = await page.getByTestId("play-pause-btn").isDisabled();
    record("V-06", redAttr === "true", `data-reduced-motion=${redAttr}`);
    record("F-12", redAttr === "true" && playDisabled, `disabled=${playDisabled}`);
    await page.screenshot({ path: path.join(ssDir, "03_atp_hotspot_reduced_motion.png"), fullPage: false });

    // Mobile 390x844
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    mobPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    mobPage.on("pageerror", (err) => pageErrors.push(String(err)));
    await mobPage.goto(baseUrl, { waitUntil: "networkidle" });
    const mobMetrics = await mobPage.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    await mobPage.screenshot({ path: path.join(ssDir, "04_mobile_390.png"), fullPage: false });
    await mobCtx.close();

    record("V-11", mobMetrics.scrollW <= mobMetrics.innerW, `mobScrollW=${mobMetrics.scrollW}/${mobMetrics.innerW}`);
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
