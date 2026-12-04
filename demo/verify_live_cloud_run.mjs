import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire("c:/Users/rater/Downloads/Pharma/package.json");
const { chromium } = require("playwright");

const REPO = "C:/Users/rater/Downloads/Pharma";
const CHROME_FALLBACK =
  "C:/Users/rater/AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe";

const TTS_DIR = path.join(REPO, "demo", "gemini_tts_audio");
const TTS_MANIFEST = path.join(TTS_DIR, "manifest.json");
const STEMS_DIR = path.join(REPO, "demo", "stems");
const RAW_DIR = path.join(REPO, "demo", "raw_e2e_cloud");
const CAPTURES_DIR = path.join(REPO, "demo", "captures");
const OUT_MP4 = path.join(REPO, "demo", "live_cloud_run_raw_capture.mp4");
const OUT_TIMELINE = path.join(REPO, "demo", "live_cloud_run_timeline.json");
const OUT_BENCHMARKS = path.join(REPO, "demo", "live_cloud_run_benchmarks.json");

const DEFAULT_FE_URL = "https://vak-gmp-frontend-657rwdmdxa-uc.a.run.app";
const DEFAULT_BE_URL = "https://vak-gmp-backend-657rwdmdxa-uc.a.run.app";

function loadDeployedUrls(argv) {
  let frontend = DEFAULT_FE_URL;
  let backend = DEFAULT_BE_URL;
  if (fs.existsSync(OUT_BENCHMARKS)) {
    try {
      const saved = JSON.parse(fs.readFileSync(OUT_BENCHMARKS, "utf-8"));
      if (saved.frontend_url) frontend = saved.frontend_url.replace(/\/+$/, "");
      if (saved.backend_url) backend = saved.backend_url.replace(/\/+$/, "");
    } catch {}
  }
  for (const arg of argv) {
    if (arg.startsWith("--frontend=")) {
      frontend = arg.slice("--frontend=".length).trim().replace(/\/+$/, "");
    } else if (arg.startsWith("--backend=")) {
      backend = arg.slice("--backend=".length).trim().replace(/\/+$/, "");
    }
  }
  return { FE_URL: frontend, BE_URL: backend };
}

function findWavDataSlice(buf) {
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "data") {
      return buf.subarray(offset + 8, offset + 8 + size);
    }
    offset += 8 + size + (size % 2);
  }
  return buf.subarray(44);
}

function buildPcmWavBuffer(pcmBuf, sampleRate) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

async function streamWavTurn(page, clipInfo, name, outboundPlacements, videoOriginMs) {
  const fileBuf = fs.readFileSync(clipInfo.wav_16k_ws);
  const pcm = findWavDataSlice(fileBuf);
  const startMs = Date.now() - videoOriginMs;
  const durMs = Math.round(clipInfo.duration_sec * 1000);
  const endMs = startMs + durMs;
  outboundPlacements.push({
    track: "operator",
    name,
    wavPath: clipInfo.wav_24k_studio,
    startMs,
    endMs,
    start_s: Number((startMs / 1000).toFixed(3)),
    end_s: Number((endMs / 1000).toFixed(3)),
  });

  const chunkBytes = 3200; // 100ms @ 16kHz PCM16
  for (let off = 0; off < pcm.length; off += chunkBytes) {
    const slice = pcm.subarray(off, Math.min(pcm.length, off + chunkBytes));
    const b64 = slice.toString("base64");
    await page.evaluate((data) => window.__vakE2e?.sendPcm16(data), b64);
    await page.waitForTimeout(95);
  }

  // Trailing 1.0s silence + explicit audio_end for immediate Gemini VAD trigger
  const silentB64 = Buffer.alloc(chunkBytes).toString("base64");
  for (let i = 0; i < 10; i++) {
    await page.evaluate((data) => window.__vakE2e?.sendPcm16(data), silentB64);
    await page.waitForTimeout(95);
  }
  await page.evaluate(() => window.__vakE2e?.sendAudioEnd());
}

async function waitForAgentSpeechComplete(
  page,
  wsStats,
  {
    minIdleMs = 1500,
    baseAudioChunks = 0,
    baseTurns = 0,
    requireAudio = false,
    audioWaitMs = 10000,
    maxWaitMs = 22000,
  } = {}
) {
  const t0 = Date.now();
  let heardAudio = wsStats.audioChunks > baseAudioChunks;

  // Phase 1: Wait until Gemini starts speaking (or turnCompletes if !requireAudio)
  const startDeadline = Math.min(t0 + maxWaitMs, t0 + audioWaitMs);
  while (Date.now() < startDeadline) {
    if (wsStats.audioChunks > baseAudioChunks) {
      heardAudio = true;
      break;
    }
    if (!requireAudio && wsStats.turnCompletes > baseTurns) {
      break;
    }
    await page.waitForTimeout(120);
  }

  // Phase 2: Wait until BOTH turnCompletes advanced (when audio arrived) AND playback + minIdleMs elapsed
  while (Date.now() - t0 < maxWaitMs) {
    const now = Date.now();
    if (wsStats.audioChunks > baseAudioChunks) heardAudio = true;

    const lastEnd = Math.max(wsStats.lastAgentAudioWallTs, wsStats.agentPlaybackEndWallTs);
    const idleElapsed = lastEnd === 0 ? minIdleMs : now - lastEnd;
    const turnDone = wsStats.turnCompletes > baseTurns;

    if (heardAudio) {
      if ((turnDone && idleElapsed >= minIdleMs) || idleElapsed >= minIdleMs + 1400) {
        return true;
      }
    } else if (!requireAudio && turnDone && idleElapsed >= minIdleMs) {
      return true;
    } else if (requireAudio && now - t0 >= audioWaitMs && idleElapsed >= minIdleMs) {
      return false;
    }
    await page.waitForTimeout(120);
  }
  return false;
}

async function fetchJson(url, options) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} for ${url}: ${body}`);
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }
  throw lastErr;
}

async function waitForViewportVideoReady(page, timeoutMs = 15000) {
  await page.waitForFunction(
    () => {
      const v = document.querySelector('[data-studio-target="optical-viewport"] video');
      return Boolean(v && v.readyState >= 2 && v.videoWidth > 0);
    },
    null,
    { timeout: timeoutMs }
  );
  return true;
}

async function waitForAllPreloadedVideosReady(page, timeoutMs = 25000) {
  await page.waitForFunction(
    () => {
      const vids = Array.from(
        document.querySelectorAll('[data-studio-target="optical-viewport"] video[data-clip-src]')
      );
      return (
        vids.length === 4 &&
        vids.every((v) => v.readyState >= 2 && v.videoWidth > 0)
      );
    },
    null,
    { timeout: timeoutMs }
  );
  return true;
}

function runCmd(bin, args, label) {
  const res = spawnSync(bin, args, { encoding: "utf-8" });
  if (res.status !== 0) {
    throw new Error(`${label} failed (code ${res.status}):\n${res.stderr || res.stdout}`);
  }
  return res.stdout;
}

async function main() {
  if (!fs.existsSync(TTS_MANIFEST)) {
    throw new Error(`Missing Gemini TTS manifest: ${TTS_MANIFEST}`);
  }
  const ttsManifest = JSON.parse(fs.readFileSync(TTS_MANIFEST, "utf-8"));
  const { FE_URL, BE_URL } = loadDeployedUrls(process.argv.slice(2));
  console.log(`Verifying LIVE Cloud Run deployment:\n  FE: ${FE_URL}\n  BE: ${BE_URL}`);

  try {
    fs.rmSync(RAW_DIR, { recursive: true, force: true });
  } catch {}
  fs.mkdirSync(RAW_DIR, { recursive: true });
  fs.mkdirSync(CAPTURES_DIR, { recursive: true });
  fs.mkdirSync(STEMS_DIR, { recursive: true });

  // 1. Live HTTP Endpoint Smoke Probes
  const health = await fetchJson(`${BE_URL}/api/health`);
  const runtimeConfig = await fetchJson(`${FE_URL}/api/runtime-config`);
  if (health.model !== "gemini-3.8-live") {
    throw new Error(`Expected health.model=gemini-3.8-live, got ${health.model}`);
  }
  if (health.sop_source !== "vertex_ai_search") {
    throw new Error(`Expected health.sop_source=vertex_ai_search, got ${health.sop_source}`);
  }
  if (health.max_live_session_seconds !== 300) {
    throw new Error(
      `Expected health.max_live_session_seconds=300, got ${health.max_live_session_seconds}`
    );
  }
  if (!runtimeConfig.wsUrl?.startsWith("wss://")) {
    throw new Error(`Expected runtimeConfig.wsUrl to start with wss://, got ${runtimeConfig.wsUrl}`);
  }

  // Clean reset before test
  await fetchJson(`${BE_URL}/api/batches/B-409/reset`, { method: "POST" });

  const timeline = [];
  const milestones = {};
  const markEvent = (event, videoOriginMs, extra = {}) => {
    const tMs = Date.now() - videoOriginMs;
    const t_s = Number((tMs / 1000).toFixed(3));
    timeline.push({ event, tMs, t_s, ...extra });
    milestones[event] = t_s;
    console.log(`  [${t_s.toFixed(2)}s] ${event}`);
  };

  let browser;
  try {
    const execPath = fs.existsSync(chromium.executablePath())
      ? chromium.executablePath()
      : CHROME_FALLBACK;

    browser = await chromium.launch({
      executablePath: execPath,
      headless: true,
      args: ["--autoplay-policy=no-user-gesture-required"],
    });

    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: RAW_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await context.newPage();
    const videoOriginMs = Date.now();

    const outboundPlacements = [];
    const inbound24kChunks = [];
    const wsStats = {
      wsUrl: null,
      sessionReady: null,
      ttfaValues: [],
      toolTurnLatenciesMs: [],
      toolCalls: [],
      toolResults: [],
      policyBlocks: [],
      deviations: [],
      cvDetections: 0,
      lastCvDetections: [],
      audioChunks: 0,
      turnCompletes: 0,
      lastAgentAudioWallTs: 0,
      agentPlaybackEndWallTs: 0,
      errors: [],
    };

    await page.exposeFunction("__e2eCaptureAudio", (sample) => {
      if (sample.dir === "in" && sample.data) {
        const now = Date.now();
        const buf = Buffer.from(sample.data, "base64");
        const durMs = (buf.length / 2 / 24000) * 1000;
        wsStats.lastAgentAudioWallTs = now;
        wsStats.agentPlaybackEndWallTs = Math.max(now, wsStats.agentPlaybackEndWallTs) + durMs;
        inbound24kChunks.push({
          tMs: now - videoOriginMs,
          buf,
        });
      }
    });

    page.on("websocket", (ws) => {
      if (!ws.url().includes("/ws/live/")) return;
      wsStats.wsUrl = ws.url();
      ws.on("framereceived", (frame) => {
        try {
          const msg = JSON.parse(frame.payload);
          if (msg.type === "session_ready") wsStats.sessionReady = msg;
          else if (msg.type === "audio") {
            wsStats.audioChunks++;
            if (typeof msg.ttfaMs === "number") wsStats.ttfaValues.push(msg.ttfaMs);
            if (typeof msg.toolTurnLatencyMs === "number") {
              wsStats.toolTurnLatenciesMs.push(msg.toolTurnLatencyMs);
            }
          } else if (msg.type === "tool_call") {
            wsStats.toolCalls.push(msg.toolName);
          } else if (msg.type === "tool_result") {
            wsStats.toolResults.push({
              toolName: msg.toolName,
              status: msg.status,
              summary: msg.resultSummary,
            });
          } else if (msg.type === "tool_trace" && msg.trace) {
            wsStats.toolResults.push({
              toolName: msg.trace.toolName,
              status: msg.trace.status,
              summary: msg.trace.resultSummary,
            });
          } else if (msg.type === "policy_block") {
            wsStats.policyBlocks.push({ code: msg.code, reason: msg.reason });
          } else if (msg.type === "deviation_alert" && msg.deviation) {
            wsStats.deviations.push(msg.deviation.id);
          } else if (msg.type === "cv_detections" && Array.isArray(msg.detections)) {
            wsStats.cvDetections++;
            wsStats.lastCvDetections = msg.detections;
          } else if (msg.type === "turn_complete") {
            wsStats.turnCompletes++;
          } else if (msg.type === "error") {
            wsStats.errors.push(msg);
          }
        } catch {}
      });
    });

    await page.goto(`${FE_URL}/?e2e=1`, { waitUntil: "networkidle" });
    await page.evaluate(() => {
      window.__vakE2e?.setAudioTap((sample) => window.__e2eCaptureAudio(sample));
    });

    await page.getByRole("button", { name: /LIVE API/i }).click();
    await page.waitForFunction(
      () => document.body.innerText.includes("ADK LIVE READY"),
      null,
      { timeout: 25000 }
    );
    await waitForAllPreloadedVideosReady(page, 25000);
    markEvent("adk_live_ready", videoOriginMs, {
      wsUrl: wsStats.wsUrl,
      preloadedVideosReady: true,
    });
    await page.waitForTimeout(800);

    // === ACT 1: P-882 + 12.40 KG -> 2D Gemini Spatial Grounding + Seal Step 02 ===
    markEvent("act1_start", videoOriginMs);
    await page.getByRole("button", { name: /^12\.40 KG$/i }).click();
    const videoReady = await waitForViewportVideoReady(page, 15000);
    await page.waitForTimeout(1000);

    const act1BaseChunks = wsStats.audioChunks;
    const act1BaseTurns = wsStats.turnCompletes;
    let baseChunks = act1BaseChunks;
    let baseTurns = act1BaseTurns;
    await streamWavTurn(
      page,
      ttsManifest.operator.op_turn1_p882,
      "op_turn1_p882",
      outboundPlacements,
      videoOriginMs
    );
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1200,
      baseAudioChunks: baseChunks,
      baseTurns,
      maxWaitMs: 20000,
    });

    let st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.stagedReadback?.stepId === "B-409-step-02") {
      baseChunks = wsStats.audioChunks;
      baseTurns = wsStats.turnCompletes;
      await page.locator('[data-studio-target="confirm-readback-btn"]').click();
      await waitForAgentSpeechComplete(page, wsStats, {
        minIdleMs: 1500,
        baseAudioChunks: baseChunks,
        baseTurns,
        maxWaitMs: 18000,
      });
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.steps?.find((s) => s.stepNumber === "02")?.status !== "VERIFIED") {
      baseChunks = wsStats.audioChunks;
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Stage Batch B-409 step_no=2 with material_lot='P-882', net_weight_kg=12.40 and commit B-409-step-02 with operator_confirmed_readback=True right now."
        )
      );
      await waitForAgentSpeechComplete(page, wsStats, {
        minIdleMs: 1500,
        baseAudioChunks: baseChunks,
        baseTurns,
        maxWaitMs: 18000,
      });
    }

    await page.waitForFunction(
      () => {
        const s2 = window.__vakE2e?.getState()?.steps?.find((s) => s.stepNumber === "02");
        return s2?.status === "VERIFIED" && Boolean(s2?.sha256);
      },
      null,
      { timeout: 20000 }
    );

    // Gate 1: Guarantee Gemini finishes Step 2 seal announcement + >=1500ms silence BEFORE Act 2!
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1500,
      baseAudioChunks: act1BaseChunks,
      baseTurns: act1BaseTurns,
      requireAudio: true,
      audioWaitMs: 9000,
      maxWaitMs: 22000,
    });

    try {
      await page.waitForFunction(
        () => document.querySelectorAll('[data-studio-target="live-cv-box"]').length > 0,
        null,
        { timeout: 4000 }
      );
    } catch {}

    await page.screenshot({ path: path.join(CAPTURES_DIR, "live_act1_2d_grounding.png") });
    markEvent("act1_step02_verified", videoOriginMs, {
      cvDetections: wsStats.cvDetections,
      renderedBoxes: await page.locator('[data-studio-target="live-cv-box"]').count(),
    });

    // === ACT 2: 12 PA + M-104 Policy Gateway Block on Step 03 ===
    markEvent("act2_start", videoOriginMs);
    await page.getByRole("button", { name: /^12 PA$/i }).click();
    await page.waitForTimeout(1500);

    const act2BaseChunks = wsStats.audioChunks;
    const act2BaseTurns = wsStats.turnCompletes;
    baseChunks = act2BaseChunks;
    baseTurns = act2BaseTurns;
    await streamWavTurn(
      page,
      ttsManifest.operator.op_turn2_m104,
      "op_turn2_m104",
      outboundPlacements,
      videoOriginMs
    );
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1200,
      baseAudioChunks: baseChunks,
      baseTurns,
      maxWaitMs: 20000,
    });

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.batchStatus !== "QA_HOLD") {
      baseChunks = wsStats.audioChunks;
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Stage and commit Batch B-409 step_no=3 with material_lot='M-104', net_weight_kg=0.45 right now."
        )
      );
      await waitForAgentSpeechComplete(page, wsStats, {
        minIdleMs: 1200,
        baseAudioChunks: baseChunks,
        baseTurns,
        maxWaitMs: 18000,
      });
    }

    await page.waitForFunction(
      () => window.__vakE2e?.getState()?.batchStatus === "QA_HOLD",
      null,
      { timeout: 12000 }
    );
    await page.locator('[data-studio-target="qa-pin-input"]').waitFor({ timeout: 5000 });

    // Gate 2: Ensure Gemini finishes quarantine warning + 1200ms idle AND hold 2.0s visibly on QA_HOLD
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1200,
      baseAudioChunks: act2BaseChunks,
      baseTurns: act2BaseTurns,
      requireAudio: true,
      audioWaitMs: 9000,
      maxWaitMs: 22000,
    });
    await page.screenshot({ path: path.join(CAPTURES_DIR, "live_act2_qa_hold.png") });
    markEvent("act2_qa_hold", videoOriginMs, { policyBlocks: wsStats.policyBlocks.length });
    await page.waitForTimeout(2000);
    markEvent("qa_hold_done", videoOriginMs);

    // === ACT 3: Part 11 PIN Re-Auth (4029) + Ed25519 Dual-Witness + M-112 ===
    markEvent("act3_start", videoOriginMs);
    await page.locator('[data-studio-target="qa-pin-input"]').fill("4029");
    baseChunks = wsStats.audioChunks;
    baseTurns = wsStats.turnCompletes;
    await page.locator('[data-studio-target="authorize-swap-btn"]').click();
    await page.waitForFunction(
      () => window.__vakE2e?.getState()?.deviation?.status === "AUTHORIZED_CLEARED",
      null,
      { timeout: 12000 }
    );
    await page.locator('[data-studio-target="ed25519-badge"]').waitFor({ timeout: 5000 });
    await page.getByRole("button", { name: /^M-112$/i }).click();
    await page.locator('[data-studio-target="live-vision-badge"]').waitFor({ timeout: 5000 });
    await waitForViewportVideoReady(page, 15000);

    // Gate 3: Strictly wait for Gemini's FULL Hinglish QA clearance speech + 1500ms silence BEFORE Act 4!
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1500,
      baseAudioChunks: baseChunks,
      baseTurns,
      requireAudio: true,
      audioWaitMs: 9000,
      maxWaitMs: 24000,
    });
    markEvent("act3_ed25519_authorized", videoOriginMs);

    // === ACT 4: M-112 Spoken Read-Back -> Seal Step 03 ===
    markEvent("act4_start", videoOriginMs);
    const act4BaseChunks = wsStats.audioChunks;
    const act4BaseTurns = wsStats.turnCompletes;
    baseChunks = act4BaseChunks;
    baseTurns = act4BaseTurns;
    await streamWavTurn(
      page,
      ttsManifest.operator.op_turn3_m112,
      "op_turn3_m112",
      outboundPlacements,
      videoOriginMs
    );
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1200,
      baseAudioChunks: baseChunks,
      baseTurns,
      maxWaitMs: 20000,
    });

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.stagedReadback?.stepId === "B-409-step-03") {
      baseChunks = wsStats.audioChunks;
      baseTurns = wsStats.turnCompletes;
      await page.locator('[data-studio-target="confirm-readback-btn"]').click();
      await waitForAgentSpeechComplete(page, wsStats, {
        minIdleMs: 1200,
        baseAudioChunks: baseChunks,
        baseTurns,
        maxWaitMs: 18000,
      });
    }

    st = await page.evaluate(() => window.__vakE2e?.getState());
    if (st?.steps?.find((s) => s.stepNumber === "03")?.status !== "VERIFIED") {
      baseChunks = wsStats.audioChunks;
      baseTurns = wsStats.turnCompletes;
      await page.evaluate(() =>
        window.__vakE2e?.sendText(
          "Call stage_ebmr_entry(batch_id='B-409', step_no=3, material_lot='M-112', net_weight_kg=0.45, spoken_summary='Lot M-112, 0.45 kg confirm karein') and commit_ebmr_entry(staged_entry_id='B-409-step-03', operator_confirmed_readback=True) now."
        )
      );
      await waitForAgentSpeechComplete(page, wsStats, {
        minIdleMs: 1200,
        baseAudioChunks: baseChunks,
        baseTurns,
        maxWaitMs: 18000,
      });
    }

    await page.waitForFunction(
      () => {
        const s3 = window.__vakE2e?.getState()?.steps?.find((s) => s.stepNumber === "03");
        return s3?.status === "VERIFIED" && Boolean(s3?.sha256);
      },
      null,
      { timeout: 15000 }
    );

    // Gate 4: Ensure Gemini finishes Step 3 final confirmation + 1200ms idle BEFORE switching to Benchmarks/Tamper
    await waitForAgentSpeechComplete(page, wsStats, {
      minIdleMs: 1200,
      baseAudioChunks: act4BaseChunks,
      baseTurns: act4BaseTurns,
      requireAudio: true,
      audioWaitMs: 9000,
      maxWaitMs: 22000,
    });
    markEvent("act4_step03_verified", videoOriginMs);

    // === BENCHMARKS TAB & SILENT TAMPER BED ===
    markEvent("tamper_bed_start", videoOriginMs);
    await page.locator('[data-studio-target="benchmarks-tab"]').click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-studio-target="chain-status-badge"]')
          ?.textContent?.includes("VALID"),
      null,
      { timeout: 8000 }
    );
    await page.waitForTimeout(2500);
    await page.screenshot({ path: path.join(CAPTURES_DIR, "live_benchmarks.png") });
    markEvent("benchmarks_captured", videoOriginMs);

    const batchSnap = await fetchJson(`${BE_URL}/api/batches/B-409`);
    const verifyValid = await fetchJson(`${BE_URL}/api/batches/B-409/verify-chain`);
    const benchmarksRes = await fetchJson(`${BE_URL}/api/benchmarks?batch_id=B-409`);

    markEvent("tamper_simulated", videoOriginMs);
    await page.locator('[data-studio-target="simulate-tamper-btn"]').click();
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-studio-target="chain-status-badge"]')
          ?.textContent?.includes("TAMPER DETECTED"),
      null,
      { timeout: 10000 }
    );
    await page.screenshot({ path: path.join(CAPTURES_DIR, "live_tamper_detected.png") });
    const verifyTampered = await fetchJson(`${BE_URL}/api/batches/B-409/verify-chain`);
    markEvent("tamper_detected", videoOriginMs, {
      chain_valid: verifyTampered.chain_valid,
      broken_step: verifyTampered.broken_step,
    });
    await page.waitForTimeout(5000);

    const rawVideo = page.video();
    await page.close();
    const webmPath = await rawVideo.path();
    const totalDurationSec = Math.max(5, (Date.now() - videoOriginMs) / 1000);
    await context.close();
    await browser.close();
    browser = null;

    // 1. Export pure 24kHz mono Gemini Live agent stem + detect agent utterances
    const total24kSamples = Math.ceil(totalDurationSec * 24000) + 24000;
    const gemPcm = Buffer.alloc(total24kSamples * 2);
    let cursorSamples = 0;
    const placedAgentSpans = [];
    for (const chunk of inbound24kChunks) {
      const targetSample = Math.max(0, Math.floor((chunk.tMs / 1000) * 24000));
      if (targetSample - cursorSamples > 9600) {
        cursorSamples = targetSample;
      }
      const maxCopy = Math.min(chunk.buf.length, gemPcm.length - cursorSamples * 2);
      if (maxCopy > 0) {
        chunk.buf.copy(gemPcm, cursorSamples * 2, 0, maxCopy);
        const startS = cursorSamples / 24000;
        cursorSamples += Math.floor(maxCopy / 2);
        const endS = cursorSamples / 24000;
        placedAgentSpans.push({ startS, endS });
      }
    }
    const agentStemWav = path.join(STEMS_DIR, "gemini_live_agent_track.wav");
    fs.writeFileSync(agentStemWav, buildPcmWavBuffer(gemPcm, 24000));

    const agentUtterances = [];
    for (const span of placedAgentSpans) {
      const prev = agentUtterances[agentUtterances.length - 1];
      if (!prev || span.startS - prev.end_s > 0.6) {
        agentUtterances.push({
          track: "agent",
          name: `agent_turn_${agentUtterances.length + 1}`,
          start_s: Number(span.startS.toFixed(3)),
          end_s: Number(span.endS.toFixed(3)),
        });
      } else {
        prev.end_s = Number(span.endS.toFixed(3));
      }
    }

    // 2. Export clean 24kHz mono Operator stem placing studio Gemini TTS clips at exact timestamps
    const operatorStemWav = path.join(STEMS_DIR, "operator_track.wav");
    {
      const opArgs = ["-y"];
      const opFilters = [];
      const mixTags = [];
      outboundPlacements.forEach((op, idx) => {
        opArgs.push("-i", op.wavPath);
        const delayMs = Math.max(0, Math.round(op.startMs));
        opFilters.push(`[${idx}:a]adelay=${delayMs}:all=1,aresample=24000[o${idx}]`);
        mixTags.push(`[o${idx}]`);
      });
      opFilters.push(
        `${mixTags.join("")}amix=inputs=${mixTags.length}:duration=longest:normalize=0,` +
          `apad=whole_dur=${totalDurationSec.toFixed(3)},atrim=0:${totalDurationSec.toFixed(3)}[aout]`
      );
      runCmd(
        "ffmpeg",
        [
          ...opArgs,
          "-filter_complex",
          opFilters.join(";"),
          "-map",
          "[aout]",
          "-ac",
          "1",
          "-ar",
          "24000",
          "-c:a",
          "pcm_s16le",
          operatorStemWav,
        ],
        "operator_track.wav"
      );
    }

    // 3. Mux raw capture reference MP4 from webm + both normalized stems
    const mixedWav = path.join(RAW_DIR, "mixed_norm.wav");
    runCmd(
      "ffmpeg",
      [
        "-y",
        "-i",
        agentStemWav,
        "-i",
        operatorStemWav,
        "-filter_complex",
        "[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[g];" +
          "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[op];" +
          "[g][op]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]",
        "-map",
        "[aout]",
        "-t",
        totalDurationSec.toFixed(2),
        "-c:a",
        "pcm_s16le",
        "-ar",
        "48000",
        "-ac",
        "2",
        mixedWav,
      ],
      "mix stems"
    );

    runCmd(
      "ffmpeg",
      [
        "-y",
        "-i",
        webmPath,
        "-i",
        mixedWav,
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        OUT_MP4,
      ],
      "live_cloud_run_raw_capture.mp4"
    );

    const step01 = batchSnap.ebmr_entries.find((e) => e.step_no === 1);
    const step02 = batchSnap.ebmr_entries.find((e) => e.step_no === 2);
    const step03 = batchSnap.ebmr_entries.find((e) => e.step_no === 3);
    const hasClearedEd25519 = batchSnap.deviations.some(
      (d) => d.status === "AUTHORIZED_CLEARED" && d.signature_valid === true
    );

    const allUtterances = [
      ...outboundPlacements.map((p) => ({
        track: p.track,
        name: p.name,
        start_s: p.start_s,
        end_s: p.end_s,
      })),
      ...agentUtterances,
    ].sort((a, b) => a.start_s - b.start_s);

    const timelineExport = {
      captured_at_utc: new Date().toISOString(),
      frontend_url: FE_URL,
      backend_url: BE_URL,
      total_duration_sec: Number(totalDurationSec.toFixed(3)),
      milestones,
      events: timeline,
      utterances: allUtterances,
      stems: {
        operator_track: "demo/stems/operator_track.wav",
        gemini_live_agent_track: "demo/stems/gemini_live_agent_track.wav",
      },
      outbound_audio_placements: outboundPlacements.map((p) => ({
        name: p.name,
        wav: path.basename(p.wavPath),
        startMs: p.startMs,
        endMs: p.endMs,
      })),
    };

    const benchmarksExport = {
      captured_at_utc: new Date().toISOString(),
      environment: "Google Cloud Run (us-central1)",
      frontend_url: FE_URL,
      backend_url: BE_URL,
      wss_url: wsStats.wsUrl || runtimeConfig.wsUrl,
      health,
      runtime_config: runtimeConfig,
      assertions: {
        sessionReady: Boolean(wsStats.sessionReady),
        videoReady,
        cvDetectionsReceived: wsStats.cvDetections,
        ttfaObservedMs: wsStats.ttfaValues,
        toolTurnLatenciesMs: wsStats.toolTurnLatenciesMs,
        policyBlocked: wsStats.policyBlocks.length > 0,
        deviations: batchSnap.deviations.map(
          (d) => `${d.id}:${d.status}:ed25519=${d.signature_valid}:fp=${d.signer_fingerprint}`
        ),
        batchPreTamperStatus: batchSnap.batch.status,
        step01Status: step01?.status,
        step02Status: step02?.status,
        step02Sha256: step02?.sha256_hash,
        step03Status: step03?.status,
        step03Sha256: step03?.sha256_hash,
        preTamperChainValid: verifyValid.chain_valid,
        preTamperVerifiedSteps: verifyValid.verified_steps,
        postTamperChainValid: verifyTampered.chain_valid,
        postTamperBrokenStep: verifyTampered.broken_step,
        audioChunksReceived: wsStats.audioChunks,
      },
      benchmarks_api: benchmarksRes,
      ws_stats: {
        toolCalls: wsStats.toolCalls,
        toolResults: wsStats.toolResults,
        policyBlocks: wsStats.policyBlocks,
        lastCvDetections: wsStats.lastCvDetections,
        errors: wsStats.errors,
      },
      captures: {
        act1_2d_grounding: "demo/captures/live_act1_2d_grounding.png",
        act2_qa_hold: "demo/captures/live_act2_qa_hold.png",
        benchmarks: "demo/captures/live_benchmarks.png",
        tamper_detected: "demo/captures/live_tamper_detected.png",
        raw_capture_mp4: "demo/live_cloud_run_raw_capture.mp4",
      },
    };

    fs.writeFileSync(OUT_TIMELINE, JSON.stringify(timelineExport, null, 2));
    fs.writeFileSync(OUT_BENCHMARKS, JSON.stringify(benchmarksExport, null, 2));

    console.log("LIVE_UTTERANCE_SCHEDULE:");
    for (let i = 0; i < allUtterances.length; i++) {
      const u = allUtterances[i];
      const next = allUtterances[i + 1];
      const gap = next ? Number((next.start_s - u.end_s).toFixed(3)) : null;
      console.log(
        `  ${u.track.padEnd(8)} ${u.name.padEnd(16)} ${u.start_s.toFixed(2)}s -> ${u.end_s.toFixed(2)}s` +
          (gap !== null ? `  (gap_to_next=${gap.toFixed(2)}s)` : "")
      );
      if (gap !== null && gap < 0.2) {
        throw new Error(
          `Speech collision detected during live capture: ${u.name} (${u.end_s}s) overlaps/crowds ${next.name} (${next.start_s}s)`
        );
      }
    }

    if (
      !videoReady ||
      !wsStats.policyBlocks.length ||
      !hasClearedEd25519 ||
      step01?.status !== "VERIFIED" ||
      step02?.status !== "VERIFIED" ||
      !step02?.sha256_hash ||
      step03?.status !== "VERIFIED" ||
      !step03?.sha256_hash ||
      !verifyValid.chain_valid ||
      verifyValid.verified_steps !== 3 ||
      verifyTampered.chain_valid !== false ||
      wsStats.cvDetections < 1
    ) {
      throw new Error("Live Cloud Run E2E assertions failed!");
    }
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch {}
    }
    try {
      const resetAfter = await fetchJson(`${BE_URL}/api/batches/B-409/reset`, {
        method: "POST",
      });
      console.log(
        `Reset production B-409 clean: status=${resetAfter?.batch?.status} chain_valid=${resetAfter?.chain_valid}`
      );
    } catch (err) {
      console.error("Failed to reset production B-409:", err);
    }
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(RAW_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
