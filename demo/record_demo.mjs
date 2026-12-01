import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = path.resolve(process.cwd());
const DEMO_DIR = path.join(ROOT, "demo");
const RAW_DIR = path.join(DEMO_DIR, "raw");
const CAPTURES_DIR = path.join(DEMO_DIR, "captures");
const AUDIT_DIR = path.join(DEMO_DIR, "audit_frames");
const TIMELINE_PATH = path.join(DEMO_DIR, "timeline.json");
const TIMESTAMPS_PATH = path.join(DEMO_DIR, "cue_timestamps.json");
const MASTER_AUDIO_PATH = path.join(DEMO_DIR, "audio", "master_mix.wav");
const OUTPUT_MP4_PATH = path.join(DEMO_DIR, "VAK-GMP_Proposed_Solution_Demo.mp4");

fs.mkdirSync(RAW_DIR, { recursive: true });
fs.mkdirSync(CAPTURES_DIR, { recursive: true });
fs.mkdirSync(AUDIT_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findCachedChromium() {
  const localAppData = process.env.LOCALAPPDATA || "";
  const msPlaywrightDir = path.join(localAppData, "ms-playwright");
  if (!fs.existsSync(msPlaywrightDir)) return undefined;

  const dirs = fs
    .readdirSync(msPlaywrightDir)
    .filter((d) => d.startsWith("chromium-"))
    .sort()
    .reverse();

  for (const dir of dirs) {
    const candidates = [
      path.join(msPlaywrightDir, dir, "chrome-win64", "chrome.exe"),
      path.join(msPlaywrightDir, dir, "chrome-win", "chrome.exe"),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function waitRemaining(cueStartMs, targetTotalMs) {
  const elapsed = Date.now() - cueStartMs;
  const remaining = targetTotalMs - elapsed;
  if (remaining > 0) {
    await sleep(remaining);
  }
}

async function main() {
  const timeline = JSON.parse(fs.readFileSync(TIMELINE_PATH, "utf-8"));
  const cues = timeline.cues;
  const cueMap = Object.fromEntries(cues.map((c) => [c.id, c]));

  // Clean old raw webm files
  for (const f of fs.readdirSync(RAW_DIR)) {
    if (f.endsWith(".webm")) {
      fs.unlinkSync(path.join(RAW_DIR, f));
    }
  }

  console.log("[1/5] Starting Next.js production server on http://127.0.0.1:3000 ...");
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  const serverProc = spawn("node", [nextBin, "start", "-p", "3000", "-H", "127.0.0.1"], {
    cwd: ROOT,
    stdio: "ignore",
  });

  let browser;
  const cueLogs = [];

  try {
    await waitForServer("http://127.0.0.1:3000");
    const executablePath = findCachedChromium();
    console.log(
      `[2/5] Launching Chromium (${executablePath ? executablePath : "Playwright default"})...`
    );

    browser = await chromium.launch({
      headless: true,
      executablePath,
      args: ["--disable-gpu-sandbox", "--autoplay-policy=no-user-gesture-required"],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
      recordVideo: {
        dir: RAW_DIR,
        size: { width: 1280, height: 720 },
      },
    });

    const pageCreatedMs = Date.now();
    const page = await context.newPage();

    await page.goto("http://127.0.0.1:3000/?studio=1", {
      waitUntil: "networkidle",
    });
    await page.waitForFunction(() => window.__studioReady === true && Boolean(window.__vakDemo));
    await page.evaluate(() => document.fonts.ready);
    await sleep(250);

    const setCue = async (cueId, highlightSelector) => {
      const cue = cueMap[cueId];
      const startMs = Date.now() - pageCreatedMs;
      cueLogs.push({
        id: cue.id,
        wavPath: cue.wavPath,
        startMs,
        durationSec: cue.durationSec,
        chapter: cue.chapter,
      });
      await page.evaluate(
        ({ chapter, subtitle, selector }) => {
          window.__studioCue?.(chapter, subtitle, selector);
        },
        {
          chapter: cue.chapter,
          subtitle: cue.subtitle,
          selector: highlightSelector,
        }
      );
      console.log(`  -> [${(startMs / 1000).toFixed(2)}s] ${cueId} (${cue.role})`);
      return { cue, wallStart: Date.now() };
    };

    const moveHighlight = async (cueId, selector) => {
      const cue = cueMap[cueId];
      await page.evaluate(
        ({ chapter, subtitle, sel }) => {
          window.__studioCue?.(chapter, subtitle, sel);
        },
        { chapter: cue.chapter, subtitle: cue.subtitle, sel: selector }
      );
    };

    const captureWorkspace = async (filename) => {
      const el = page.locator('[data-studio-workspace="true"]');
      await el.screenshot({ path: path.join(CAPTURES_DIR, filename) });
    };

    // ---------------- CUE 01: Intro Slate -> Dissolve into Live UI ----------------
    console.log("[3/5] Recording 11-cue studio choreography...");
    {
      await page.evaluate(() => window.__studioSlate?.("intro"));
      const { cue, wallStart } = await setCue("cue_01");
      await sleep(4500);
      await page.evaluate(() => window.__studioSlate?.("live"));
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 02: Reveal VAK-GMP UI ----------------
    {
      const { cue, wallStart } = await setCue("cue_02", '[data-studio-target="optical-viewport"]');
      await sleep(4200);
      await moveHighlight("cue_02", '[data-studio-target="acoustic-scope"]');
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 03: Act 1 Operator Dispensing (Scale 12.40kg, Step 02 ACTIVE) ----------------
    {
      const { cue, wallStart } = await setCue("cue_03", '[data-studio-target="optical-viewport"]');
      await page.evaluate(() => window.__vakDemo?.stageAct1Dispensing());
      await sleep(3400);
      await moveHighlight("cue_03", '[data-studio-target="ebmr-ledger"]');
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 04: Act 1 Step 02 VERIFIED + SHA-256 Seal Live Transition ----------------
    {
      const { cue, wallStart } = await setCue("cue_04", '[data-studio-target="ebmr-ledger"]');
      await sleep(300);
      await page.evaluate(() => window.__vakDemo?.sealAct1Step02());
      await sleep(2800);
      await moveHighlight("cue_04", '[data-studio-target="tool-waterfall"]');
      await sleep(2400);
      await moveHighlight("cue_04", undefined);
      await captureWorkspace("act1-verified.png");
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 05: Act 2 Mid-Sentence Hinglish Barge-In ----------------
    {
      const { cue, wallStart } = await setCue("cue_05", '[data-studio-target="acoustic-scope"]');
      await page.evaluate(() => {
        window.__vakDemo?.runScenario(2);
      });
      await sleep(450);
      await page.evaluate(() => window.__vakDemo?.triggerBargeIn());
      await sleep(3100);
      await moveHighlight("cue_05", '[data-studio-target="optical-viewport"]');
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 06: Act 2 Hard Stop & QA Hold ----------------
    {
      const { cue, wallStart } = await setCue("cue_06", '[data-studio-target="ebmr-ledger"]');
      await sleep(3600);
      await moveHighlight("cue_06", '[data-studio-target="tool-waterfall"]');
      await sleep(2000);
      await moveHighlight("cue_06", undefined);
      await captureWorkspace("act2-qa-hold.png");
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 07: Policy Gateway & SOP Rev.4 Spotlight ----------------
    {
      const { cue, wallStart } = await setCue("cue_07", '[data-studio-target="tool-waterfall"]');
      await sleep(4200);
      await moveHighlight("cue_07", '[data-studio-target="qa-drawer"]');
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 08: Act 3 QA Manager Dual-Witness Approval Click ----------------
    {
      const { cue, wallStart } = await setCue("cue_08", '[data-studio-target="authorize-swap-btn"]');
      await sleep(3100);
      await page.evaluate(() => window.__studioClick?.('[data-studio-target="authorize-swap-btn"]'));
      await sleep(180);
      await page.click('[data-studio-target="authorize-swap-btn"]');
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 09: Act 4 Spoken Read-Back Lock ----------------
    {
      const { cue, wallStart } = await setCue("cue_09", '[data-studio-target="confirm-readback-btn"]');
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 10: Confirm & Seal -> Hash Scramble -> 2.2s CAPA Brief Showcase ----------------
    {
      const { cue, wallStart } = await setCue("cue_10", '[data-studio-target="confirm-readback-btn"]');
      await sleep(550);
      await page.evaluate(() => window.__studioClick?.('[data-studio-target="confirm-readback-btn"]'));
      await sleep(160);
      await page.click('[data-studio-target="confirm-readback-btn"]');
      await sleep(900);
      await moveHighlight("cue_10", '[data-studio-target="capa-tab"]');
      await sleep(350);
      await page.evaluate(() => window.__studioClick?.('[data-studio-target="capa-tab"]'));
      await page.click('[data-studio-target="capa-tab"]');
      await sleep(250);
      await moveHighlight("cue_10", undefined);
      await captureWorkspace("act4-capa-brief.png");
      // Hold CAPA BRIEF unobstructed for a full 2.2 seconds before Outro slate
      await sleep(2200);
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    // ---------------- CUE 11: Outro Impact Card ----------------
    {
      await page.evaluate(() => window.__studioSlate?.("outro"));
      const { cue, wallStart } = await setCue("cue_11");
      await waitRemaining(wallStart, (cue.durationSec + cue.padAfterSec) * 1000);
    }

    const totalVideoMs = Date.now() - pageCreatedMs;
    const videoPath = await page.video().path();
    await page.close();
    await context.close();
    await browser.close();
    browser = null;

    fs.writeFileSync(
      TIMESTAMPS_PATH,
      JSON.stringify({ totalVideoMs, cues: cueLogs }, null, 2),
      "utf-8"
    );

    // ---------------- 4. FFmpeg Audio Mix + Video Mux ----------------
    const webmDurRaw = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        videoPath,
      ],
      { encoding: "utf-8" }
    ).trim();
    const webmDurationSec = parseFloat(webmDurRaw);
    const videoOffsetMs = Math.max(0, Math.round(totalVideoMs - webmDurationSec * 1000));
    console.log(
      `[4/5] Mixing multi-voice audio (-14 LUFS, sync offset=${videoOffsetMs}ms) and muxing 1080p MP4...`
    );

    const inputs = [];
    const filterParts = [];
    const mixLabels = [];

    cueLogs.forEach((c, idx) => {
      inputs.push("-i", c.wavPath);
      const delayMs = Math.max(0, Math.round(c.startMs - videoOffsetMs));
      filterParts.push(`[${idx}:a]adelay=${delayMs}|${delayMs}[a${idx}]`);
      mixLabels.push(`[a${idx}]`);
    });

    const totalSec = webmDurationSec.toFixed(3);
    const filterComplex =
      filterParts.join(";") +
      `;${mixLabels.join("")}amix=inputs=${cueLogs.length}:duration=longest:dropout_transition=0:normalize=0,apad=whole_dur=${totalSec},loudnorm=I=-14:TP=-1.5:LRA=11[aout]`;

    execFileSync(
      "ffmpeg",
      [
        "-y",
        ...inputs,
        "-filter_complex",
        filterComplex,
        "-map",
        "[aout]",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-c:a",
        "pcm_s16le",
        MASTER_AUDIO_PATH,
      ],
      { stdio: "inherit" }
    );

    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        videoPath,
        "-i",
        MASTER_AUDIO_PATH,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-vf",
        "scale=1920:1080:flags=lanczos",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-r",
        "30",
        "-crf",
        "18",
        "-preset",
        "medium",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-movflags",
        "+faststart",
        "-shortest",
        OUTPUT_MP4_PATH,
      ],
      { stdio: "inherit" }
    );

    // ---------------- 5. Extract 5 Verification Keyframes ----------------
    console.log("[5/5] Extracting 5 audit keyframes...");
    const tsById = Object.fromEntries(
      cueLogs.map((c) => [c.id, Math.max(0, (c.startMs - videoOffsetMs) / 1000)])
    );
    const keyframes = [
      { name: "intro.png", sec: Math.max(0.6, (tsById.cue_01 ?? 1) + 1.8) },
      { name: "act1.png", sec: (tsById.cue_04 ?? 31) + 3.5 },
      { name: "act2_qa_hold.png", sec: (tsById.cue_06 ?? 48) + 4.5 },
      { name: "act4_seal.png", sec: (tsById.cue_10 ?? 83) + 3.2 },
      { name: "outro.png", sec: (tsById.cue_11 ?? 87) + 2.5 },
    ];

    for (const kf of keyframes) {
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-ss",
          kf.sec.toFixed(2),
          "-i",
          OUTPUT_MP4_PATH,
          "-frames:v",
          "1",
          path.join(AUDIT_DIR, kf.name),
        ],
        { stdio: "ignore" }
      );
    }

    console.log(`\n[COMPLETE] Output MP4 ready: ${OUTPUT_MP4_PATH}`);
  } finally {
    if (browser) await browser.close();
    serverProc.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
