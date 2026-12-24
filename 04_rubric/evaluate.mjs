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

  // Q-10 Asset SHA-256 parity check
  const tokOk = sha256(path.join(ROOT, "02_assets/tokens.json")) === sha256(path.join(SOL_DIR, "src/tokens.json"));
  const seqOk = sha256(path.join(ROOT, "02_assets/translation_sequence.json")) === sha256(path.join(SOL_DIR, "src/translation_sequence.json"));
  const svgAssetOk = sha256(path.join(ROOT, "02_assets/diagrams/storyboard.svg")) === sha256(path.join(SOL_DIR, "public/diagrams/storyboard.svg"));
  record("Q-10", tokOk && seqOk && svgAssetOk, `tok=${tokOk}, seq=${seqOk}, svg=${svgAssetOk}`);

  // Q-09 Typecheck & Vite build
  let buildOk = false;
  try {
    execSync("npm run typecheck && npm run build", { cwd: SOL_DIR, stdio: "pipe" });
    buildOk = true;
  } catch (err) {
    buildOk = false;
    console.error("Build failed:", String(err));
  }
  record("Q-09", buildOk, `tscAndViteBuildExit0=${buildOk}`);
  if (!buildOk) throw new Error("Cannot evaluate preview after build failure");

  const port = 4388 + Math.floor(Math.random() * 200);
  const previewProc = spawn("npx", ["vite", "preview", "--port", String(port), "--strictPort"], {
    cwd: SOL_DIR,
    stdio: "ignore",
    detached: true,
  });
  const baseUrl = `http://127.0.0.1:${port}/`;

  let browser;
  try {
    await waitForServer(baseUrl);
    const launchOpts = { headless: true };
    if (fs.existsSync(MAC_CHROME)) launchOpts.executablePath = MAC_CHROME;
    browser = await chromium.launch(launchOpts);

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    const ssDir = path.join(ROOT, "docs/screenshots");
    fs.mkdirSync(ssDir, { recursive: true });

    // V-01: Warm paper alabaster header & zero engineering jargon buttons
    const bodyText = await page.locator("body").innerText();
    const noEngineeringJargon = !bodyText.includes("锁定当前帧") && !bodyText.includes("工程辅助图层");
    const hdrBg = await page.locator("header.header-bar").evaluate((el) => getComputedStyle(el).backgroundColor);
    const btnCount = await page.locator("header.header-bar .btn").count();
    record("V-01", hdrBg.includes("250, 247, 241") && noEngineeringJargon && btnCount === 4, `headerBg=${hdrBg}, plainUI=${noEngineeringJargon}, hdrBtns=${btnCount}`);

    // V-10 desktop overflow
    const deskMetrics = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    }));
    record("V-10", deskMetrics.scrollW <= deskMetrics.innerW, `scrollW=${deskMetrics.scrollW}/${deskMetrics.innerW}`);

    // Initial 4.0s visual & quantitative audit (V-02, V-03, V-04, V-05, V-08, V-09, V-12, Q-02)
    const hudTime = await page.getByTestId("hud-time").textContent();
    const hudStage = await page.getByTestId("hud-stage").textContent();
    const hudPeptides = await page.getByTestId("hud-peptides").textContent();
    const hudProg = await page.getByTestId("hud-progress").textContent();
    const hudCodon = await page.getByTestId("hud-codon").textContent();

    const initNodes4s = await page.locator("#main-biosynth-svg [data-aa-node]").count();
    const hasPulse = (await page.locator("#main-biosynth-svg .hotspot-pulse").count()) >= 1;
    const dimInit = await page.locator("#main-biosynth-svg .spotlight-dim").count();
    await page.getByTestId("spotlight-toggle-btn").click();
    const dimOn = await page.locator("#main-biosynth-svg .spotlight-dim").count();
    await page.getByTestId("spotlight-toggle-btn").click();
    const dimOff = await page.locator("#main-biosynth-svg .spotlight-dim").count();
    const calloutInit = await page.locator("[data-svg-focus-callout]").textContent();

    // Pixel-level 4-region contrast check (V-12 >= 4.5:1)
    const stageShotBuf = await page.locator("#main-biosynth-svg").screenshot({ type: "png" });
    const stageBgB64 = stageShotBuf.toString("base64");
    const contrastStats = await page.evaluate(async (bgB64) => {
      const parseRgb = (s) => {
        const m = (s || "").match(/\d+(?:\.\d+)?/g) || [0, 0, 0, 1];
        return [Number(m[0]), Number(m[1]), Number(m[2]), m.length >= 4 ? Number(m[3]) : 1];
      };
      const lum = ([r, g, b]) =>
        [r, g, b]
          .map((c) => {
            const x = c / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          })
          .reduce((acc, v, i) => acc + v * [0.2126, 0.7152, 0.0722][i], 0);
      const ratioRgb = (a, b) => {
        const l1 = lum(a);
        const l2 = lum(b);
        return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
      };
      const ratio = (fg, bg) => ratioRgb(parseRgb(fg), parseRgb(bg));

      const svgEl = document.getElementById("main-biosynth-svg");
      const clone = svgEl.cloneNode(true);
      clone.querySelectorAll("text").forEach((t) => t.remove());
      const bgUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
      const img = new Image();
      img.src = bgUrl;
      await img.decode().catch(async () => {
        img.src = "data:image/png;base64," + bgB64;
        await img.decode();
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.width || 960;
      canvas.height = img.height || 540;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const svgRect = svgEl.getBoundingClientRect();
      const scaleX = canvas.width / svgRect.width;
      const scaleY = canvas.height / svgRect.height;
      const worstContrastForText = (el) => {
        if (!el) return 0;
        const r = el.getBoundingClientRect();
        const fgRgb = parseRgb(getComputedStyle(el).fill || "rgb(250,243,230)");
        const x0 = Math.max(0, Math.floor((r.left - svgRect.left) * scaleX));
        const y0 = Math.max(0, Math.floor((r.top - svgRect.top) * scaleY));
        const w = Math.max(1, Math.min(canvas.width - x0, Math.ceil(r.width * scaleX)));
        const h = Math.max(1, Math.min(canvas.height - y0, Math.ceil(r.height * scaleY)));
        const data = ctx.getImageData(x0, y0, w, h).data;
        let worst = 21;
        for (let i = 0; i < data.length; i += 4) {
          const c = ratioRgb(fgRgb, [data[i], data[i + 1], data[i + 2]]);
          if (c < worst) worst = c;
        }
        return worst;
      };

      const hdr = getComputedStyle(document.querySelector("header.header-bar"));
      const body = getComputedStyle(document.body);
      const inspCard = document.querySelector('[data-testid="hotspot-inspector"]');
      const inspP = inspCard?.querySelector("p");
      const inspContrast = inspP ? ratio(getComputedStyle(inspP).color, "rgb(250,247,241)") : 0;
      const stageStory = document.querySelector('#main-biosynth-svg [data-svg-story-caption]');
      const stageCallout = document.querySelector('#main-biosynth-svg [data-svg-focus-callout]');
      const stageTextContrast = Math.min(worstContrastForText(stageStory), worstContrastForText(stageCallout));
      return {
        hdrContrast: ratio(hdr.color, hdr.backgroundColor),
        bodyContrast: ratio(body.color, body.backgroundColor),
        inspContrast,
        stageTextContrast,
      };
    }, stageBgB64);

    const noSvgOverlap = await page.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      if (!svg) return false;
      const story = svg.querySelector("[data-svg-story-caption]")?.getBoundingClientRect();
      const focus = svg.querySelector("[data-svg-focus-callout]")?.getBoundingClientRect();
      const rib = svg.querySelector('[data-hotspot="ribosome"]')?.getBoundingClientRect();
      const hits = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return Boolean(story && focus && rib && !hits(story, focus) && rib.top > 38);
    });

    // V-04: Full-timeline finite biological attribute & C1 boundary smoothness check
    const bioSmooth = await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      let attrsValid = true;
      const sampleAt = (v) => {
        setter.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        const trna = document.querySelector('[data-hotspot="trna"]');
        if (!trna || !trna.hasAttribute("data-trna-swing-deg") || !trna.hasAttribute("data-sub-gap")) {
          attrsValid = false;
          return { deg: NaN, gap: NaN };
        }
        const deg = Number(trna.getAttribute("data-trna-swing-deg"));
        const gap = Number(trna.getAttribute("data-sub-gap"));
        if (!Number.isFinite(deg) || !Number.isFinite(gap)) attrsValid = false;
        return { deg, gap };
      };
      const boundaries = [1.5, 3.2, 5.0, 6.6];
      let maxStep = 0;
      for (const b of boundaries) {
        const sL = sampleAt(Number((b - 0.1).toFixed(1)));
        const sM = sampleAt(b);
        const sR = sampleAt(Number((b + 0.1).toFixed(1)));
        maxStep = Math.max(maxStep, Math.abs(sM.deg - sL.deg), Math.abs(sR.deg - sM.deg));
      }
      const swings = [];
      const gaps = [];
      for (let t = 0; t <= 8.0 + 1e-6; t += 0.4) {
        const s = sampleAt(Number(t.toFixed(1)));
        swings.push(s.deg);
        gaps.push(s.gap);
      }
      const swingSpan = Math.max(...swings) - Math.min(...swings);
      const gapSpan = Math.max(...gaps) - Math.min(...gaps);
      sampleAt(4.0);
      return { attrsValid, maxStep, swingSpan, gapSpan };
    });

    const inspBorderInit = await page.locator('[data-testid="hotspot-inspector"] > div[style*="border-left"]').evaluate((el) => getComputedStyle(el).borderLeftColor);
    const hasMiniSvg = (await page.getByTestId("inspector-mini-svg").count()) === 1;
    const liveRowsInit = await page.locator('[data-testid="inspector-live-metrics"] > div').count();

    record("V-02", Boolean(hudTime && hudPeptides && hudProg && hudCodon), `${hudTime}/${hudPeptides}/${hudProg}/${hudCodon}`);
    record("V-03", (await page.locator("#main-biosynth-svg").count()) === 1 && noSvgOverlap && initNodes4s >= 3, `svgPresent=true, noOverlap=${noSvgOverlap}, nodes4s=${initNodes4s}`);
    record("V-04", bioSmooth.attrsValid && bioSmooth.swingSpan >= 20 && bioSmooth.gapSpan >= 18 && bioSmooth.maxStep <= 5.5, `attrsValid=${bioSmooth.attrsValid}, swingSpan=${bioSmooth.swingSpan.toFixed(1)}, gapSpan=${bioSmooth.gapSpan.toFixed(1)}, maxStep=${bioSmooth.maxStep.toFixed(2)}`);
    record("V-05", hasPulse && dimInit === 0 && dimOn === 3 && dimOff === 0 && Boolean(calloutInit?.includes("核糖体")), `pulse=${hasPulse}, calm=${dimInit}, on=${dimOn}, off=${dimOff}`);
    record("V-08", inspBorderInit.includes("47, 107, 94") && hasMiniSvg && liveRowsInit === 3, `border=${inspBorderInit}, miniSvg=${hasMiniSvg}, rows=${liveRowsInit}`);
    record("V-09", (await page.locator("[data-stage-bookmark]").count()) === 5, "5 stage bookmarks present");
    record("V-12", contrastStats.hdrContrast >= 4.5 && contrastStats.bodyContrast >= 4.5 && contrastStats.inspContrast >= 4.5 && contrastStats.stageTextContrast >= 4.5, `hdr=${contrastStats.hdrContrast}:1, body=${contrastStats.bodyContrast}:1, insp=${contrastStats.inspContrast}:1, stage=${contrastStats.stageTextContrast}:1`);
    record("Q-02", hudStage === "PeptideBond" && hudPeptides === "4 / 8" && hudProg === "50%", `${hudStage}/${hudPeptides}/${hudProg}`);

    await page.screenshot({ path: path.join(ssDir, "01_svg_stage_4s.png"), fullPage: false });

    // Deterministic Clock: F-01 wrap + Option C visibility auto-pause/resume + F-02 reset + F-03 2x + F-05 Option A + 16ms C1 velocity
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
    await clockPage.locator('[data-speed-btn="0.5"]').click();
    const speed05Active = await clockPage.locator('[data-speed-btn="0.5"]').evaluate((el) => el.classList.contains("active"));
    await clockPage.getByTestId("play-pause-btn").click();
    await clockPage.clock.runFor(600);
    const time05x = await clockPage.getByTestId("hud-time").textContent();
    await clockPage.getByTestId("play-pause-btn").click();
    await clockPage.getByTestId("reset-btn").click();
    await clockPage.locator('[data-speed-btn="2"]').click();
    const speed2Active = await clockPage.locator('[data-speed-btn="2"]').evaluate((el) => el.classList.contains("active"));
    await clockPage.getByTestId("play-pause-btn").click();
    await clockPage.clock.runFor(600);
    const time2x = await clockPage.getByTestId("hud-time").textContent();

    // #1236 F-04 verification: dragging timeline scrubber mid-playback MUST pause cleanly and hold position
    await clockPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "2.5");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await clockPage.clock.runFor(500);
    const scrubPlayingAttr = await clockPage.locator("#main-biosynth-svg").getAttribute("data-playing");
    const scrubHeldSec = await clockPage.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    const midPlayScrubPauseOk = scrubPlayingAttr === "false" && scrubHeldSec === "2.50";
    await clockCtx.close();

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
    const beforeWrap = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(40);
    const afterWrap = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(170);
    const timeWrapTxt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(8400);
    const timeLap1Txt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.getByTestId("play-pause-btn").click();
    const timeAtPause = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(500);
    const timeAfterPauseWait = await wrapPage.getByTestId("hud-time").textContent();

    // Option C visibilitychange test during live playback
    await wrapPage.getByTestId("play-pause-btn").click(); // resume playing
    await wrapPage.clock.runFor(200);
    const visPreSec = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    await wrapPage.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const visPausedState = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-playing");
    await wrapPage.clock.runFor(500);
    const visHeldSec = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    await wrapPage.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
    const visResumedState = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-playing");
    await wrapPage.clock.runFor(400);
    const visReturnSec = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    await wrapPage.getByTestId("play-pause-btn").click();

    const tabVisibilityOk =
      visPausedState === "false" &&
      Math.abs(visHeldSec - visPreSec) < 0.001 &&
      visResumedState === "true" &&
      Math.abs(visReturnSec - (visHeldSec + 0.4)) <= 0.12;

    const exactWrapOk = Math.abs(Number(beforeWrap) - 7.99) < 0.001 && Math.abs(Number(afterWrap) - 0.03) < 0.001;
    const wrapOk = exactWrapOk && Math.abs(parseFloat((timeWrapTxt || "0").split("s")[0]) - 0.2) <= 0.15;
    const multiLapOk = Math.abs(parseFloat((timeLap1Txt || "0").split("s")[0]) - 0.6) <= 0.25;
    const pauseHoldOk = timeAtPause === timeAfterPauseWait;
    const t1 = parseFloat((time1x || "0").split("s")[0]);
    const t05 = parseFloat((time05x || "0").split("s")[0]);
    const t2 = parseFloat((time2x || "0").split("s")[0]);

    record("F-01", Math.abs(t1 - 4.6) <= 0.15 && wrapOk && multiLapOk && pauseHoldOk && tabVisibilityOk, `1x=${time1x}, exactWrap=${exactWrapOk}, tabAuto=${tabVisibilityOk}`);
    record("F-02", timeAfterReset === "0.0s / 8.0s", `reset=${timeAfterReset}`);
    record("F-03", speed05Active && Math.abs(t05 - 0.3) <= 0.08 && speed2Active && Math.abs(t2 - 1.2) <= 0.15, `0.5x600ms=${time05x}, 2x600ms=${time2x}`);

    // 16ms boundary C1 velocity probe across all 4 biological stage boundaries (1.5 / 3.2 / 5.0 / 6.6)
    let microC1Ok = true;
    let maxMicroVelJump = 0;
    for (const b of [1.5, 3.2, 5.0, 6.6]) {
      await wrapPage.evaluate((startSec) => {
        const el = document.getElementById("timeline-scrubber");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, String(startSec));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, Number((b - 0.1).toFixed(1)));
      await wrapPage.getByTestId("play-pause-btn").click();
      await wrapPage.clock.runFor(84);
      const readSample = () =>
        wrapPage.evaluate(() => {
          const svg = document.getElementById("main-biosynth-svg");
          const trna = document.querySelector('[data-hotspot="trna"]');
          return {
            t: Number(svg?.getAttribute("data-time-sec")),
            deg: Number(trna?.getAttribute("data-trna-swing-deg")),
          };
        });
      const pL = await readSample();
      await wrapPage.clock.fastForward(16);
      const pM = await readSample();
      await wrapPage.clock.fastForward(16);
      const pR = await readSample();
      await wrapPage.getByTestId("play-pause-btn").click();
      const dt1 = pM.t - pL.t;
      const dt2 = pR.t - pM.t;
      if (!Number.isFinite(dt1) || !Number.isFinite(dt2) || dt1 <= 0 || dt2 <= 0) {
        microC1Ok = false;
      } else {
        const vJump = Math.abs((pR.deg - pM.deg) / dt2 - (pM.deg - pL.deg) / dt1);
        maxMicroVelJump = Math.max(maxMicroVelJump, vJump);
        if (Math.abs(pM.deg - pL.deg) > 2.5 || Math.abs(pR.deg - pM.deg) > 2.5 || vJump > 25) {
          microC1Ok = false;
        }
      }
    }

    // Option A live switch check + Option A+C stay-paused check
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "0.6");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(100);
    await wrapPage.locator('[data-stage-bookmark="Termination"]').click();
    const stageAt0 = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    const stageBtnAfter = await wrapPage.getByTestId("play-pause-btn").textContent();
    await wrapPage.clock.runFor(500);
    const stagePaused500 = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));

    // Tab hide & return after Option A pause MUST keep paused at 6.60s!
    await wrapPage.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
    await wrapPage.clock.runFor(400);
    const pausedAfterTabReturn = await wrapPage.locator("#main-biosynth-svg").getAttribute("data-playing");
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(500);
    const stageResumed500 = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));

    // Click organ hotspot while playing -> Option A stop & pause at target 1.50s, then Play resumes -> 2.00s
    await wrapPage.locator('[data-hotspot-btn="trna"]').click();
    const hsAt0 = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    const hsBtnAfter = await wrapPage.getByTestId("play-pause-btn").textContent();
    await wrapPage.clock.runFor(400);
    const hsPaused400 = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(500);
    const hsResumed500 = Number(await wrapPage.locator("#main-biosynth-svg").getAttribute("data-time-sec"));
    await wrapPage.getByTestId("play-pause-btn").click();

    // Stage interval boundaries check on main page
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
    let boundariesOk = true;
    for (const [sec, exp] of boundaryCases) {
      await page.evaluate((v) => {
        const el = document.getElementById("timeline-scrubber");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, sec);
      const act = await page.getByTestId("hud-stage").textContent();
      if (act !== exp) boundariesOk = false;
    }

    const liveSwitchBookmarkOk =
      Math.abs(stageAt0 - 6.6) <= 0.05 &&
      stageBtnAfter === "播放动画" &&
      Math.abs(stagePaused500 - 6.6) <= 0.01 &&
      pausedAfterTabReturn === "false" &&
      Math.abs(stageResumed500 - 7.1) <= 0.15;

    const liveHotspotSwitchOk =
      Math.abs(hsAt0 - 1.5) <= 0.05 &&
      hsBtnAfter === "播放动画" &&
      Math.abs(hsPaused400 - 1.5) <= 0.01 &&
      Math.abs(hsResumed500 - 2.0) <= 0.15;

    record("F-05", boundariesOk && liveSwitchBookmarkOk && microC1Ok, `boundaries=${boundariesOk}, optA=${liveSwitchBookmarkOk}, microC1=${microC1Ok}(${maxMicroVelJump.toFixed(1)}deg/s)`);

    // Quantitative stage checkpoints & DOM node counts (Q-03..Q-06, V-07, F-08, F-09, F-14)
    await page.locator('[data-stage-bookmark="Initiation"]').click(); // 0.0s
    const initStage = await page.getByTestId("hud-stage").textContent();
    const initPept = await page.getByTestId("hud-peptides").textContent();
    const initCodon = await page.getByTestId("hud-codon").textContent();
    const nodes0s = await page.locator("#main-biosynth-svg [data-aa-node]").count();
    const gap0s = Number(await page.locator('#main-biosynth-svg [data-hotspot="ribosome"]').getAttribute("data-subunit-gap"));

    await page.locator('[data-stage-bookmark="PeptideBond"]').click(); // 3.2s -> scrub 4.0s
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "4");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const nodes4s = await page.locator("#main-biosynth-svg [data-aa-node]").count();
    const gap4s = Number(await page.locator('#main-biosynth-svg [data-hotspot="ribosome"]').getAttribute("data-subunit-gap"));

    await page.locator('[data-stage-bookmark="Translocation"]').click(); // 5.0s
    const transStage = await page.getByTestId("hud-stage").textContent();
    const transPept = await page.getByTestId("hud-peptides").textContent();
    const transProg = await page.getByTestId("hud-progress").textContent();

    await page.locator('[data-stage-bookmark="Termination"]').click(); // 6.6s -> check eRF1 active & screenshot 02
    const erf1Count = await page.locator('#main-biosynth-svg [data-erf1-active="true"]').count();
    await page.screenshot({ path: path.join(ssDir, "02_termination_release.png"), fullPage: false });

    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "8");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const maxTimeAttr = await page.locator("#main-biosynth-svg").getAttribute("data-time-sec");
    const maxPept = await page.getByTestId("hud-peptides").textContent();
    const maxProg = await page.getByTestId("hud-progress").textContent();
    const maxCodon = await page.getByTestId("hud-codon").textContent();
    const nodes8s = await page.locator("#main-biosynth-svg [data-aa-node]").count();
    const gap8s = Number(await page.locator('#main-biosynth-svg [data-hotspot="ribosome"]').getAttribute("data-subunit-gap"));

    record("Q-03", initStage === "Initiation" && initPept === "0 / 8" && Boolean(initCodon?.includes("AUG")), `${initStage}/${initPept}/${initCodon}`);
    record("Q-04", transStage === "Translocation" && transPept === "6 / 8" && transProg === "63%", `${transStage}/${transPept}/${transProg}`);
    record("F-04", maxTimeAttr === "8.00" && midPlayScrubPauseOk, `maxTime=${maxTimeAttr}, midPlayScrubPause=${midPlayScrubPauseOk}(${scrubHeldSec})`);
    record("Q-05", maxPept === "8 / 8" && maxProg === "100%" && Boolean(maxCodon?.includes("UGA")), `${maxPept}/${maxProg}/${maxCodon}`);
    record("V-07", erf1Count === 1 && nodes8s === 8, `erf1=${erf1Count}, nodes8s=${nodes8s}`);
    record("F-08", nodes0s === 0 && nodes4s === 4 && nodes8s === 8, `aaNodes=${nodes0s}->${nodes4s}->${nodes8s}`);
    record("Q-06", nodes0s === 0 && nodes4s === 4 && nodes8s === 8, `exactDomNodes=${nodes0s}/${nodes4s}/${nodes8s}`);
    record("F-09", gap0s >= 20 && gap4s <= 4 && gap8s >= 20, `subunitGap=${gap0s}->${gap4s}->${gap8s}`);

    // Direct organ clicks on #main-biosynth-svg + right-tab sync (F-06, F-07, F-13)
    await page.locator('#main-biosynth-svg [data-hotspot="mrna"]').click();
    const mrnaStage = await page.getByTestId("hud-stage").textContent();
    const mrnaBorder = await page.locator('[data-testid="hotspot-inspector"] > div[style*="border-left"]').evaluate((el) => getComputedStyle(el).borderLeftColor);
    await page.locator('#main-biosynth-svg [data-hotspot="trna"]').click();
    const trnaStage = await page.getByTestId("hud-stage").textContent();
    await page.locator('#main-biosynth-svg [data-hotspot="ribosome"]').click();
    const ribStage = await page.getByTestId("hud-stage").textContent();
    await page.locator('#main-biosynth-svg [data-hotspot="atp"]').click();
    const atpStage = await page.getByTestId("hud-stage").textContent();
    const atpCallout = await page.locator("[data-svg-focus-callout]").textContent();

    await page.getByTestId("spotlight-toggle-btn").click();
    const dimSpotOn = await page.locator("#main-biosynth-svg .spotlight-dim").count();
    await page.getByTestId("spotlight-toggle-btn").click();
    const dimSpotOff = await page.locator("#main-biosynth-svg .spotlight-dim").count();

    record("F-06", mrnaStage === "Initiation" && trnaStage === "Docking" && ribStage === "PeptideBond" && atpStage === "Translocation" && liveHotspotSwitchOk && mrnaBorder.includes("37, 99, 235"), `${mrnaStage}/${trnaStage}/${ribStage}/${atpStage}`);
    record("F-07", Boolean(atpCallout?.includes("ATP")) && atpStage === "Translocation", `callout=${atpCallout}`);
    record("F-13", dimSpotOn === 3 && dimSpotOff === 0, `spotlight=${dimSpotOn}->${dimSpotOff}`);

    // Real SVG & JSON exports at 1.46s, 4.00s, and 7.40s (F-11, F-12, Q-07, F-14)
    async function captureExportPair(targetPage, exp) {
      const [svgDl] = await Promise.all([targetPage.waitForEvent("download"), targetPage.getByTestId("export-svg-btn").click()]);
      const svgContent = fs.readFileSync(await svgDl.path(), "utf-8");
      const [specDl] = await Promise.all([targetPage.waitForEvent("download"), targetPage.getByTestId("export-spec-btn").click()]);
      const specJson = JSON.parse(fs.readFileSync(await specDl.path(), "utf-8"));
      const ast = await targetPage.evaluate((raw) => {
        const doc = new DOMParser().parseFromString(raw, "image/svg+xml");
        const svg = doc.documentElement;
        return {
          parseError: Boolean(doc.querySelector("parsererror")),
          tagName: svg.tagName,
          viewBox: svg.getAttribute("viewBox"),
          dataTimeSec: svg.getAttribute("data-time-sec"),
          dataStage: svg.getAttribute("data-stage"),
          dataAminoAcids: Number(svg.getAttribute("data-amino-acids")),
          hasErf1: Boolean(svg.querySelector('[data-erf1-active="true"]')),
        };
      }, svgContent);
      const ok =
        !ast.parseError &&
        ast.tagName === "svg" &&
        ast.viewBox === "0 0 960 540" &&
        Buffer.byteLength(svgContent, "utf-8") > 8000 &&
        svgDl.suggestedFilename() === `biosynth-frame-${exp.timeStr}s.svg` &&
        specDl.suggestedFilename() === `biosynth-spec-${exp.timeStr}s.json` &&
        ast.dataTimeSec === exp.timeStr &&
        ast.dataStage === exp.stage &&
        ast.dataAminoAcids === exp.aaCount &&
        Math.abs(specJson.timeSec - Number(exp.timeStr)) < 0.001 &&
        specJson.stage === exp.stage;
      return { ok, ast, specJson };
    }

    // 1.46s & 6.59s boundary checks via wrapPage
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.4");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(60);
    await wrapPage.getByTestId("play-pause-btn").click();
    const exp146 = await captureExportPair(wrapPage, { timeStr: "1.46", stage: "Initiation", aaCount: 1 });

    // #1238 Pre-termination 6.59s boundary check: active pill must be nearest pill to x=480 (CAG) and match HUD + JSON
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "6.5");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(90);
    await wrapPage.getByTestId("play-pause-btn").click();
    const preTerm659 = await wrapPage.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      const sr = svg.getBoundingClientRect();
      const pills = Array.from(svg.querySelectorAll("[data-codon-pill]")).map((el) => {
        const r = el.getBoundingClientRect();
        const xCenter = ((r.left + r.right) / 2 - sr.left) * (960 / sr.width);
        return {
          code: el.getAttribute("data-codon-pill"),
          active: el.getAttribute("data-active-codon") === "true",
          dist480: Math.abs(xCenter - 480),
        };
      });
      const active = pills.find((p) => p.active);
      const nearest = [...pills].sort((a, b) => a.dist480 - b.dist480)[0];
      const hud = document.querySelector('[data-testid="hud-codon"]')?.textContent || "";
      return {
        timeSec: svg.getAttribute("data-time-sec"),
        stage: svg.getAttribute("data-stage"),
        activeCode: active?.code,
        nearestCode: nearest?.code,
        hudMatches: Boolean(active && hud.includes(active.code)),
      };
    });
    const [specDl659] = await Promise.all([wrapPage.waitForEvent("download"), wrapPage.getByTestId("export-spec-btn").click()]);
    const json659 = JSON.parse(fs.readFileSync(await specDl659.path(), "utf-8"));
    await wrapCtx.close();

    // 4.00s active PeptideBond
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "4");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const exp400 = await captureExportPair(page, { timeStr: "4.00", stage: "PeptideBond", aaCount: 4 });

    // #1236 Strict 3-way Codon Verification (SVG active capsule x-center == HUD == JSON export) at 3.20s & 5.00s
    const verifyCodonAlignment = async (targetSec, expCode) => {
      await page.evaluate((v) => {
        const el = document.getElementById("timeline-scrubber");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, targetSec);
      const hudTxt = await page.getByTestId("hud-codon").textContent();
      const svgMeta = await page.evaluate(() => {
        const active = document.querySelectorAll('#main-biosynth-svg [data-codon-pill][data-active-codon="true"]');
        if (active.length !== 1) return { count: active.length, code: null, xCenter: -1 };
        const el = active[0];
        const svg = document.getElementById("main-biosynth-svg");
        const sr = svg.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        const xCenter = ((r.left + r.right) / 2 - sr.left) * (960 / sr.width);
        return { count: 1, code: el.getAttribute("data-codon-pill"), xCenter: Number(xCenter.toFixed(1)) };
      });
      const [specDl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-spec-btn").click()]);
      const jsonObj = JSON.parse(fs.readFileSync(await specDl.path(), "utf-8"));
      return {
        ok:
          svgMeta.count === 1 &&
          svgMeta.code === expCode &&
          svgMeta.xCenter >= 460 &&
          svgMeta.xCenter <= 500 &&
          Boolean(hudTxt?.includes(expCode)) &&
          jsonObj.activeCodon?.code === expCode,
        svgMeta,
        hudTxt,
        jsonCode: jsonObj.activeCodon?.code,
      };
    };
    const codonAlign32 = await verifyCodonAlignment(3.2, "CGC");
    const codonAlign50 = await verifyCodonAlignment(5.0, "GAA");

    // #1250 & #1254 Full CTM (x, y) verification at 5.00s for BOTH P-site (UGG) and A-site (GAA) H-bond endpoints
    const hbondAlign50 = await page.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      const rootInv = svg.getScreenCTM().inverse();
      const toSvgPt = (el, lx, ly) => {
        const pt = svg.createSVGPoint();
        pt.x = lx;
        pt.y = ly;
        return pt.matrixTransform(rootInv.multiply(el.getScreenCTM()));
      };
      const checkSite = (site, codonCode) => {
        const lines = Array.from(svg.querySelectorAll(`[data-hbond-site="${site}"]`))
          .map((el) => ({
            pair: Number(el.getAttribute("data-hbond-pair")),
            x1: Number(el.getAttribute("x1")),
            y1: Number(el.getAttribute("y1")),
            x2: Number(el.getAttribute("x2")),
            y2: Number(el.getAttribute("y2")),
          }))
          .sort((a, b) => a.pair - b.pair);
        const prongs = Array.from(svg.querySelectorAll(`[data-trna-site="${site}"] [data-anticodon-prong]`))
          .map((el) => ({
            idx: Number(el.getAttribute("data-anticodon-prong")),
            pt: toSvgPt(el, 0, Number(el.getAttribute("height"))),
          }))
          .sort((a, b) => a.idx - b.idx);
        const bases = Array.from(svg.querySelectorAll(`[data-codon-pill="${codonCode}"] [data-mrna-base]`))
          .map((el) => ({
            idx: Number(el.getAttribute("data-mrna-base")),
            pt: toSvgPt(el, Number(el.getAttribute("x")) + Number(el.getAttribute("width")) / 2, Number(el.getAttribute("y"))),
          }))
          .sort((a, b) => a.idx - b.idx);
        if (lines.length !== 3 || prongs.length !== 3 || bases.length !== 3) {
          return { ok: false, maxErr: 999, counts: `${lines.length}/${prongs.length}/${bases.length}` };
        }
        let maxErr = 0;
        for (let i = 0; i < 3; i += 1) {
          const ln = lines[i];
          const pr = prongs[i].pt;
          const bs = bases[i].pt;
          const endErr = Math.max(Math.hypot(ln.x1 - pr.x, ln.y1 - pr.y), Math.hypot(ln.x2 - bs.x, ln.y2 - bs.y));
          maxErr = Math.max(maxErr, endErr);
        }
        return { ok: maxErr <= 0.6, maxErr: Number(maxErr.toFixed(2)) };
      };
      const pSite = checkSite("p", "UGG");
      const aSite = checkSite("a", "GAA");
      return {
        ok: pSite.ok && aSite.ok,
        maxErr: Number(Math.max(pSite.maxErr, aSite.maxErr).toFixed(2)),
        pMaxErr: pSite.maxErr,
        aMaxErr: aSite.maxErr,
      };
    });

    const codonAlign74 = await verifyCodonAlignment(7.4, "UGA");
    const hbondHidden74 = (await page.locator("#main-biosynth-svg [data-hbond-site]").count()) === 0;

    // 7.40s Termination + ReducedMotion ON (asserts animation: none on .hotspot-pulse!) + ATP hotspot screenshot 03
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "7.4");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const exp740 = await captureExportPair(page, { timeStr: "7.40", stage: "Termination", aaCount: 8 });

    await page.getByTestId("reduced-motion-btn").click();
    const redAttr = await page.locator("[data-reduced-motion]").first().getAttribute("data-reduced-motion");
    const playDisabled = await page.getByTestId("play-pause-btn").isDisabled();
    const pulseAnimStopped = await page.locator("#main-biosynth-svg .hotspot-pulse").first().evaluate((el) => getComputedStyle(el).animationName === "none");
    await page.getByTestId("spotlight-toggle-btn").click();
    await page.screenshot({ path: path.join(ssDir, "03_atp_reduced_motion.png"), fullPage: false });

    const preTerm659Ok =
      preTerm659.timeSec === "6.59" &&
      preTerm659.stage === "Translocation" &&
      preTerm659.activeCode === "CAG" &&
      preTerm659.nearestCode === "CAG" &&
      preTerm659.hudMatches &&
      Math.abs(json659.timeSec - 6.59) < 0.001 &&
      json659.stage === "Translocation" &&
      json659.activeCodon?.code === "CAG" &&
      json659.activeCodon?.kind === "amino_acid";

    // 6.60s Termination bookmark boundary: nearest-or-equal switches cleanly to UGA across SVG, HUD & exported JSON
    await page.locator('[data-stage-bookmark="Termination"]').click();
    const term660Dom = await page.evaluate(() => {
      const svg = document.getElementById("main-biosynth-svg");
      const active = document.querySelectorAll('#main-biosynth-svg [data-codon-pill][data-active-codon="true"]');
      const hud = document.querySelector('[data-testid="hud-codon"]')?.textContent || "";
      return {
        timeSec: svg?.getAttribute("data-time-sec"),
        stage: svg?.getAttribute("data-stage"),
        activeCount: active.length,
        activeCode: active[0]?.getAttribute("data-codon-pill"),
        hudMatches: hud.includes("UGA"),
      };
    });
    const [specDl660] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-spec-btn").click()]);
    const json660 = JSON.parse(fs.readFileSync(await specDl660.path(), "utf-8"));
    const term660Ok =
      term660Dom.timeSec === "6.60" &&
      term660Dom.stage === "Termination" &&
      term660Dom.activeCount === 1 &&
      term660Dom.activeCode === "UGA" &&
      term660Dom.hudMatches &&
      Math.abs(json660.timeSec - 6.6) < 0.001 &&
      json660.stage === "Termination" &&
      json660.activeCodon?.code === "UGA" &&
      json660.activeCodon?.kind === "stop_codon" &&
      json660.activeCodon?.releaseFactor === "eRF1";

    const codonContractOk =
      codonAlign32.ok &&
      codonAlign50.ok &&
      hbondAlign50.ok &&
      codonAlign74.ok &&
      hbondHidden74 &&
      preTerm659Ok &&
      term660Ok &&
      exp146.specJson.activeCodon.kind === "amino_acid" &&
      exp146.specJson.activeCodon.releaseFactor === null &&
      exp740.specJson.activeCodon.code === "UGA" &&
      exp740.specJson.activeCodon.kind === "stop_codon" &&
      exp740.specJson.activeCodon.aa === null &&
      exp740.specJson.activeCodon.releaseFactor === "eRF1";

    const mrnaMonotonicOk =
      exp146.specJson.kinematics.mrnaSlidePx > exp400.specJson.kinematics.mrnaSlidePx &&
      exp400.specJson.kinematics.mrnaSlidePx > exp740.specJson.kinematics.mrnaSlidePx;

    record("V-06", redAttr === "true" && pulseAnimStopped, `reducedMotion=${redAttr}, pulseStopped=${pulseAnimStopped}`);
    record("F-10", redAttr === "true" && playDisabled, `disabled=${playDisabled}`);
    record("F-11", exp146.ok && exp400.ok && exp740.ok, `1.46=${exp146.ok}, 4.00=${exp400.ok}, 7.40=${exp740.ok}`);
    record("F-12", codonContractOk, `3.20=${codonAlign32.svgMeta.code}@${codonAlign32.svgMeta.xCenter}, 5.00=${codonAlign50.svgMeta.code}@${codonAlign50.svgMeta.xCenter}(ctmMaxErr:P=${hbondAlign50.pMaxErr},A=${hbondAlign50.aMaxErr}), 6.59=${preTerm659.activeCode}/${preTerm659.nearestCode}(json=${json659.activeCodon?.code}), 6.60=${term660Dom.timeSec}:${term660Dom.stage}:UGA(${term660Ok},json=${json660.activeCodon?.code}), 7.40=${codonAlign74.svgMeta.code}@${codonAlign74.svgMeta.xCenter}->eRF1(hb=${hbondHidden74 ? "hidden" : "shown"})`);
    record("F-14", mrnaMonotonicOk, `slide=${exp146.specJson.kinematics.mrnaSlidePx}->${exp400.specJson.kinematics.mrnaSlidePx}->${exp740.specJson.kinematics.mrnaSlidePx}`);
    record("Q-07", exp146.ok && exp400.ok && exp740.ok && exp740.ast.hasErf1, `7.40_hasErf1=${exp740.ast.hasErf1}`);

    // Mobile 390x844 sticky & scroll check (V-11, Q-08)
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    mobPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    mobPage.on("pageerror", (err) => pageErrors.push(String(err)));
    await mobPage.goto(baseUrl, { waitUntil: "networkidle" });
    await mobPage.screenshot({ path: path.join(ssDir, "04_mobile_390.png"), fullPage: false });
    await mobPage.evaluate(() => window.scrollTo(0, 280));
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
    record("Q-08", deskMetrics.scrollW <= deskMetrics.innerW && mobMetrics.scrollW <= mobMetrics.innerW, `desk=${deskMetrics.scrollW}, mob=${mobMetrics.scrollW}`);
    record("Q-01", consoleErrors.length === 0 && pageErrors.length === 0, `consoleErr=${consoleErrors.length}, pageErr=${pageErrors.length}`);

    const passed = results.filter((r) => r.status === "PASS").length;
    console.log(
      JSON.stringify(
        {
          benchmark: "S-B1-04 BioSynth Helix 3D Ribosome SVG Lab",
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
      } catch {}
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
