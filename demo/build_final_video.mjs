import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire("c:/Users/rater/Downloads/Pharma/package.json");
const { chromium } = require("playwright");

const REPO = "C:/Users/rater/Downloads/Pharma";
const DEMO_DIR = path.join(REPO, "demo");
const SLIDES_DIR = path.join(DEMO_DIR, "studio-slides");
const TMP_DIR = path.join(DEMO_DIR, "final_video_tmp");
const AUDIT_DIR = path.join(DEMO_DIR, "final_video_audit");
const TTS_MANIFEST_PATH = path.join(DEMO_DIR, "gemini_tts_audio", "manifest.json");
const TIMELINE_PATH = path.join(DEMO_DIR, "live_cloud_run_timeline.json");
const RAW_CAPTURE = path.join(DEMO_DIR, "live_cloud_run_raw_capture.mp4");
const FINAL_MP4 = path.join(DEMO_DIR, "VAK-GMP_Final_Prototype_Demo.mp4");

const SLIDES_PORT = 4173;
const SLIDES_URL = `http://127.0.0.1:${SLIDES_PORT}`;
const CHROME_FALLBACK =
  "C:/Users/rater/AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe";

function findCachedChromium() {
  try {
    const p = chromium.executablePath();
    if (p && fs.existsSync(p)) return p;
  } catch {}
  const localAppData = process.env.LOCALAPPDATA || "";
  const msPlaywrightDir = path.join(localAppData, "ms-playwright");
  if (fs.existsSync(msPlaywrightDir)) {
    const dirs = fs
      .readdirSync(msPlaywrightDir)
      .filter((d) => d.startsWith("chromium-"))
      .sort()
      .reverse();
    for (const dir of dirs) {
      for (const rel of ["chrome-win64/chrome.exe", "chrome-win/chrome.exe"]) {
        const cand = path.join(msPlaywrightDir, dir, rel);
        if (fs.existsSync(cand)) return cand;
      }
    }
  }
  return CHROME_FALLBACK;
}

function runCmd(bin, args, label) {
  const res = spawnSync(bin, args, { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`${label} failed (code ${res.status}):\n${res.stderr || res.stdout}`);
  }
  return { stdout: res.stdout, stderr: res.stderr };
}

function ffprobeJson(filePath) {
  const { stdout } = runCmd(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate",
      "-of",
      "json",
      filePath,
    ],
    `ffprobe ${path.basename(filePath)}`
  );
  return JSON.parse(stdout);
}

function ffprobeDuration(filePath) {
  return Number.parseFloat(ffprobeJson(filePath).format.duration);
}

function normalizeAudioStem(srcWav, dstWav, tempo = 1.0) {
  const tempoFilter = Math.abs(tempo - 1.0) > 0.005 ? `atempo=${tempo.toFixed(3)},` : "";
  runCmd(
    "ffmpeg",
    [
      "-y",
      "-i",
      srcWav,
      "-af",
      `${tempoFilter}loudnorm=I=-14:TP=-1.0:LRA=11,aresample=48000`,
      "-ac",
      "2",
      "-ar",
      "48000",
      "-c:a",
      "pcm_s16le",
      dstWav,
    ],
    `normalize ${path.basename(srcWav)}`
  );
  return ffprobeDuration(dstWav);
}

async function waitForServer(url, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Vite server at ${url}`);
}

async function recordSlatesAndChrome(durs) {
  const viteBin = path.join(SLIDES_DIR, "node_modules", "vite", "bin", "vite.js");
  const viteProc = spawn("node", [viteBin, "--port", String(SLIDES_PORT), "--strictPort"], {
    cwd: SLIDES_DIR,
    stdio: "ignore",
    detached: false,
  });

  let browser;
  try {
    await waitForServer(SLIDES_URL);
    browser = await chromium.launch({
      executablePath: findCachedChromium(),
      headless: true,
    });

    const chromePngs = {};
    const chromeCtx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 2,
    });
    const chromePage = await chromeCtx.newPage();
    for (const ch of ["1", "2", "3", "4"]) {
      await chromePage.goto(`${SLIDES_URL}/?ch=${ch}#chrome-${ch}`, { waitUntil: "networkidle" });
      await chromePage.evaluate(() => document.fonts.ready);
      await chromePage.waitForTimeout(150);
      const outPng = path.join(TMP_DIR, `chrome_${ch}.png`);
      await chromePage.screenshot({ path: outPng, omitBackground: true });
      chromePngs[ch] = outPng;
    }
    await chromeCtx.close();

    const slateJobs = [
      { key: "intro", hash: "intro", dur: durs.introDur },
      { key: "mid_arch", hash: "mid-arch", dur: durs.midArchDur },
      { key: "outro", hash: "outro", dur: durs.outroDur },
    ];
    const slateVideos = {};

    for (const job of slateJobs) {
      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 2,
        recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
      });
      const page = await ctx.newPage();
      await page.goto(`${SLIDES_URL}/?dur=${job.dur.toFixed(2)}#${job.hash}`, {
        waitUntil: "networkidle",
      });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(Math.round((job.dur + 0.65) * 1000));
      const vid = page.video();
      await page.close();
      const rawWebm = await vid.path();
      await ctx.close();
      const targetWebm = path.join(TMP_DIR, `slate_${job.key}.webm`);
      fs.renameSync(rawWebm, targetWebm);
      slateVideos[job.key] = targetWebm;
      console.log(`Recorded slate_${job.key}.webm (target ${job.dur.toFixed(2)}s)`);
    }

    return { chromePngs, slateVideos };
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {}
    }
    if (viteProc?.pid) {
      spawnSync("taskkill", ["/F", "/T", "/PID", String(viteProc.pid)], { stdio: "ignore" });
    }
  }
}

function buildSlateSegment(webmPath, voWavPath, leadSec, durSec, outPath) {
  const delayMs = Math.round(leadSec * 1000);
  const filterComplex = [
    `[0:v]trim=start=0.30:duration=${durSec.toFixed(3)},setpts=PTS-STARTPTS,` +
      `fps=30,scale=1280:720:flags=lanczos,setsar=1,format=yuv420p[v]`,
    `[1:a]adelay=${delayMs}|${delayMs},apad=whole_dur=${durSec.toFixed(3)},atrim=0:${durSec.toFixed(3)},` +
      `asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a]`,
  ].join(";");

  runCmd(
    "ffmpeg",
    [
      "-y",
      "-i",
      webmPath,
      "-i",
      voWavPath,
      "-filter_complex",
      filterComplex,
      "-map",
      "[v]",
      "-map",
      "[a]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "16",
      "-r",
      "30",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      outPath,
    ],
    path.basename(outPath)
  );
}

/**
 * Render a sequence of slices (each with optional speedFactor / mute) mixing separate
 * normalized Operator + Gemini Live Agent stems, framed with chapter chrome overlays.
 */
function buildCuratedLiveSegment({
  slices,
  operatorNormWav,
  agentNormWav,
  chromeA,
  chromeB,
  chapterFlipSec,
  outPath,
  fadeTailSec = 0.2,
}) {
  const filters = [];
  const vTags = [];
  const opTags = [];
  const agTags = [];
  let totalDur = 0;

  slices.forEach((sl, idx) => {
    const rawLen = sl.end - sl.start;
    const spd = sl.speedFactor ?? 1.0;
    const outLen = rawLen * spd;
    sl.outStart = Number(totalDur.toFixed(3));
    sl.outEnd = Number((totalDur + outLen).toFixed(3));
    totalDur += outLen;

    const ptsExpr = Math.abs(spd - 1.0) > 0.005 ? `${spd.toFixed(4)}*(PTS-STARTPTS)` : "PTS-STARTPTS";
    filters.push(
      `[0:v]trim=start=${sl.start.toFixed(3)}:end=${sl.end.toFixed(3)},setpts=${ptsExpr}[v${idx}]`
    );

    if (sl.mute) {
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${outLen.toFixed(3)},asetpts=PTS-STARTPTS[op${idx}]`
      );
      filters.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${outLen.toFixed(3)},asetpts=PTS-STARTPTS[ag${idx}]`
      );
    } else {
      filters.push(
        `[1:a]atrim=start=${sl.start.toFixed(3)}:end=${sl.end.toFixed(3)},asetpts=PTS-STARTPTS,` +
          `afade=t=in:st=0:d=0.05,afade=t=out:st=${Math.max(0, rawLen - 0.06).toFixed(3)}:d=0.06[op${idx}]`
      );
      filters.push(
        `[2:a]atrim=start=${sl.start.toFixed(3)}:end=${sl.end.toFixed(3)},asetpts=PTS-STARTPTS,` +
          `afade=t=in:st=0:d=0.05,afade=t=out:st=${Math.max(0, rawLen - 0.06).toFixed(3)}:d=0.06[ag${idx}]`
      );
    }
    vTags.push(`[v${idx}]`);
    opTags.push(`[op${idx}]`);
    agTags.push(`[ag${idx}]`);
  });

  const n = slices.length;
  filters.push(`${vTags.join("")}concat=n=${n}:v=1:a=0[vcat]`);
  filters.push(`${opTags.join("")}concat=n=${n}:v=0:a=1[opcat]`);
  filters.push(`${agTags.join("")}concat=n=${n}:v=0:a=1[agcat]`);
  filters.push(
    `[vcat]fps=30,scale=1180:664:flags=lanczos,pad=1280:720:50:28:#0D100F,setsar=1,` +
      `trim=0:${totalDur.toFixed(3)},setpts=PTS-STARTPTS[vpad]`
  );
  filters.push(`[3:v]scale=1280:720:flags=lanczos[ca]`);
  filters.push(`[4:v]scale=1280:720:flags=lanczos[cb]`);
  filters.push(`[vpad][ca]overlay=0:0:enable='lt(t,${chapterFlipSec.toFixed(3)})'[vo1]`);
  filters.push(`[vo1][cb]overlay=0:0:enable='gte(t,${chapterFlipSec.toFixed(3)})',format=yuv420p[vout]`);
  filters.push(
    `[opcat][agcat]amix=inputs=2:duration=longest:normalize=0,` +
      `aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,` +
      `apad=whole_dur=${totalDur.toFixed(3)},atrim=0:${totalDur.toFixed(3)},` +
      `afade=t=out:st=${Math.max(0, totalDur - fadeTailSec).toFixed(3)}:d=${fadeTailSec.toFixed(3)}[aout]`
  );

  runCmd(
    "ffmpeg",
    [
      "-y",
      "-i",
      RAW_CAPTURE,
      "-i",
      operatorNormWav,
      "-i",
      agentNormWav,
      "-loop",
      "1",
      "-t",
      totalDur.toFixed(3),
      "-i",
      chromeA,
      "-loop",
      "1",
      "-t",
      totalDur.toFixed(3),
      "-i",
      chromeB,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "16",
      "-r",
      "30",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      outPath,
    ],
    path.basename(outPath)
  );

  return Number(totalDur.toFixed(3));
}

function buildTamperBedWithNarrator({
  tamperStart,
  tamperEnd,
  tamperDurSec,
  chrome4Png,
  voTamperWav,
  leadSec,
  outPath,
}) {
  const delayMs = Math.round(leadSec * 1000);
  const filters = [
    `[0:v]trim=start=${tamperStart.toFixed(3)}:end=${tamperEnd.toFixed(3)},setpts=PTS-STARTPTS,` +
      `fps=30,scale=1180:664:flags=lanczos,pad=1280:720:50:28:#0D100F,setsar=1,` +
      `tpad=stop_mode=clone:stop_duration=12.0,trim=0:${tamperDurSec.toFixed(3)},setpts=PTS-STARTPTS[vp]`,
    `[1:v]scale=1280:720:flags=lanczos[c4]`,
    `[vp][c4]overlay=0:0,format=yuv420p[vout]`,
    `[2:a]adelay=${delayMs}|${delayMs},apad=whole_dur=${tamperDurSec.toFixed(3)},atrim=0:${tamperDurSec.toFixed(3)},` +
      `asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[aout]`,
  ];

  runCmd(
    "ffmpeg",
    [
      "-y",
      "-i",
      RAW_CAPTURE,
      "-loop",
      "1",
      "-t",
      tamperDurSec.toFixed(3),
      "-i",
      chrome4Png,
      "-i",
      voTamperWav,
      "-filter_complex",
      filters.join(";"),
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "16",
      "-r",
      "30",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      outPath,
    ],
    path.basename(outPath)
  );
}

function stitchWithXfade(segPaths) {
  const segDurs = segPaths.map(ffprobeDuration);
  const fade = 0.2;
  const offsets = [];
  let cum = 0;
  for (let i = 0; i < segDurs.length - 1; i++) {
    cum += segDurs[i];
    offsets.push(cum - fade * (i + 1));
  }

  const filterComplex = [
    `[0:v][1:v]xfade=transition=fade:duration=${fade}:offset=${offsets[0].toFixed(3)}[vx1]`,
    `[vx1][2:v]xfade=transition=fade:duration=${fade}:offset=${offsets[1].toFixed(3)}[vx2]`,
    `[vx2][3:v]xfade=transition=fade:duration=${fade}:offset=${offsets[2].toFixed(3)}[vx3]`,
    `[vx3][4:v]xfade=transition=fade:duration=${fade}:offset=${offsets[3].toFixed(3)},format=yuv420p[vout]`,
    `[0:a][1:a]acrossfade=d=${fade}:c1=tri:c2=tri[ax1]`,
    `[ax1][2:a]acrossfade=d=${fade}:c1=tri:c2=tri[ax2]`,
    `[ax2][3:a]acrossfade=d=${fade}:c1=tri:c2=tri[ax3]`,
    `[ax3][4:a]acrossfade=d=${fade}:c1=tri:c2=tri,loudnorm=I=-14:TP=-1.0:LRA=11[aout]`,
  ].join(";");

  const inputArgs = segPaths.flatMap((p) => ["-i", p]);
  runCmd(
    "ffmpeg",
    [
      "-y",
      ...inputArgs,
      "-filter_complex",
      filterComplex,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-r",
      "30",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-ac",
      "2",
      FINAL_MP4,
    ],
    "Final master broadcast mux"
  );

  return { segDurs, offsets };
}

function assertZeroSpeechOverlap(schedule) {
  const sorted = [...schedule].sort((a, b) => a.start_s - b.start_s);
  console.log("\n=== FINAL MASTER SPEECH TIMELINE (ALL 3 STEMS) ===");
  const errors = [];
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const next = sorted[i + 1];
    const gap = next ? Number((next.start_s - cur.end_s).toFixed(3)) : null;
    console.log(
      `  ${cur.track.padEnd(9)} ${cur.clip_name.padEnd(24)} ${cur.start_s.toFixed(2).padStart(6)}s -> ${cur.end_s
        .toFixed(2)
        .padStart(6)}s` + (gap !== null ? `   (gap=${gap.toFixed(2)}s)` : "")
    );
    if (gap !== null && cur.end_s + 0.2 > next.start_s) {
      errors.push(
        `OVERLAP/CROWDING: ${cur.track}:${cur.clip_name} ends at ${cur.end_s.toFixed(
          2
        )}s, next ${next.track}:${next.clip_name} starts at ${next.start_s.toFixed(2)}s (gap=${gap.toFixed(2)}s < 0.20s)`
      );
    }
  }
  console.log("==================================================\n");
  if (errors.length > 0) {
    throw new Error(`Zero-overlap speech check failed:\n${errors.join("\n")}`);
  }
}

function assertZeroBlackFramesInViewport(liveSegPaths) {
  for (const segPath of liveSegPaths) {
    const { stderr } = runCmd(
      "ffmpeg",
      [
        "-i",
        segPath,
        "-vf",
        "crop=460:240:68:72,blackdetect=d=0.30:pix_th=0.10:pic_th=0.95",
        "-f",
        "null",
        "-",
      ],
      `blackdetect ${path.basename(segPath)}`
    );
    const hits = stderr.split(/\r?\n/).filter((line) => line.includes("black_start"));
    if (hits.length > 0) {
      throw new Error(
        `Black screen detected inside OpticalViewport of ${path.basename(segPath)}:\n${hits.join("\n")}`
      );
    }
  }
  console.log("OpticalViewport blackdetect check PASSED: 0 black screens (>=0.30s) across live segments.");
}

function extractAuditKeyframes(segDurs, offsets, seg2FlipSec, seg4aDur, tamperDur) {
  fs.mkdirSync(AUDIT_DIR, { recursive: true });
  const total = offsets[3] + segDurs[4];
  const points = [
    { name: "01_intro.png", t: Math.min(segDurs[0] - 1.2, 4.0) },
    { name: "02_live_act1.png", t: offsets[0] + Math.min(seg2FlipSec - 1.5, 4.5) },
    { name: "03_live_act2.png", t: offsets[0] + Math.max(seg2FlipSec + 2.0, segDurs[1] - 2.0) },
    { name: "04_mid_arch.png", t: offsets[1] + segDurs[2] - 1.8 },
    { name: "05_live_tamper.png", t: offsets[2] + seg4aDur + Math.max(4.5, tamperDur - 2.2) },
    { name: "06_outro.png", t: Math.min(total - 1.0, offsets[3] + segDurs[4] - 1.8) },
  ];
  for (const pt of points) {
    runCmd(
      "ffmpeg",
      ["-y", "-ss", pt.t.toFixed(2), "-i", FINAL_MP4, "-frames:v", "1", path.join(AUDIT_DIR, pt.name)],
      `extract ${pt.name}`
    );
  }
  return points;
}

async function main() {
  if (!fs.existsSync(TTS_MANIFEST_PATH)) throw new Error(`Missing ${TTS_MANIFEST_PATH}`);
  if (!fs.existsSync(TIMELINE_PATH)) throw new Error(`Missing ${TIMELINE_PATH}`);
  if (!fs.existsSync(RAW_CAPTURE)) throw new Error(`Missing ${RAW_CAPTURE}`);

  fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.mkdirSync(AUDIT_DIR, { recursive: true });

  const ttsManifest = JSON.parse(fs.readFileSync(TTS_MANIFEST_PATH, "utf-8"));
  const timeline = JSON.parse(fs.readFileSync(TIMELINE_PATH, "utf-8"));
  const rawTotalDur = ffprobeDuration(RAW_CAPTURE);

  const navIntroWav = path.join(TMP_DIR, "narrator_intro_norm.wav");
  const navMidWav = path.join(TMP_DIR, "narrator_mid_arch_norm.wav");
  const navTamperWav = path.join(TMP_DIR, "narrator_tamper_norm.wav");
  const navOutroWav = path.join(TMP_DIR, "narrator_outro_norm.wav");
  const operatorNormWav = path.join(TMP_DIR, "operator_norm.wav");
  const agentNormWav = path.join(TMP_DIR, "agent_norm.wav");

  normalizeAudioStem(path.join(REPO, timeline.stems.operator_track), operatorNormWav);
  normalizeAudioStem(path.join(REPO, timeline.stems.gemini_live_agent_track), agentNormWav);

  // Curated tight slices from verified live Cloud Run capture (155.2s)
  // Act 1+2 (Seg 2):
  //   1A: 14.15..26.25 (12.10s) -> ADK LIVE READY, P-882/12.40kg 2D boxes, op_turn1 (15.13..25.93)
  //   1B: 50.45..57.60 (7.15s)  -> Step 02 VERIFIED + agent_turn_1 (50.85..57.26); skips dead wait & duplicate at 58.8s
  //   2A_1: 67.90..76.90 (9.00s) -> 12 PA + red boxes + op_turn2 (68.64..76.58)
  //   2A_2: 81.05..91.40 (10.35s) -> INFRASTRUCTURE BLOCK + QA_HOLD + DEV-2026-0891 + agent_turn_3 (81.45..91.07); drops repeats
  const seg2Slices = [
    { name: "1A_op1", start: 14.15, end: 26.25, speedFactor: 1.0, mute: false },
    { name: "1B_ag1", start: 50.45, end: 57.6, speedFactor: 1.0, mute: false },
    { name: "2A_op2", start: 67.9, end: 76.9, speedFactor: 1.0, mute: false },
    { name: "2A_ag3", start: 81.05, end: 91.4, speedFactor: 1.0, mute: false },
  ];
  const seg2Dur = seg2Slices.reduce((acc, s) => acc + (s.end - s.start) * s.speedFactor, 0);
  const seg2FlipSec = 12.1 + 7.15; // Chapter flips cleanly from 01 to 02 right at 2A start (19.25s)

  // Act 3+4 (Seg 4a):
  //   3A: 103.8..111.5 (7.7s @ 0.45x = 3.465s, MUTED) -> QA PIN 4029 -> Ed25519 VALID -> switch M-112
  //   3B_1: 111.80..121.05 (9.25s) -> Gemini Hinglish QA clearance (112.0..120.75)
  //   3B_2: 122.10..133.95 (11.85s) -> op_turn3_m112 (122.43..133.71) + Read-Back Lock flash
  //   3B_3: 138.65..143.55 (4.90s) -> Step 03 SHA-256 VERIFIED + agent_turn_5 (138.96..143.22)
  const seg4aSlices = [
    { name: "3A_pin_ed25519", start: 103.8, end: 111.5, speedFactor: 0.45, mute: true },
    { name: "3B_clearance", start: 111.8, end: 121.05, speedFactor: 1.0, mute: false },
    { name: "3B_op3", start: 122.1, end: 133.95, speedFactor: 1.0, mute: false },
    { name: "3B_seal3", start: 138.65, end: 143.55, speedFactor: 1.0, mute: false },
  ];
  const seg4aDur = seg4aSlices.reduce((acc, s) => acc + (s.end - s.start) * s.speedFactor, 0);
  const seg4FlipSec = 3.465 + 9.25; // Flip from chapter 03 -> 04 right at op_turn3_m112 (12.715s)

  // Adaptive tempo check on narrator clips so total duration lands strictly in 102s..118s (<= 118.0s)
  const lead = 0.18;
  const tail = 0.25;
  const tamperLead = 0.35;
  const tamperTail = 0.25;
  const tamperRawStart = 144.0;
  const tamperRawEnd = Math.min(rawTotalDur, 155.2);
  const tamperRawLen = tamperRawEnd - tamperRawStart;

  let tempo = 1.0;
  let dIntro, dMid, dTamper, dOutro;
  let introDur, midArchDur, tamperDur, outroDur, estTotal;

  for (const candidateTempo of [1.0, 1.06, 1.1]) {
    tempo = candidateTempo;
    dIntro = normalizeAudioStem(ttsManifest.narrator.narrator_intro.wav, navIntroWav, tempo);
    dMid = normalizeAudioStem(ttsManifest.narrator.narrator_mid_arch.wav, navMidWav, tempo);
    dTamper = normalizeAudioStem(ttsManifest.narrator.narrator_tamper.wav, navTamperWav, tempo);
    dOutro = normalizeAudioStem(ttsManifest.narrator.narrator_outro.wav, navOutroWav, tempo);

    introDur = Number((lead + dIntro + tail).toFixed(3));
    midArchDur = Number((lead + dMid + tail).toFixed(3));
    tamperDur = Number(Math.max(tamperRawLen, tamperLead + dTamper + tamperTail).toFixed(3));
    outroDur = Number((lead + dOutro + tail + 0.1).toFixed(3));
    estTotal = introDur + seg2Dur + midArchDur + seg4aDur + tamperDur + outroDur - 4 * 0.2;
    if (estTotal <= 117.0) break;
  }

  console.log(
    "Selected master pacing:",
    JSON.stringify({
      narratorTempo: tempo,
      introDur,
      seg2Dur: Number(seg2Dur.toFixed(2)),
      midArchDur,
      seg4aDur: Number(seg4aDur.toFixed(2)),
      tamperDur,
      outroDur,
      estTotal: Number(estTotal.toFixed(2)),
    })
  );

  const { chromePngs, slateVideos } = await recordSlatesAndChrome({
    introDur,
    midArchDur,
    outroDur,
  });

  const seg1 = path.join(TMP_DIR, "seg1_intro.mkv");
  const seg2 = path.join(TMP_DIR, "seg2_acts12.mkv");
  const seg3 = path.join(TMP_DIR, "seg3_mid_arch.mkv");
  const seg4a = path.join(TMP_DIR, "seg4a_acts34.mkv");
  const seg4b = path.join(TMP_DIR, "seg4b_tamper.mkv");
  const seg4 = path.join(TMP_DIR, "seg4_acts34_tamper.mkv");
  const seg5 = path.join(TMP_DIR, "seg5_outro.mkv");

  buildSlateSegment(slateVideos.intro, navIntroWav, lead, introDur, seg1);

  const realSeg2Dur = buildCuratedLiveSegment({
    slices: seg2Slices,
    operatorNormWav,
    agentNormWav,
    chromeA: chromePngs["1"],
    chromeB: chromePngs["2"],
    chapterFlipSec: seg2FlipSec,
    outPath: seg2,
  });

  buildSlateSegment(slateVideos.mid_arch, navMidWav, lead, midArchDur, seg3);

  const realSeg4aDur = buildCuratedLiveSegment({
    slices: seg4aSlices,
    operatorNormWav,
    agentNormWav,
    chromeA: chromePngs["3"],
    chromeB: chromePngs["4"],
    chapterFlipSec: seg4FlipSec,
    outPath: seg4a,
  });

  buildTamperBedWithNarrator({
    tamperStart: tamperRawStart,
    tamperEnd: tamperRawEnd,
    tamperDurSec: tamperDur,
    chrome4Png: chromePngs["4"],
    voTamperWav: navTamperWav,
    leadSec: tamperLead,
    outPath: seg4b,
  });

  runCmd(
    "ffmpeg",
    [
      "-y",
      "-i",
      seg4a,
      "-i",
      seg4b,
      "-filter_complex",
      "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]",
      "-map",
      "[v]",
      "-map",
      "[a]",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "16",
      "-r",
      "30",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "pcm_s16le",
      "-ar",
      "48000",
      "-ac",
      "2",
      seg4,
    ],
    "concat seg4"
  );

  buildSlateSegment(slateVideos.outro, navOutroWav, lead, outroDur, seg5);

  const { segDurs, offsets } = stitchWithXfade([seg1, seg2, seg3, seg4, seg5]);

  // Helper mapping raw timestamp inside curated slices to segment-local output seconds
  const mapInSlices = (slices, rawT) => {
    const sl = slices.find((s) => rawT >= s.start - 0.1 && rawT <= s.end + 0.1);
    if (!sl) throw new Error(`Timestamp ${rawT} outside slices`);
    return sl.outStart + (rawT - sl.start) * sl.speedFactor;
  };

  // Verified speech intervals mapped onto FINAL_MP4 master clock
  const speechSchedule = [
    {
      track: "narrator",
      clip_name: "narrator_intro",
      start_s: lead,
      end_s: Number((lead + dIntro).toFixed(3)),
    },
    {
      track: "operator",
      clip_name: "op_turn1_p882",
      start_s: Number((offsets[0] + mapInSlices(seg2Slices, 15.129)).toFixed(3)),
      end_s: Number((offsets[0] + mapInSlices(seg2Slices, 25.927)).toFixed(3)),
    },
    {
      track: "agent",
      clip_name: "agent_turn_1_seal2",
      start_s: Number((offsets[0] + mapInSlices(seg2Slices, 50.852)).toFixed(3)),
      end_s: Number((offsets[0] + mapInSlices(seg2Slices, 57.26)).toFixed(3)),
    },
    {
      track: "operator",
      clip_name: "op_turn2_m104",
      start_s: Number((offsets[0] + mapInSlices(seg2Slices, 68.643)).toFixed(3)),
      end_s: Number((offsets[0] + mapInSlices(seg2Slices, 76.578)).toFixed(3)),
    },
    {
      track: "agent",
      clip_name: "agent_turn_3_m104_warn",
      start_s: Number((offsets[0] + mapInSlices(seg2Slices, 81.453)).toFixed(3)),
      end_s: Number((offsets[0] + mapInSlices(seg2Slices, 91.07)).toFixed(3)),
    },
    {
      track: "narrator",
      clip_name: "narrator_mid_arch",
      start_s: Number((offsets[1] + lead).toFixed(3)),
      end_s: Number((offsets[1] + lead + dMid).toFixed(3)),
    },
    {
      track: "agent",
      clip_name: "agent_turn_4_clearance",
      start_s: Number((offsets[2] + mapInSlices(seg4aSlices, 112.0)).toFixed(3)),
      end_s: Number((offsets[2] + mapInSlices(seg4aSlices, 120.75)).toFixed(3)),
    },
    {
      track: "operator",
      clip_name: "op_turn3_m112",
      start_s: Number((offsets[2] + mapInSlices(seg4aSlices, 122.433)).toFixed(3)),
      end_s: Number((offsets[2] + mapInSlices(seg4aSlices, 133.708)).toFixed(3)),
    },
    {
      track: "agent",
      clip_name: "agent_turn_5_seal3",
      start_s: Number((offsets[2] + mapInSlices(seg4aSlices, 138.964)).toFixed(3)),
      end_s: Number((offsets[2] + mapInSlices(seg4aSlices, 143.224)).toFixed(3)),
    },
    {
      track: "narrator",
      clip_name: "narrator_tamper",
      start_s: Number((offsets[2] + realSeg4aDur + tamperLead).toFixed(3)),
      end_s: Number((offsets[2] + realSeg4aDur + tamperLead + dTamper).toFixed(3)),
    },
    {
      track: "narrator",
      clip_name: "narrator_outro",
      start_s: Number((offsets[3] + lead).toFixed(3)),
      end_s: Number((offsets[3] + lead + dOutro).toFixed(3)),
    },
  ];
  assertZeroSpeechOverlap(speechSchedule);

  const probe = ffprobeJson(FINAL_MP4);
  const finalDur = Number.parseFloat(probe.format.duration);
  const vStream = probe.streams.find((s) => s.codec_type === "video");
  const aStream = probe.streams.find((s) => s.codec_type === "audio");

  console.log(
    "FINAL_VIDEO_PROBE:",
    JSON.stringify(
      {
        path: FINAL_MP4,
        duration_sec: Number(finalDur.toFixed(2)),
        size_mb: Number((Number(probe.format.size) / (1024 * 1024)).toFixed(2)),
        video: vStream,
        audio: aStream,
      },
      null,
      2
    )
  );

  if (finalDur < 95.0 || finalDur > 118.0) {
    throw new Error(`Strict duration check failed: ${finalDur.toFixed(2)}s not in [95, 118]`);
  }
  if (!vStream || !aStream || vStream.width !== 1280 || vStream.height !== 720 || vStream.r_frame_rate !== "30/1") {
    throw new Error("Final video stream geometry/fps/audio stream invalid.");
  }

  assertZeroBlackFramesInViewport([seg2, seg4a, seg4b]);

  const keyframes = extractAuditKeyframes(segDurs, offsets, seg2FlipSec, realSeg4aDur, tamperDur);
  console.log("Extracted audit keyframes:", keyframes.map((k) => `${k.name}@${k.t.toFixed(2)}s`));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
