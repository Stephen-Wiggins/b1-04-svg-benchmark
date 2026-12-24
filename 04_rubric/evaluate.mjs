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
  const scoreParity = sha256(path.join(ROOT, "02_assets/music_score.json")) === sha256(path.join(SOL_DIR, "src/music_score.json"));
  const svgParity = sha256(path.join(ROOT, "02_assets/diagrams/storyboard.svg")) === sha256(path.join(SOL_DIR, "public/diagrams/storyboard.svg"));
  record("Q-10", tokParity && scoreParity && svgParity, `tok=${tokParity}, score=${scoreParity}, svg=${svgParity}`);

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
    record("V-01", deskMetrics.headerBg.includes("250, 247, 241"), `headerBg=${deskMetrics.headerBg}`);
    record("V-10", deskMetrics.scrollW <= deskMetrics.innerW, `scrollW=${deskMetrics.scrollW}/${deskMetrics.innerW}`);

    // Initial 4.0s CombPluck state (Q-02, V-02, V-03, V-04, V-05, V-08, V-09, V-12)
    const hudTime = await page.getByTestId("hud-time").textContent();
    const hudStage = await page.getByTestId("hud-stage").textContent();
    const hudNotes = await page.getByTestId("hud-notes").textContent();
    const hudWing = await page.getByTestId("hud-progress").textContent();
    const hudLayers = await page.getByTestId("hud-layers").textContent();
    const hasHotspotPulse = (await page.locator("#main-luminabox-svg .hotspot-pulse").count()) >= 1;
    const combTineCount = await page.locator("[data-comb-tine]").count();
    const dimCountInit = await page.locator("#main-luminabox-svg [data-hotspot].spotlight-dim").count();
    await page.getByTestId("spotlight-toggle-btn").click();
    const dimCountSpotlight = await page.locator("#main-luminabox-svg [data-hotspot].spotlight-dim").count();
    await page.getByTestId("spotlight-toggle-btn").click();
    const focusCalloutInit = await page.locator("[data-svg-focus-callout]").textContent();

    await page.evaluate(() => {
      document.querySelectorAll("#main-luminabox-svg text").forEach((t) => {
        t.setAttribute("data-prev-vis", t.style.visibility || "");
        t.style.visibility = "hidden";
      });
    });
    const stageBgB64 = (await page.locator("#main-luminabox-svg").screenshot()).toString("base64");
    await page.evaluate(() => {
      document.querySelectorAll("#main-luminabox-svg text").forEach((t) => {
        t.style.visibility = t.getAttribute("data-prev-vis") || "";
        t.removeAttribute("data-prev-vis");
      });
    });

    const contrastStats = await page.evaluate(async (bgB64) => {
      const parseRgb = (str) => (str.match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number);
      const lum = ([r, g, b]) => {
        const s = [r, g, b].map((c) => {
          const v = c / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
      };
      const ratioRgb = (rgb1, rgb2) => {
        const l1 = lum(rgb1);
        const l2 = lum(rgb2);
        return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
      };
      const ratio = (fg, bg) => ratioRgb(parseRgb(fg), parseRgb(bg));
      const compositeBg = (fgRgba, baseRgb) => {
        const nums = fgRgba.match(/[\d.]+/g)?.map(Number) || [0, 0, 0, 1];
        const a = nums.length >= 4 ? nums[3] : 1;
        return [
          Math.round(nums[0] * a + baseRgb[0] * (1 - a)),
          Math.round(nums[1] * a + baseRgb[1] * (1 - a)),
          Math.round(nums[2] * a + baseRgb[2] * (1 - a)),
        ];
      };

      const img = new Image();
      img.src = `data:image/png;base64,${bgB64}`;
      await new Promise((res, rej) => {
        img.onload = res;
        img.onerror = rej;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);

      const svgEl = document.getElementById("main-luminabox-svg");
      const svgRect = svgEl.getBoundingClientRect();
      const scaleX = img.width / svgRect.width;
      const scaleY = img.height / svgRect.height;
      const worstContrastForText = (el) => {
        if (!el) return 0;
        const r = el.getBoundingClientRect();
        const fgRgb = parseRgb(getComputedStyle(el).fill || "rgb(243,236,224)");
        const x0 = Math.max(0, Math.floor((r.left - svgRect.left) * scaleX));
        const y0 = Math.max(0, Math.floor((r.top - svgRect.top) * scaleY));
        const w = Math.max(1, Math.min(img.width - x0, Math.ceil(r.width * scaleX)));
        const h = Math.max(1, Math.min(img.height - y0, Math.ceil(r.height * scaleY)));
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
      const inspBg = inspCard ? compositeBg(getComputedStyle(inspCard).backgroundColor, [250, 247, 241]) : [250, 247, 241];
      const inspRoleContrast = inspP ? ratio(getComputedStyle(inspP).color, `rgb(${inspBg.join(",")})`) : 0;
      const stageStory = document.querySelector('#main-luminabox-svg [data-svg-story-caption]');
      const stageCallout = document.querySelector('#main-luminabox-svg [data-svg-focus-callout]');
      const stageTextContrast = Math.min(worstContrastForText(stageStory), worstContrastForText(stageCallout));
      return {
        hdrContrast: ratio(hdr.color, hdr.backgroundColor),
        bodyContrast: ratio(body.color, body.backgroundColor),
        inspRoleContrast,
        stageTextContrast,
      };
    }, stageBgB64);

    const inspBorderInit = await page.locator('[data-testid="hotspot-inspector"] > div[style*="border-left"]').evaluate((el) => getComputedStyle(el).borderLeftColor);
    const hasMiniSvg = (await page.getByTestId("inspector-mini-svg").count()) === 1;
    const liveChipsInit = await page.locator('[data-testid="inspector-live-metrics"] > div').count();

    const noSvgOverlap = await page.evaluate(() => {
      const svg = document.getElementById("main-luminabox-svg");
      if (!svg) return false;
      const texts = Array.from(svg.querySelectorAll("text"));
      const bay1 = texts.find((t) => (t.textContent || "").includes("1. 发条盒"))?.getBoundingClientRect();
      const bay2 = texts.find((t) => (t.textContent || "").includes("2. 48T:16T:32T"))?.getBoundingClientRect();
      const bay3 = texts.find((t) => (t.textContent || "").includes("3. 乐谱滚筒"))?.getBoundingClientRect();
      const focus = svg.querySelector("[data-svg-focus-callout]")?.getBoundingClientRect();
      const crane = svg.querySelector('[data-hotspot="crane"]')?.getBoundingClientRect();
      const hits = (a, b) => a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return Boolean(
        bay1 &&
          bay2 &&
          bay3 &&
          focus &&
          crane &&
          !hits(bay1, bay2) &&
          !hits(bay2, bay3) &&
          !hits(focus, crane) &&
          crane.top > 38,
      );
    });

    const craneSmoothStats = await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      let attrsValid = true;
      const sampleAt = (v) => {
        setter.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        const crane = document.querySelector('[data-hotspot="crane"]');
        if (!crane || !crane.hasAttribute("data-crane-wing-deg") || !crane.hasAttribute("data-crane-neck-deg")) {
          attrsValid = false;
          return { wing: NaN, neck: NaN };
        }
        const wing = Number(crane.getAttribute("data-crane-wing-deg"));
        const neck = Number(crane.getAttribute("data-crane-neck-deg"));
        if (!Number.isFinite(wing) || !Number.isFinite(neck)) attrsValid = false;
        return { wing, neck };
      };
      const boundaries = [1.4, 3.0, 5.2, 6.8];
      let maxStepDelta = 0;
      let maxVelJump = 0;
      for (const b of boundaries) {
        const sL = sampleAt(Number((b - 0.1).toFixed(1)));
        const sM = sampleAt(b);
        const sR = sampleAt(Number((b + 0.1).toFixed(1)));
        maxStepDelta = Math.max(
          maxStepDelta,
          Math.abs(sM.wing - sL.wing),
          Math.abs(sR.wing - sM.wing),
          Math.abs(sM.neck - sL.neck),
          Math.abs(sR.neck - sM.neck),
        );
        const vWingL = (sM.wing - sL.wing) / 0.1;
        const vWingR = (sR.wing - sM.wing) / 0.1;
        const vNeckL = (sM.neck - sL.neck) / 0.1;
        const vNeckR = (sR.neck - sM.neck) / 0.1;
        maxVelJump = Math.max(maxVelJump, Math.abs(vWingR - vWingL), Math.abs(vNeckR - vNeckL));
      }
      // Verify full-timeline dynamic motion span (prevents constant/zero-fallback passes)
      const allWings = [];
      const allNecks = [];
      for (let t = 0; t <= 8.0 + 1e-6; t += 0.4) {
        const s = sampleAt(Number(t.toFixed(1)));
        allWings.push(s.wing);
        allNecks.push(s.neck);
      }
      const wingSpan = Math.max(...allWings) - Math.min(...allWings);
      const neckSpan = Math.max(...allNecks) - Math.min(...allNecks);
      sampleAt(4.0);
      return { attrsValid, maxStepDelta, maxVelJump, wingSpan, neckSpan };
    });
    const is3DSceneOk = await page.evaluate(() => {
      const cab = Boolean(document.querySelector('#main-luminabox-svg [data-3d-cabinet="true"]'));
      const facets = document.querySelectorAll('#main-luminabox-svg [data-crane-face]').length;
      return { cab, facets };
    });

    record("V-02", Boolean(hudTime && hudLayers && hudWing), `${hudTime}/${hudWing}/${hudLayers}`);
    record("V-03", (await page.locator("#main-luminabox-svg").count()) === 1 && noSvgOverlap && is3DSceneOk.cab && is3DSceneOk.facets >= 18, `svgPresent=true, noLabelOverlap=${noSvgOverlap}, cab3D=${is3DSceneOk.cab}, craneFacets=${is3DSceneOk.facets}`);
    const v04Ok =
      combTineCount === 12 &&
      craneSmoothStats.attrsValid &&
      craneSmoothStats.wingSpan >= 20 &&
      craneSmoothStats.neckSpan >= 15 &&
      craneSmoothStats.maxStepDelta <= 6.5 &&
      craneSmoothStats.maxVelJump <= 85;
    record("V-04", v04Ok, `combTines=${combTineCount}, attrsValid=${craneSmoothStats.attrsValid}, span=${craneSmoothStats.wingSpan.toFixed(1)}/${craneSmoothStats.neckSpan.toFixed(1)}, maxStep=${craneSmoothStats.maxStepDelta.toFixed(2)}deg, maxVelJump=${craneSmoothStats.maxVelJump.toFixed(1)}deg/s`);
    record("V-05", hasHotspotPulse && dimCountInit === 0 && dimCountSpotlight === 3 && Boolean(focusCalloutInit?.includes("音筒钢梳")), `pulse=${hasHotspotPulse}, calmInit=${dimCountInit}, spotlightDim=${dimCountSpotlight}, callout=${focusCalloutInit}`);
    record("V-08", inspBorderInit.includes("154, 91, 37") && hasMiniSvg && liveChipsInit === 3, `border=${inspBorderInit}, miniSvg=${hasMiniSvg}, specRows=${liveChipsInit}`);
    record("V-09", (await page.locator("[data-stage-bookmark]").count()) === 5, "5 stage bookmarks present");
    record(
      "V-12",
      contrastStats.hdrContrast >= 4.5 &&
        contrastStats.bodyContrast >= 4.5 &&
        contrastStats.inspRoleContrast >= 4.5 &&
        contrastStats.stageTextContrast >= 4.5,
      `hdr=${contrastStats.hdrContrast}:1, body=${contrastStats.bodyContrast}:1, insp=${contrastStats.inspRoleContrast}:1, stage=${contrastStats.stageTextContrast}:1`,
    );
    record("Q-02", hudStage === "CombPluck" && hudNotes === "7 / 16" && hudLayers === "0 / 3", `${hudStage}/${hudNotes}/${hudLayers}`);
    await page.screenshot({ path: path.join(ssDir, "01_svg_stage_4s.png"), fullPage: false });

    // Deterministic Clock: F-01 exact wrap (7.99 + 0.04 -> 0.03), F-02 reset, F-03 2x speed, plus live-play switch check (#1157)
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

    const wrapCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await wrapCtx.addInitScript(() => {
      const chimes = [];
      const oscTracker = { activeOscCount: 0, stopCalls: 0 };
      window.__audioChimes = chimes;
      window.__oscTracker = oscTracker;
      const OrigAC = window.AudioContext || window.webkitAudioContext;
      if (!OrigAC) return;
      window.AudioContext = class extends OrigAC {
        createOscillator() {
          const osc = super.createOscillator();
          const origStart = osc.start.bind(osc);
          const origStop = osc.stop.bind(osc);
          let isLive = false;
          osc.start = (when) => {
            if (!isLive) {
              isLive = true;
              oscTracker.activeOscCount += 1;
            }
            return origStart(when);
          };
          osc.stop = (when) => {
            if (isLive) {
              isLive = false;
              oscTracker.activeOscCount = Math.max(0, oscTracker.activeOscCount - 1);
              oscTracker.stopCalls += 1;
            }
            return origStop(when);
          };
          const origSet = osc.frequency.setValueAtTime.bind(osc.frequency);
          osc.frequency.setValueAtTime = (val, t) => {
            const svg = document.getElementById("main-luminabox-svg");
            if (osc.type === "sine") {
              const entry = {
                freqHz: Number(val.toFixed(2)),
                svgTimeSec: svg ? Number(svg.getAttribute("data-time-sec")) : null,
                domCommittedSec: null,
              };
              chimes.push(entry);
              setTimeout(() => {
                const s = document.getElementById("main-luminabox-svg");
                entry.domCommittedSec = s ? Number(s.getAttribute("data-time-sec")) : null;
              }, 0);
            }
            return origSet(val, t);
          };
          return osc;
        }
      };
    });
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
    const beforeWrapSvgSec = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(40);
    const afterWrapSvgSec = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(170);
    const timeWrapTxt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(8400);
    const timeLap1Txt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(8300);
    const timeLap2Txt = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.getByTestId("play-pause-btn").click();
    const timeAtPause = await wrapPage.getByTestId("hud-time").textContent();
    await wrapPage.clock.runFor(500);
    const timeAfterPauseWait = await wrapPage.getByTestId("hud-time").textContent();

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
    const exactWrapOk = Math.abs(Number(beforeWrapSvgSec) - 7.99) < 0.001 && Math.abs(Number(afterWrapSvgSec) - 0.03) < 0.001;
    const wrapOk = exactWrapOk && Math.abs(parseFloat((timeWrapTxt || "0").split("s")[0]) - 0.2) <= 0.15;
    const multiLapOk = Math.abs(parseFloat((timeLap1Txt || "0").split("s")[0]) - 0.6) <= 0.25 && Math.abs(parseFloat((timeLap2Txt || "0").split("s")[0]) - 0.9) <= 0.25;
    const speed2LapOk = Math.abs(parseFloat((time2xWrapTxt || "0").split("s")[0]) - 0.5) <= 0.15 && Math.abs(parseFloat((time2xMultiLapTxt || "0").split("s")[0]) - 1.5) <= 0.35;
    const pauseHoldOk = timeAtPause === timeAfterPauseWait;

    // #1220 Option C: Browser tab switch (visibilitychange) auto-pause + audio stop, then auto-resume on return
    await wrapPage.locator('[data-speed-btn="1"]').click();
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "3.1");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(100); // crosses 3.15s note -> live audio + playing at ~3.19s
    const visPreSec = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    const visOscBefore = await wrapPage.evaluate(() => window.__oscTracker.activeOscCount);
    await wrapPage.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const visPausedState = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-playing");
    const visOscAfterHide = await wrapPage.evaluate(() => window.__oscTracker.activeOscCount);
    await wrapPage.clock.runFor(500);
    const visHeldSec = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    await wrapPage.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
    const visResumedState = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-playing");
    await wrapPage.clock.runFor(400);
    const visAfterReturnSec = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    await wrapPage.getByTestId("play-pause-btn").click();
    const tabVisibilityOk =
      visOscBefore > 0 &&
      visPausedState === "false" &&
      visOscAfterHide === 0 &&
      Math.abs(visHeldSec - visPreSec) < 0.001 &&
      visResumedState === "true" &&
      Math.abs(visAfterReturnSec - (visHeldSec + 0.4)) <= 0.1;

    record("F-01", Math.abs(t1 - 4.6) <= 0.15 && wrapOk && multiLapOk && pauseHoldOk && tabVisibilityOk, `1x600ms=${time1x}, before=${beforeWrapSvgSec}->after=${afterWrapSvgSec}(exact=${exactWrapOk}), laps=${timeLap1Txt}->${timeLap2Txt}, pause=${timeAtPause}->${timeAfterPauseWait}, tabAutoPauseResume=${tabVisibilityOk}(osc=${visOscBefore}->${visOscAfterHide},${visPreSec}->hide=${visHeldSec}->ret=${visAfterReturnSec})`);
    record("F-02", timeAfterReset === "0.0s / 8.0s", `afterReset=${timeAfterReset}`);
    record("F-03", speed2Active && Math.abs(t2 - 1.2) <= 0.15 && speed2LapOk, `2x600ms=${time2x}, 2xWrap=${time2xWrapTxt}, 2xMulti=${time2xMultiLapTxt}`);

    // #1220 Option A In-Page Switching Check:
    // Clicking stage bookmark or hotspot during playback stops old playback & pauses cleanly at target stage start,
    // holds at target time, and clicking Play resumes smoothly from that target point!
    await wrapPage.locator('[data-speed-btn="1"]').click();
    // Fine 16ms boundary C1 angular-velocity continuity probe right across all 4 stage boundaries (#1223)
    let microC1Ok = true;
    let maxMicroVelJump = 0;
    for (const b of [1.4, 3.0, 5.2, 6.8]) {
      await wrapPage.evaluate((startSec) => {
        const el = document.getElementById("timeline-scrubber");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, String(startSec));
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }, Number((b - 0.1).toFixed(1)));
      await wrapPage.getByTestId("play-pause-btn").click();
      await wrapPage.clock.runFor(84); // lands right before boundary (b - 0.016s)
      const readSample = () =>
        wrapPage.evaluate(() => {
          const svg = document.getElementById("main-luminabox-svg");
          const crane = document.querySelector('[data-hotspot="crane"]');
          return {
            t: Number(svg?.getAttribute("data-time-sec")),
            wing: Number(crane?.getAttribute("data-crane-wing-deg")),
            neck: Number(crane?.getAttribute("data-crane-neck-deg")),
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
        const vJumpW = Math.abs((pR.wing - pM.wing) / dt2 - (pM.wing - pL.wing) / dt1);
        const vJumpN = Math.abs((pR.neck - pM.neck) / dt2 - (pM.neck - pL.neck) / dt1);
        maxMicroVelJump = Math.max(maxMicroVelJump, vJumpW, vJumpN);
        if (Math.abs(pM.wing - pL.wing) > 2.5 || Math.abs(pR.wing - pM.wing) > 2.5 || vJumpW > 30 || vJumpN > 20) {
          microC1Ok = false;
        }
      }
    }

    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.2");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click(); // playing = true
    await wrapPage.clock.runFor(100);
    const stagePreSec = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    await wrapPage.locator('[data-stage-bookmark="HarmonicBloom"]').click();
    const stageAt0 = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    const stageBtnAfterBookmark = await wrapPage.getByTestId("play-pause-btn").textContent();
    await wrapPage.clock.runFor(500);
    const stageAtPaused500 = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));

    // #1223 Combined Option A + C check: if paused by Option A jump, hiding & returning tab MUST stay paused at 5.20s!
    await wrapPage.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      delete document.hidden;
    });
    await wrapPage.clock.runFor(400);
    const playingAfterPausedTabReturn = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-playing");
    const secAfterPausedTabReturn = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));

    await wrapPage.getByTestId("play-pause-btn").click(); // manual resume from HarmonicBloom 5.20s
    await wrapPage.clock.runFor(500);
    const stageAt500 = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));

    // Still playing! Now click hotspot gears (1.4s) -> stops old playback & pauses at 1.40s, then Play resumes -> 1.90s
    const hsPreSec = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    await wrapPage.locator('[data-hotspot-btn="gears"]').click();
    const hsAt0 = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    const hsBtnAfter = await wrapPage.getByTestId("play-pause-btn").textContent();
    await wrapPage.clock.runFor(500);
    const hsAtPaused500 = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    await wrapPage.getByTestId("play-pause-btn").click(); // manual resume from gears 1.40s
    await wrapPage.clock.runFor(500);
    const hsAt500 = Number(await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec"));
    await wrapPage.getByTestId("play-pause-btn").click(); // pause

    // #1178 + #1220 Audio-Visual Beat Crossing Sync Audit (Option A):
    // Case 1: Playing at 1.2s -> click HarmonicBloom (5.20s): immediately stops & pauses (0 chimes while paused),
    //         then Play +300ms to 5.50s fires 5.30s C6 (1046.5Hz) ONCE.
    // Case 2: Playing at 7.52s (active oscillators) -> click WindUp (0.00s): immediately stops active oscillators (0), pauses at 0.00s,
    //         then Play 1350ms to 1.35s fires ZERO stale chimes.
    await wrapPage.evaluate(() => {
      window.__audioChimes.length = 0;
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.2");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(80);
    await wrapPage.evaluate(() => { window.__audioChimes.length = 0; });
    await wrapPage.locator('[data-stage-bookmark="HarmonicBloom"]').click();
    const chimesImmediateAt520 = await wrapPage.evaluate(() => window.__audioChimes.length);
    await wrapPage.clock.runFor(200); // stays paused cleanly at 5.20s
    await wrapPage.getByTestId("play-pause-btn").click(); // resume from 5.20s
    await wrapPage.clock.runFor(300);
    const chimesBloom = await wrapPage.evaluate(() => [...window.__audioChimes]);
    const bloomSyncOk =
      chimesImmediateAt520 === 0 &&
      chimesBloom.length === 1 &&
      Math.abs(chimesBloom[0].freqHz - 1046.5) < 0.1 &&
      chimesBloom[0].domCommittedSec >= 5.3 &&
      chimesBloom[0].domCommittedSec <= 5.36;

    // Case 2: 7.52s -> WindUp (0.00s) -> stays paused with 0 active oscillators -> Play 1.35s (zero stale chimes)
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "7.3");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.runFor(220); // crosses 7.45s C6 so active oscillators are live
    const activeOscBeforeJump = await wrapPage.evaluate(() => window.__oscTracker.activeOscCount);
    await wrapPage.evaluate(() => { window.__audioChimes.length = 0; });
    await wrapPage.locator('[data-stage-bookmark="WindUp"]').click();
    const activeOscAfterZeroJump = await wrapPage.evaluate(() => window.__oscTracker.activeOscCount);
    await wrapPage.getByTestId("play-pause-btn").click(); // resume from 0.00s
    await wrapPage.clock.runFor(1350);
    const chimesAfterZeroJump = await wrapPage.evaluate(() => [...window.__audioChimes]);
    const zeroJumpClean = activeOscBeforeJump > 0 && activeOscAfterZeroJump === 0 && chimesAfterZeroJump.length === 0;
    await wrapPage.getByTestId("play-pause-btn").click();

    // Case 3: Mute -> Unmute must trigger ZERO extra chimes (no replay of latestNote on unmute)
    await wrapPage.evaluate(() => { window.__audioChimes.length = 0; });
    await wrapPage.getByTestId("audio-toggle-btn").click(); // mute
    await wrapPage.getByTestId("audio-toggle-btn").click(); // unmute
    const chimesOnUnmute = await wrapPage.evaluate(() => window.__audioChimes.length);
    console.log("AUDIO_SYNC_1178:", JSON.stringify({
      chimesImmediateAt520,
      chimesBloom,
      activeOscBeforeJump,
      activeOscAfterZeroJump,
      chimesAfterZeroJump,
      chimesOnUnmute,
      bloomSyncOk,
      zeroJumpClean,
    }));

    // Stage interval boundaries + inverse gear ratio check (F-05, F-14, Q-03, Q-04)
    const boundaryCases = [
      [1.3, "WindUp"],
      [1.4, "GearCascade"],
      [2.9, "GearCascade"],
      [3.0, "CombPluck"],
      [5.1, "CombPluck"],
      [5.2, "HarmonicBloom"],
      [6.7, "HarmonicBloom"],
      [6.8, "Cadence"],
      [8.0, "Cadence"],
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

    await page.locator('[data-stage-bookmark="WindUp"]').click();
    const windStage = await page.getByTestId("hud-stage").textContent();
    const windNotes = await page.getByTestId("hud-notes").textContent();
    const plaqueWindText = await page.getByTestId("score-roll-plaque").textContent();
    const g48Wind = await page.locator('[data-gear="48T"]').getAttribute("transform");

    await page.locator('[data-stage-bookmark="Cadence"]').click();
    const cadStage = await page.getByTestId("hud-stage").textContent();
    const cadNotes = await page.getByTestId("hud-notes").textContent();
    const g48Cad = await page.locator('[data-gear="48T"]').getAttribute("transform");
    const g16Cad = await page.locator('[data-gear="16T"]').getAttribute("transform");
    const g32Cad = await page.locator('[data-gear="32T"]').getAttribute("transform");

    const parseDeg = (tr) => Number((tr || "").match(/rotate\((-?[0-9.]+)/)?.[1] || 0);
    const a48W = parseDeg(g48Wind);
    const a48C = parseDeg(g48Cad);
    const a16C = parseDeg(g16Cad);
    const a32C = parseDeg(g32Cad);
    const gearRatioOk =
      a48C > a48W &&
      Math.abs(a16C - (-a48C * 3 + 11.25)) < 0.05 &&
      Math.abs(a32C - a48C * 1.5) < 0.05;

    const liveBookmarkOk =
      Math.abs(stagePreSec - 1.3) < 0.15 &&
      Math.abs(stageAt0 - 5.2) <= 0.05 &&
      Math.abs(stageAtPaused500 - 5.2) <= 0.01 &&
      playingAfterPausedTabReturn === "false" &&
      Math.abs(secAfterPausedTabReturn - 5.2) <= 0.01 &&
      stageBtnAfterBookmark === "播放动画" &&
      Math.abs(stageAt500 - 5.7) <= 0.15;

    const liveHotspotOk =
      Math.abs(hsPreSec - 5.7) <= 0.15 &&
      Math.abs(hsAt0 - 1.4) <= 0.05 &&
      Math.abs(hsAtPaused500 - 1.4) <= 0.01 &&
      hsBtnAfter === "播放动画" &&
      Math.abs(hsAt500 - 1.9) <= 0.15;

    record("F-05", windStage === "WindUp" && cadStage === "Cadence" && boundariesOk && liveBookmarkOk && microC1Ok, `${windStage}->${cadStage}, boundariesOk=${boundariesOk}, liveSwitch=${stagePreSec}->${stageAt0}->${stageAt500}(play=${liveBookmarkOk}), microC1=${microC1Ok}(${maxMicroVelJump.toFixed(1)}deg/s)`);
    record("Q-03", windStage === "WindUp" && windNotes === "0 / 16", `${windStage}/${windNotes}`);
    record("Q-04", cadStage === "Cadence" && cadNotes === "14 / 16", `${cadStage}/${cadNotes}`);
    record("F-14", gearRatioOk, `48T:${a48W.toFixed(1)}->${a48C.toFixed(1)}, 16T:${a16C.toFixed(1)}, 32T:${a32C.toFixed(1)}`);

    // Switch to HarmonicBloom (6.0s) via crane hotspot click for screenshot 02
    await page.locator('#main-luminabox-svg [data-hotspot="crane"]').click();
    await page.screenshot({ path: path.join(ssDir, "02_harmonic_bloom.png"), fullPage: false });

    // Max 8.0s + live comb pluck check at 3.15s (F-04, F-13, Q-05)
    await page.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "8");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const maxNotes = await page.getByTestId("hud-notes").textContent();
    const maxTimeAttr = await page.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    const plaqueEndText = await page.getByTestId("score-roll-plaque").textContent();
    await page.locator('[data-hotspot-btn="musicbox"]').click(); // jumps to 4.0s
    await page.locator('#main-luminabox-svg [data-hotspot="escapement"]').click();
    const escStage = await page.getByTestId("hud-stage").textContent();
    const escBorder = await page.locator('[data-testid="hotspot-inspector"] > div[style*="border-left"]').evaluate((el) => getComputedStyle(el).borderLeftColor);
    await page.locator('#main-luminabox-svg [data-hotspot="gears"]').click();
    const gearsStage = await page.getByTestId("hud-stage").textContent();
    await page.locator('#main-luminabox-svg [data-hotspot="crane"]').click();
    const craneStage = await page.getByTestId("hud-stage").textContent();
    await page.locator('[data-hotspot-btn="musicbox"]').click();
    const mbStage = await page.getByTestId("hud-stage").textContent();
    const calloutMb = await page.locator("[data-svg-focus-callout]").textContent();

    // Check 3.15s active comb tine (#4 A5) physical deflection
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "3.1");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(50);
    await wrapPage.getByTestId("play-pause-btn").click();
    const tineDeflectingAt315 = await wrapPage.locator('[data-comb-tine="4"][data-active-tine="true"]').evaluate((el) => {
      const d = el.getAttribute("d") || "";
      return !d.endsWith(".00 417.4") && d.includes("Q ");
    });

    // Check exact 1.54 -> 1.55s & 7.44 -> 7.45s plaque boundary transitions + final-note removal of "下一拍"
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.5");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(40);
    const p154 = await wrapPage.getByTestId("score-roll-plaque").textContent();
    const t154 = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(16);
    const p155 = await wrapPage.getByTestId("score-roll-plaque").textContent();
    const t155 = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    await wrapPage.getByTestId("play-pause-btn").click();

    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "7.4");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(40);
    const p744 = await wrapPage.getByTestId("score-roll-plaque").textContent();
    const t744 = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    await wrapPage.clock.fastForward(16);
    const p745 = await wrapPage.getByTestId("score-roll-plaque").textContent();
    const t745 = await wrapPage.locator("#main-luminabox-svg").getAttribute("data-time-sec");
    await wrapPage.getByTestId("play-pause-btn").click();

    const plaqueExactStepOk = Boolean(
      p154?.includes("待奏") &&
        p154?.includes("首拍") &&
        p155?.includes("♪ C5") &&
        p155?.includes("下一拍") &&
        p744?.includes("♪ E6") &&
        p744?.includes("下一拍") &&
        p745?.includes("♪ C6") &&
        p745?.includes("曲终") &&
        !p745?.includes("下一拍"),
    );

    record("F-04", maxTimeAttr === "8.00", `maxTime=${maxTimeAttr}`);
    const plaqueBoundsOk = Boolean(plaqueWindText?.includes("待奏") && plaqueWindText?.includes("首拍") && plaqueEndText?.includes("曲终") && !plaqueEndText?.includes("下一拍"));
    record("F-13", windNotes === "0 / 16" && maxNotes === "16 / 16" && tineDeflectingAt315 && plaqueBoundsOk && plaqueExactStepOk, `wind=${windNotes}, max=${maxNotes}, tine4BentAt3.15=${tineDeflectingAt315}, plaqueExactStepOk=${plaqueExactStepOk}(${t154}->${t155},${t744}->${t745})`);
    record("Q-05", maxNotes === "16 / 16" && maxTimeAttr === "8.00", `notes=${maxNotes}, time=${maxTimeAttr}`);
    record("F-06", escStage === "WindUp" && gearsStage === "GearCascade" && mbStage === "CombPluck" && craneStage === "HarmonicBloom" && liveHotspotOk && escBorder.includes("168, 68, 31"), `esc=${escStage}, gears=${gearsStage}, mb=${mbStage}, crane=${craneStage}, liveHotspot=${hsPreSec}->${hsAt0}->${hsAt500}`);
    record("F-07", Boolean(calloutMb?.includes("音筒钢梳")) && (await page.getByTestId("hotspot-stage-sync-btn").count()) === 1, `callout=${calloutMb}`);

    // Layer toggles (F-08, F-09, F-10, V-07, Q-06): Overlays start clean OFF (0/3), toggle ON (3/3), toggle OFF (0/3)
    const layersInitZero = (await page.getByTestId("hud-layers").textContent()) === "0 / 3";
    await page.locator('[data-layer-toggle="acoustic"]').click();
    const acOn = (await page.locator('[data-svg-layer="acoustic"]').count()) === 1;
    await page.locator('[data-layer-toggle="torque"]').click();
    const tqOn = (await page.locator('[data-svg-layer="torque"]').count()) === 1;
    await page.locator('[data-layer-toggle="ruler"]').click();
    const ruOn = (await page.locator('[data-svg-layer="ruler"]').count()) === 1;
    const layersAllThree = await page.getByTestId("hud-layers").textContent();
    await page.locator('[data-layer-toggle="acoustic"]').click();
    await page.locator('[data-layer-toggle="torque"]').click();
    await page.locator('[data-layer-toggle="ruler"]').click();
    const acOff = (await page.locator('[data-svg-layer="acoustic"]').count()) === 0;
    const tqOff = (await page.locator('[data-svg-layer="torque"]').count()) === 0;
    const ruOff = (await page.locator('[data-svg-layer="ruler"]').count()) === 0;
    const layersBackZero = await page.getByTestId("hud-layers").textContent();
    record("F-08", acOn && acOff, `acousticOn=${acOn}, off=${acOff}`);
    record("F-09", tqOn && tqOff, `torqueOn=${tqOn}, off=${tqOff}`);
    record("F-10", ruOn && ruOff, `rulerOn=${ruOn}, off=${ruOff}`);
    record("V-07", acOn && tqOn && ruOn && acOff && tqOff && ruOff, "All 3 SVG <g> layers toggle cleanly");
    record("Q-06", layersInitZero && layersAllThree === "3 / 3" && layersBackZero === "0 / 3", `layers=${layersInitZero}->${layersAllThree}->${layersBackZero}`);

    // Real SVG XML & JSON exports across 1.36s, 3.15s, 8.00s (F-11, Q-07, V-06, F-12)
    async function captureAndVerifyExportPair(targetPage, exp) {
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
          dataReducedMotion: svg.getAttribute("data-reduced-motion"),
          hasAcoustic: Boolean(svg.querySelector('[data-svg-layer="acoustic"]')),
          hasTorque: Boolean(svg.querySelector('[data-svg-layer="torque"]')),
          hasRuler: Boolean(svg.querySelector('[data-svg-layer="ruler"]')),
          activeTines: svg.querySelectorAll('[data-active-tine="true"]').length,
        };
      }, svgContent);
      const ok =
        !ast.parseError &&
        ast.tagName === "svg" &&
        ast.viewBox === "0 0 960 540" &&
        Buffer.byteLength(svgContent, "utf-8") > 8000 &&
        svgDl.suggestedFilename() === `luminabox-frame-${exp.timeStr}s.svg` &&
        specDl.suggestedFilename() === `luminabox-spec-${exp.timeStr}s.json` &&
        ast.dataTimeSec === exp.timeStr &&
        ast.dataStage === exp.stage &&
        ast.dataReducedMotion === String(exp.reducedMotion) &&
        ast.hasAcoustic === exp.layers.acoustic &&
        ast.hasTorque === exp.layers.torque &&
        ast.hasRuler === exp.layers.ruler &&
        Math.abs(specJson.timeSec - Number(exp.timeStr)) < 0.001 &&
        specJson.stage === exp.stage &&
        specJson.playedNotesCount === exp.notesCount &&
        specJson.reducedMotion === exp.reducedMotion;
      return { ok, svgFile: svgDl.suggestedFilename(), ast, specJson };
    }

    // 1) Boundary 1.36s WindUp
    await wrapPage.evaluate(() => {
      const el = document.getElementById("timeline-scrubber");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(el, "1.3");
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await wrapPage.getByTestId("play-pause-btn").click();
    await wrapPage.clock.fastForward(60);
    await wrapPage.getByTestId("play-pause-btn").click();
    const exp136 = await captureAndVerifyExportPair(wrapPage, {
      timeStr: "1.36",
      stage: "WindUp",
      notesCount: 0,
      layers: { acoustic: false, torque: false, ruler: false },
      reducedMotion: false,
    });

    // 2) Active comb pluck 3.15s CombPluck
    const exp315 = await (async () => {
      await wrapPage.evaluate(() => {
        const el = document.getElementById("timeline-scrubber");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, "3.1");
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await wrapPage.getByTestId("play-pause-btn").click();
      await wrapPage.clock.fastForward(50);
      await wrapPage.getByTestId("play-pause-btn").click();
      return captureAndVerifyExportPair(wrapPage, {
        timeStr: "3.15",
        stage: "CombPluck",
        notesCount: 5,
        layers: { acoustic: false, torque: false, ruler: false },
        reducedMotion: false,
      });
    })();
    await wrapCtx.close();

    // 3) 8.00s + Reduced Motion + torque/ruler ON + Lock Frame + focus crane for screenshot 03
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
    const audioDefaultOn = (await page.getByTestId("audio-toggle-btn").textContent())?.includes("开启");
    record("V-06", redAttr === "true", `data-reduced-motion=${redAttr}`);
    record(
      "F-12",
      redAttr === "true" && playDisabled && Boolean(audioDefaultOn) && bloomSyncOk && zeroJumpClean && chimesOnUnmute === 0,
      `disabled=${playDisabled}, audioDefaultOn=${audioDefaultOn}, bloomSyncOk=${bloomSyncOk}, zeroJumpClean=${zeroJumpClean}, chimesOnUnmute=${chimesOnUnmute}`,
    );

    await page.locator('[data-layer-toggle="torque"]').click();
    await page.locator('[data-layer-toggle="ruler"]').click();
    const exp800 = await captureAndVerifyExportPair(page, {
      timeStr: "8.00",
      stage: "Cadence",
      notesCount: 16,
      layers: { acoustic: false, torque: true, ruler: true },
      reducedMotion: true,
    });
    await page.locator('[data-layer-toggle="torque"]').click();
    await page.locator('[data-layer-toggle="ruler"]').click();
    await page.getByTestId("hotspot-stage-sync-btn").click();
    await page.locator('[data-hotspot-btn="crane"]').click();
    await page.screenshot({ path: path.join(ssDir, "03_crane_locked_8s.png"), fullPage: false });

    record("F-11", exp136.ok && exp315.ok && exp800.ok, `1.36=${exp136.ok}, 3.15=${exp315.ok}, 8.00=${exp800.ok}`);
    record("Q-07", exp136.ok && exp315.ok && exp800.ok && exp315.ast.activeTines >= 1, `1.36=${exp136.ast.dataStage}, 3.15_tines=${exp315.ast.activeTines}, 8.00_acoustic=${exp800.ast.hasAcoustic}`);

    // Mobile 390x844 sticky & scroll-back 5-button check
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mobPage = await mobCtx.newPage();
    mobPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    mobPage.on("pageerror", (err) => pageErrors.push(String(err)));
    await mobPage.goto(baseUrl, { waitUntil: "networkidle" });
    await mobPage.screenshot({ path: path.join(ssDir, "04_mobile_390.png"), fullPage: false });
    await mobPage.evaluate(() => window.scrollTo(0, 280));
    await mobPage.locator('[data-hotspot-btn="gears"]').click();
    const mobMetrics = await mobPage.evaluate(() => {
      const svgBox = document.querySelector(".svg-stage-card")?.getBoundingClientRect();
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        stickyTop: svgBox ? Math.round(svgBox.top) : -1,
        selectedAttr: document.getElementById("main-luminabox-svg")?.getAttribute("data-selected-hotspot"),
      };
    });
    await mobPage.screenshot({ path: path.join(ssDir, "05_mobile_sticky_gears.png"), fullPage: false });
    await mobCtx.close();

    record("V-11", mobMetrics.scrollW <= mobMetrics.innerW && mobMetrics.stickyTop >= 0 && mobMetrics.stickyTop <= 30 && mobMetrics.selectedAttr === "gears", `mobScrollW=${mobMetrics.scrollW}/${mobMetrics.innerW}, stickyTop=${mobMetrics.stickyTop}, hotspot=${mobMetrics.selectedAttr}`);
    record("Q-08", deskMetrics.scrollW <= deskMetrics.innerW && mobMetrics.scrollW <= mobMetrics.innerW, `desk=${deskMetrics.scrollW}, mob=${mobMetrics.scrollW}`);
    record("Q-01", consoleErrors.length === 0 && pageErrors.length === 0, `consoleErr=${consoleErrors.length}, pageErr=${pageErrors.length}`);

    const passed = results.filter((r) => r.status === "PASS").length;
    console.log(
      JSON.stringify(
        {
          benchmark: "S-B1-04 Lumina Box Clockwork Music-Box SVG Lab",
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
